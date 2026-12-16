'use client'

import { useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { addDays, isPast, isToday, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import { createTask, fetchAssigned, fetchFollowingTasks, updateTask } from '@/lib/pms/data'
import type { Task } from '@/lib/pms/types'
import { dueLabel, TONE_CLASS } from '@/lib/pms/ui'
import { usePms } from '@/components/pms/PmsContext'
import { CheckCircle, Empty } from '@/components/pms/Bits'

export default function MyTasksPage() {
  const { me, projects, openTask, version, bump } = usePms()
  const db = useMemo(() => createClient(), [])
  const [tasks, setTasks] = useState<Task[]>([])
  const [following, setFollowing] = useState<Task[]>([])
  const [draft, setDraft] = useState('')
  const [showDone, setShowDone] = useState(false)

  const load = async () => {
    setTasks(await fetchAssigned(db, me.id))
    setFollowing(await fetchFollowingTasks(db, me.id))
  }
  useEffect(() => { load() }, [version]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = tasks.filter(t => !t.completed && !t.parent_id)
  const bucket = (t: Task) => {
    if (!t.due_date) return 'Later'
    const d = parseISO(t.due_date)
    if (isToday(d)) return 'Today'
    if (isPast(d)) return 'Overdue'
    if (d <= addDays(new Date(), 7)) return 'This week'
    return 'Later'
  }
  const order = ['Overdue', 'Today', 'This week', 'Later']
  const done = tasks.filter(t => t.completed && !t.parent_id)
  const collab = following.filter(t => !t.completed && !t.parent_id && t.assignee_id !== me.id)

  const add = async () => {
    const title = draft.trim()
    if (!title) return
    setDraft('')
    await createTask(db, { title, assignee_id: me.id, due_date: new Date().toISOString().slice(0, 10) }, me.id)
    load(); bump()
  }

  const Row = ({ t }: { t: Task }) => {
    const p = projects.find(x => x.id === t.project_id)
    const due = dueLabel(t.due_date)
    return (
      <div onClick={() => openTask(t.id)} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-2 py-2.5 hover:bg-slate-50">
        <CheckCircle done={t.completed} onToggle={async () => { await updateTask(db, t.id, { completed: !t.completed }); load(); bump() }} />
        <span className={`flex-1 truncate text-sm ${t.completed ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{t.title}</span>
        {p && <span className="hidden rounded-md px-2 py-0.5 text-[11px] font-semibold text-white sm:inline" style={{ background: p.color }}>{p.name}</span>}
        <span className={`w-20 text-right text-xs font-medium ${due ? TONE_CLASS[due.tone] : ''}`}>{due?.text}</span>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:px-8">
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">My tasks</h1>
      <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <Plus size={16} className="text-slate-500" />
        <input value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="Add a task for today…" className="w-full bg-transparent text-sm outline-none placeholder:text-slate-500" />
      </div>

      {open.length === 0 && <Empty title="You are all caught up" hint="Tasks assigned to you will appear here." />}
      {order.map(b => {
        const items = open.filter(t => bucket(t) === b)
        if (!items.length) return null
        return (
          <section key={b} className="mt-6">
            <h2 className={`mb-1 text-sm font-bold ${b === 'Overdue' ? 'text-red-600' : 'text-slate-900'}`}>{b} <span className="font-medium text-slate-500">{items.length}</span></h2>
            {items.map(t => <Row key={t.id} t={t} />)}
          </section>
        )
      })}

      {collab.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-1 text-sm font-bold text-slate-900">Collaborating on <span className="font-medium text-slate-500">{collab.length}</span></h2>
          {collab.map(t => <Row key={t.id} t={t} />)}
        </section>
      )}

      {done.length > 0 && (
        <section className="mt-8">
          <button onClick={() => setShowDone(!showDone)} className="text-sm font-semibold text-slate-500 hover:text-slate-800">{showDone ? 'Hide' : 'Show'} completed ({done.length})</button>
          {showDone && done.slice(0, 50).map(t => <Row key={t.id} t={t} />)}
        </section>
      )}
    </div>
  )
}
