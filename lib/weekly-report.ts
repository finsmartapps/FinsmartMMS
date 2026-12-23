// Weekly Lead and Deal Report: month to date, or the whole previous month on the first Monday of a month.
// Leads and closures come from the leads workbook on the shared drive; meetings and deals come from HubSpot.
// Everything is read only. fetchWeeklyData() does the reading; buildWeeklyReport() is pure.

import * as XLSX from 'xlsx'
import { addDays, dayIn, driveReader, startOfDayET } from './activity-report'
import {
  batchRead, chunk, domainOf, esc, fetchReportData, format, hubspot, isTeam,
  type Contact, type Meeting, type Page, type ReportData,
} from './meetings-report'

const ET = 'America/New_York'
const PIPELINE = '1004112626' // "Finsmart Pipeline", new business
const STAGES: Record<string, string> = {
  '1540431576': 'Qualified', '1540431582': 'Hot Deals', '1540431580': 'Near Closure', '1540431578': 'Agreement Sent',
  '1540431584': 'Closed Won', '1540431585': 'Closed Lost', '1540431583': 'Cold',
}
const OPEN_STAGES = ['Agreement Sent', 'Near Closure', 'Hot Deals', 'Qualified']
const EXISTING_CLIENT_DEAL = /\b(upgrade|downgrade|exit)\b/i
// Group, internal and vendor meetings, same list as the sales tracker
const NOT_SALES = ['team huddle', 'chapter meeting', 'daily sales huddle', 'reevo']
const FREE_MAIL = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'aol.com', 'icloud.com', 'live.com', 'msn.com', 'me.com', 'comcast.net', 'att.net', 'protonmail.com']

// ---- period ----

export type Period = { from: string; to: string; end: string; label: string; month: string; year: string; closed: boolean }

/** `to` is the last day of the month (meetings booked for later in the month count); `end` is the last day reported on. */
export function reportPeriod(now: Date): Period {
  const today = dayIn(now, 'Asia/Kolkata')
  const firstMonday = Number(today.slice(8)) <= 7 && new Date(`${today}T12:00:00Z`).getUTCDay() === 1
  const from = firstMonday ? `${addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)}-01` : `${today.slice(0, 7)}-01`
  const to = addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1)
  const end = firstMonday ? to : today
  const p = format(new Date(`${from}T12:00:00Z`), 'UTC', { month: 'long', year: 'numeric' })
  return {
    from, to, end, month: `${p('month')} ${p('year')}`, year: p('year'), closed: firstMonday,
    label: firstMonday ? `Full month: ${p('month')} ${p('year')}` : `Month to date: 1 to ${Number(end.slice(8))} ${p('month')} ${p('year')}`,
  }
}

// ---- leads workbook ----

const COLUMNS = {
  sr: 'Sr. No.', date: 'Lead Date', name: 'Name', email: 'Email', company: 'Company Name', service: 'Service Required',
  dataSource: 'Data Source', from: 'Lead From', source: 'Lead Source', owner: 'Assigned To', status: 'Lead Status',
  stage: 'Lead Stage', customerType: 'Customer Type', closed: 'Closed Date', seats: 'Seats Closed', mrr: 'MRR Value',
  oneTime: 'One-time Revenue', seatType: 'Seat Type',
} as const
type Column = keyof typeof COLUMNS
export type Lead = Record<Exclude<Column, 'seats' | 'mrr' | 'oneTime'>, string> & {
  seats: number; mrr: number; oneTime: number; emails: string[]; tab: string; badDate: string
}
export type LeadBook = { leads: Lead[]; tabs: string[]; savedAt: Date }

const excelDay = (serial: number) => new Date((Math.floor(serial) - 25569) * 86_400_000).toISOString().slice(0, 10)

