'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { X } from 'lucide-react'
import { differenceInCalendarDays, format, isPast, isToday, parseISO } from 'date-fns'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { createClient } from '@/lib/supabase/client'
import { fetchAllTasks } from '@/lib/pms/data'
import { STATUS_META } from '@/lib/pms/types'
import type { Task } from '@/lib/pms/types'
import { usePms } from '@/components/pms/PmsContext'
import { Avatar, Pill } from '@/components/pms/Bits'
import { Stat } from '@/components/pms/views/OverviewView'

export default function DashboardPage() {
  const { projects, team, member, openTask, taskId, version } = usePms()
  const db = useMemo(() => createClient(), [])
  const [tasks, setTasks] = useState<Task[]>([])
  const [showOverdue, setShowOverdue] = useState(false)
  useEffect(() => { fetchAllTasks(db).then(setTasks) }, [db, version])
  useEffect(() => {
    // Escape closes an open task first, then the popup
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !taskId) setShowOverdue(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [taskId])

  const live = projects.filter(p => !p.is_archived)
  const open = tasks.filter(t => !t.completed)
  const overdue = open.filter(t => t.due_date && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date)))
  const doneCount = tasks.filter(t => t.completed).length
  const rows = live.map(p => {
    const ts = tasks.filter(t => t.project_id === p.id)
    const d = ts.filter(t => t.completed).length
    return { p, total: ts.length, done: d, pct: ts.length ? Math.round((d / ts.length) * 100) : 0, overdue: ts.filter(t => !t.completed && t.due_date && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date))).length }
  })
  const chart = rows.map(r => ({ name: r.p.name.length > 14 ? r.p.name.slice(0, 13) + '…' : r.p.name, Done: r.done, Open: r.total - r.done }))
  const people = team.map(m => ({ m, open: open.filter(t => t.assignee_id === m.id).length, overdue: overdue.filter(t => t.assignee_id === m.id).length })).sort((a, b) => b.open - a.open)

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
      <p className="mt-1 text-sm text-slate-500">Every project at a glance.</p>

      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Active projects" value={live.length} />
        <Stat label="Open tasks" value={open.length} />
        {overdue.length > 0 ? (
          <button onClick={() => setShowOverdue(true)} title="See overdue tasks" className="rounded-xl text-left transition hover:-translate-y-0.5 hover:shadow-md">
            <Stat label="Overdue" value={overdue.length} tone="text-red-600" />
          </button>
        ) : <Stat label="Overdue" value={0} />}
        <Stat label="Completed" value={doneCount} tone="text-emerald-600" />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-3">
          <p className="mb-2 text-sm font-bold text-slate-800">Tasks by project</p>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip />
              <Bar dataKey="Done" stackId="a" fill="#16A34A" /><Bar dataKey="Open" stackId="a" fill="#F97316" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2">
          <p className="mb-3 text-sm font-bold text-slate-800">Team load</p>
          <div className="space-y-2.5">
            {people.map(({ m, open: o, overdue: od }) => (
              <div key={m.id}>
                <div className="flex justify-between text-xs"><span className="font-medium text-slate-700">{m.name}</span><span className="text-slate-500">{o} open{od ? <b className="ml-1 text-red-600">· {od} overdue</b> : ''}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-red-600 to-orange-500" style={{ width: `${Math.min(100, o * 6)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-2.5">Project</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Progress</th><th className="px-4 py-2.5 text-right">Tasks</th><th className="px-4 py-2.5 text-right">Overdue</th><th className="px-4 py-2.5">Due</th></tr>
          </thead>
          <tbody>
            {rows.map(({ p, total, done, pct, overdue: od }) => (
              <tr key={p.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3"><Link href={`/pms/projects/${p.id}`} className="flex items-center gap-2 font-semibold text-slate-900"><span className="h-2.5 w-2.5 rounded-[4px]" style={{ background: p.color }} />{p.name}</Link></td>
                <td className="px-4 py-3"><Pill label={STATUS_META[p.status].label} color={STATUS_META[p.status].color} bg={STATUS_META[p.status].bg} /></td>
                <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: p.color }} /></div><span className="text-xs text-slate-500">{pct}%</span></div></td>
                <td className="px-4 py-3 text-right text-slate-600">{done}/{total}</td>
                <td className={`px-4 py-3 text-right font-semibold ${od ? 'text-red-600' : 'text-slate-400'}`}>{od}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{p.due_date ?? '–'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No projects yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {showOverdue && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setShowOverdue(false)} />
          <div role="dialog" aria-modal="true" aria-label="Overdue tasks" className="relative flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">Overdue tasks <span className="text-red-600">{overdue.length}</span></h2>
              <button onClick={() => setShowOverdue(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="overflow-y-auto">
              {[...overdue].sort((a, b) => a.due_date!.localeCompare(b.due_date!)).map(t => {
                const p = projects.find(x => x.id === t.project_id)
                const who = member(t.assignee_id)
                const days = differenceInCalendarDays(new Date(), parseISO(t.due_date!))
                return (
                  <button key={t.id} onClick={() => openTask(t.id)} className="flex w-full items-center gap-3 border-b border-slate-100 px-5 py-3 text-left hover:bg-slate-50">
                    <Avatar m={who} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{t.title}</span>
                      <span className="block truncate text-xs text-slate-500">{who?.name ?? 'Unassigned'}{p ? ` · ${p.name}` : ''}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs">
                      <span className="block font-semibold text-red-600">{days} {days === 1 ? 'day' : 'days'} late</span>
                      <span className="block text-slate-500">Due {format(parseISO(t.due_date!), 'd MMM')}</span>
                    </span>
                  </button>
                )
              })}
              {overdue.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing overdue.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
