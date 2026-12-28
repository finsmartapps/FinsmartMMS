// Daily activity email for each sales rep: yesterday's shift against target, and the plan for today.
// Calls, emails and meetings come from HubSpot; LinkedIn messages and leave are typed by the reps in the
// Sales Activity Tracker workbook on the shared drive. Same rules as the tracker:
//   target = 100 - 12.5 x (meetings held + LinkedIn hours), and only yesterday's shortfall is carried forward.
// A work day is one shift, whatever the calendar date. A US Eastern day contains every rep's full shift.

import * as XLSX from 'xlsx'
import { accessToken } from './ai-visibility/gsc'
import {
  esc, format, hubspot, isTeam, timeLabel as paddedTime,
  type Contact, type Meeting, type Page, type Props, type ReportData,
} from './meetings-report'

export type Rep = { key: string; ownerId: string; firstName: string; sheet: string; zone: string; zoneLabel: string; shift: (day: string) => string; firstDay?: string } // firstDay: no report on earlier days

export const REPS: Rep[] = [
  {
    key: 'piyush', ownerId: '162586963', firstName: 'Piyush', sheet: 'Piyush', zone: 'Asia/Kolkata', zoneLabel: 'IST',
    shift: day => `4 PM IST to 1 AM IST on ${shortDay(addDays(day, 1), false)}`,
  },
  {
    key: 'nathan', ownerId: '168377410', firstName: 'Nathan', sheet: 'Nathan', zone: 'Pacific/Honolulu', zoneLabel: 'Hawaii time',
    shift: () => '6 AM to 3 PM Hawaii time',
  },
  {
    key: 'rajesh', ownerId: '174791165', firstName: 'Rajesh', sheet: 'Rajesh', zone: 'Asia/Kolkata', zoneLabel: 'IST',
    shift: day => `5 PM IST to 2 AM IST on ${shortDay(addDays(day, 1), false)}`,
    firstDay: '2026-12-29', // joined on 28 Dec; the first full shift is the 29th
  },
]

// Group, internal and vendor meetings the tracker leaves out (same list as the tracker refresh script)
const NOT_SALES = ['team huddle', 'chapter meeting', 'daily sales huddle', 'reevo']

const DAILY_TARGET = 100
const PER_HOUR = 12.5
const BULK_FROM = 4 // the same subject sent this many times in a day is called a bulk email
const CONNECTED = 'f240bbac-87c9-4f6e-bf70-924b57d47db7' // HubSpot's built-in "Connected" call outcome

// ---- dates (days are 'yyyy-mm-dd' strings) ----