/** Sheet1 holds the 2026 leads. A later year is a separate tab with that year in its name and the same headings. */
export function readLeads(bytes: ArrayBuffer): { leads: Lead[]; tabs: string[] } {
  const wb = XLSX.read(bytes, { type: 'array' })
  const tabs = wb.SheetNames.filter(n => n === 'Sheet1' || Number(n.match(/20\d\d/)?.[0]) > 2026)
  if (!tabs.includes('Sheet1')) throw new Error('The leads workbook has no tab named "Sheet1"')
  const leads: Lead[] = []
  for (const tab of [...tabs]) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[tab], { header: 1, raw: true, defval: null, blankrows: false })
    const headings = (rows[0] ?? []).map(h => String(h ?? '').trim())
    const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, h]) => [k, headings.indexOf(h)])) as Record<Column, number>
    const missing = (Object.keys(COLUMNS) as Column[]).filter(k => at[k] < 0).map(k => COLUMNS[k])
    if (missing.length) {
      // A dashboard tab may also carry a year in its name; only a real leads tab must be complete
      if (tab !== 'Sheet1' && (at.date < 0 || at.email < 0)) { tabs.splice(tabs.indexOf(tab), 1); continue }
      throw new Error(`Tab "${tab}" of the leads workbook has no column named: ${missing.join(', ')}`)
    }
    for (const row of rows.slice(1)) {
      const text = (k: Column) => String(row[at[k]] ?? '').replace(/\s+/g, ' ').trim()
      const day = (k: Column) => typeof row[at[k]] === 'number' ? excelDay(row[at[k]] as number) : ''
      if (!text('name') && !text('email')) continue
      leads.push({
        ...(Object.fromEntries((Object.keys(COLUMNS) as Column[]).map(k => [k, text(k)])) as Record<Column, string>),
        date: day('date'), closed: day('closed'), badDate: day('date') ? '' : text('date') || 'blank',
        seats: Number(row[at.seats]) || 0, mrr: Number(row[at.mrr]) || 0, oneTime: Number(row[at.oneTime]) || 0,
        emails: text('email').toLowerCase().split(/[\s,;/]+/).filter(e => e.includes('@')), tab,
      })
    }
  }
  return { leads, tabs }
}

// ---- reading ----

export type Deal = {
  id: string; name: string; stage: string; amount: number; created: string; close: string; ownerId: string; emails: string[]
}
export type WeeklyData = { book: LeadBook; deals: Deal[]; meetings: ReportData }

export async function fetchDeals(token: string): Promise<Deal[]> {
  const deals: Deal[] = []
  let after: string | undefined
  do {
    const page: Page = await hubspot<Page>(token, '/crm/v3/objects/deals/search', {
      filterGroups: [{ filters: [{ propertyName: 'pipeline', operator: 'EQ', value: PIPELINE }] }],
      properties: ['dealname', 'dealstage', 'amount', 'createdate', 'closedate', 'hubspot_owner_id'],
      sorts: [{ propertyName: 'createdate', direction: 'ASCENDING' }],
      limit: 200, ...(after ? { after } : {}),
    })
    for (const { id, properties: p } of page.results) {
      deals.push({
        id, name: (p.dealname ?? '').trim(), stage: STAGES[p.dealstage ?? ''] ?? 'Other', amount: Number(p.amount) || 0,
        created: p.createdate ? dayIn(new Date(p.createdate), ET) : '', close: p.closedate ? dayIn(new Date(p.closedate), ET) : '',
        ownerId: p.hubspot_owner_id ?? '', emails: [],
      })
    }
    after = page.paging?.next?.after
  } while (after)

  const links = new Map<string, string[]>()
  await Promise.all(chunk(deals, 100).map(async part => {
    const res = await hubspot<{ results: { from: { id: string }; to: { toObjectId: number | string }[] }[] }>(
      token, '/crm/v4/associations/deals/contacts/batch/read', { inputs: part.map(d => ({ id: d.id })) },
    )
    for (const r of res.results) links.set(String(r.from.id), r.to.map(t => String(t.toObjectId)))
  }))
  const people = await batchRead(token, 'contacts', [...new Set([...links.values()].flat())], ['email', 'hs_additional_emails'])
  for (const d of deals) {
    d.emails = (links.get(d.id) ?? []).flatMap(id => {
      const p = people.get(id)
      return `${p?.email ?? ''};${p?.hs_additional_emails ?? ''}`.toLowerCase().split(';').filter(Boolean)
    })
  }
  return deals
}

