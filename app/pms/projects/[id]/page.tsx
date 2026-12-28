'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Archive, ArchiveRestore, BarChart3, CalendarDays, GanttChartSquare, KanbanSquare, List } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fetchProjectData } from '@/lib/pms/data'
import { STATUS_META } from '@/lib/pms/types'
import type { Section, Task } from '@/lib/pms/types'
import { usePms } from '@/components/pms/PmsContext'
import { Pill } from '@/components/pms/Bits'
import { DeleteProject } from '@/components/pms/DeleteProject'
import { ListView } from '@/components/pms/views/ListView'
import { BoardView } from '@/components/pms/views/BoardView'
import { CalendarView } from '@/components/pms/views/CalendarView'
import { TimelineView } from '@/components/pms/views/TimelineView'
import { SocialView } from '@/components/pms/views/SocialView'
import { OverviewView } from '@/components/pms/views/OverviewView'

const TABS = [
  { id: 'list', label: 'List', icon: List },
  { id: 'board', label: 'Board', icon: KanbanSquare },
  { id: 'timeline', label: 'Timeline', icon: GanttChartSquare },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'overview', label: 'Overview', icon: BarChart3 },
] as const
type Tab = typeof TABS[number]['id']

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { projects, refreshProjects, version } = usePms()
  const db = useMemo(() => createClient(), [])
  const project = projects.find(p => p.id === id)
  const [tab, setTab] = useState<Tab>('list')
  const [sections, setSections] = useState<Section[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [loaded, setLoaded] = useState(false)

  const reload = useCallback(async () => {
    const d = await fetchProjectData(db, id)
    setSections(d.sections)
    setTasks(d.tasks)
    setLoaded(true)
  }, [db, id])

  useEffect(() => { reload() }, [reload, version])

  if (projects.length && !project) return <p className="p-8 text-sm text-slate-500">Project not found.</p>
  if (!project) return <p className="p-8 text-sm text-slate-500">Loading…</p>

  const common = { project, sections, tasks, reload }
  const st = STATUS_META[project.status]

  return (
    <div>
      <div className="px-4 pt-5 md:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <span className="h-7 w-7 rounded-lg shadow-sm" style={{ background: project.color }} />
          <input
            key={project.id}
            defaultValue={project.name}
            onBlur={async e => { const v = e.target.value.trim(); if (v && v !== project.name) { await db.from('pms_projects').update({ name: v }).eq('id', id); refreshProjects() } }}
            className="min-w-0 flex-1 rounded-lg bg-transparent px-1 font-[family-name:var(--font-nunito)] text-xl font-semibold tracking-tight text-slate-900 outline-none focus:bg-slate-100"
          />
          <Pill label={st.label} color={st.color} bg={st.bg} />
          {project.is_archived ? (
            <button
              onClick={async () => { await db.from('pms_projects').update({ is_archived: false }).eq('id', id); await refreshProjects() }}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100" title="Move back to the active list"
            ><ArchiveRestore size={14} />Archived · Restore</button>
          ) : (
            <button
              onClick={async () => { if (confirm('Archive this project? It moves to Archived in the left menu. You can restore it any time.')) { await db.from('pms_projects').update({ is_archived: true }).eq('id', id); await refreshProjects(); router.push('/pms') } }}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700" title="Archive project"
            ><Archive size={16} /></button>
          )}
          <DeleteProject project={project} />
        </div>

        {project.kind === 'social' ? <div className="mt-3 border-b border-slate-300" /> : (
        <div className="mt-4 flex gap-1 overflow-x-auto border-b border-slate-300">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-1.5 border-b-[3px] px-4 py-3 text-[15px] font-semibold transition-colors ${tab === t.id ? 'border-red-600 text-red-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
            >
              <t.icon size={15} />{t.label}
            </button>
          ))}
        </div>)}
      </div>

      <div className="pt-4">
        {project.kind === 'social' ? <SocialView project={project} /> : !loaded ? <p className="px-8 text-sm text-slate-500">Loading…</p> : (
          <>
            {tab === 'list' && <div className="mx-4 rounded-xl border border-slate-200 bg-white pb-4 pt-1 shadow-sm md:mx-8"><ListView {...common} /></div>}
            {tab === 'board' && <BoardView {...common} />}
            {tab === 'timeline' && <TimelineView tasks={tasks} color={project.color} />}
            {tab === 'calendar' && <CalendarView tasks={tasks} color={project.color} />}
            {tab === 'overview' && <OverviewView {...common} />}
          </>
        )}
      </div>
    </div>
  )
}
