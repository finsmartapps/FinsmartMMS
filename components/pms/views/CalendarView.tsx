'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, startOfMonth, startOfWeek, subMonths } from 'date-fns'
import type { Project, Task } from '@/lib/pms/types'
import { toIso } from '@/lib/pms/ui'
import { usePms } from '../PmsContext'
import { Avatar } from '../Bits'

export function CalendarView({ tasks, color, projects }: { project?: Project; tasks: Task[]; color?: string; projects?: Project[] }) {
  const { openTask, member } = usePms()
  const [month, setMonth] = useState(new Date())
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) })
  const byDay = new Map<string, Task[]>()
  for (const t of tasks) {
    if (!t.due_date || t.parent_id) continue
    byDay.set(t.due_date, [...(byDay.get(t.due_date) ?? []), t])
  }
  const colorOf = (t: Task) => color ?? projects?.find(p => p.id === t.project_id)?.color ?? '#94A3B8'

  return (
    <div className="px-4 pb-24 md:px-8">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={() => setMonth(subMonths(month, 1))} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"><ChevronLeft size={16} /></button>
        <button onClick={() => setMonth(addMonths(month, 1))} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"><ChevronRight size={16} /></button>
        <h2 className="ml-1 text-lg font-bold text-slate-900">{format(month, 'MMMM yyyy')}</h2>
        <button onClick={() => setMonth(new Date())} className="ml-2 rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">Today</button>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-[11px] font-bold uppercase tracking-wide text-slate-400">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map(d => {
            const items = byDay.get(toIso(d)) ?? []
            return (
              <div key={d.toISOString()} className={`min-h-[104px] border-b border-r border-slate-100 p-1.5 ${isSameMonth(d, month) ? '' : 'bg-slate-50/60'}`}>
                <span className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${isToday(d) ? 'bg-red-600 text-white' : isSameMonth(d, month) ? 'text-slate-700' : 'text-slate-300'}`}>
                  {format(d, 'd')}
                </span>
                <div className="space-y-1">
                  {items.slice(0, 3).map(t => (
                    <button key={t.id} onClick={() => openTask(t.id)} className="flex w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[11px] font-medium text-white" style={{ background: colorOf(t), opacity: t.completed ? 0.45 : 1 }}>
                      <span className={`truncate ${t.completed ? 'line-through' : ''}`}>{t.title}</span>
                      {t.assignee_id && <span className="ml-auto shrink-0"><Avatar m={member(t.assignee_id)} size={14} /></span>}
                    </button>
                  ))}
                  {items.length > 3 && <p className="px-1 text-[10px] font-semibold text-slate-400">+{items.length - 3} more</p>}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