async function fetchLeads(fileId: string): Promise<LeadBook> {
  const { get } = await driveReader()
  const path = `/${encodeURIComponent(fileId)}?supportsAllDrives=true`
  const [info, file] = await Promise.all([get(`${path}&fields=modifiedTime`), get(`${path}&alt=media`)])
  const { modifiedTime } = (await info.json()) as { modifiedTime: string }
  return { ...readLeads(await file.arrayBuffer()), savedAt: new Date(modifiedTime) }
}

export async function fetchWeeklyData(token: string, fileId: string, now: Date): Promise<WeeklyData> {
  const [book, deals, meetings] = await Promise.all([
    fetchLeads(fileId), fetchDeals(token), fetchReportData(token, now, startOfDayET(reportPeriod(now).from)),
  ])
  return { book, deals, meetings }
}

// ---- meetings: one per prospect ----

const MEETING_STATUS = ['Completed', 'Upcoming', 'Rescheduled', 'Canceled', 'No show', 'Outcome not logged'] as const
type MeetingStatus = (typeof MEETING_STATUS)[number]
type Held = Meeting & { status: MeetingStatus; people: Contact[] }
const FELL_THROUGH: MeetingStatus[] = ['Rescheduled', 'Canceled', 'No show']

function meetingStatus(m: Meeting, now: Date): MeetingStatus {
  if (m.outcome === 'CANCELED') return 'Canceled'
  if (m.outcome === 'RESCHEDULED') return 'Rescheduled'
  if (m.start >= now) return 'Upcoming' // calendar sync can mark a future meeting as completed
  if (m.outcome === 'COMPLETED') return 'Completed'
  if (m.outcome === 'NO_SHOW') return 'No show'
  return 'Outcome not logged'
}

/** Groups meetings by prospect (same person, same company domain, or same meeting) and applies the counting rule. */
export function countMeetings(data: ReportData, period: Period, now: Date) {
  const inMonth: Held[] = []
  const excluded: Held[] = []
  for (const m of data.meetings) {
    const day = dayIn(m.start, ET)
    if (day < period.from || day > period.to) continue
    const all = data.contacts[m.id] ?? []
    const held = { ...m, status: meetingStatus(m, now), people: all.filter(c => !isTeam(c)) }
    const title = m.title.toLowerCase()
    const skip = NOT_SALES.some(t => title.includes(t)) || (all.length > 0 && !held.people.length)
    ;(skip ? excluded : inMonth).push(held)
  }

  const parent = new Map<string, string>()
  const root = (k: string): string => {
    const p = parent.get(k) ?? k
    if (p === k) { parent.set(k, k); return k }
    const top = root(p)
    parent.set(k, top)
    return top
  }
  const keysOf = (m: Held) => {
    const keys = m.people.flatMap(c => {
      const email = c.email.toLowerCase()
      const domain = domainOf(email)
      return [email || c.name.toLowerCase(), ...(domain && !FREE_MAIL.includes(domain) ? [`@${domain}`] : [])]
    }).filter(Boolean)
    return keys.length ? keys : [`meeting ${m.id}`]
  }
  for (const m of inMonth) {
    const [first, ...rest] = keysOf(m)
    for (const k of rest) parent.set(root(k), root(first))
  }

  const groups = new Map<string, Held[]>()
  for (const m of inMonth.sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const key = root(keysOf(m)[0])
    groups.set(key, [...(groups.get(key) ?? []), m])
  }
  const counted: Held[] = []
  const later: { meeting: Held; first: Held }[] = []
  const byEmail = new Map<string, Held>() // the meeting that decides a prospect's outcome
  for (const list of groups.values()) {
    const take = FELL_THROUGH.includes(list[0].status) ? 2 : 1
    counted.push(...list.slice(0, take))
    later.push(...list.slice(take).map(meeting => ({ meeting, first: list[0] })))
    const deciding = list[Math.min(take, list.length) - 1]
    for (const m of list) for (const c of m.people) if (c.email) byEmail.set(c.email.toLowerCase(), deciding)
  }
  const byTime = (a: Held, b: Held) => a.start.getTime() - b.start.getTime()
  return {
    counted: counted.sort(byTime), later: later.sort((a, b) => byTime(a.meeting, b.meeting)), excluded: excluded.sort(byTime),
    prospects: groups.size, byEmail,
  }
}

