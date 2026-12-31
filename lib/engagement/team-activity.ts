// ABM Engagement: turns the activity log into daily, weekly and monthly numbers per person. Days are India time.
import { TOUCH_KINDS, labelOf, todayIST } from './core'

export type Period = 'day' | 'week' | 'month'
export interface LogRow {
  id: number; at: string; user_id: string; user_name: string; kind: string; item_type: string | null; item_id: string | null
  label: string | null; context: string | null; changes: Record<string, [string | null, string | null]> | null
}
export interface TouchRow { id: string; kind: string; draft_id: string | null; created_by: string | null; created_at: string; contact: { id: string; name: string } | null }

const shift = (day: string, n: number) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
/** First and last day of the period that holds `day`. Weeks run Monday to Sunday. */
export function rangeOf(period: Period, day: string): { from: string; to: string } {
  if (period === 'day') return { from: day, to: day }
  if (period === 'week') { const from = shift(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7)); return { from, to: shift(from, 6) } }
  const [y, m] = day.split('-').map(Number)
  return { from: `${day.slice(0, 7)}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
}
export const step = (period: Period, day: string, dir: 1 | -1) => { const r = rangeOf(period, day); return dir === 1 ? shift(r.to, 1) : shift(r.from, -1) }
export const daysIn = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = shift(d, 1)) out.push(d); return out }
/** Everything recorded before this moment (31 Dec 2026, 12:00 pm India time) was setup and testing, so it is not counted. */
const COUNT_FROM = '2026-12-31T12:00:00+05:30'
/** Start of `day` in India (never before COUNT_FROM), and start of the day after `to`, for database filters. */
export const bounds = (from: string, to: string) => ({ gte: Date.parse(`${from}T00:00:00+05:30`) < Date.parse(COUNT_FROM) ? COUNT_FROM : `${from}T00:00:00+05:30`, lt: `${shift(to, 1)}T00:00:00+05:30` })

const STEP_FIELDS: Record<string, string> = {
  website_done_at: 'Review the website', capacity_done_at: 'Check capacity signals', people_done_at: 'Identify relevant people',
  relationship_done_at: 'Check our relationship', activity_done_at: 'Review public activity',
}
export const METRICS = [
  { key: 'firms', label: 'Firms worked on' }, { key: 'contacts', label: 'Contacts worked on' }, { key: 'steps', label: 'Steps ticked' },
  { key: 'sources', label: 'Sources added' }, { key: 'drafts', label: 'Drafts written' }, { key: 'reviewed', label: 'Drafts reviewed' },
  { key: 'posted', label: 'Posted or sent' }, { key: 'responses', label: 'Replies and meetings' }, { key: 'ideas', label: 'Ideas added' },
] as const
export type Metric = typeof METRICS[number]['key']
export interface PersonStats { id: string; name: string; counts: Record<Metric, number>; perDay: Record<string, number>; activeDays: number; lastAt: string | null }

const RESPONSES = ['accepted', 'declined', 'reply', 'meeting']

/** Saving the same item many times counts once; a step that was ticked and then unticked does not count. */
export function summarise(people: { id: string; name: string }[], log: LogRow[], touches: TouchRow[]): PersonStats[] {
  const names = new Map(people.map(p => [p.id, p.name]))
  for (const r of log) if (!names.has(r.user_id)) names.set(r.user_id, r.user_name || 'Former user')
  const rows = log.filter(r => r.kind !== 'visit').sort((a, b) => a.id - b.id)
  return [...names].map(([id, name]) => {
    const mine = rows.filter(r => r.user_id === id)
    const ids = (type: string, kind?: string) => new Set(mine.filter(r => r.item_type === type && r.kind !== 'delete' && (!kind || r.kind === kind)).map(r => r.item_id)).size
    const steps = new Map<string, boolean>(), reviewed = new Set<string>(), posted = new Set<string>(), perDay = new Map<string, Set<string>>()
    for (const r of mine) {
      const day = todayIST(new Date(r.at))
      if (!perDay.has(day)) perDay.set(day, new Set())
      if (r.item_type !== 'contact history') perDay.get(day)!.add(`${r.item_type}:${r.item_id}`)
      for (const f of Object.keys(STEP_FIELDS)) if (r.changes?.[f]) steps.set(`${r.item_id}:${f}`, r.changes[f][1] !== null)
      const to = r.item_type === 'draft' ? r.changes?.status?.[1] : null
      if (to === 'approved' || to === 'changes') reviewed.add(r.item_id ?? '')
      if (to === 'posted') posted.add(r.item_id ?? '')
    }
    return {
      id, name, activeDays: perDay.size, lastAt: mine.length ? mine[mine.length - 1].at : null, perDay: Object.fromEntries([...perDay].map(([d, s]) => [d, Math.max(s.size, 1)])),
      counts: {
        firms: ids('firm'), contacts: ids('contact'), steps: [...steps.values()].filter(Boolean).length, sources: ids('research finding', 'create'),
        drafts: ids('draft', 'create'), reviewed: reviewed.size, posted: posted.size, ideas: ids('content idea', 'create'),
        responses: touches.filter(t => t.created_by === id && !t.draft_id && RESPONSES.includes(t.kind)).length,
      },
    }
  }).sort((a, b) => a.name.localeCompare(b.name))
}

const ITEM: Record<string, string> = { firm: 'firm', contact: 'contact', 'research finding': 'source', 'content idea': 'content idea', draft: 'draft', 'team settings': 'team settings' }
const DRAFT_TO: Record<string, string> = { in_review: 'Sent a draft for approval', approved: 'Approved a draft', changes: 'Asked for changes on a draft', posted: 'Marked a draft as posted', draft: 'Moved a draft back to editing' }

/** One plain sentence for the list. `touch` is the matching contact history row, if any. */
export function describe(r: LogRow, touch?: TouchRow): string {
  if (r.item_type === 'contact history') return touch ? (touch.draft_id ? '' : touch.kind === 'note' ? 'Added a note' : `Recorded: ${labelOf(TOUCH_KINDS, touch.kind)}`) : 'Added to the contact history'
  const item = ITEM[r.item_type ?? ''] ?? r.item_type ?? 'item', c = r.changes ?? {}
  if (r.kind === 'create') return r.item_type === 'draft' ? 'Wrote a draft' : `Added a ${item}`
  if (r.kind === 'delete') return `Deleted a ${item}`
  const f = Object.keys(STEP_FIELDS).find(k => c[k])
  if (f) return `${c[f][1] !== null ? 'Ticked' : 'Unticked'} “${STEP_FIELDS[f]}”`
  if (r.item_type === 'draft' && c.status?.[1]) return DRAFT_TO[c.status[1]] ?? 'Updated a draft'
  if (r.item_type === 'contact') {
    if (c.next_action || c.next_action_date) return c.next_action?.[1] === null || c.next_action_date?.[1] === null ? 'Completed the next step' : 'Set the next step'
    if (c.connection_status) return 'Updated the LinkedIn connection'
    if (c.why_relevant || c.route || c.proposed_action || c.route_reason) return 'Worked on the recommended opening'
    if (c.status) return 'Changed the contact status'
  }
  return r.item_type === 'team settings' ? 'Changed the team settings' : `Updated the ${item} details`
}
