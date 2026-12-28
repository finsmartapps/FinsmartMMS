'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, Check, Flag, FolderKanban, LayoutList, Plus, Send, Trash2, UserRound, Users, X } from 'lucide-react'
import { addDays, format, formatDistanceToNow, nextMonday, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import {
  addFollowers, createTask, fetchComments, fetchFollowers, fetchSubtasks, fetchTask, mentionedIds, nextPosition, notify, removeFollower, updateTask,
} from '@/lib/pms/data'
import { PRIORITY_META } from '@/lib/pms/types'
import { toIso } from '@/lib/pms/ui'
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
  const [followers, setFollowers] = useState<string[]>([])
  const [newWho, setNewWho] = useState<string>(me.id)
  const [newCollabs, setNewCollabs] = useState<string[]>([])
  const [subF, setSubF] = useState<Record<string, string[]>>({})
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const [newSub, setNewSub] = useState('')
  const [newComment, setNewComment] = useState('')
  const [mentionIdx, setMentionIdx] = useState(0)
  const [loading, setLoading] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async (id: string) => {
    const t = await fetchTask(db, id)
    setTask(t)
    if (!t) return
    setTitle(t.title)
    setDesc(t.description ?? '')
    const [s, c, f] = await Promise.all([fetchSubtasks(db, id), fetchComments(db, id), fetchFollowers(db, id)])
    setSubs(s)
    setComments(c)
    setFollowers(f)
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

  // All hooks must stay above the early return below, or opening a task crashes the page.
  const subIds = subs.map(x => x.id).join(',')
  useEffect(() => {
    if (!subIds) { setSubF({}); return }
    db.from('pms_task_followers').select('task_id,user_id').in('task_id', subIds.split(',')).then(({ data }: { data: { task_id: string; user_id: string }[] | null }) => {
      const m: Record<string, string[]> = {}
      for (const r of data ?? []) (m[r.task_id] ??= []).push(r.user_id)
      setSubF(m)
    })
  }, [subIds, db])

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
      await addFollowers(db, task!.id, [assignee], me.id)
      setFollowers(await fetchFollowers(db, task!.id))
      await notify(db, { user_id: assignee, actor_id: me.id, task_id: task!.id, type: 'assigned', message: `${me.name} assigned you "${task!.title}"` })
    }
  }

  const addSub = async () => {
    const t = newSub.trim()
    if (!t || !task) return
    const who = newWho, collabs = newCollabs
    setNewSub(''); setNewCollabs([]); setNewWho(me.id)
    const created = await createTask(db, { title: t, parent_id: task.id, project_id: task.project_id, section_id: task.section_id, assignee_id: who || null, position: nextPosition(subs) }, me.id)
    if (created) {
      await addFollowers(db, created.id, collabs, me.id)
      if (who) await notify(db, { user_id: who, actor_id: me.id, task_id: created.id, type: 'assigned', message: `${me.name} assigned you "${t}"` })
      for (const uid of collabs) if (uid !== who) await notify(db, { user_id: uid, actor_id: me.id, task_id: created.id, type: 'comment', message: `${me.name} added you as a collaborator on "${t}"` })
    }
    setSubs(await fetchSubtasks(db, task.id))
    bump()
  }

  const setSubWho = async (sb: Task, who: string) => {
    setSubs(subs.map(x => x.id === sb.id ? { ...x, assignee_id: who || null } : x))
    await updateTask(db, sb.id, { assignee_id: who || null })
    if (who) {
      await addFollowers(db, sb.id, [who], me.id)
      await notify(db, { user_id: who, actor_id: me.id, task_id: sb.id, type: 'assigned', message: `${me.name} assigned you "${sb.title}"` })
    }
    bump()
  }
  const addSubCollab = async (sb: Task, uid: string) => {
    if (!uid) return
    setSubF({ ...subF, [sb.id]: [...(subF[sb.id] ?? []), uid] })
    await addFollowers(db, sb.id, [uid], me.id)
    await notify(db, { user_id: uid, actor_id: me.id, task_id: sb.id, type: 'comment', message: `${me.name} added you as a collaborator on "${sb.title}"` })
  }
  const removeSubCollab = async (sb: Task, uid: string) => {
    setSubF({ ...subF, [sb.id]: (subF[sb.id] ?? []).filter(x => x !== uid) })
    await removeFollower(db, sb.id, uid)
  }
  const first = (id: string) => team.find(m => m.id === id)?.name.split(' ')[0] ?? '?'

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
    await addFollowers(db, task.id, [me.id], me.id)   // commenting makes you a collaborator, like Asana
    setFollowers(await fetchFollowers(db, task.id))
    const audience = new Set<string>([...followers, ...(task.assignee_id ? [task.assignee_id] : []), ...(task.creator_id ? [task.creator_id] : [])])
    for (const uid of audience) {
      if (uid && uid !== me.id && !mentioned.has(uid)) {
        await notify(db, { user_id: uid, actor_id: me.id, task_id: task.id, type: 'comment', message: `${me.name} commented on "${task.title}"` })
      }
    }
  }

  const addCollab = async (uid: string) => {
    if (!uid || !task || followers.includes(uid)) return
    setFollowers([...followers, uid])
    await addFollowers(db, task.id, [uid], me.id)
    if (uid !== me.id) await notify(db, { user_id: uid, actor_id: me.id, task_id: task.id, type: 'assigned', message: `${me.name} added you as a collaborator on "${task.title}"` })
  }
  const dropCollab = async (uid: string) => {
    if (!task) return
    setFollowers(followers.filter(x => x !== uid))
    await removeFollower(db, task.id, uid)
  }

  const remove = async () => {
    if (!task || !confirm('Delete this task and its subtasks?')) return
    await db.from('pms_tasks').delete().eq('id', task.id)
    bump()
    closeTask()
  }

  // @ autocomplete in the comment box
  const mq = /(^|\s)@([\w.]*)$/.exec(newComment)
  const mentionList = mq ? team.filter(m => !mq[2] || m.name.toLowerCase().split(/\s+/).some(w => w.startsWith(mq[2].toLowerCase()))).slice(0, 6) : []
  const pickMention = (m: { name: string }) => {
    setNewComment(newComment.replace(/(^|\s)@([\w.]*)$/, (_x, lead) => `${lead}@${m.name} `))
    setMentionIdx(0)
  }

  const project = projects.find(p => p.id === task?.project_id)
  const section = sections.find(x => x.id === task?.section_id)
  const doneSubs = subs.filter(x => x.completed).length
  const chip = 'rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700'
  const field = 'h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 outline-none transition-shadow focus:border-red-400 focus:ring-4 focus:ring-red-100'

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40" onClick={closeTask} />
      <div ref={boxRef} className="relative flex h-full w-full max-w-[640px] flex-col bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-5 py-3">
          {task ? (
            <button
              onClick={async () => {
                const done = !task.completed
                await patch({ completed: done })
                if (done) for (const uid of followers) if (uid !== me.id) await notify(db, { user_id: uid, actor_id: me.id, task_id: task.id, type: 'comment', message: `${me.name} completed "${task.title}"` })
              }}
              className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold transition-all ${
                task.completed
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25 hover:bg-emerald-700'
                  : 'border-2 border-emerald-600 text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <Check size={16} strokeWidth={3} />
              {task.completed ? 'Completed' : 'Mark complete'}
            </button>
          ) : <span />}
          <div className="ml-1 hidden min-w-0 items-center gap-1.5 text-xs font-semibold text-slate-500 sm:flex">
            {project && (<><span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ background: project.color }} /><span className="truncate">{project.name}</span></>)}
            {section && <><span className="text-slate-400">›</span><span className="truncate">{section.name}</span></>}
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button onClick={remove} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label="Delete task"><Trash2 size={18} /></button>
            <button onClick={closeTask} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="Close"><X size={20} /></button>
          </div>
        </div>

        {loading && !task && <p className="p-6 text-sm text-slate-500">Loading…</p>}
        {!loading && !task && <p className="p-6 text-sm text-slate-600">This task no longer exists.</p>}

        {task && (
          <div className="flex-1 overflow-y-auto bg-slate-50/60">
            <div className="border-b border-slate-200 bg-white px-6 pb-5 pt-5">
              <textarea
                value={title}
                onChange={e => setTitle(e.target.value)}
                onBlur={() => title.trim() && title !== task.title && patch({ title: title.trim() })}
                rows={2}
                className={`w-full resize-none rounded-lg border-0 bg-transparent text-xl font-semibold leading-tight tracking-tight outline-none placeholder:text-slate-400 focus:bg-slate-50 ${task.completed ? 'text-slate-500 line-through' : 'text-slate-900'}`}
                placeholder="Task name"
              />
            </div>

            <div className="space-y-5 px-6 py-5">
              <section className="grid grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <label className="col-span-2 block sm:col-span-1">
                  <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><UserRound size={13} />Assignee</span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"><Avatar m={member(task.assignee_id)} size={24} /></span>
                    <select value={task.assignee_id ?? ''} onChange={e => setAssignee(e.target.value)} className={`${field} appearance-none pl-11`}>
                      <option value="">Unassigned</option>
                      {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                </label>

                <label className="col-span-2 block sm:col-span-1">
                  <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><FolderKanban size={13} />Project</span>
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
                    className={field}
                  >
                    <option value="">No project</option>
                    {projects.filter(p => !p.is_archived || p.id === task.project_id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>

                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600" htmlFor="pms-due"><Calendar size={13} />Due date</label>
                  <input id="pms-due" type="date" value={task.due_date ?? ''} onChange={e => patch({ due_date: e.target.value || null })} className={field} />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button className={chip} onClick={() => patch({ due_date: toIso(new Date()) })}>Today</button>
                    <button className={chip} onClick={() => patch({ due_date: toIso(addDays(new Date(), 1)) })}>Tomorrow</button>
                    <button className={chip} onClick={() => patch({ due_date: toIso(nextMonday(new Date())) })}>Next week</button>
                    {task.due_date && !task.project_id && <button className="px-1.5 text-xs font-semibold text-slate-500 hover:text-red-600" onClick={() => patch({ due_date: null })}>Clear</button>}
                  </div>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600" htmlFor="pms-start"><Calendar size={13} />Start date</label>
                  <input id="pms-start" type="date" value={task.start_date ?? ''} onChange={e => patch({ start_date: e.target.value || null })} className={field} />
                  {task.start_date && <button className="mt-2 px-1.5 text-xs font-semibold text-slate-500 hover:text-red-600" onClick={() => patch({ start_date: null })}>Clear</button>}
                </div>

                {project && sections.length > 0 && (
                  <div className="col-span-2">
                    <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><LayoutList size={13} />Section</span>
                    <div className="flex flex-wrap gap-1.5">
                      {sections.map(x => (
                        <button key={x.id} onClick={() => patch({ section_id: x.id })}
                          className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition-colors ${task.section_id === x.id ? 'border-transparent text-white shadow-sm' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
                          style={task.section_id === x.id ? { background: project.color } : undefined}>
                          {x.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="col-span-2">
                  <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><Flag size={13} />Priority</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(['low', 'medium', 'high'] as Priority[]).map(pr => {
                      const on = task.priority === pr
                      const m = PRIORITY_META[pr]
                      return (
                        <button key={pr} onClick={() => patch({ priority: on ? null : pr })}
                          className="flex h-11 items-center justify-center gap-1.5 rounded-xl border-2 text-sm font-bold transition-all"
                          style={on ? { color: m.color, background: m.bg, borderColor: m.color } : { color: '#475569', background: '#fff', borderColor: '#CBD5E1' }}>
                          <Flag size={14} fill={on ? m.color : 'none'} />{m.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600"><Users size={13} />Collaborators</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {followers.map(uid => {
                    const m = member(uid)
                    if (!m) return null
                    return (
                      <span key={uid} className="group inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-1 pl-1 pr-2.5 text-xs font-semibold text-slate-700">
                        <Avatar m={m} size={22} />{m.name}
                        <button onClick={() => dropCollab(uid)} className="text-slate-400 hover:text-red-600" aria-label={`Remove ${m.name}`}><X size={12} /></button>
                      </span>
                    )
                  })}
                  <select value="" onChange={e => addCollab(e.target.value)} className="h-8 rounded-full border border-dashed border-slate-300 bg-white px-3 text-xs font-semibold text-slate-600 outline-none hover:border-red-300 focus:border-red-400">
                    <option value="">+ Add collaborator</option>
                    {team.filter(m => !followers.includes(m.id)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">Collaborators are notified about comments and completion. The assignee stays the one person responsible.</p>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Description</h3>
                <textarea
                  value={desc}
                  onChange={e => setDesc(e.target.value)}
                  onBlur={() => desc !== (task.description ?? '') && patch({ description: desc || null })}
                  rows={4}
                  placeholder="Add details, links or acceptance criteria…"
                  className="w-full resize-y rounded-xl border border-slate-300 p-3 text-sm leading-relaxed text-slate-800 outline-none placeholder:text-slate-500 focus:border-red-400 focus:ring-4 focus:ring-red-100"
                />
              </section>

              {!task.parent_id && (
                <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">Subtasks</h3>
                    {subs.length > 0 && <span className="text-xs font-bold text-slate-600">{doneSubs}/{subs.length}</span>}
                  </div>
                  {subs.length > 0 && (
                    <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(doneSubs / subs.length) * 100}%` }} />
                    </div>
                  )}
                  <div className="divide-y divide-slate-100">
                    {subs.map(sb => (
                      <div key={sb.id} className="group py-2">
                        <div className="flex items-center gap-3">
                          <CheckCircle done={sb.completed} onToggle={() => toggleSub(sb)} size={20} />
                          <input
                            defaultValue={sb.title}
                            onBlur={e => e.target.value.trim() && e.target.value !== sb.title && updateTask(db, sb.id, { title: e.target.value.trim() })}
                            className={`flex-1 rounded bg-transparent px-1 py-1 text-sm font-medium outline-none focus:bg-slate-50 ${sb.completed ? 'text-slate-500 line-through' : 'text-slate-800'}`}
                          />
                          <button
                            onClick={async () => { await db.from('pms_tasks').delete().eq('id', sb.id); setSubs(subs.filter(x => x.id !== sb.id)); bump() }}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove subtask"
                          ><X size={15} /></button>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-8">
                          <select value={sb.assignee_id ?? ''} onChange={e => setSubWho(sb, e.target.value)} title="Assignee" className="rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] outline-none">
                            <option value="">Unassigned</option>
                            {team.map(m => <option key={m.id} value={m.id}>{m.id === me.id ? `${m.name} (me)` : m.name}</option>)}
                          </select>
                          {(subF[sb.id] ?? []).filter(uid => uid !== sb.assignee_id).map(uid => (
                            <span key={uid} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                              {first(uid)}<button onClick={() => removeSubCollab(sb, uid)} className="text-slate-400 hover:text-red-600" aria-label="Remove collaborator"><X size={11} /></button>
                            </span>
                          ))}
                          <select value="" onChange={e => addSubCollab(sb, e.target.value)} title="Add collaborator" className="rounded-lg border border-dashed border-slate-300 bg-transparent px-1.5 py-0.5 text-[11px] text-slate-500 outline-none">
                            <option value="">+ Collaborator</option>
                            {team.filter(m => !(subF[sb.id] ?? []).includes(m.id) && m.id !== sb.assignee_id).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      value={newSub}
                      onChange={e => setNewSub(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && addSub()}
                      placeholder="Add a subtask and press Enter"
                      className="h-10 flex-1 rounded-xl border border-dashed border-slate-300 px-3 text-sm outline-none placeholder:text-slate-500 focus:border-red-400 focus:ring-4 focus:ring-red-100"
                    />
                    <button onClick={addSub} disabled={!newSub.trim()} className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white disabled:opacity-30" aria-label="Add subtask"><Plus size={18} /></button>
                  </div>
                  {newSub.trim() && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">Assign to</span>
                      <select value={newWho} onChange={e => setNewWho(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-xs outline-none">
                        <option value="">Unassigned</option>
                        {team.map(m => <option key={m.id} value={m.id}>{m.id === me.id ? `${m.name} (me)` : m.name}</option>)}
                      </select>
                      {newCollabs.map(uid => (
                        <span key={uid} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {first(uid)}<button onClick={() => setNewCollabs(newCollabs.filter(x => x !== uid))} className="text-slate-400 hover:text-red-600" aria-label="Remove collaborator"><X size={11} /></button>
                        </span>
                      ))}
                      <select value="" onChange={e => e.target.value && setNewCollabs([...newCollabs, e.target.value])} className="rounded-lg border border-dashed border-slate-300 bg-transparent px-1.5 py-1 text-xs text-slate-500 outline-none">
                        <option value="">+ Collaborator</option>
                        {team.filter(m => !newCollabs.includes(m.id) && m.id !== newWho).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </div>
                  )}
                </section>
              )}

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-600">Comments {comments.length > 0 && `· ${comments.length}`}</h3>
                <div className="space-y-4">
                  {comments.map(c => (
                    <div key={c.id} className="flex gap-3">
                      <Avatar m={member(c.author_id)} size={32} />
                      <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm bg-slate-100 px-3.5 py-2.5">
                        <p className="text-xs">
                          <span className="font-bold text-slate-900">{member(c.author_id)?.name ?? 'Former user'}</span>
                          <span className="ml-2 text-slate-500">{formatDistanceToNow(parseISO(c.created_at), { addSuffix: true })}</span>
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{renderMentions(c.body, team.map(m => m.name))}</p>
                      </div>
                    </div>
                  ))}
                  {comments.length === 0 && <p className="text-sm text-slate-500">No comments yet. Type @ and a name to notify someone.</p>}
                </div>
              </section>

              <p className="pb-2 text-center text-xs text-slate-500">
                Created {format(parseISO(task.created_at), 'MMM d, yyyy')}{member(task.creator_id) ? ` by ${member(task.creator_id)!.name}` : ''}
              </p>
            </div>
          </div>
        )}

        {task && (
          <div className="border-t border-slate-200 bg-white p-4">
            <div className="relative flex items-end gap-3">
              {mentionList.length > 0 && (
                <div className="absolute bottom-full left-11 right-16 z-10 mb-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                  {mentionList.map((m, i) => (
                    <button key={m.id} onMouseDown={e => { e.preventDefault(); pickMention(m) }}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm ${i === mentionIdx % mentionList.length ? 'bg-red-50 text-red-700' : 'text-slate-800 hover:bg-slate-50'}`}>
                      <Avatar m={m} size={24} /><span className="font-semibold">{m.name}</span><span className="text-xs text-slate-400">{m.email}</span>
                    </button>
                  ))}
                </div>
              )}
              <Avatar m={{ id: me.id, name: me.name, email: '' }} size={32} />
              <textarea
                value={newComment}
                onChange={e => { setNewComment(e.target.value); setMentionIdx(0) }}
                onKeyDown={e => {
                  if (mentionList.length) {
                    if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIdx(i => i + 1); return }
                    if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIdx(i => i + mentionList.length - 1); return }
                    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickMention(mentionList[mentionIdx % mentionList.length]); return }
                    if (e.key === 'Escape') { e.stopPropagation(); setNewComment(newComment.replace(/@[\w.]*$/, '')); return }
                  }
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addComment() }
                }}
                rows={1}
                placeholder="Write a comment…  (@Name to mention)"
                className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none placeholder:text-slate-500 focus:border-red-400 focus:ring-4 focus:ring-red-100"
              />
              <button onClick={addComment} disabled={!newComment.trim()} className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-red-600 to-orange-500 text-white shadow-md shadow-red-500/30 transition-opacity disabled:opacity-40" aria-label="Send comment">
                <Send size={18} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function renderMentions(body: string, names: string[]) {
  if (!names.length) return body
  const esc = [...names, ...names.map(n => n.trim().split(/\s+/)[0])].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const parts = body.split(new RegExp(`(@(?:${esc}))`, 'gi'))
  const all = [...names, ...names.map(n => n.trim().split(/\s+/)[0])]
  return parts.map((p, i) => p.startsWith('@') && all.some(n => '@' + n.toLowerCase() === p.toLowerCase())
    ? <span key={i} className="rounded bg-red-50 px-1 font-medium text-red-700">{p}</span>
    : <span key={i}>{p}</span>)
}
