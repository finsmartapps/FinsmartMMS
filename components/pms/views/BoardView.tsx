'use client'

import { useMemo, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { createTask, nextPosition, updateTask } from '@/lib/pms/data'
import { PRIORITY_META } from '@/lib/pms/types'
import type { Project, Section, Task } from '@/lib/pms/types'
import { dueLabel, TONE_CLASS } from '@/lib/pms/ui'
import { usePms } from '../PmsContext'
import { Avatar, CheckCircle, Pill } from '../Bits'

export function BoardView({ project, sections, tasks, reload }: { project: Project; sections: Section[]; tasks: Task[]; reload: () => void }) {
  const { me, bump } = usePms()
  const db = useMemo(() => createClient(), [])
  const [active, setActive] = useState<Task | null>(null)
  const [local, setLocal] = useState<Task[] | null>(null)
  const [newSection, setNewSection] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const all = (local ?? tasks).filter(t => !t.parent_id)

  const cols = [
    ...(all.some(t => !t.section_id) ? [{ id: null as string | null, name: 'No section' }] : []),
    ...sections.map(s => ({ id: s.id as string | null, name: s.name })),
  ]

  const onStart = (e: DragStartEvent) => setActive(all.find(t => t.id === e.active.id) ?? null)

  const onEnd = async (e: DragEndEvent) => {
    setActive(null)
    const task = all.find(t => t.id === e.active.id)
    if (!task || !e.over) return
    const overId = String(e.over.id)
    let sectionId: string | null
    let position: number
    if (overId.startsWith('col:')) {
      const v = overId.slice(4)
      sectionId = v === 'none' ? null : v
      const colTasks = all.filter(t => t.section_id === sectionId && t.id !== task.id)
      position = nextPosition(colTasks)
    } else {
      const target = all.find(t => t.id === overId)
      if (!target || target.id === task.id) return
      sectionId = target.section_id
      const colTasks = all.filter(t => t.section_id === sectionId && t.id !== task.id).sort((a, b) => a.position - b.position)
      const idx = colTasks.findIndex(t => t.id === target.id)
      const prev = colTasks[idx - 1]
      position = prev ? (prev.position + target.position) / 2 : target.position - 1
    }
    setLocal(tasks.map(t => t.id === task.id ? { ...t, section_id: sectionId, position } : t))
    await updateTask(db, task.id, { section_id: sectionId, position })
    setLocal(null); reload(); bump()
  }

  const addSection = async () => {
    const name = newSection.trim()
    if (!name) return
    setNewSection('')
    await db.from('pms_sections').insert({ project_id: project.id, name, position: nextPosition(sections) })
    reload()
  }

  return (
    <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd}>
      <div className="flex gap-4 overflow-x-auto px-4 pb-24 pt-2 md:px-8">
        {cols.map(c => (
          <Column key={c.id ?? 'none'} id={c.id} name={c.name} tasks={all.filter(t => (c.id ? t.section_id === c.id : !t.section_id)).sort((a, b) => a.position - b.position)}
            onAdd={async (title, due_date, assignee_id) => { const created = await createTask(db, { title, project_id: project.id, section_id: c.id, due_date, assignee_id: assignee_id || null, position: nextPosition(all.filter(t => t.section_id === c.id)) }, me.id); if (assignee_id && assignee_id !== me.id) await db.from('pms_notifications').insert({ user_id: assignee_id, actor_id: me.id, task_id: created?.id ?? null, type: 'assigned', message: `${me.name} assigned you "${title}"` }); reload(); bump() }} />
        ))}
        <div className="w-72 shrink-0">
          <input value={newSection} onChange={e => setNewSection(e.target.value)} onKeyDown={e => e.key === 'Enter' && addSection()} placeholder="+ Add section"
            className="w-full rounded-xl border border-dashed border-slate-300 bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-slate-500 focus:border-red-300" />
        </div>
      </div>
      <DragOverlay>{active && <Card task={active} overlay />}</DragOverlay>
    </DndContext>
  )
}

