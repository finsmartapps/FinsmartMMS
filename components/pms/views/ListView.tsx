'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ListChecks, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { createTask, nextPosition, updateTask } from '@/lib/pms/data'
import { PRIORITY_META } from '@/lib/pms/types'
import type { Priority, Project, Section, Task } from '@/lib/pms/types'
import { dueLabel, TONE_CLASS } from '@/lib/pms/ui'
import { usePms } from '../PmsContext'
import { Avatar, CheckCircle, Pill } from '../Bits'

export function ListView({ project, sections, tasks, reload }: { project: Project; sections: Section[]; tasks: Task[]; reload: () => void }) {
  const { me, team, member, openTask, bump } = usePms()
  const db = useMemo(() => createClient(), [])
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [newSection, setNewSection] = useState('')
  const [dues, setDues] = useState<Record<string, string>>({})
  const [missing, setMissing] = useState<string | null>(null)
  const [prios, setPrios] = useState<Record<string, string>>({})
  const [whos, setWhos] = useState<Record<string, string>>({})
  const tops = tasks.filter(t => !t.parent_id)

  // Column order is remembered per person, per project (this browser).
  type Col = 'assignee' | 'due' | 'priority'
  const COL_LABEL: Record<Col, string> = { assignee: 'Assignee', due: 'Due date', priority: 'Priority' }
  const COL_W: Record<Col, string> = { assignee: '150px', due: '110px', priority: '90px' }
  const colKey = `pms-list-cols-${project.id}`
  const [order, setOrder] = useState<Col[]>(['assignee', 'due', 'priority'])
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(colKey) ?? 'null') as Col[] | null
      if (Array.isArray(v) && v.length === 3 && (['assignee', 'due', 'priority'] as Col[]).every(c => v.includes(c))) setOrder(v)
      else setOrder(['assignee', 'due', 'priority'])
    } catch { /* keep default */ }
  }, [colKey])
  const moveCol = (c: Col, dir: -1 | 1) => {
    const i = order.indexOf(c), j = i + dir
    if (j < 0 || j >= order.length) return
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]]
    setOrder(next)
    try { localStorage.setItem(colKey, JSON.stringify(next)) } catch { /* ignore */ }
  }
  const gridVars = { ['--cols' as string]: `minmax(0,1fr) ${order.map(c => COL_W[c]).join(' ')}` } as React.CSSProperties
  const GRID = 'md:[grid-template-columns:var(--cols)]'
  const subCount = (id: string) => {
    const s = tasks.filter(t => t.parent_id === id)
    return s.length ? `${s.filter(x => x.completed).length}/${s.length}` : null
  }

  // Completed tasks leave their section and show in a "Completed" group at the bottom; un-ticking sends them back.
  const open_ = tops.filter(t => !t.completed)
  const doneTasks = tops.filter(t => t.completed).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  const groups: { id: string | null; name: string; items: Task[]; done?: boolean }[] = [
    ...sections.map(s => ({ id: s.id as string | null, name: s.name, items: open_.filter(t => t.section_id === s.id) })),
  ]
  const loose = open_.filter(t => !t.section_id || !sections.some(s => s.id === t.section_id))
  if (loose.length) groups.unshift({ id: null, name: 'No section', items: loose })
  groups.push({ id: 'completed', name: 'Completed', items: doneTasks, done: true })

  const add = async (sectionId: string | null, items: Task[], dueOverride?: string) => {
    const key = sectionId ?? 'none'
    const title = (drafts[key] ?? '').trim()
    if (!title) return
    const due_date = dueOverride || dues[key]
    if (!due_date) { setMissing(key); return }
    setDrafts({ ...drafts, [key]: '' })
    const priority = (prios[key] || null) as Priority | null
    setDues({ ...dues, [key]: '' })
    setPrios({ ...prios, [key]: '' })
    setMissing(null)
    const assignee_id = (key in whos ? whos[key] : me.id) || null
    const created = await createTask(db, { title, project_id: project.id, section_id: sectionId, assignee_id, due_date, priority, position: nextPosition(items) }, me.id)
    if (assignee_id && assignee_id !== me.id) {
      await db.from('pms_notifications').insert({ user_id: assignee_id, actor_id: me.id, task_id: created?.id ?? null, type: 'assigned', message: `${me.name} assigned you "${title}"` })
    }
    reload(); bump()
  }

  const toggle = async (t: Task) => { await updateTask(db, t.id, { completed: !t.completed }); reload(); bump() }

  const addSection = async () => {
    const name = newSection.trim()
    if (!name) return
    setNewSection('')
    await db.from('pms_sections').insert({ project_id: project.id, name, position: nextPosition(sections) })
    reload()
  }

  return (
    <div className="px-4 pb-2 md:px-6">
      <div style={gridVars} className={`group/head mt-2 hidden items-center gap-3 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-600 md:grid ${GRID}`}>
        <span>Task name</span>
        {order.map((c, i) => (
          <span key={c} className="group/col flex items-center gap-0.5 md:self-stretch md:border-l md:border-slate-300 md:pl-3">
            <button onClick={() => moveCol(c, -1)} disabled={i === 0} title="Move column left" className="rounded p-0.5 text-slate-400 opacity-0 hover:bg-slate-200 hover:text-slate-700 disabled:hidden group-hover/col:opacity-100"><ChevronLeft size={12} /></button>
            {COL_LABEL[c]}
            <button onClick={() => moveCol(c, 1)} disabled={i === order.length - 1} title="Move column right" className="rounded p-0.5 text-slate-400 opacity-0 hover:bg-slate-200 hover:text-slate-700 disabled:hidden group-hover/col:opacity-100"><ChevronRight size={12} /></button>
          </span>
        ))}
      </div>

      {groups.map(g => {
        const key = g.id ?? 'none'
        const open = !collapsed[key]
        return (
          <div key={key} className="mt-4">
            <div className="group flex items-center gap-1.5">
              <button onClick={() => setCollapsed({ ...collapsed, [key]: open })} className="rounded p-1 text-slate-500 hover:bg-slate-100">
                {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
              {g.id && !g.done ? (
                <input
                  defaultValue={g.name}
                  onBlur={async e => { const v = e.target.value.trim(); if (v && v !== g.name) { await db.from('pms_sections').update({ name: v }).eq('id', g.id!); reload() } }}
                  className="rounded bg-transparent px-1 text-base font-semibold text-slate-900 outline-none focus:bg-slate-100"
                />
              ) : <span className="px-1 text-base font-semibold text-slate-900">{g.name}</span>}
              <span className="text-xs text-slate-500">{g.items.length}</span>
              {g.id && !g.done && (
                <button
                  onClick={async () => { if (confirm(`Delete section "${g.name}"? Its tasks stay in the project.`)) { await db.from('pms_sections').delete().eq('id', g.id!); reload() } }}
                  className="ml-1 hidden text-[11px] text-slate-400 hover:text-red-500 group-hover:inline"
                >delete</button>
              )}
            </div>

            {open && (
              <div className="mt-1">
                {g.items.map(t => {
                  const due = dueLabel(t.due_date)
                  const subs = subCount(t.id)
                  return (
                    <div
                      key={t.id}
                      onClick={() => openTask(t.id)}
                      style={gridVars}
                      className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-300 px-2 py-2 transition-colors hover:bg-slate-50 md:gap-x-0 ${GRID}`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CheckCircle done={t.completed} onToggle={() => toggle(t)} />
                        <span className={`truncate text-[15px] ${t.completed ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{t.title}</span>
                        {subs && <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-500"><ListChecks size={12} />{subs}</span>}
                      </div>
                      {order.map(c => c === 'assignee' ? (
                        <div key={c} className="hidden items-center gap-2 md:flex md:self-stretch md:border-l md:border-slate-300 md:pl-3">
                          <Avatar m={member(t.assignee_id)} size={22} />
                          <span className="truncate text-xs text-slate-600">{member(t.assignee_id)?.name}</span>
                        </div>
                      ) : c === 'due' ? (
                        <span key={c} className={`hidden text-xs font-medium md:flex md:items-center md:self-stretch md:border-l md:border-slate-300 md:pl-3 ${due ? TONE_CLASS[due.tone] : ''}`}>{due?.text}</span>
                      ) : (
                        <div key={c} className="hidden md:flex md:items-center md:self-stretch md:border-l md:border-slate-300 md:pl-3" onClick={e => e.stopPropagation()}>
                          {t.priority ? <Pill {...PRIORITY_META[t.priority]} /> : (
                            <select value="" onChange={async e => { if (e.target.value) { await updateTask(db, t.id, { priority: e.target.value as Priority }); reload() } }}
                              className="w-full cursor-pointer rounded-lg border border-dashed border-slate-300 bg-transparent px-1 py-0.5 text-[11px] text-slate-400 outline-none hover:border-slate-400">
                              <option value="">+ Priority</option>
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                            </select>
                          )}
                        </div>
                      ))}
                      <div className="md:hidden"><Avatar m={member(t.assignee_id)} size={22} /></div>
                    </div>
                  )
                })}
                {g.done ? (g.items.length === 0 && <p className="px-2 py-2 text-sm text-slate-400">Tasks you tick off appear here.</p>) : (
                <div style={gridVars} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-300 px-2 py-2 md:gap-x-0 ${GRID}`}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Plus size={16} className="shrink-0 text-red-500" />
                    <input
                      value={drafts[key] ?? ''}
                      onChange={e => setDrafts({ ...drafts, [key]: e.target.value })}
                      onKeyDown={e => e.key === 'Enter' && add(g.id, g.items)}
                      placeholder="Add task…"
                      className="w-full min-w-0 bg-transparent text-sm font-medium outline-none placeholder:font-semibold placeholder:text-red-500/80"
                    />
                    {(drafts[key] ?? '').trim() && (
                      <>
                        <span className="hidden shrink-0 text-xs text-slate-500 lg:inline">Enter ↵ or</span>
                        <button onClick={() => add(g.id, g.items)} className="shrink-0 rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700">Add task</button>
                      </>
                    )}
                  </div>
                  {order.map(c => c === 'assignee' ? (
                    <div key={c} className="hidden md:flex md:items-center md:self-stretch md:border-l md:border-slate-300 md:pl-3">
                    <select
                      value={key in whos ? whos[key] : me.id}
                      onChange={e => setWhos({ ...whos, [key]: e.target.value })}
                      title="Assignee (defaults to you)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-1 py-1 text-[11px] outline-none"
                    >
                      <option value="">Unassigned</option>
                      {team.map(m => <option key={m.id} value={m.id}>{m.id === me.id ? `${m.name} (me)` : m.name}</option>)}
                    </select>
                    </div>
                  ) : c === 'due' ? (
                    <div key={c} className="md:self-stretch md:border-l md:border-slate-300 md:pl-3">
                      <input
                        type="date"
                        value={dues[key] ?? ''}
                        onChange={e => {
                          const v = e.target.value
                          setDues({ ...dues, [key]: v }); setMissing(null)
                          if (v >= '2000-01-01' && (drafts[key] ?? '').trim()) add(g.id, g.items, v)
                        }}
                        onKeyDown={e => e.key === 'Enter' && add(g.id, g.items)}
                        title="Due date (required)"
                        className={`w-full rounded-lg border px-1 py-1 text-[11px] outline-none ${missing === key ? 'border-red-500 ring-2 ring-red-100' : 'border-slate-300'}`}
                      />
                      {missing === key && <span className="text-[11px] font-semibold text-red-600">Pick a due date</span>}
                    </div>
                  ) : (
                    <div key={c} className="hidden md:flex md:items-center md:self-stretch md:border-l md:border-slate-300 md:pl-3">
                    <select
                      value={prios[key] ?? ''}
                      onChange={e => setPrios({ ...prios, [key]: e.target.value })}
                      title="Priority (optional)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-1 py-1 text-[11px] outline-none"
                    >
                      <option value="">Priority</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                    </div>
                  ))}
                </div>)}
              </div>
            )}
          </div>
        )
      })}

      <div className="mt-6 flex items-center gap-2">
        <input
          value={newSection}
          onChange={e => setNewSection(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && addSection()}
          placeholder="+ Add section"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium outline-none placeholder:font-semibold placeholder:text-slate-600 focus:border-red-400"
        />
      </div>
    </div>
  )
}
