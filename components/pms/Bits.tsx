'use client'

import { Check } from 'lucide-react'
import { avatarColor, initials } from '@/lib/pms/ui'
import type { Member } from '@/lib/pms/types'

export function Avatar({ m, size = 24 }: { m?: Member | null; size?: number }) {
  if (!m) {
    return (
      <span
        className="inline-flex items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-400"
        style={{ width: size, height: size, fontSize: size * 0.42 }}
        title="Unassigned"
      >
        +
      </span>
    )
  }
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-semibold text-white shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4, background: avatarColor(m.id) }}
      title={m.name}
    >
      {initials(m.name)}
    </span>
  )
}

export function CheckCircle({ done, onToggle, size = 18 }: { done: boolean; onToggle: () => void; size?: number }) {
  return (
    <button
      onClick={e => { e.stopPropagation(); onToggle() }}
      className={`inline-flex items-center justify-center rounded-full border transition-all shrink-0 ${
        done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 text-transparent hover:border-emerald-500 hover:text-emerald-500'
      }`}
      style={{ width: size, height: size }}
      aria-label={done ? 'Mark incomplete' : 'Mark complete'}
    >
      <Check size={size - 6} strokeWidth={3} />
    </button>
  )
}

export function Pill({ label, color, bg }: { label: string; color: string; bg: string }) {
  return (
    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color, background: bg }}>
      {label}
    </span>
  )
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-3 h-12 w-12 rounded-2xl bg-gradient-to-br from-red-50 to-orange-50 ring-1 ring-red-100" />
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}
