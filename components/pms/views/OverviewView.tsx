'use client'

import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { isPast, isToday, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import { STATUS_META } from '@/lib/pms/types'
import type { Project, ProjectStatus, Section, Task } from '@/lib/pms/types'
import { usePms } from '../PmsContext'

export function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-extrabold ${tone ?? 'text-slate-900'}`}>{value}</p>
    </div>
  )
}

export function OverviewView({ project, sections, tasks, reload }: { project: Project; sections: Section[]; tasks: Task[]; reload: () => void }) {
  const { team, refreshProjects } = usePms()
  const db = useMemo(() => createClient(), [])
  const tops = tasks.filter(t => !t.parent_id)
  const done = tops.filter(t => t.completed).length
  const overdue = tops.filter(t => !t.completed && t.due_date && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date))).length
  const pct = tops.length ? Math.round((done / tops.length) * 100) : 0

  const bySection = sections.map(s => ({ name: s.name, count: tops.filter(t => t.section_id === s.id).length }))
  const byPerson = [...team.map(m => ({ name: m.name.split(' ')[0], open: tops.filter(t => t.assignee_id === m.id && !t.completed).length })), { name: 'Unassigned', open: tops.filter(t => !t.assignee_id && !t.completed).length }].filter(x => x.open > 0)
  const pie = [{ name: 'Done', value: done, color: '#16A34A' }, { name: 'Open', value: tops.length - done, color: '#E2E8F0' }]

  const save = async (patch: Partial<Project>) => { await db.from('pms_projects').update(patch).eq('id', project.id); await refreshProjects(); reload() }

  return (
    <div className="space-y-5 px-4 pb-24 md:px-8">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Tasks" value={tops.length} />
        <Stat label="Completed" value={`${done} · ${pct}%`} tone="text-emerald-600" />
        <Stat label="Overdue" value={overdue} tone={overdue ? 'text-red-600' : undefined} />
        <Stat label="Unassigned" value={tops.filter(t => !t.assignee_id && !t.completed).length} tone="text-amber-600" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center gap-4">
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Status</p>
            <select value={project.status} onChange={e => save({ status: e.target.value as ProjectStatus })}
              className="rounded-lg border px-2.5 py-1.5 text-sm font-semibold" style={{ color: STATUS_META[project.status].color, background: STATUS_META[project.status].bg, borderColor: 'transparent' }}>
              {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Owner</p>
            <select value={project.owner_id ?? ''} onChange={e => save({ owner_id: e.target.value || null })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm">
              <option value="">No owner</option>
              {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Start</p>
            <input type="date" value={project.start_date ?? ''} onChange={e => save({ start_date: e.target.value || null })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
          </div>
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Due</p>
            <input type="date" value={project.due_date ?? ''} onChange={e => save({ due_date: e.target.value || null })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
          </div>
        </div>
        <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Description</p>
        <textarea defaultValue={project.description ?? ''} onBlur={e => e.target.value !== (project.description ?? '') && save({ description: e.target.value || null })} rows={3}
          placeholder="What is this project for?" className="w-full resize-y rounded-lg border border-slate-200 p-3 text-sm outline-none focus:border-red-300 focus:ring-2 focus:ring-red-100" />
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-xs font-semibold text-slate-500"><span>Progress</span><span>{pct}%</span></div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: project.color }} /></div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Completion">
          <ResponsiveContainer width="100%" height={200}>
            <PieChart><Pie data={pie} dataKey="value" innerRadius={55} outerRadius={80} paddingAngle={2} stroke="none">{pie.map((p, i) => <Cell key={i} fill={p.color} />)}</Pie><Tooltip /></PieChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Tasks by section">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={bySection}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="count" fill={project.color} radius={[6, 6, 0, 0]} /></BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Open tasks by person">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={byPerson} layout="vertical"><CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F1F5F9" /><XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} /><YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={70} /><Tooltip /><Bar dataKey="open" fill="#F97316" radius={[0, 6, 6, 0]} /></BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="mb-2 text-sm font-bold text-slate-800">{title}</p>
      {children}
    </div>
  )
}
