'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, Flag, FolderKanban, Plus, Send, Trash2, UserRound, X } from 'lucide-react'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import {
  createTask, fetchComments, fetchSubtasks, fetchTask, mentionedIds, nextPosition, notify, updateTask,
} from '@/lib/pms/data'
import { PRIORITY_META } from '@/lib/pms/types'
import type { Comment, Priority, Section, Task } from '@/lib/pms/types'
import { usePms } from './PmsContext'
import { Avatar, CheckCircle } from './Bits'

export function TaskPanel() {
  const { taskId, closeTask, me, team, member, projects, bump } = usePms()
  const db = useMemo(() => createClient(), [])
  const [task, setTask] = useState<Task | null>(null)
  const [subs, setSubs] = useState<Task[]>([])
  const [comments, setComments] = useState<Comment[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const [newSub, setNewSub] = useState('')
  const [newComment, setNewComment] = useState('')
  const [loading, setLoading] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async (id: string) => {
    const t = await fetchTask(db, id)
    setTask(t)
    if (!t) return
    setTitle(t.title)
    setDesc(t.description ?? '')
    const [s, c] = await Promise.all([fetchSubtasks(db, id), fetchComments(db, id)])
    setSubs(s)
    setComments(c)
    if (t.project_id) {
      const { data } = await db.from('pms_sections').select('*').eq('project_id', t.project_id).order('position')
      setSections((data ?? []) as Section[])
    } else setSections([])
  }, [db])

  useEffect(() => {
    if (!taskId) { setTask(null); return }
    setLoading(true)
    load(taskId).finally(() => setLoading(false))
  }, [taskId, load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && taskId) closeTask() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [taskId, closeTask])

  if (!taskId) return null

  const patch = async (p: Partial<Task>) => {
    if (!task) return
    setTask({ ...task, ...p })
    await updateTask(db, task.id, p)
    bump()
  }

  const setAssignee = async (id: string) => {
    const assignee = id || null
    await patch({ assignee_id: assignee })
    if (assignee) {
      await notify(db, { user_id: assignee, actor_id: me.id, task_id: task!.id, type: 'assigned', message: `${me.name} assigned you "${task!.title}"` })
    }
  }

  const addSub = async () => {
    const t = newSub.trim()
    if (!t || !task) return
    setNewSub('')
    await createTask(db, { title: t, parent_id: task.id, project_id: task.project_id, section_id: task.section_id, position: nextPosition(subs) }, me.id)
    setSubs(await fetchSubtasks(db, task.id))
    bump()
  }

  const toggleSub = async (s: Task) => {
    setSubs(subs.map(x => x.id === s.id ? { ...x, completed: !x.completed } : x))
    await updateTask(db, s.id, { completed: !s.completed })
    bump()
  }

  const addComment = async () => {
    const body = newComment.trim()
    if (!body || !task) return
    setNewComment('')
    await db.from('pms_comments').insert({ task_id: task.id, author_id: me.id, body })
    setComments(await fetchComments(db, task.id))
    const mentioned = new Set(mentionedIds(body, team))
    for (const uid of mentioned) {
      await notify(db, { user_id: uid, actor_id: me.id, task_id: task.id, type: 'mention', message: `${me.name} mentioned you on "${task.title}"` })
    }
    for (const uid of [task.assignee_id, task.creator_id]) {
      if (uid && !mentioned.has(uid)) {
        await notify(db, { user_id: uid, actor_id: me.id, task_id: task.id, type: 'comment', message: `${me.name} commented on "${task.title}"` })
      }
    }
  }

  const remove = async () => {
    if (!task || !confirm('Delete this task and its subtasks?')) return
    await db.from('pms_tasks').delete().eq('id', task.id)
    bump()
    closeTask()
  }

  const project = projects.find(p => p.id === task?.project_id)

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/20 backdrop-blur-[1px]" onClick={closeTask} />
      <div ref={boxRef} className="relative flex h-full w-full max-w-[560px] flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          {task ? (
            <button
              onClick={() => patch({ completed: !task.completed })}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                task.completed ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CheckCircle done={task.completed} onToggle={() => {}} size={14} />
              {task.completed ? 'Completed' : 'Mark complete'}
            </button>
          ) : <span />}
          <div className="flex items-center gap-1">
            <button onClick={remove} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600" title="Delete task"><Trash2 size={16} /></button>
            <button onClick={closeTask} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="Close"><X size={16} /></button>
          </div>
        </div>

        {loading && !task && <p className="p-6 text-sm text-slate-500">Loading…</p>}
        {!loading && !task && <p className="p-6 text-sm text-slate-500">This task no longer exists.</p>}

        {task && (
          <div className="flex-1 overflow-y-auto px-6 py-5">
            <textarea
              value={title}
              onChange={e => setTitle(e.target.value)}
              onBlur={() => title.trim() && title !== task.title && patch({ title: title.trim() })}
              rows={1}
              className="w-full resize-none border-0 bg-transparent text-2xl font-bold text-slate-900 outline-none placeholder:text-slate-400"
              placeholder="Task name"
            />

            <div className="mt-5 space-y-3 text-sm">
              <Row icon={<UserRound size={15} />} label="Assignee">
                <div className="flex items-center gap-2">
                  <Avatar m={member(task.assignee_id)} size={22} />
                  <select value={task.assignee_id ?? ''} onChange={e => setAssignee(e.target.value)} className="rounded-md border border-transparent bg-transparent py-1 pr-2 text-slate-800 hover:border-slate-200 focus:border-slate-300 focus:outline-none">
                    <option value="">Unassigned</option>
                    {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
              </Row>
              <Row icon={<Calendar size={15} />} label="Dates">
                <div className="flex items-center gap-2">
                  <input type="date" value={task.start_date ?? ''} onChange={e => patch({ start_date: e.target.value || null })} className="rounded-md border border-slate-200 px-2 py-1 text-slate-700" title="Start date" />
                  <span className="text-slate-400">→</span>
                  <input type="date" value={task.due_date ?? ''} onChange={e => patch({ due_date: e.target.value || null })} className="rounded-md border border-slate-200 px-2 py-1 text-slate-700" title="Due date" />
                </div>
              </Row>
              <Row icon={<FolderKanban size={15} />} label="Project">
                <div className="flex items-center gap-2">
                  <select
                    value={task.project_id ?? ''}
                    onChange={async e => {
                      const pid = e.target.value || null
                      if (pid) {
                        const { data } = await db.from('pms_sections').select('*').eq('project_id', pid).order('position')
                        const secs = (data ?? []) as Section[]
                        setSections(secs)
                        await patch({ project_id: pid, section_id: secs[0]?.id ?? null })
                      } else {
                        setSections([])
                        await patch({ project_id: null, section_id: null })
                      }
                    }}
                    className="rounded-md border border-transparent bg-transparent py-1 pr-2 text-slate-800 hover:border-slate-200 focus:outline-none"
                  >
                    <option value="">No project</option>
                    {projects.filter(p => !p.is_archived || p.id === task.project_id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  {project && sections.length > 0 && (
                    <select value={task.section_id ?? ''} onChange={e => patch({ section_id: e.target.value || null })} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600">
                      <option value="">No section</option>
                      {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  )}
                </div>
              </Row>
              <Row icon={<Flag size={15} />} label="Priority">
                <div className="flex gap-1.5">
                  {(['low', 'medium', 'high'] as Priority[]).map(p => {
                    const on = task.priority === p
                    return (
                      <button
                        key={p}
                        onClick={() => patch({ priority: on ? null : p })}
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all"
                        style={on ? { color: PRIORITY_META[p].color, background: PRIORITY_META[p].bg } : { color: '#94A3B8', background: '#F1F5F9' }}
                      >
                        {PRIORITY_META[p].label}
                      </button>
                    )
                  })}
                </div>
              </Row>
            </div>

            <div className="mt-6">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Description</p>
              <textarea
                value={desc}
                onChange={e => setDesc(e.target.value)}
                onBlur={() => desc !== (task.description ?? '') && patch({ description: desc || null })}
                rows={4}
                placeholder="What is this task about?"
                className="w-full resize-y rounded-lg border border-slate-200 p-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-red-300 focus:ring-2 focus:ring-red-100"
              />
            </div>

            {!task.parent_id && (
              <div className="mt-6">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Subtasks {subs.length > 0 && `· ${subs.filter(s => s.completed).length}/${subs.length}`}
                </p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {subs.map(s => (
                    <div key={s.id} className="flex items-center gap-2.5 px-3 py-2">
                      <CheckCircle done={s.completed} onToggle={() => toggleSub(s)} size={16} />
                      <input
                        defaultValue={s.title}
                        onBlur={e => e.target.value.trim() && e.target.value !== s.title && updateTask(db, s.id, { title: e.target.value.trim() })}
                        className={`flex-1 bg-transparent text-sm outline-none ${s.completed ? 'text-slate-500 line-through' : 'text-slate-800'}`}
                      />
                      <button
                        onClick={async () => { await db.from('pms_tasks').delete().eq('id', s.id); setSubs(subs.filter(x => x.id !== s.id)); bump() }}
                        className="text-slate-400 hover:text-red-500"
                      ><X size={14} /></button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2.5 px-3 py-2">
                    <Plus size={16} className="text-slate-400" />
                    <input
                      value={newSub}
                      onChange={e => setNewSub(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && addSub()}
                      placeholder="Add a subtask"
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Comments</p>
              <div className="space-y-4">
                {comments.map(c => (
                  <div key={c.id} className="flex gap-2.5">
                    <Avatar m={member(c.author_id)} size={28} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs">
                        <span className="font-semibold text-slate-800">{member(c.author_id)?.name ?? 'Former user'}</span>
                        <span className="ml-2 text-slate-500">{formatDistanceToNow(parseISO(c.created_at), { addSuffix: true })}</span>
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-700">{renderMentions(c.body, team.map(m => m.name))}</p>
                    </div>
                  </div>
                ))}
                {comments.length === 0 && <p className="text-xs text-slate-500">No comments yet. Use @Name to notify someone.</p>}
              </div>
            </div>
            <p className="mt-6 text-[11px] text-slate-500">
              Created {format(parseISO(task.created_at), 'MMM d, yyyy')}{member(task.creator_id) ? ` by ${member(task.creator_id)!.name}` : ''}
            </p>
          </div>
        )}

        {task && (
          <div className="border-t border-slate-100 bg-white p-4">
            <div className="flex items-end gap-2.5">
              <Avatar m={{ id: me.id, name: me.name, email: '' }} size={28} />
              <textarea
                value={newComment}
                onChange={e => setNewComment(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addComment() } }}
                rows={1}
                placeholder="Write a comment… (@Name to mention)"
                className="max-h-28 flex-1 resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-red-300 focus:ring-2 focus:ring-red-100"
              />
              <button onClick={addComment} disabled={!newComment.trim()} className="rounded-lg bg-gradient-to-br from-red-600 to-orange-500 p-2.5 text-white shadow-sm disabled:opacity-40">
                <Send size={15} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex w-28 shrink-0 items-center gap-2 text-slate-500">{icon}<span className="text-xs">{label}</span></span>
      {children}
    </div>
  )
}

function renderMentions(body: string, names: string[]) {
  if (!names.length) return body
  const esc = names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const parts = body.split(new RegExp(`(@(?:${esc}))`, 'gi'))
  return parts.map((p, i) => p.startsWith('@') && names.some(n => '@' + n.toLowerCase() === p.toLowerCase())
    ? <span key={i} className="rounded bg-red-50 px-1 font-medium text-red-700">{p}</span>
    : <span key={i}>{p}</span>)
}
