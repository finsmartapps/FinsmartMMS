'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { format, isPast, isToday, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import { fetchAllTasks, updateTask } from '@/lib/pms/data'
import { STATUS_META } from '@/lib/pms/types'
import type { Task } from '@/lib/pms/types'
import { dueLabel, TONE_CLASS } from '@/lib/pms/ui'
import { usePms } from '@/components/pms/PmsContext'
import { CheckCircle, Empty, Pill } from '@/components/pms/Bits'

export default function PmsHome() {
  const { me, projects, openTask, version, bump } = usePms()
  const db = useMemo(() => createClient(), [])
  const [tasks, setTasks] = useState<Task[]>([])

  const load = async () => setTasks(await fetchAllTasks(db))
  useEffect(() => { load() }, [version]) // eslint-disable-line react-hooks/exhaustive-deps

  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const mine = tasks.filter(t => t.assignee_id === me.id && !t.completed)
  const upcoming = [...mine].sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')).slice(0, 8)
  const overdue = mine.filter(t => t.due_date && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date))).length
  const live = projects.filter(p => !p.is_archived)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <p className="text-sm font-medium text-slate-500">{format(new Date(), 'EEEE, MMMM d')}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">{hello}, {me.name.split(' ')[0]}</h1>
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{mine.length} open task{mine.length === 1 ? '' : 's'}</span>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${overdue ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-white text-slate-600 ring-slate-200'}`}>{overdue} overdue</span>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{live.length} project{live.length === 1 ? '' : 's'}</span>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-5">
        <section className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm lg:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">My tasks</h2>
            <Link href="/pms/my-tasks" className="text-xs font-semibold text-red-600 hover:underline">See all</Link>
          </div>
          {upcoming.length === 0 && <Empty title="No open tasks" hint="Tasks assigned to you will show up here." />}
          {upcoming.map(t => {
            const due = dueLabel(t.due_date)
            const p = projects.find(x => x.id === t.project_id)
            return (
              <div key={t.id} onClick={() => openTask(t.id)} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 py-2.5 last:border-0 hover:bg-slate-50">
                <CheckCircle done={false} onToggle={async () => { await updateTask(db, t.id, { completed: true }); load(); bump() }} />
                <span className="flex-1 truncate text-sm text-slate-800">{t.title}</span>
                {p && <span className="hidden h-2.5 w-2.5 rounded-[4px] sm:block" style={{ background: p.color }} title={p.name} />}
                <span className={`text-xs font-medium ${due ? TONE_CLASS[due.tone] : ''}`}>{due?.text}</span>
              </div>
            )
          })}
        </section>

        <section className="lg:col-span-2">
          <h2 className="mb-2 text-base font-bold text-slate-900">Projects</h2>
          <div className="space-y-2.5">
            {live.map(p => {
              const ts = tasks.filter(t => t.project_id === p.id)
              const done = ts.filter(t => t.completed).length
              const pct = ts.length ? Math.round((done / ts.length) * 100) : 0
              const st = STATUS_META[p.status]
              return (
                <Link key={p.id} href={`/pms/projects/${p.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-md">
                  <div className="flex items-center gap-2.5">
                    <span className="h-3 w-3 rounded-[5px]" style={{ background: p.color }} />
                    <span className="flex-1 truncate text-sm font-bold text-slate-900">{p.name}</span>
                    <Pill label={st.label} color={st.color} bg={st.bg} />
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: p.color }} /></div>
                  <p className="mt-1.5 text-[11px] text-slate-500">{done}/{ts.length} tasks done</p>
                </Link>
              )
            })}
            {live.length === 0 && <Empty title="No projects yet" hint="Use the + next to Projects in the sidebar." />}
          </div>
        </section>
      </div>
    </div>
  )
}
