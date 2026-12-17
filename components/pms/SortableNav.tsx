'use client'

import Link from 'next/link'
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import type { Project } from '@/lib/pms/types'

function Row({ p, active }: { p: Project; active: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 20 : undefined }}
      className={`group flex items-center rounded-lg ${isDragging ? 'bg-white/20 shadow-lg' : active ? 'bg-white/15' : 'hover:bg-white/10'}`}
    >
      <button
        {...attributes}
        {...listeners}
        aria-label={`Move ${p.name}`}
        title="Drag to reorder"
        className="flex h-7 w-5 shrink-0 cursor-grab items-center justify-center text-slate-500 opacity-0 transition-opacity hover:text-white focus:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
      >
        <GripVertical size={13} />
      </button>
      <Link
        href={`/pms/projects/${p.id}`}
        className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 pr-3 text-sm transition-colors ${active ? 'font-semibold text-white' : 'text-slate-300 hover:text-white'}`}
      >
        <span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ background: p.color }} />
        <span className="truncate">{p.name}</span>
      </Link>
    </div>
  )
}

export function SortableNav({ items, pathname, onReorder }: { items: Project[]; pathname: string; onReorder: (ids: string[]) => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e
    if (!over || active.id === over.id) return
    const ids = items.map(i => i.id)
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
        {items.map(p => <Row key={p.id} p={p} active={pathname === `/pms/projects/${p.id}`} />)}
      </SortableContext>
    </DndContext>
  )
}
