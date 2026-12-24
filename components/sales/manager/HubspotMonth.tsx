import Link from 'next/link'
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react'
import { REPS, startOfDayET, addDays, dayIn, isWeekend } from '@/lib/activity-report'
import { hubspot, type Page, type Props } from '@/lib/meetings-report'

// Month-at-a-glance table straight from HubSpot, laid out like the Sales Activity Tracker workbook:
// one block per rep, metrics down the side, days across, totals at the end. Days follow the US Eastern day
// (the same rule as the tracker: one Eastern day holds both reps' full shifts).

const CONNECTED = 'f240bbac-87c9-4f6e-bf70-924b57d47db7'
const NOT_SALES = ['team huddle', 'chapter meeting', 'daily sales huddle', 'reevo', 'connect with maanoj', 'smart outsourcing talk']
const BULK_FROM = 4
const ET = 'America/New_York'

type Row = { label: string; values: number[]; hint?: string; strong?: boolean }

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

const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) }

export function daysOfMonth(ym: string) {
  const days: string[] = []
  for (let d = `${ym}-01`; d.startsWith(ym); d = addDays(d, 1)) days.push(d)
  return days
}

export function MonthNav({ ym, thisMonth }: { ym: string; thisMonth: string }) {
  return (
    <div className="flex items-center gap-2 mt-2">
      <Link href={`/sales/manager?month=${shiftMonth(ym, -1)}`} className="p-1.5 rounded-lg border border-[#E5E5EA] bg-white text-[#6E6E73] hover:text-[#DC2626]"><ChevronLeft size={14} /></Link>
      <span className="text-[13px] font-semibold text-[#1D1D1F] min-w-[120px] text-center">{monthName(ym)}</span>
      {ym < thisMonth
        ? <Link href={`/sales/manager?month=${shiftMonth(ym, 1)}`} className="p-1.5 rounded-lg border border-[#E5E5EA] bg-white text-[#6E6E73] hover:text-[#DC2626]"><ChevronRight size={14} /></Link>
        : <span className="p-1.5 rounded-lg border border-[#F0F0F3] text-[#D1D1D6]"><ChevronRight size={14} /></span>}
    </div>
  )
}

export async function HubspotMonth({ ym }: { ym: string }) {
  const token = process.env.HUBSPOT_TOKEN
  if (!token) return <div className="bg-white rounded-2xl border border-[#E5E5EA] p-6 text-sm text-[#6E6E73]">HubSpot is not connected (HUBSPOT_TOKEN is not set).</div>
  const now = new Date()
  const days = daysOfMonth(ym)
  const todayET = dayIn(now, ET)
  let blocks: { name: string; rows: Row[] }[] = []
  try {
    blocks = await Promise.all(REPS.map(async r => ({ name: r.firstName, rows: await buildRep(token, r.ownerId, days, now) })))
  } catch (e) {
    return <div className="bg-white rounded-2xl border border-amber-200 p-6 text-sm text-amber-800 flex gap-2"><AlertTriangle size={16} className="mt-0.5" /> Could not read HubSpot right now: {(e instanceof Error ? e.message : String(e)).slice(0, 160)}</div>
  }

  // Team block = sum of the reps
  const team: Row[] = blocks[0].rows.map((row, i) => ({ ...row, values: row.values.length ? days.map((_, d) => blocks.reduce((s, b) => s + (b.rows[i].values[d] ?? 0), 0)) : [] }))
  const all = [...blocks, { name: 'Team total', rows: team }]

  const cell = 'px-1.5 py-1.5 text-center text-[12px] tabular-nums'
  return (
    <div className="space-y-6">
      {all.map(b => (
        <div key={b.name} className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden" style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
          <div className="px-4 py-3 border-b border-[#F0F0F3] flex items-center gap-2">
            <div className="w-7 h-7 rounded-full gradient-brand flex items-center justify-center text-white text-[12px] font-bold">{b.name[0]}</div>
            <p className="text-[14px] font-bold text-[#1D1D1F]">{b.name}</p>
            <span className="text-[11px] text-[#AEAEB2] ml-1">from HubSpot, US Eastern days</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[#0b2545] text-white text-[11px]">
                  <th className="sticky left-0 z-10 bg-[#0b2545] text-left px-3 py-2 font-semibold min-w-[150px]">{monthName(ym)}</th>
                  <th className="px-2 py-2 font-semibold min-w-[52px] bg-[#133a66]">Total</th>
                  {days.map(d => (
                    <th key={d} className={`px-1 py-2 font-medium min-w-[34px] ${d === todayET ? 'bg-[#DC2626]' : isWeekend(d) ? 'bg-[#35506f]' : ''}`}>
                      <div>{Number(d.slice(8))}</div>
                      <div className="text-[9px] font-normal opacity-70">{new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' })}</div>
                    </th>
                  ))}
                  <th className="px-2 py-2 font-semibold min-w-[56px] bg-[#133a66]">Total</th>
                </tr>
              </thead>
              <tbody>
                {b.rows.map(r => r.values.length === 0 ? (
                  <tr key={r.label} className="bg-[#F5F5F7]"><td colSpan={days.length + 3} className="sticky left-0 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[#6E6E73]">{r.label}</td></tr>
                ) : (
                  <tr key={r.label} className="border-t border-[#F0F0F3] hover:bg-[#FAFAFB]">
                    <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] whitespace-nowrap" title={r.hint}>{r.label}</td>
                    <td className={`${cell} font-bold bg-[#F5F8FC] text-[#0b2545]`}>{r.values.reduce((a, c) => a + c, 0)}</td>
                    {r.values.map((v, i) => (
                      <td key={i} className={`${cell} ${days[i] > todayET ? 'text-[#D1D1D6]' : v === 0 ? 'text-[#C7C7CC]' : 'text-[#1D1D1F] font-medium'} ${isWeekend(days[i]) ? 'bg-[#FAFAFB]' : ''} ${days[i] === todayET ? 'bg-red-50' : ''}`}>
                        {days[i] > todayET && r.label !== 'Still to come' ? '' : v || '·'}
                      </td>
                    ))}
                    <td className={`${cell} font-bold bg-[#F5F8FC] text-[#0b2545]`}>{r.values.reduce((a, c) => a + c, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  )
}
