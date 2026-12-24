// HubSpot reads for the Sales dashboard and Meetings pages. Results are CACHED and only refreshed by the 9:00 AM IST
// job (/api/reports/sales-refresh), so page visits never hit HubSpot.

import { unstable_cache } from 'next/cache'
import { REPS, startOfDayET, addDays, dayIn } from '@/lib/activity-report'
import { hubspot, fetchReportData, meetingRows, type Page, type Props } from '@/lib/meetings-report'

export const SALES_TAG = 'hubspot-sales'
const ET_ZONE = 'America/New_York'

export type Row = { label: string; values: number[]; hint?: string; strong?: boolean }
export type MonthData = { computedAt: string; days: string[]; blocks: { name: string; rows: Row[] }[] }

const CONNECTED = 'f240bbac-87c9-4f6e-bf70-924b57d47db7'
const NOT_SALES = ['team huddle', 'chapter meeting', 'daily sales huddle', 'reevo', 'connect with maanoj', 'smart outsourcing talk']
const BULK_FROM = 4
const ET = ET_ZONE


async function rangeSearch(token: string, type: 'calls' | 'emails' | 'meetings', filters: object[][], properties: string[]) {
  const out: { id: string; p: Props }[] = []
  let after: string | undefined
  do {
    const page: Page = await hubspot<Page>(token, `/crm/v3/objects/${type}/search`, {
      filterGroups: filters.map(f => ({ filters: f })),
      sorts: [{ propertyName: 'hs_timestamp', direction: 'ASCENDING' }],
      properties, limit: 200, ...(after ? { after } : {}),
    })
    out.push(...page.results.map(r => ({ id: r.id, p: r.properties })))
    after = page.paging?.next?.after
  } while (after)
  return out
}

async function buildRep(token: string, ownerId: string, days: string[], now: Date): Promise<Row[]> {
  const from = String(startOfDayET(days[0]).getTime()), to = String(startOfDayET(addDays(days[days.length - 1], 1)).getTime())
  const range = [{ propertyName: 'hs_timestamp', operator: 'GTE', value: from }, { propertyName: 'hs_timestamp', operator: 'LT', value: to }]
  const owner = { propertyName: 'hubspot_owner_id', operator: 'EQ', value: ownerId }
  const [calls, emails, mOwn, mAtt] = await Promise.all([
    rangeSearch(token, 'calls', [[...range, owner]], ['hs_timestamp', 'hs_call_direction', 'hs_call_disposition']),
    rangeSearch(token, 'emails', [[...range, owner]], ['hs_timestamp', 'hs_email_direction', 'hs_email_subject']),
    rangeSearch(token, 'meetings', [[...range, owner]], ['hs_timestamp', 'hs_meeting_title', 'hs_meeting_outcome', 'hs_meeting_start_time']),
    rangeSearch(token, 'meetings', [[...range, { propertyName: 'hs_attendee_owner_ids', operator: 'CONTAINS_TOKEN', value: ownerId }]], ['hs_timestamp', 'hs_meeting_title', 'hs_meeting_outcome', 'hs_meeting_start_time']),
  ])
  const idx = new Map(days.map((d, i) => [d, i]))
  const zero = () => days.map(() => 0)
  const bump = (arr: number[], iso: string | null | undefined) => {
    const i = idx.get(dayIn(new Date(iso ?? ''), ET))
    if (i !== undefined) arr[i]++
  }

  const callsTotal = zero(), connected = zero(), noAnswer = zero(), inbound = zero()
  for (const { p } of calls) {
    const dir = (p.hs_call_direction ?? '').toUpperCase()
    if (dir === 'INBOUND') { bump(inbound, p.hs_timestamp); continue }
    bump(callsTotal, p.hs_timestamp)
    if (p.hs_call_disposition === CONNECTED) bump(connected, p.hs_timestamp); else bump(noAnswer, p.hs_timestamp)
  }

  // bulk = the same subject sent BULK_FROM or more times on one Eastern day
  const perDaySubject = new Map<string, number>()
  const sent = emails.filter(e => (e.p.hs_email_direction ?? '').toUpperCase() === 'EMAIL')
  for (const { p } of sent) {
    const k = `${dayIn(new Date(p.hs_timestamp ?? ''), ET)}|${(p.hs_email_subject ?? '').trim().toLowerCase()}`
    perDaySubject.set(k, (perDaySubject.get(k) ?? 0) + 1)
  }
  const emailsSent = zero(), bulk = zero(), received = zero()
  for (const { p } of sent) {
    const k = `${dayIn(new Date(p.hs_timestamp ?? ''), ET)}|${(p.hs_email_subject ?? '').trim().toLowerCase()}`
    bump((perDaySubject.get(k) ?? 0) >= BULK_FROM ? bulk : emailsSent, p.hs_timestamp)
  }
  for (const { p } of emails) if ((p.hs_email_direction ?? '').toUpperCase() === 'INCOMING_EMAIL') bump(received, p.hs_timestamp)

  const seen = new Set<string>()
  const held = zero(), notLogged = zero(), upcoming = zero()
  for (const { id, p } of [...mOwn, ...mAtt]) {
    if (seen.has(id)) continue
    seen.add(id)
    if (NOT_SALES.some(t => (p.hs_meeting_title ?? '').toLowerCase().includes(t))) continue
    const startMs = new Date(p.hs_meeting_start_time ?? p.hs_timestamp ?? '').getTime()
    const when = p.hs_meeting_start_time ?? p.hs_timestamp
    if (startMs >= now.getTime()) { bump(upcoming, when); continue }
    if (p.hs_meeting_outcome === 'COMPLETED') bump(held, when)
    else if (!['NO_SHOW', 'CANCELED', 'RESCHEDULED'].includes(p.hs_meeting_outcome ?? '')) bump(notLogged, when)
  }

  return [
    { label: 'Calling', values: [], strong: true },
    { label: 'Total calls', values: callsTotal, hint: 'Outbound' },
    { label: 'Connected', values: connected },
    { label: 'No answer', values: noAnswer },
    { label: 'Inbound calls', values: inbound },
    { label: 'Email', values: [], strong: true },
    { label: 'Emails sent', values: emailsSent, hint: 'One-to-one' },
    { label: 'Bulk emails', values: bulk, hint: `Same subject ${BULK_FROM}+ times a day` },
    { label: 'Emails received', values: received },
    { label: 'Meetings', values: [], strong: true },
    { label: 'Meetings held', values: held },
    { label: 'Outcome not logged', values: notLogged },
    { label: 'Still to come', values: upcoming },
  ]
}


