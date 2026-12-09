import { format, isToday, isTomorrow, isPast, parseISO, differenceInCalendarDays } from 'date-fns'

export function initials(name: string): string {
  const p = name.trim().split(/\s+/)
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
}

const AVATAR = ['#DC2626', '#EA580C', '#CA8A04', '#16A34A', '#0D9488', '#0284C7', '#4F46E5', '#7C3AED', '#C026D3', '#DB2777']
export function avatarColor(id: string): string {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return AVATAR[h % AVATAR.length]
}

export function dueLabel(d: string | null): { text: string; tone: 'overdue' | 'today' | 'soon' | 'normal' } | null {
  if (!d) return null
  const date = parseISO(d)
  if (isToday(date)) return { text: 'Today', tone: 'today' }
  if (isTomorrow(date)) return { text: 'Tomorrow', tone: 'soon' }
  if (isPast(date)) return { text: format(date, 'MMM d'), tone: 'overdue' }
  const diff = differenceInCalendarDays(date, new Date())
  return { text: format(date, diff > 180 ? 'MMM d, yyyy' : 'MMM d'), tone: diff <= 3 ? 'soon' : 'normal' }
}

export const TONE_CLASS = {
  overdue: 'text-red-600',
  today: 'text-emerald-600',
  soon: 'text-amber-600',
  normal: 'text-slate-500',
}

export function toIso(d: Date): string { return format(d, 'yyyy-MM-dd') }