function Column({ id, name, tasks, onAdd }: { id: string | null; name: string; tasks: Task[]; onAdd: (t: string, due: string, assignee: string) => void }) {
  const { me, team } = usePms()
  const { setNodeRef, isOver } = useDroppable({ id: `col:${id ?? 'none'}` })
  const [draft, setDraft] = useState('')
  const [due, setDue] = useState('')
  const [missing, setMissing] = useState(false)
  const [who, setWho] = useState<string | null>(null)
  const submit = (dueOverride?: string) => {
    const d = dueOverride || due
    if (!draft.trim()) return
    if (!d) { setMissing(true); return }
    onAdd(draft.trim(), d, who ?? me.id); setDraft(''); setDue(''); setMissing(false); setWho(null)
  }
  return (
    <div ref={setNodeRef} className={`flex w-72 shrink-0 flex-col rounded-2xl p-2 transition-colors ${isOver ? 'bg-red-100/80' : 'bg-slate-200/80'}`}>
      <div className="flex items-center gap-2 px-2 py-1.5">
        <h3 className="text-sm font-bold text-slate-800">{name}</h3>
        <span className="rounded-full bg-white px-1.5 text-[11px] font-semibold text-slate-500">{tasks.length}</span>
      </div>
      <div className="space-y-2 pt-1">
        {tasks.map(t => <Card key={t.id} task={t} />)}
      </div>
      <div className="mt-2 rounded-xl px-2 py-2">
        <div className="flex items-center gap-2">
          <Plus size={15} className="text-slate-500" />
          <input value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="Add task" className="w-full bg-transparent text-sm outline-none placeholder:text-slate-500" />
        </div>
        {draft.trim() && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-6">
            <select value={who ?? me.id} onChange={e => setWho(e.target.value)} title="Assignee (defaults to you)" className="max-w-[9rem] rounded-lg border border-slate-300 bg-white px-1 py-1 text-xs outline-none">
              <option value="">Unassigned</option>
              {team.map(m => <option key={m.id} value={m.id}>{m.id === me.id ? `${m.name} (me)` : m.name}</option>)}
            </select>
            <input type="date" value={due} onChange={e => { setDue(e.target.value); setMissing(false); if (e.target.value >= '2000-01-01') submit(e.target.value) }} onKeyDown={e => e.key === 'Enter' && submit()}
              title="Due date (required)" className={`rounded-lg border bg-white px-2 py-1 text-xs outline-none ${missing ? 'border-red-500 ring-2 ring-red-100' : 'border-slate-300'}`} />
            <button onClick={() => submit()} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">Add</button>
            {missing && <span className="text-xs font-semibold text-red-600">Pick a due date</span>}
          </div>
        )}
      </div>
    </div>
  )
}

function Card({ task, overlay }: { task: Task; overlay?: boolean }) {
  const { member, openTask, bump } = usePms()
  const db = useMemo(() => createClient(), [])
  const drag = useDraggable({ id: task.id })
  const drop = useDroppable({ id: task.id })
  const due = dueLabel(task.due_date)
  return (
    <div
      ref={node => { drag.setNodeRef(node); drop.setNodeRef(node) }}
      {...drag.listeners}
      {...drag.attributes}
      onClick={() => openTask(task.id)}
      className={`cursor-grab rounded-xl border bg-white p-3 shadow-sm transition-shadow hover:shadow-md ${overlay ? 'rotate-2 shadow-xl' : ''} ${drag.isDragging ? 'opacity-30' : ''} ${drop.isOver ? 'border-red-300' : 'border-slate-200'}`}
    >
      <div className="flex items-start gap-2">
        <CheckCircle done={task.completed} size={16} onToggle={async () => { await updateTask(db, task.id, { completed: !task.completed }); bump() }} />
        <p className={`text-sm leading-snug ${task.completed ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{task.title}</p>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        {task.priority && <Pill {...PRIORITY_META[task.priority]} />}
        {due && <span className={`text-[11px] font-medium ${TONE_CLASS[due.tone]}`}>{due.text}</span>}
        <span className="ml-auto"><Avatar m={member(task.assignee_id)} size={22} /></span>
      </div>
    </div>
  )
}