const DAY = 86_400_000
const noon = (day: string) => new Date(`${day}T12:00:00Z`)
export const addDays = (day: string, n: number) => new Date(noon(day).getTime() + n * DAY).toISOString().slice(0, 10)
export const dayIn = (d: Date, timeZone: string) => {
  const p = format(d, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' })
  return `${p('year')}-${p('month')}-${p('day')}`
}
export const isWeekend = (day: string) => [0, 6].includes(noon(day).getUTCDay())
function shortDay(day: string, weekday = true) {
  const p = format(noon(day), 'UTC', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${weekday ? `${p('weekday')} ` : ''}${p('day')} ${p('month')}`
}
function longDay(day: string) {
  const p = format(noon(day), 'UTC', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })
  return `${p('weekday')}, ${p('day')} ${p('month')} ${p('year')}`
}
/** First instant of a US Eastern calendar day, summer or winter time. */
export function startOfDayET(day: string): Date {
  const guess = new Date(`${day}T04:00:00Z`)
  return dayIn(guess, 'America/New_York') === day ? guess : new Date(guess.getTime() + 3_600_000)
}
/** Yesterday = the last working day before today, India date. */
export function reportDays(now: Date) {
  const today = dayIn(now, 'Asia/Kolkata')
  let previous = addDays(today, -1)
  while (isWeekend(previous)) previous = addDays(previous, -1)
  return { today, previous }
}

// ---- HubSpot activity ----

export type Activity = { calls: Props[]; emails: Props[] }

async function readDay(token: string, type: 'calls' | 'emails', ownerId: string, day: string, properties: string[]) {
  const out: Props[] = []
  let after: string | undefined
  do {
    const page: Page = await hubspot<Page>(token, `/crm/v3/objects/${type}/search`, {
      filterGroups: [{ filters: [
        { propertyName: 'hubspot_owner_id', operator: 'EQ', value: ownerId },
        { propertyName: 'hs_timestamp', operator: 'GTE', value: String(startOfDayET(day).getTime()) },
        { propertyName: 'hs_timestamp', operator: 'LT', value: String(startOfDayET(addDays(day, 1)).getTime()) },
      ] }],
      sorts: [{ propertyName: 'hs_timestamp', direction: 'ASCENDING' }],
      properties, limit: 200, ...(after ? { after } : {}),
    })
    out.push(...page.results.map(r => r.properties))
    after = page.paging?.next?.after
  } while (after)
  return out
}

export const fetchCalls = (token: string, ownerId: string, day: string) =>
  readDay(token, 'calls', ownerId, day, ['hs_timestamp', 'hs_call_direction', 'hs_call_disposition', 'hs_call_status', 'hs_call_duration'])
export const fetchEmails = (token: string, ownerId: string, day: string) =>
  readDay(token, 'emails', ownerId, day, ['hs_timestamp', 'hs_email_direction', 'hs_email_subject'])

export async function fetchActivity(token: string, ownerId: string, day: string): Promise<Activity> {
  return { calls: await fetchCalls(token, ownerId, day), emails: await fetchEmails(token, ownerId, day) }
}

// ---- tracker workbook ----

export type TeamEntry = { linkedin: number; linkedinHours: number; leave: boolean }

export const workbookName = (day: string) => {
  const p = format(noon(day), 'UTC', { month: 'long', year: 'numeric' })
  return `Sales Activity Tracker - ${p('month')} ${p('year')}.xlsx`
}

/** The Google service account that can read the tracker folder. The variable holds its whole JSON key file. */
function driveRobot(): { client_email: string; private_key: string } {
  const raw = process.env.DRIVE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new Error('DRIVE_SERVICE_ACCOUNT_JSON is not set')
  let robot: { client_email?: string; private_key?: string }
  try {
    robot = JSON.parse(raw)
  } catch {
    // The parser's own message can quote the key, so it is not passed on.
    throw new Error('DRIVE_SERVICE_ACCOUNT_JSON is not valid JSON; paste the whole key file')
  }
  if (!robot.client_email || !robot.private_key) throw new Error('DRIVE_SERVICE_ACCOUNT_JSON has no client_email or private_key')
  return { client_email: robot.client_email, private_key: robot.private_key }
}

/** Read-only Google Drive calls as the service account. */
export async function driveReader() {
  const robot = driveRobot()
  const headers = { Authorization: `Bearer ${await accessToken('https://www.googleapis.com/auth/drive.readonly', robot.client_email, robot.private_key)}` }
  const get = async (path: string) => {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files${path}`, { headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(`Google Drive returned ${res.status}: ${(await res.text()).slice(0, 400)}`)
    return res
  }
  return { get, email: robot.client_email }
}

export async function downloadWorkbook(day: string): Promise<XLSX.WorkBook> {
  const name = workbookName(day)
  const { get, email } = await driveReader()
  const query = new URLSearchParams({
    q: `name = '${name}' and trashed = false`, fields: 'files(id,name)', orderBy: 'modifiedTime desc',
    supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
  })
  const { files } = (await (await get(`?${query}`)).json()) as { files: { id: string }[] }
  if (!files.length) throw new Error(`"${name}" was not found. Its folder must be shared (Viewer) with ${email}`)
  if (files.length > 1) throw new Error(`More than one file is named "${name}"; keep only one`)
  const bytes = await (await get(`/${files[0].id}?alt=media&supportsAllDrives=true`)).arrayBuffer()
  return XLSX.read(bytes, { type: 'array', cellFormula: true })
}

/** What the rep typed for a day, in the "Team entry" column of their sheet. */
export function readTeamEntry(wb: XLSX.WorkBook, sheet: string, day: string): TeamEntry {
  const ws = wb.Sheets[sheet]
  if (!ws) throw new Error(`Sheet "${sheet}" is missing in the tracker`)
  const range = XLSX.utils.decode_range(ws['!ref']!)
  const cell = (r: number, c: number): XLSX.CellObject | undefined => ws[XLSX.utils.encode_cell({ r, c })]
  const serial = Math.round(Date.parse(`${day}T00:00:00Z`) / DAY) + 25569 // Excel's number for the date
  let col = -1
  for (let c = 0; c <= range.e.c; c++) {
    if (cell(0, c)?.v === 'Team entry' && Math.floor(Number(cell(1, c)?.v)) === serial) { col = c; break }
  }
  if (col < 0) throw new Error(`${day} is missing on sheet "${sheet}" of the tracker`)
  const row = (label: string) => {
    for (let r = 0; r <= Math.min(range.e.r, 60); r++) if (String(cell(r, 0)?.v ?? '').startsWith(label)) return r
    throw new Error(`Row "${label}" is missing on sheet "${sheet}" of the tracker`)
  }
  const linkedin = Number(cell(row('LinkedIn Messages'), col)?.v) || 0
  // The hours cell is a formula (1 hour once any message is entered) unless someone typed over it
  const hours = cell(row('LinkedIn Hour'), col)
  const typed = hours && !hours.f && typeof hours.v === 'number' ? hours.v : null
  return {
    linkedin,
    linkedinHours: typed ?? (linkedin >= 1 ? 1 : 0),
    leave: String(cell(row('Leave'), col)?.v ?? '').trim().toUpperCase() === 'L',
  }
}

// ---- email ----

type Held = Meeting & { people: Contact[] }

function meetingsOn(data: ReportData, ownerId: string, day: string): Held[] {
  return data.meetings
    .filter(m => m.ownerId === ownerId && dayIn(m.start, 'America/New_York') === day)
    .filter(m => !NOT_SALES.some(t => m.title.toLowerCase().includes(t)))
    .filter(m => !['CANCELED', 'NO_SHOW', 'RESCHEDULED'].includes(m.outcome))
    .map(m => ({ ...m, people: (data.contacts[m.id] ?? []).filter(c => !isTeam(c)) }))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
}
const personOf = (m: Held) => m.people[0]?.name || m.title || 'no contact linked'
function describe(m: Held) {
  const company = m.people[0]?.company
  const more = m.people.length > 1 ? ` +${m.people.length - 1}` : ''
  return `${personOf(m)}${more}${company ? `, ${company}` : ''}`
}
const timeLabel = (d: Date, zone: string) => paddedTime(d, zone).replace(/^0/, '')
const n1 = (n: number) => n.toFixed(1)
const listText = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

export function buildActivityEmail(input: {
  rep: Rep; now: Date; days: { today: string; previous: string }
  data: ReportData; activity: Activity; previousEntry: TeamEntry
}) {
  const { rep, now, days, data, activity, previousEntry: entry } = input

  const calls = activity.calls.filter(c => c.hs_call_direction === 'OUTBOUND'
    && c.hs_call_status !== 'IN_PROGRESS' && (c.hs_call_status || Number(c.hs_call_duration)))
  const connected = calls.filter(c => c.hs_call_disposition ? c.hs_call_disposition === CONNECTED : c.hs_call_status === 'COMPLETED').length
  const sent = activity.emails.filter(e => e.hs_email_direction === 'EMAIL')
  const subjects = new Map<string, number>()
  for (const e of sent) {
    const s = (e.hs_email_subject ?? '').trim()
    if (s) subjects.set(s, (subjects.get(s) ?? 0) + 1)
  }
  const bulk = [...subjects].filter(([, n]) => n >= BULK_FROM).sort((a, b) => b[1] - a[1])
  const bulkTotal = bulk.reduce((sum, [, n]) => sum + n, 0)

  const held = meetingsOn(data, rep.ownerId, days.previous)
  const deducted = PER_HOUR * (held.length + entry.linkedinHours)
  const target = entry.leave ? 0 : Math.max(0, DAILY_TARGET - deducted)
  const short = Math.max(0, target - calls.length)

  const planned = meetingsOn(data, rep.ownerId, days.today)
  const todayTarget = Math.max(0, DAILY_TARGET - PER_HOUR * planned.length)
  const withLinkedin = Math.max(0, todayTarget - PER_HOUR)

  // Point it out when a whole day's calls were made within two hours
  let span = ''
  if (calls.length > 1) {
    const first = new Date(calls[0].hs_timestamp!), last = new Date(calls[calls.length - 1].hs_timestamp!)
    if (last.getTime() - first.getTime() < 2 * 3_600_000) span = `, all between ${timeLabel(first, rep.zone)} and ${timeLabel(last, rep.zone)} ${rep.zoneLabel}`
  }

  const li = (text: string) => `<li>${text}</li>`
  const yesterday = [
    li(`Calls made: ${calls.length} (${connected} connected)${span}`),
    li(`LinkedIn messages: ${entry.linkedin} (${entry.linkedinHours > 0 ? 'LinkedIn hour counted' : 'none entered, so no LinkedIn hour'})`),
    li(`Emails sent: ${sent.length}${bulkTotal ? `, of which ${bulkTotal} were bulk emails (${bulk.slice(0, 5).map(([s, n]) => `&quot;${esc(s)}&quot; x${n}`).join(', ')}${bulk.length > 5 ? ', and others' : ''})` : ''}`),
    li(`Meetings: ${held.length}${held.length ? ` (${held.map(m => esc(describe(m))).join('; ')})` : ''}, total deducted from the target: ${n1(deducted)}`),
    ...(entry.leave ? [] : [
      li(`Target for the day: ${n1(target)}`),
      li(`Calls achieved: ${n1(calls.length)}${target ? ` (${Math.round(calls.length / target * 100)}%)` : ''}`),
    ]),
  ]
  const today = [
    ...(planned.length
      ? planned.map(m => li(`Meeting booked: ${esc(describe(m))} at ${timeLabel(m.start, rep.zone)} ${rep.zoneLabel}`))
      : [li('Meetings booked: none so far')]),
    li(`Target for the day: ${n1(todayTarget)} (${n1(withLinkedin)} if you complete your LinkedIn hour)`),
    ...(short ? [li(`Carried forward from the last shift: ${n1(short)}`)] : []),
    li(`<b>Total to achieve today: ${n1(todayTarget + short)} (${n1(withLinkedin + short)} with the LinkedIn hour)</b>`),
  ]

  const result = entry.leave ? 'Day off' : short ? 'Short' : 'Target met'
  const verdict = entry.leave ? '<b>Day off, no target.</b>'
    : short ? `<span style="background-color:#ffff00;color:#d00000"><b>Not achieved: short by ${n1(short)} activities.</b></span> Please make this up today, on top of today&#39;s target.`
      : '<b>Target met. Well done.</b>'

  const open = held.filter(m => m.start < now && m.outcome !== 'COMPLETED')
  const asks = [
    ...(short ? ['Could you please share a short note on what held back these numbers?'] : []),
    ...(open.length ? [`${short ? 'Also, please' : 'Please'} update the outcome of your meeting${open.length > 1 ? 's' : ''} with ${esc(listText(open.map(personOf)))} in HubSpot, as ${open.length > 1 ? 'they are' : 'it is'} not updated yet.`] : []),
  ]

  const label = addDays(days.today, -1) === days.previous ? 'Yesterday&#39;s shift' : 'Last shift'
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#202124">
<p>Hi ${esc(rep.firstName)},</p>
<p><i>This is an automated email generated from the Sales Activity Tracker and HubSpot data.</i></p>
<p><b>${label}: ${longDay(days.previous)} (${rep.shift(days.previous)})</b></p>
<ul>${yesterday.join('\n')}</ul>
<p>${verdict}</p>
<p><b>Today&#39;s shift: ${longDay(days.today)} (${rep.shift(days.today)})</b></p>
<ul>${today.join('\n')}</ul>
${asks.length ? `<p>${asks.join(' ')}</p>` : ''}
<p>Thanks,<br>Finsmart Sales</p></div>`

  return {
    subject: `Activity report, ${shortDay(days.previous)}: ${result} | Plan for today, ${shortDay(days.today)}`,
    html,
    totals: { calls: calls.length, connected, emails: sent.length, bulk: bulkTotal, held: held.length, target, short, planned: planned.length, todayTarget },
  }
}
