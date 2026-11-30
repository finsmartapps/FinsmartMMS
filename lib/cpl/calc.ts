// CPL / CAC engine. Pure functions: spend rows (from the Excel) + MMS leads -> channel, event and monthly economics.
import { SPEND_ROWS, type SpendRow } from './spend-data'
import { leadBucket, hoursToSeats, annualContractValue, type Channel3 } from '@/lib/leads'

export interface CplLead {
  lead_date: string | null
  lead_source: string | null
  lead_status: string | null
  lead_stage: string | null
  successful_meetings: boolean | null
  meeting_outcome?: string | null
  closed_date: string | null
  closed_hours: number | null
  mrr_value: number | null
  one_time_revenue: number | null
  data_source: string | null
  email: string | null
  name: string | null
  company_name?: string | null
  seat_type?: string | null
  assigned_to?: string | null
}

export const MONTH_KEYS = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'] as const
export const CHANNELS: Channel3[] = ['Digital', 'Event', 'SSG']

// MMS "Data Source" (event name on the lead) -> event name used in the expense ledger.
export const DS_TO_EVENT: Record<string, string> = {
  'SNH 2026': 'SNH', 'SNH Raffle 2026': 'SNH', 'SNH': 'SNH',
  'Xerocon Event Lead 2026': 'Xerocon', 'Xerocon': 'Xerocon',
  'AICPA 2026': 'AICPA',
  'Accounting Today May 2026': 'Firm Growth Forum (May)', 'Accounting Today': 'Firm Growth Forum (May)',
  'Accounting Today Sept 2026 - Firm Growth Forum': 'Firm Growth Forum East (Sept)',
  'NJCPA 2026': 'NJCPA', 'Tax Retreat': 'Tax Retreat', 'Reframe': 'Reframe', 'Winning Ways': 'Winning Ways',
  'RFDC 2026': 'RFDC', 'CFO Conference 2026': 'CFO Conference', 'TXCPA 2026': 'TXCPA',
}

const ym = (d: string | null) => (d ?? '').slice(0, 7)
const div = (a: number, b: number) => (b > 0 ? a / b : null)

// SQL = Lead Status "SQL" (a meeting was booked), exactly as in the Funnel by Lead Source table and the Marketing dashboard.
// (Event leads are promoted to SQL by the Leads page rule before they reach this file.)
// A meeting HELD is counted separately via hadMeeting.
const hadMeeting = (l: CplLead) => !!l.successful_meetings || (l.meeting_outcome ?? '').trim().toLowerCase() === 'completed'
const isSqlLead = (l: CplLead) => l.lead_status === 'SQL'
const isCustomer = (l: CplLead) => l.lead_stage === 'Closed Won'

export interface ChannelStats {
  channel: Channel3
  leads: number; sqls: number; meetings: number; customers: number; seats: number; arr: number
  programSpend: number        // direct program spend tagged to the channel + share of shared tools
  mktTeamSpend: number        // marketing-team salaries allocated by lead share
  salesTeamSpend: number      // BDR / tele-caller / sales salaries allocated by meeting share
  total: number
}

export interface Summary {
  months: string[]
  spend: { total: number; program: number; marketing: number; sales: number; byHead: Record<string, number>; online: number; offline: number }
  leads: number; sqls: number; meetings: number; customers: number; seats: number; arr: number; mrr: number
  cpl: number | null; programCpl: number | null; costPerSql: number | null; costPerMeeting: number | null
  cac: number | null; programCac: number | null; marketingCac: number | null
  costPerSeat: number | null; arrPerDollar: number | null; paybackMonths: number | null
  channels: ChannelStats[]
}

// includeEst: add the scheduled Dec-Mar salaries and tools (not yet paid; the workbook's full-year estimate).
export function spendInRange(from: string, to: string, includeEst = true): SpendRow[] {
  return SPEND_ROWS.filter(r => r.m >= from && r.m <= to && (includeEst || !r.est))
}

function inRange(d: string | null, from: string, to: string) { const k = ym(d); return k >= from && k <= to }