// ---- html (inline styles only, so it looks the same in mail clients) ----

const money = (n: number) => `$${n.toLocaleString('en-US')}`
const shortDay = (day: string, year = false) => {
  if (!day) return ''
  const p = format(new Date(`${day}T12:00:00Z`), 'UTC', { day: '2-digit', month: 'short', year: 'numeric' })
  return `${p('day')}\u00a0${p('month')}${year ? `\u00a0${p('year')}` : ''}` // stays on one line
}
const when = (d: Date) => {
  const p = format(d, ET, { hour: '2-digit', minute: '2-digit', hour12: false, hourCycle: 'h23' })
  return `${shortDay(dayIn(d, ET))} ${p('hour')}:${p('minute')}`
}
type Cell = string | number
const table = (head: string[], rows: Cell[][], lastIsTotal = false) => {
  if (!rows.length) return '<p style="font-size:13px;color:#5f6368;margin:0">None</p>'
  const th = head.map(h => `<td bgcolor="#0b2545" style="background-color:#0b2545;color:#ffffff;font-size:11px;font-weight:bold;padding:7px 8px">${esc(h)}</td>`).join('')
  const body = rows.map((r, i) => {
    const total = lastIsTotal && i === rows.length - 1
    return `<tr bgcolor="${total ? '#e3e7ee' : i % 2 ? '#f6f8fb' : '#ffffff'}">${r.map(c =>
      `<td style="padding:6px 8px;border-bottom:1px solid #e3e7ee;vertical-align:top${total ? ';font-weight:bold' : ''}">${esc(String(c))}</td>`).join('')}</tr>`
  }).join('')
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:12px"><tr>${th}</tr>${body}</table>`
}
const h2 = (t: string) => `<div style="font-size:17px;font-weight:bold;color:#0b2545;border-bottom:2px solid #0b2545;padding-bottom:4px;margin:30px 0 12px 0">${esc(t)}</div>`
const h3 = (t: string) => `<div style="font-size:13px;font-weight:bold;color:#0b2545;margin:16px 0 6px 0">${esc(t)}</div>`
const note = (t: string) => `<p style="font-size:12px;color:#5f6368;margin:8px 0 0 0">${esc(t)}</p>`
const tiles = (list: [Cell, string][]) => {
  const width = Math.floor(100 / list.length)
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${list.map(([v, label]) =>
    `<td width="${width}%" style="padding:3px;vertical-align:top"><table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#f6f8fb" style="background-color:#f6f8fb;border:1px solid #e3e7ee;border-radius:6px;padding:12px 4px;text-align:center"><div style="font-size:22px;font-weight:bold;color:#0b2545;line-height:28px">${esc(String(v))}</div><div style="font-size:11px;color:#5f6368;line-height:15px">${esc(label)}</div></td></tr></table></td>`).join('')}</tr></table>`
}
const pairs = (blocks: string[]) => {
  let out = ''
  for (let i = 0; i < blocks.length; i += 2) {
    out += `<tr><td width="50%" style="vertical-align:top;padding-right:10px">${blocks[i]}</td><td width="50%" style="vertical-align:top;padding-left:10px">${blocks[i + 1] ?? ''}</td></tr>`
  }
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0">${out}</table>`
}

// ---- report ----

const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0)
const tidyStage = (s: string) => /^qualified/i.test(s) ? 'Qualified' : s

function countBy<T>(list: T[], key: (x: T) => string, title: string, unit = 'Leads') {
  const n = new Map<string, number>()
  for (const x of list) n.set(key(x) || '(blank)', (n.get(key(x) || '(blank)') ?? 0) + 1)
  const rows: Cell[][] = [...n].sort((a, b) => b[1] - a[1])
  return h3(title) + table([title, unit], rows.length ? [...rows, ['Total', list.length]] : [], true)
}

