'use client'

import { useEffect, useMemo, useState } from 'react'
import { addWeeks, endOfWeek, format, isWithinInterval, parseISO, startOfWeek } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fetchAllTasks } from '@/lib/pms/data'
import type { Task } from '@/lib/pms/types'
import { usePms } from '@/components/pms/PmsContext'
import { Avatar } from '@/components/pms/Bits'

const WEEKS = 6
const CAPACITY = 8 // tasks due per week before a person is shown as overloaded

export default function WorkloadPage() {
  const { team, version, openTask } = usePms()
  const db = useMemo(() => createClient(), [])
  const [tasks, setTasks] = useState<Task[]>([])
  const [shift, setShift] = useState(0)
  const [pick, setPick] = useState<{ who: string; week: number } | null>(null)
  useEffect(() => { fetchAllTasks(db).then(setTasks) }, [db, version])

  const first = addWeeks(startOfWeek(new Date(), { weekStartsOn: 1 }), shift)
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const s = addWeeks(first, i)
    return { s, e: endOfWeek(s, { weekStartsOn: 1 }) }
  })
  const open = tasks.filter(t => !t.completed && t.due_date)
  const cell = (who: string | null, w: number) =>
    open.filter(t => t.assignee_id === who && isWithinInterval(parseISO(t.due_date!), { start: weeks[w].s, end: weeks[w].e }))
  const shade = (n: number) => n === 0 ? '#F8FAFC' : n <= CAPACITY * 0.4 ? '#FEE2E2' : n <= CAPACITY * 0.8 ? '#FCA5A5' : n <= CAPACITY ? '#F87171' : '#B91C1C'
  const rows = [...team.map(m => ({ id: m.id as string | null, m })), { id: null as string | null, m: null }]
  const unassigned = open.filter(t => !t.assignee_id).length

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Workload</h1>
          <p className="mt-1 text-sm text-slate-500">Open tasks due per person, per week. Darker means busier ({CAPACITY}+ per week is overloaded).</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setShift(shift - WEEKS)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"><ChevronLeft size={16} /></button>
          <button onClick={() => setShift(0)} className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">This week</button>
          <button onClick={() => setShift(shift + WEEKS)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"><ChevronRight size={16} /></button>
        </div>
      </div>

      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-400">
            <tr>
              <th className="px-4 py-2.5 text-left">Person</th>
              {weeks.map(w => <th key={w.s.toISOString()} className="px-2 py-2.5 text-center">{format(w.s, 'MMM d')}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, m }) => (
              <tr key={id ?? 'none'} className="border-t border-slate-100">
                <td className="px-4 py-2.5"><div className="flex items-center gap-2.5"><Avatar m={m} size={26} /><span className="font-medium text-slate-800">{m?.name ?? 'Unassigned'}</span></div></td>
                {weeks.map((w, i) => {
                  const n = cell(id, i).length
                  return (
                    <td key={i} className="px-1.5 py-1.5 text-center">
                      <button onClick={() => n && setPick(pick?.who === (id ?? 'none') && pick.week === i ? null : { who: id ?? 'none', week: i })}
                        className="h-9 w-full rounded-lg text-xs font-bold transition-transform hover:scale-[1.03]" style={{ background: shade(n), color: n > CAPACITY * 0.8 ? '#fff' : '#7F1D1D' }}>
                        {n || ''}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unassigned > 0 && <p className="mt-2 text-xs text-slate-400">{unassigned} dated task{unassigned > 1 ? 's are' : ' is'} unassigned.</p>}

      {pick && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <p className="mb-2 text-sm font-bold text-slate-800">Week of {format(weeks[pick.week].s, 'MMM d')}</p>
          {cell(pick.who === 'none' ? null : pick.who, pick.week).map(t => (
            <button key={t.id} onClick={() => openTask(t.id)} className="flex w-full items-center justify-between border-b border-slate-100 py-2 text-left text-sm last:border-0 hover:bg-slate-50">
              <span className="truncate text-slate-800">{t.title}</span><span className="text-xs text-slate-400">{t.due_date}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