export function summarize(leads: CplLead[], from: string, to: string, includeEst = true): Summary {
  const rows = spendInRange(from, to, includeEst)
  const L = leads.filter(l => inRange(l.lead_date, from, to))
  const C = leads.filter(l => isCustomer(l) && inRange(l.closed_date, from, to))

  const byCh = (ch: Channel3) => ({
    leads: L.filter(l => leadBucket(l.lead_source ?? '') === ch),
    cust: C.filter(l => leadBucket(l.lead_source ?? '') === ch),
  })
  const leadCount = L.length
  const meetTotal = L.filter(hadMeeting).length

  const sum = (f: (r: SpendRow) => boolean) => rows.filter(f).reduce((s, r) => s + r.usd, 0)
  const sharedProgram = sum(r => r.layer === 'program' && r.ch === 'Shared')
  const mktTeam = sum(r => r.layer === 'marketing_people')
  const salesTeam = sum(r => r.layer === 'sales_people')
  const program = sum(r => r.layer === 'program')

  const channels: ChannelStats[] = CHANNELS.map(ch => {
    const { leads: cl, cust } = byCh(ch)
    const leadShare = leadCount > 0 ? cl.length / leadCount : 0
    const meetShare = meetTotal > 0 ? cl.filter(hadMeeting).length / meetTotal : 0
    const programSpend = sum(r => r.layer === 'program' && r.ch === ch) + sharedProgram * leadShare
    const mktTeamSpend = mktTeam * leadShare
    const salesTeamSpend = salesTeam * meetShare
    return {
      channel: ch,
      leads: cl.length, sqls: cl.filter(isSqlLead).length, meetings: cl.filter(hadMeeting).length,
      customers: new Set(cust.map(l => (l.email || l.name || '').toLowerCase())).size,
      seats: cust.reduce((s, l) => s + hoursToSeats(l.closed_hours ?? 0), 0),
      arr: cust.reduce((s, l) => s + annualContractValue(l.mrr_value ?? 0, l.one_time_revenue ?? 0), 0),
      programSpend, mktTeamSpend, salesTeamSpend, total: programSpend + mktTeamSpend + salesTeamSpend,
    }
  })

  const total = program + mktTeam + salesTeam
  const byHead: Record<string, number> = {}
  for (const r of rows) byHead[r.head] = (byHead[r.head] ?? 0) + r.usd
  const offline = sum(r => r.head === 'Events' || r.head === 'Travel')
  const customers = new Set(C.map(l => (l.email || l.name || '').toLowerCase())).size
  const arr = C.reduce((s, l) => s + annualContractValue(l.mrr_value ?? 0, l.one_time_revenue ?? 0), 0)
  const mrr = C.reduce((s, l) => s + (l.mrr_value ?? 0), 0)
  const seats = C.reduce((s, l) => s + hoursToSeats(l.closed_hours ?? 0), 0)
  const sqls = L.filter(isSqlLead).length
  const cac = div(total, customers)
  const avgMrr = customers > 0 ? mrr / customers : 0

  return {
    months: MONTH_KEYS.filter(m => m >= from && m <= to),
    spend: { total, program, marketing: mktTeam, sales: salesTeam, byHead, online: total - offline, offline },
    leads: leadCount, sqls, meetings: meetTotal, customers, seats, arr, mrr,
    cpl: div(total, leadCount), programCpl: div(program, leadCount), costPerSql: div(total, sqls), costPerMeeting: div(total, meetTotal),
    cac, programCac: div(program, customers), marketingCac: div(program + mktTeam, customers),
    costPerSeat: div(total, seats), arrPerDollar: div(arr, total),
    paybackMonths: cac !== null && avgMrr > 0 ? cac / avgMrr : null,
    channels,
  }
}

export interface MonthPoint { key: string; label: string; program: number; marketing: number; sales: number; spend: number; leads: number; customers: number; arr: number; cpl: number | null; cac: number | null }