export function buildWeeklyReport(data: WeeklyData, now: Date, greeting: string) {
  const period = reportPeriod(now)
  const today = dayIn(now, 'Asia/Kolkata')
  const { book } = data
  const within = (day: string) => day >= period.from && day <= period.end
  const owner = (id: string) => {
    const name = (data.meetings.owners[id] ?? '').trim()
    if (/^(finsmart|smart) accounting/i.test(name)) return `${name.split(' ')[0]} (shared)`
    return name.split(' ')[0] || '(no owner)'
  }

  // The newest new-business deal of a contact decides the lead's stage; without one, the sheet does.
  // Deals from well before the lead date belong to an earlier enquiry by the same person.
  const newBusiness = data.deals.filter(d => !EXISTING_CLIENT_DEAL.test(d.name))
  const dealsByEmail = new Map<string, Deal[]>()
  for (const d of newBusiness) for (const e of new Set(d.emails)) dealsByEmail.set(e, [...(dealsByEmail.get(e) ?? []), d])
  const leadDeal = new Map(book.leads.map(l => [l, l.emails.flatMap(e => dealsByEmail.get(e) ?? [])
    .filter(d => !l.date || d.created >= addDays(l.date, -30))
    .sort((x, y) => y.created.localeCompare(x.created))[0] as Deal | undefined]))
  const dealOf = (l: Lead) => leadDeal.get(l)
  const stageOf = (l: Lead) => dealOf(l)?.stage ?? tidyStage(l.stage)

  const leads = book.leads.filter(l => within(l.date)).sort((a, b) => a.date.localeCompare(b.date))
  const closed = book.leads.filter(l => within(l.closed)).sort((a, b) => a.closed.localeCompare(b.closed))
  const meetings = countMeetings(data.meetings, period, now)
  const meetingOf = (l: Lead) => l.emails.map(e => meetings.byEmail.get(e)).find(Boolean)
  const outcomeOf = (l: Lead) => meetingOf(l)?.status ?? 'No meeting'

  const isOpen = (d: Deal) => OPEN_STAGES.includes(d.stage)
  const touched = (d: Deal) => within(d.created) || (d.close >= period.from && d.close <= period.to)
  const order = [...OPEN_STAGES, 'Closed Won', 'Closed Lost', 'Cold', 'Other']
  const deals = newBusiness.filter(touched).sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage) || b.amount - a.amount)
  const otherDeals = data.deals.filter(d => EXISTING_CLIENT_DEAL.test(d.name) && touched(d)).length
  const won = deals.filter(d => d.stage === 'Closed Won')
  const lost = deals.filter(d => d.stage === 'Closed Lost')
  const open = deals.filter(isOpen)
  const allOpen = newBusiness.filter(isOpen)
  const pipeline = book.leads.filter(l => OPEN_STAGES.includes(stageOf(l)))
    .sort((a, b) => OPEN_STAGES.indexOf(stageOf(a)) - OPEN_STAGES.indexOf(stageOf(b)) || a.date.localeCompare(b.date))

  const totals = {
    leads: leads.length,
    sql: leads.filter(l => /^(sql|customer|existing customer)$/i.test(l.status)).length,
    leadsMet: leads.filter(l => outcomeOf(l) === 'Completed').length,
    closed: closed.length, mrr: sum(closed, l => l.mrr), oneTime: sum(closed, l => l.oneTime), seats: sum(closed, l => l.seats),
    meetings: meetings.counted.length, prospects: meetings.prospects,
    ...Object.fromEntries(MEETING_STATUS.map(s => [s, meetings.counted.filter(m => m.status === s).length])) as Record<MeetingStatus, number>,
    dealsWon: won.length, wonAmount: sum(won, d => d.amount), dealsLost: lost.length, lostAmount: sum(lost, d => d.amount),
    dealsOpen: open.length, openAmount: sum(open, d => d.amount), allOpen: allOpen.length, allOpenAmount: sum(allOpen, d => d.amount),
    pipeline: pipeline.length,
  }

  // ---- things to check ----
  const names = (list: string[], max = 12) => list.slice(0, max).join(', ') + (list.length > max ? ` and ${list.length - max} more` : '')
  const checks: string[] = []
  const check = (list: string[], text: string) => { if (list.length) checks.push(`${text} (${list.length}): ${names(list)}.`) }
  const savedDay = dayIn(book.savedAt, 'Asia/Kolkata')
  if (savedDay < addDays(today, -7)) checks.push(`The leads sheet was last saved on ${shortDay(savedDay, true)}, so the lead numbers may be out of date.`)
  if (period.year !== '2026' && !book.tabs.some(t => t.includes(period.year))) {
    checks.push(`The leads workbook has no tab with "${period.year}" in its name, so no ${period.year} leads could be counted.`)
  }
  const label = (m: Held) => m.people[0]?.name || m.title || '(no title)'
  check(meetings.counted.filter(m => m.status === 'Outcome not logged').map(m => `${label(m)} (${shortDay(dayIn(m.start, ET))}, ${owner(m.ownerId)})`),
    'Past meetings with no outcome in HubSpot')
  check(allOpen.filter(d => !d.amount).map(d => d.name), 'Open deals with no amount')
  check(allOpen.filter(d => d.close && d.close < today).map(d => `${d.name} (${shortDay(d.close, true)})`), 'Open deals whose close date has passed')
  const twice = new Map<string, number>()
  for (const d of allOpen) twice.set(d.name.toLowerCase(), (twice.get(d.name.toLowerCase()) ?? 0) + 1)
  check([...new Set(allOpen.filter(d => twice.get(d.name.toLowerCase())! > 1).map(d => d.name))], 'Open deals sharing one name')
  check(book.leads.filter(l => dealOf(l) && tidyStage(l.stage) !== dealOf(l)!.stage).map(l => `${l.name} (sheet: ${tidyStage(l.stage) || 'blank'}, HubSpot: ${dealOf(l)!.stage})`),
    'Lead stage differs between the sheet and HubSpot')
  if (totals.closed !== totals.dealsWon || totals.mrr !== totals.wonAmount) {
    checks.push(`Closures do not match: the sheet has ${totals.closed} (${money(totals.mrr)} MRR), HubSpot has ${totals.dealsWon} won (${money(totals.wonAmount)}).`)
  }
  check(book.leads.filter(l => /^closed won$/i.test(l.stage) && !l.closed).map(l => l.name), 'Closed Won in the sheet with no closed date')
  check(leads.filter(l => !l.stage).map(l => l.name), 'New leads with no stage')
  check(leads.filter(l => !l.customerType).map(l => l.name), 'New leads with no customer type')
  check(leads.filter(l => !l.service).map(l => l.name), 'New leads with no service required')
  check(leads.filter(l => !l.owner).map(l => l.name), 'New leads with nobody assigned')
  check(book.leads.filter(l => l.badDate).map(l => `${l.name} ("${l.badDate}")`), 'Leads with a date that cannot be read')
  const checkList = checks.length
    ? `<table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#fff7e0" style="background-color:#fff7e0;border-left:4px solid #e0a100;padding:8px 14px;font-size:12px"><ul style="margin:0;padding-left:18px">${checks.map(c => `<li style="margin:4px 0">${esc(c)}</li>`).join('')}</ul></td></tr></table>`
    : note('Nothing to check this week.')

  // ---- sections ----
  const summary = h2('1. Summary')
    + h3('Leads and closures (leads sheet)')
    + tiles([[totals.leads, 'New leads'], [totals.sql, 'SQL or customer'], [totals.leadsMet, 'Leads met (completed)'], [totals.closed, 'Deals closed'], [money(totals.mrr), 'MRR closed'], [totals.seats, 'Seats closed']])
    + (totals.oneTime ? note(`One-time revenue closed: ${money(totals.oneTime)}.`) : '')
    + h3('Prospect meetings in the month (HubSpot)')
    + tiles([[totals.meetings, 'Meetings counted'], [totals.Completed, 'Completed'], [totals.Upcoming, 'Upcoming'], [totals.Rescheduled, 'Rescheduled'], [totals.Canceled + totals['No show'], 'Canceled / no show'], [totals['Outcome not logged'], 'Outcome not logged']])
    + h3('New business deals (HubSpot)')
    + tiles([[totals.dealsWon, `Won, ${money(totals.wonAmount)}`], [totals.dealsLost, `Lost, ${money(totals.lostAmount)}`], [totals.dealsOpen, `Open this month, ${money(totals.openAmount)}`], [totals.allOpen, `All open deals, ${money(totals.allOpenAmount)}`]])

  const weeks = [[1, 7], [8, 14], [15, 21], [22, 28], [29, 31]].map(([a, b]) => {
    const n = leads.filter(l => Number(l.date.slice(8)) >= a && Number(l.date.slice(8)) <= b).length
    return [`${a} to ${Math.min(b, Number(period.to.slice(8)))}`, n] as Cell[]
  }).filter(([, n], i) => n || Number(period.end.slice(8)) >= [1, 8, 15, 22, 29][i])
  const leadTables = [
    countBy(leads, l => l.source, 'Lead source'), countBy(leads, l => l.owner, 'Assigned to'),
    countBy(leads, l => l.status, 'Lead status'), countBy(leads, stageOf, 'Lead stage'),
  ]
  const moreLeadTables = [
    countBy(leads, l => l.from, 'Lead from'), countBy(leads, l => l.dataSource, 'Data source'),
    h3('Week') + table(['Days of the month', 'Leads'], [...weeks, ['Total', leads.length]], true), countBy(leads, outcomeOf, 'Meeting outcome (HubSpot)'),
  ]
  const leadList = h3('Lead list') + table(
    ['Sr', 'Date', 'Name', 'Company', 'Source', 'Assigned to', 'Status', 'Stage', 'Meeting (HubSpot)'],
    leads.map(l => {
      const m = meetingOf(l)
      return [l.sr, shortDay(l.date), l.name, l.company, l.source, l.owner, l.status, stageOf(l), m ? `${m.status} (${shortDay(dayIn(m.start, ET))})` : 'No meeting']
    }))

  const closedTable = h3('Closed in the month (leads sheet, by closed date)') + table(
    ['Name', 'Company', 'Lead date', 'Closed', 'Seats', 'MRR', 'Source', 'Assigned to', 'Seat type'],
    closed.length ? [
      ...closed.map(l => [l.name, l.company, shortDay(l.date, true), shortDay(l.closed), l.seats, money(l.mrr), l.source, l.owner, l.seatType]),
      ['Total', '', '', '', totals.seats, money(totals.mrr), '', '', ''],
    ] : [], true)
  const stageTable = h3('Deals by stage') + table(['Stage', 'Deals', 'Amount', 'No amount'], deals.length ? [
    ...order.filter(s => deals.some(d => d.stage === s)).map(s => {
      const list = deals.filter(d => d.stage === s)
      return [s, list.length, money(sum(list, d => d.amount)), list.filter(d => !d.amount).length]
    }),
    ['Total', deals.length, money(sum(deals, d => d.amount)), deals.filter(d => !d.amount).length],
  ] : [], true)
  const dealOwners = [...new Set(deals.map(d => owner(d.ownerId)))].sort()
  const ownerCells = (list: Deal[]) => [open, won, lost].map(set => {
    const mine = set.filter(d => list.includes(d))
    return `${mine.length} (${money(sum(mine, d => d.amount))})`
  })
  const ownerTable = h3('Deals by owner') + table(['Owner', 'Open', 'Won', 'Lost'], deals.length ? [
    ...dealOwners.map(o => [o, ...ownerCells(deals.filter(d => owner(d.ownerId) === o))]), ['Total', ...ownerCells(deals)],
  ] : [], true)
  const dealList = h3('Deals created or closing in the month (HubSpot)') + table(
    ['Deal', 'Stage', 'Amount', 'Created', 'Close date', 'Owner'],
    deals.map(d => [d.name, d.stage, d.amount ? money(d.amount) : 'No amount', shortDay(d.created), shortDay(d.close, d.close.slice(0, 4) !== period.year), owner(d.ownerId)]))
    + (otherDeals ? note(`Not included: ${otherDeals} upgrade, downgrade or exit deals of existing clients.`) : '')
  const pipelineTable = h3(`Open pipeline today, any lead month (${pipeline.length})`) + table(
    ['Lead date', 'Name', 'Company', 'Stage', 'Amount', 'Stage from', 'Assigned to', 'Source'],
    pipeline.map(l => {
      const d = dealOf(l)
      return [shortDay(l.date, true), l.name, l.company, stageOf(l), d?.amount ? money(d.amount) : '', d ? 'HubSpot' : 'Sheet', l.owner, l.source]
    }))

  const owners = [...new Set(meetings.counted.map(m => owner(m.ownerId)))]
    .map(o => [o, meetings.counted.filter(m => owner(m.ownerId) === o)] as const).sort((a, b) => b[1].length - a[1].length)
  const statusCells = (list: Held[]) => [...MEETING_STATUS.map(s => list.filter(m => m.status === s).length), list.length]
  const meetingOwners = h3('By owner and status') + table(['Owner', ...MEETING_STATUS, 'Total'],
    owners.length ? [...owners.map(([o, list]) => [o, ...statusCells(list)]), ['Total', ...statusCells(meetings.counted)]] : [], true)
    + note('One meeting is counted per prospect: the first in the month, plus the second if the first was rescheduled, canceled or a no show. People at the same company are one prospect.')
  const people = (m: Held) => m.people.length ? m.people.map(c => c.name).join(', ') : `${m.title || '(no title)'} (no contact linked)`
  const meetingLists = MEETING_STATUS.map(s => {
    const list = meetings.counted.filter(m => m.status === s)
    return list.length ? h3(`${s} (${list.length})`) + table(['Date / time (ET)', 'With', 'Meeting', 'Owner'], list.map(m => [when(m.start), people(m), m.title, owner(m.ownerId)])) : ''
  }).join('')
    + (meetings.later.length ? h3(`Not counted: later meetings with the same prospect (${meetings.later.length})`) + table(['Date / time (ET)', 'With', 'Status', 'First meeting'], meetings.later.map(x => [when(x.meeting.start), people(x.meeting), x.meeting.status, `${when(x.first.start)}: ${x.first.status}`])) : '')
    + (meetings.excluded.length ? h3(`Not counted: internal, group and vendor meetings (${meetings.excluded.length})`) + table(['Date / time (ET)', 'Meeting', 'Owner'], meetings.excluded.map(m => [when(m.start), m.title, owner(m.ownerId)])) : '')

  const source = `Sources: the leads sheet (last saved ${shortDay(savedDay, true)}) and HubSpot, read on ${shortDay(today, true)}. This is an automated email, sent every Monday morning. The first Monday of a month covers the full previous month.`
  const wrap = (body: string, width: string) => `<table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background-color:#ffffff"><tr><td align="center"><table width="${width}" cellpadding="0" cellspacing="0" border="0" style="width:${width.includes('%') ? width : `${width}px`};max-width:1100px"><tr><td style="font-family:Arial,sans-serif;font-size:13px;color:#202124;padding:8px">${body}</td></tr></table></td></tr></table>`
  const title = `${period.month} Lead and Deal Report`

  const html = wrap(`<p style="font-size:14px;margin:0 0 8px 0">Hi ${esc(greeting)},</p>
<p style="font-size:14px;margin:0">Here is the weekly lead and deal report. <b>${esc(period.label)}.</b> The attached file has every table, including the open pipeline and the meeting lists.</p>
${summary}${h2('2. Leads')}${pairs(leadTables)}${leadList}
${h2('3. Deals')}${closedTable}${pairs([stageTable, ownerTable])}${dealList}
${h2('4. Meetings')}${meetingOwners}
${h2('5. Things to check')}${checkList}
<p style="font-size:11px;color:#80868b;margin:24px 0 0 0">${esc(source)}</p>`, '860')

  const full = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="margin:16px">${wrap(`<div style="font-size:24px;font-weight:bold;color:#0b2545">${esc(title)}</div><p style="margin:4px 0 0 0"><b>${esc(period.label)}.</b> ${esc(source)}</p>
${summary}${h2('2. Leads')}${pairs([...leadTables, ...moreLeadTables])}${leadList}
${h2('3. Deals')}${closedTable}${pairs([stageTable, ownerTable])}${dealList}${pipelineTable}
${h2('4. Meetings')}${meetingOwners}${meetingLists}
${h2('5. Things to check')}${checkList}`, '100%')}</body></html>`

  return {
    subject: `${title}${period.closed ? ' (full month)' : `, 1 to ${Number(period.end.slice(8))} ${period.month.split(' ')[0].slice(0, 3)}`}: ${totals.leads} leads, ${totals.closed} closed, ${money(totals.mrr)} MRR`,
    html, full, filename: `${title.replace(/ /g, '_')}_${today}.html`, totals, checks,
  }
}
