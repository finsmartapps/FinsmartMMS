import { createClient } from '@/lib/supabase/client'
import type { Comment, Member, Notification, Project, Section, SocialPost, Task } from './types'

type Db = ReturnType<typeof createClient>

export async function fetchTeam(db: Db): Promise<Member[]> {
  const { data } = await db.rpc('pms_team')
  return (data ?? []) as Member[]
}

export async function fetchProjects(db: Db): Promise<Project[]> {
  const { data } = await db.from('pms_projects').select('*').order('created_at', { ascending: false })
  return (data ?? []) as Project[]
}

export async function fetchProjectData(db: Db, projectId: string) {
  const [s, t] = await Promise.all([
    db.from('pms_sections').select('*').eq('project_id', projectId).order('position'),
    db.from('pms_tasks').select('*').eq('project_id', projectId).order('position'),
  ])
  return { sections: (s.data ?? []) as Section[], tasks: (t.data ?? []) as Task[] }
}

export async function fetchTask(db: Db, id: string): Promise<Task | null> {
  const { data } = await db.from('pms_tasks').select('*').eq('id', id).maybeSingle()
  return (data as Task) ?? null
}

export async function fetchSubtasks(db: Db, id: string): Promise<Task[]> {
  const { data } = await db.from('pms_tasks').select('*').eq('parent_id', id).order('position')
  return (data ?? []) as Task[]
}

export async function fetchComments(db: Db, id: string): Promise<Comment[]> {
  const { data } = await db.from('pms_comments').select('*').eq('task_id', id).order('created_at')
  return (data ?? []) as Comment[]
}

export async function fetchAllTasks(db: Db): Promise<Task[]> {
  const { data } = await db.from('pms_tasks').select('*').is('parent_id', null).limit(5000)
  return (data ?? []) as Task[]
}

export async function fetchAssigned(db: Db, userId: string): Promise<Task[]> {
  const { data } = await db.from('pms_tasks').select('*').eq('assignee_id', userId).order('due_date', { ascending: true, nullsFirst: false })
  return (data ?? []) as Task[]
}

export async function createProject(db: Db, p: Partial<Project>, userId: string): Promise<Project | null> {
  const { data } = await db.from('pms_projects').insert({ ...p, owner_id: userId, created_by: userId }).select().single()
  if (!data) return null
  if (p.kind === 'social') return data as Project
  await db.from('pms_sections').insert([
    { project_id: data.id, name: 'To do', position: 1 },
    { project_id: data.id, name: 'Doing', position: 2 },
    { project_id: data.id, name: 'Done', position: 3 },
  ])
  return data as Project
}

export async function updateTask(db: Db, id: string, patch: Partial<Task>) {
  const next: Partial<Task> = { ...patch }
  if (patch.completed !== undefined) next.completed_at = patch.completed ? new Date().toISOString() : null
  await db.from('pms_tasks').update(next).eq('id', id)
}

export async function createTask(db: Db, t: Partial<Task>, userId: string): Promise<Task | null> {
  const { data } = await db.from('pms_tasks').insert({ ...t, creator_id: userId }).select().single()
  if (data) await addFollowers(db, data.id, [userId, t.assignee_id], userId)
  return (data as Task) ?? null
}

// Collaborators (followers), like Asana: one assignee, many collaborators who get notified.
export async function fetchFollowers(db: Db, taskId: string): Promise<string[]> {
  const { data } = await db.from('pms_task_followers').select('user_id').eq('task_id', taskId)
  return (data ?? []).map((r: { user_id: string }) => r.user_id)
}

export async function addFollowers(db: Db, taskId: string, userIds: (string | null | undefined)[], addedBy: string) {
  const rows = [...new Set(userIds.filter(Boolean) as string[])].map(user_id => ({ task_id: taskId, user_id, added_by: addedBy }))
  if (rows.length) await db.from('pms_task_followers').upsert(rows, { onConflict: 'task_id,user_id', ignoreDuplicates: true })
}

export async function removeFollower(db: Db, taskId: string, userId: string) {
  await db.from('pms_task_followers').delete().eq('task_id', taskId).eq('user_id', userId)
}

export async function fetchFollowingTasks(db: Db, userId: string): Promise<Task[]> {
  const { data: f } = await db.from('pms_task_followers').select('task_id').eq('user_id', userId)
  const ids = (f ?? []).map((r: { task_id: string }) => r.task_id)
  if (!ids.length) return []
  const { data } = await db.from('pms_tasks').select('*').in('id', ids).order('due_date', { ascending: true, nullsFirst: false })
  return (data ?? []) as Task[]
}

export async function notify(db: Db, n: Pick<Notification, 'user_id' | 'actor_id' | 'task_id' | 'type' | 'message'>) {
  if (!n.user_id || n.user_id === n.actor_id) return
  await db.from('pms_notifications').insert(n)
}

export function mentionedIds(text: string, team: Member[]): string[] {
  const out: string[] = []
  const low = text.toLowerCase()
  for (const m of team) {
    const first = m.name.trim().split(/\s+/)[0].toLowerCase()
    const firstUnique = team.filter(x => x.name.trim().split(/\s+/)[0].toLowerCase() === first).length === 1
    // full name (@Riddhi Chaudhri) or a first name that is unique in the team (@Riddhi)
    if (low.includes('@' + m.name.toLowerCase()) || (firstUnique && new RegExp('@' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w])').test(low))) out.push(m.id)
  }
  return out
}

export function nextPosition(items: { position: number }[]): number {
  return items.length ? Math.max(...items.map(i => i.position)) + 1 : 1
}

// Social media posts not yet posted where this person is a collaborator (shown in My tasks)
export async function fetchCollabPosts(db: Db, userId: string): Promise<SocialPost[]> {
  const { data } = await db.from('pms_social_posts').select('*').contains('collaborator_ids', [userId]).neq('status', 'posted').order('post_date')
  return (data ?? []) as SocialPost[]
}

export async function fetchSocialPosts(db: Db, projectId: string): Promise<SocialPost[]> {
  const { data } = await db.from('pms_social_posts').select('*').eq('project_id', projectId).order('post_date').limit(2000)
  return (data ?? []) as SocialPost[]
}