export function monthly(leads: CplLead[], from: string, to: string, includeEst = true): MonthPoint[] {
  const keys: string[] = MONTH_KEYS.filter(m => m >= from && m <= to)
  return keys.map(k => {
    const rows = SPEND_ROWS.filter(r => r.m === k && (includeEst || !r.est))
    const program = rows.filter(r => r.layer === 'program').reduce((s, r) => s + r.usd, 0)
    const marketing = rows.filter(r => r.layer === 'marketing_people').reduce((s, r) => s + r.usd, 0)
    const sales = rows.filter(r => r.layer === 'sales_people').reduce((s, r) => s + r.usd, 0)
    const spend = program + marketing + sales
    const L = leads.filter(l => ym(l.lead_date) === k)
    const C = leads.filter(l => isCustomer(l) && ym(l.closed_date) === k)
    const custs = new Set(C.map(l => (l.email || l.name || '').toLowerCase())).size
    return {
      key: k, label: new Date(k + '-01T00:00:00').toLocaleDateString('en-US', { month: 'short' }),
      program, marketing, sales, spend, leads: L.length, customers: custs,
      arr: C.reduce((s, l) => s + annualContractValue(l.mrr_value ?? 0, l.one_time_revenue ?? 0), 0),
      cpl: div(spend, L.length), cac: div(spend, custs),
    }
  })
}

export interface EventRow {
  event: string; direct: number; shared: number; total: number
  leads: number; sqls: number; meetings: number; customers: number; arr: number
  cpl: number | null; cac: number | null; arrPerDollar: number | null
}

// Event economics. Ledger events carry direct spend (booth, tickets, travel tagged to the event). Spend tagged "General"
// (shared team hotels, trips, gifts) is spread over events in proportion to their direct spend.
export function eventRows(leads: CplLead[], from: string, to: string, includeEst = true): { rows: EventRow[]; general: number } {
  const rows = spendInRange(from, to, includeEst).filter(r => r.head === 'Events' || r.head === 'Travel')
  const direct = new Map<string, number>()
  let general = 0
  for (const r of rows) {
    if (r.ev === 'General' || !r.ev) general += r.usd
    else direct.set(r.ev, (direct.get(r.ev) ?? 0) + r.usd)
  }
  const directTotal = [...direct.values()].reduce((s, v) => s + v, 0)
  const L = leads.filter(l => (l.lead_source ?? '') === 'Event' && inRange(l.lead_date, from, to))
  const C = leads.filter(l => (l.lead_source ?? '') === 'Event' && isCustomer(l) && inRange(l.closed_date, from, to))
  const evOf = (l: CplLead) => DS_TO_EVENT[(l.data_source ?? '').trim()] ?? 'Other events (no spend recorded)'
  const names = new Set<string>([...direct.keys(), ...L.map(evOf), ...C.map(evOf)])
  const out: EventRow[] = [...names].map(event => {
    const el = L.filter(l => evOf(l) === event), ec = C.filter(l => evOf(l) === event)
    const d = direct.get(event) ?? 0
    const sh = directTotal > 0 && d > 0 ? general * (d / directTotal) : 0
    const total = d + sh
    const arr = ec.reduce((s, l) => s + annualContractValue(l.mrr_value ?? 0, l.one_time_revenue ?? 0), 0)
    const customers = new Set(ec.map(l => (l.email || l.name || '').toLowerCase())).size
    return {
      event, direct: d, shared: sh, total, leads: el.length, sqls: el.filter(isSqlLead).length, meetings: el.filter(hadMeeting).length,
      customers, arr, cpl: div(total, el.length), cac: div(total, customers), arrPerDollar: div(arr, total),
    }
  }).filter(r => r.total > 0 || r.leads > 0 || r.customers > 0)
  out.sort((a, b) => b.total - a.total)
  return { rows: out, general }
}

// ── Online vs offline split (matches the workbook's "Summary by Spend Type") ──
// Offline = Event + Referral leads, funded by Events + Travel spend. Online = every other lead source, funded by
// People + Podcast & Virtual + Tools spend.
export const OFFLINE_SOURCES = ['event', 'referral']
export const ONLINE_SOURCES_LABEL = 'Webinar · Organic · Direct · Sales Self Generated · LinkedIn · Email · Meta Ads · Calling · Social Media'
export const OFFLINE_SOURCES_LABEL = 'Event · Referral'
const isOffline = (l: CplLead) => OFFLINE_SOURCES.includes((l.lead_source ?? '').trim().toLowerCase())

