'use client'

import { useMemo, useState } from 'react'
import { addDays, differenceInCalendarDays, eachDayOfInterval, format, isWeekend, parseISO, startOfWeek } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Project, Task } from '@/lib/pms/types'
import { usePms } from '../PmsContext'
import { Avatar } from '../Bits'

const DAY = 30
const SPAN = 56

export function TimelineView({ tasks, color, projects }: { tasks: Task[]; color?: string; projects?: Project[] }) {
  const { openTask, member } = usePms()
  const [offset, setOffset] = useState(0)
  const start = useMemo(() => addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), offset * 7 - 7), [offset])
  const days = eachDayOfInterval({ start, end: addDays(start, SPAN - 1) })
  const scheduled = tasks.filter(t => !t.parent_id && (t.due_date || t.start_date))
  const unscheduled = tasks.filter(t => !t.parent_id && !t.due_date && !t.start_date).length
  const todayX = differenceInCalendarDays(new Date(), start) * DAY
  const colorOf = (t: Task) => color ?? projects?.find(p => p.id === t.project_id)?.color ?? '#94A3B8'

  // group the day header by month
  const months: { label: string; span: number }[] = []
  for (const d of days) {
    const label = format(d, 'MMMM yyyy')
    if (months.length && months[months.length - 1].label === label) months[months.length - 1].span++
    else months.push({ label, span: 1 })
  }

  return (
    <div className="px-4 pb-24 md:px-8">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={() => setOffset(offset - 4)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"><ChevronLeft size={16} /></button>
        <button onClick={() => setOffset(offset + 4)} className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"><ChevronRight size={16} /></button>
        <button onClick={() => setOffset(0)} className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">Today</button>
        {unscheduled > 0 && <span className="ml-2 text-xs text-slate-500">{unscheduled} task{unscheduled > 1 ? 's' : ''} without dates are not shown</span>}
      </div>

      <div className="flex overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="w-52 shrink-0 border-r border-slate-200">
          <div className="h-[58px] border-b border-slate-200 bg-slate-50" />
          {scheduled.map(t => (
            <button key={t.id} onClick={() => openTask(t.id)} className="flex h-10 w-full items-center gap-2 border-b border-slate-100 px-3 text-left hover:bg-slate-50">
              <Avatar m={member(t.assignee_id)} size={20} />
              <span className={`truncate text-xs font-medium ${t.completed ? 'text-slate-500 line-through' : 'text-slate-700'}`}>{t.title}</span>
            </button>
          ))}
          {scheduled.length === 0 && <p className="p-4 text-xs text-slate-500">Give tasks a start or due date to see them here.</p>}
        </div>

        <div className="min-w-0 flex-1 overflow-x-auto">
          <div style={{ width: SPAN * DAY }} className="relative">
            <div className="flex h-7 border-b border-slate-200 bg-slate-50">
              {months.map(m => <div key={m.label} style={{ width: m.span * DAY }} className="truncate border-r border-slate-200 px-2 pt-1.5 text-[11px] font-bold text-slate-500">{m.label}</div>)}
            </div>
            <div className="flex h-[30px] border-b border-slate-200 bg-slate-50">
              {days.map(d => (
                <div key={d.toISOString()} style={{ width: DAY }} className={`flex flex-col items-center justify-center text-[10px] leading-none ${isWeekend(d) ? 'text-slate-400' : 'text-slate-500'}`}>
                  <span>{format(d, 'd')}</span><span className="mt-0.5 text-[8px] uppercase">{format(d, 'EEEEE')}</span>
                </div>
              ))}
            </div>
            <div className="relative">
              {days.map((d, i) => isWeekend(d) && <div key={i} className="absolute top-0 bottom-0 bg-slate-50/80" style={{ left: i * DAY, width: DAY }} />)}
              {todayX >= 0 && todayX <= SPAN * DAY && <div className="absolute bottom-0 top-0 z-10 w-px bg-red-500" style={{ left: todayX + DAY / 2 }} />}
              {scheduled.map(t => {
                const s = parseISO((t.start_date ?? t.due_date)!)
                const e = parseISO((t.due_date ?? t.start_date)!)
                const left = differenceInCalendarDays(s, start) * DAY
                const width = Math.max(1, differenceInCalendarDays(e, s) + 1) * DAY
                return (
                  <div key={t.id} className="relative h-10 border-b border-slate-100">
                    <button
                      onClick={() => openTask(t.id)}
                      className="absolute top-2 flex h-6 items-center rounded-md px-2 text-[11px] font-semibold text-white shadow-sm"
                      style={{ left, width: width - 2, background: colorOf(t), opacity: t.completed ? 0.45 : 1 }}
                      title={`${t.title} · ${format(s, 'MMM d')} to ${format(e, 'MMM d')}`}
                    >
                      <span className="truncate">{width > 90 ? t.title : ''}</span>
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