export function daysOfMonth(ym: string) {
  const days: string[] = []
  for (let d = `${ym}-01`; d.startsWith(ym); d = addDays(d, 1)) days.push(d)
  return days
}

export async function computeMonth(ym: string): Promise<MonthData> {
  const token = process.env.HUBSPOT_TOKEN
  if (!token) throw new Error('HUBSPOT_TOKEN is not set')
  const now = new Date()
  const days = daysOfMonth(ym)
  const blocks = await Promise.all(REPS.map(async r => ({ name: r.firstName, rows: await buildRep(token, r.ownerId, days, now) })))
  const team: Row[] = blocks[0].rows.map((row, i) => ({ ...row, values: row.values.length ? days.map((_, d) => blocks.reduce((s, b) => s + (b.rows[i].values[d] ?? 0), 0)) : [] }))
  return { computedAt: now.toISOString(), days, blocks: [...blocks, { name: 'Team total', rows: team }] }
}

// ---- meetings page data ----
export type MeetingLine = {
  id: string; title: string; startIso: string; status: string; ownerId: string
  person: { name: string; company: string; email: string } | null; morePeople: number
}
export type MeetingsMonth = { computedAt: string; owners: Record<string, string>; rows: MeetingLine[] }

const monthStartIST = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1) - 330 * 60_000)
const nextMonth = (ym: string) => { const d = new Date(`${ym}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7) }

export async function computeMeetings(ym: string): Promise<MeetingsMonth> {
  const token = process.env.HUBSPOT_TOKEN
  if (!token) throw new Error('HUBSPOT_TOKEN is not set')
  const now = new Date()
  const from = monthStartIST(ym), to = monthStartIST(nextMonth(ym))
  const data = await fetchReportData(token, now, from)
  const rows = meetingRows(data, now).filter(r => r.start >= from && r.start < to).map(r => ({
    id: r.id, title: r.title, startIso: r.start.toISOString(), status: r.status, ownerId: r.ownerId,
    person: r.people[0] ? { name: r.people[0].name, company: r.people[0].company, email: r.people[0].email } : null,
    morePeople: Math.max(0, r.people.length - 1),
  }))
  return { computedAt: now.toISOString(), owners: data.owners, rows }
}

// Cached readers: never refresh by themselves (revalidate: false); the daily job clears the tag and warms them.
export const getMonth = (ym: string) => unstable_cache(() => computeMonth(ym), ['sales-month', ym], { revalidate: false, tags: [SALES_TAG] })()
export const getMeetings = (ym: string) => unstable_cache(() => computeMeetings(ym), ['sales-meetings', ym], { revalidate: false, tags: [SALES_TAG] })()