export interface GroupStats {
  spend: number; mqls: number; sqls: number; meetings: number; customers: number; seats: number; arr: number; mrr: number
  cpl: number | null; costPerSql: number | null; costPerMeeting: number | null; cac: number | null
  arrPerDollar: number | null; costPerSeat: number | null; avgMrr: number
}

export function onlineOffline(leads: CplLead[], from: string, to: string, includeEst = true): { online: GroupStats; offline: GroupStats; total: number } {
  const rows = spendInRange(from, to, includeEst)
  const offSpend = rows.filter(r => r.head === 'Events' || r.head === 'Travel').reduce((s, r) => s + r.usd, 0)
  const onSpend = rows.filter(r => r.head !== 'Events' && r.head !== 'Travel').reduce((s, r) => s + r.usd, 0)
  const L = leads.filter(l => inRange(l.lead_date, from, to))
  const C = leads.filter(l => isCustomer(l) && inRange(l.closed_date, from, to))
  const build = (off: boolean, spend: number): GroupStats => {
    const gl = L.filter(l => isOffline(l) === off), gc = C.filter(l => isOffline(l) === off)
    const customers = new Set(gc.map(l => (l.email || l.name || '').toLowerCase())).size
    const arr = gc.reduce((s, l) => s + annualContractValue(l.mrr_value ?? 0, l.one_time_revenue ?? 0), 0)
    const mrr = gc.reduce((s, l) => s + (l.mrr_value ?? 0), 0)
    const seats = gc.reduce((s, l) => s + hoursToSeats(l.closed_hours ?? 0), 0)
    const sqls = gl.filter(isSqlLead).length, meetings = gl.filter(hadMeeting).length
    return {
      spend, mqls: gl.length, sqls, meetings, customers, seats, arr, mrr,
      cpl: div(spend, gl.length), costPerSql: div(spend, sqls), costPerMeeting: div(spend, meetings), cac: div(spend, customers),
      arrPerDollar: div(arr, spend), costPerSeat: div(spend, seats), avgMrr: customers > 0 ? mrr / customers : 0,
    }
  }
  return { online: build(false, onSpend), offline: build(true, offSpend), total: onSpend + offSpend }
}

// Closed-won rows (one per seat package) behind the Customers number for a period and group.
export function customerRows(leads: CplLead[], from: string, to: string, group: 'online' | 'offline' | 'all') {
  return leads
    .filter(l => isCustomer(l) && inRange(l.closed_date, from, to) && (group === 'all' || isOffline(l) === (group === 'offline')))
    .map(l => ({
      name: l.name ?? '', company: l.company_name ?? '', email: l.email ?? '', source: l.lead_source ?? '', seatType: l.seat_type ?? '',
      leadDate: l.lead_date ?? '', closedDate: l.closed_date ?? '', assigned: l.assigned_to ?? '',
      seats: hoursToSeats(l.closed_hours ?? 0), mrr: l.mrr_value ?? 0, arr: annualContractValue(l.mrr_value ?? 0, l.one_time_revenue ?? 0),
      offline: isOffline(l),
    }))
    .sort((a, b) => b.closedDate.localeCompare(a.closedDate))
}

// Leads behind the SQL (meeting booked) number for a period (by lead date) and group.
export function sqlRows(leads: CplLead[], from: string, to: string, group: 'online' | 'offline' | 'all') {
  return leads
    .filter(l => isSqlLead(l) && inRange(l.lead_date, from, to) && (group === 'all' || isOffline(l) === (group === 'offline')))
    .map(l => ({
      name: l.name ?? '', company: l.company_name ?? '', email: l.email ?? '', source: l.lead_source ?? '', dataSource: l.data_source ?? '',
      leadDate: l.lead_date ?? '', stage: l.lead_stage ?? '', outcome: l.meeting_outcome ?? '', held: hadMeeting(l), assigned: l.assigned_to ?? '',
    }))
    .sort((a, b) => b.leadDate.localeCompare(a.leadDate))
}

export const fmtUSD = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined || !isFinite(n) ? '—' : '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
export const fmtNum = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined || !isFinite(n) ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
