// Daily Meetings Report: reads meetings from HubSpot and builds the email.
// fetchReportData() talks to HubSpot (read only); buildReport() is pure so it can be tested on its own.

export type Meeting = {
  id: string
  title: string
  outcome: string // '' when nobody has set one
  start: Date
  created: Date
  ownerId: string
  attendeeOwnerIds: string[] // sales people attending (HubSpot hs_attendee_owner_ids)
}
export type Contact = { name: string; email: string; company: string; ownerId?: string } // ownerId = HubSpot contact owner
export type ReportData = {
  meetings: Meeting[]
  contacts: Record<string, Contact[]> // by meeting id
  owners: Record<string, string> // owner id -> name
}

const TEAM_DOMAINS = ['finsmartaccounting.com', 'finsmartaccounting.net']
const FREE_MAIL = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'aol.com', 'icloud.com', 'live.com', 'msn.com']
// Matched against the lower-cased title. Same group/vendor list as the sales tracker, plus Maanoj's own links.
export const EXCLUDED_TITLES = [
  'connect with maanoj', 'smart outsourcing talk',
  'team huddle', 'chapter meeting', 'daily sales huddle', 'reevo',
]

// Single bookings that are not sales meetings (for example job seekers using the website booking page), by HubSpot meeting id.
// Left out of every report and the sales dashboard.
export const EXCLUDED_MEETING_IDS = new Set(['436801071825'])

const IST_OFFSET = 330 * 60_000
const DAY = 86_400_000

/** Midnight IST on the 1st of the month that contains `now`. */
export function monthStartIST(now: Date): Date {
  const ist = new Date(now.getTime() + IST_OFFSET)
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET)
}

export const domainOf = (email: string) => (email.split('@')[1] ?? '').toLowerCase()
export const isTeam = (c: Contact) => TEAM_DOMAINS.includes(domainOf(c.email))

// ---------------------------------------------------------------- HubSpot

export async function hubspot<T>(token: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.hubapi.com${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    })
    if (res.ok) return (await res.json()) as T
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise(r => setTimeout(r, 1000 * (attempt + 1)))
      continue
    }
    throw new Error(`HubSpot ${path.split('?')[0]} returned ${res.status}: ${(await res.text()).slice(0, 300)}`)
  }
}

export type Props = Record<string, string | null>
export type Page = { results: { id: string; properties: Props }[]; paging?: { next?: { after: string } } }

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

export async function batchRead(token: string, type: string, ids: string[], properties: string[]) {
  const out = new Map<string, Props>()
  for (const part of chunk(ids, 100)) {
    const page = await hubspot<Page>(token, `/crm/v3/objects/${type}/batch/read`, {
      properties, inputs: part.map(id => ({ id })),
    })
    for (const r of page.results) out.set(r.id, r.properties)
  }
  return out
}

export async function fetchReportData(token: string, now: Date, since = monthStartIST(now)): Promise<ReportData> {
  const from = String(since.getTime())
  const meetings: Meeting[] = []
  let after: string | undefined
  do {
    const page = await hubspot<Page>(token, '/crm/v3/objects/meetings/search', {
      // Held this month or later, OR booked this month
      filterGroups: ['hs_timestamp', 'hs_createdate'].map(propertyName => ({
        filters: [{ propertyName, operator: 'GTE', value: from }],
      })),
      properties: ['hs_timestamp', 'hs_meeting_start_time', 'hs_createdate', 'hs_meeting_title', 'hs_meeting_outcome', 'hubspot_owner_id', 'hs_attendee_owner_ids'],
      sorts: [{ propertyName: 'hs_timestamp', direction: 'ASCENDING' }],
      limit: 200,
      ...(after ? { after } : {}),
    })
    for (const { id, properties: p } of page.results) {
      if (EXCLUDED_MEETING_IDS.has(id)) continue
      const start = p.hs_meeting_start_time || p.hs_timestamp
      if (!start) continue
      meetings.push({
        id,
        title: p.hs_meeting_title ?? '',
        outcome: p.hs_meeting_outcome ?? '',
        start: new Date(start),
        created: new Date(p.hs_createdate ?? start),
        ownerId: p.hubspot_owner_id ?? '',
        attendeeOwnerIds: (p.hs_attendee_owner_ids ?? '').split(';').map(x => x.trim()).filter(Boolean),
      })
    }
    after = page.paging?.next?.after
  } while (after)

  // Who each meeting is with
  const links = new Map<string, string[]>()
  for (const part of chunk(meetings, 100)) {
    const res = await hubspot<{ results: { from: { id: string }; to: { toObjectId: number | string }[] }[] }>(
      token, '/crm/v4/associations/meetings/contacts/batch/read', { inputs: part.map(m => ({ id: m.id })) },
    )
    for (const r of res.results) links.set(String(r.from.id), r.to.map(t => String(t.toObjectId)))
  }
  const people = await batchRead(token, 'contacts', [...new Set([...links.values()].flat())],
    ['firstname', 'lastname', 'email', 'company', 'associatedcompanyid', 'hubspot_owner_id'])
  const companyIds = [...people.values()].filter(p => !p.company && p.associatedcompanyid).map(p => p.associatedcompanyid!)
  const companies = await batchRead(token, 'companies', [...new Set(companyIds)], ['name'])

  const contacts: ReportData['contacts'] = {}
  for (const [meetingId, ids] of links) {
    contacts[meetingId] = ids.flatMap(id => {
      const p = people.get(id)
      if (!p) return []
      const email = p.email ?? ''
      return [{
        name: `${p.firstname ?? ''} ${p.lastname ?? ''}`.trim() || email,
        email,
        company: p.company || companies.get(p.associatedcompanyid ?? '')?.name || '',
        ownerId: p.hubspot_owner_id ?? undefined,
      }]
    })
  }

  // Past staff can still own meetings, so read deactivated owners too
  const owners: ReportData['owners'] = {}
  for (const archived of [true, false]) {
    let next: string | undefined
    do {
      const page = await hubspot<{
        results: { id: string; firstName?: string; lastName?: string; email?: string }[]
        paging?: { next?: { after: string } }
      }>(token, `/crm/v3/owners?limit=100&archived=${archived}${next ? `&after=${encodeURIComponent(next)}` : ''}`)
      for (const o of page.results) owners[o.id] = `${o.firstName ?? ''} ${o.lastName ?? ''}`.trim() || o.email || ''
      next = page.paging?.next?.after
    } while (next)
  }

  return { meetings, contacts, owners }
}

// ---------------------------------------------------------------- report

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

export function format(d: Date, timeZone: string, options: Intl.DateTimeFormatOptions) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, ...options }).formatToParts(d)
  return (type: string) => parts.find(p => p.type === type)?.value ?? ''
}
function dayLabel(d: Date, withYear = false) {
  const p = format(d, 'Asia/Kolkata', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
  return `${p('weekday')}, ${p('day')} ${p('month')}${withYear ? ` ${p('year')}` : ''}`
}
export function timeLabel(d: Date, timeZone: string) {
  const p = format(d, timeZone, { hour: '2-digit', minute: '2-digit', hour12: true })
  return `${p('hour')}:${p('minute')} ${p('dayPeriod')}`
}

export type Status = 'Completed' | 'Scheduled' | 'Rescheduled' | 'No show' | 'Cancelled' | 'Not logged'
const PILL: Record<Status, [string, string]> = {
  Completed: ['#e6f4ea', '#137333'],
  Scheduled: ['#e8f0fe', '#1a56c4'],
  Rescheduled: ['#fff4e5', '#a35a00'],
  'No show': ['#f1f3f4', '#5f6368'],
  Cancelled: ['#f1f3f4', '#5f6368'],
  'Not logged': ['#fdecea', '#b3261e'],
}

function statusOf(m: Meeting, now: Date): Status {
  if (m.outcome === 'CANCELED') return 'Cancelled'
  if (m.outcome === 'RESCHEDULED') return 'Rescheduled'
  // Calendar sync can mark a future meeting as completed; it cannot be, so show it as scheduled
  if (m.start >= now) return 'Scheduled'
  if (m.outcome === 'COMPLETED') return 'Completed'
  if (m.outcome === 'NO_SHOW') return 'No show'
  return 'Not logged'
}

// Website bookings are owned by the shared company account (connect@) and then forwarded to a rep, who shows up as an
// attendee. Credit the meeting to that rep; if no rep is attached yet it stays with the shared account.
export const isSharedOwner = (name: string) => /^finsmart accounting$/i.test(name.trim())
// Order: attendee rep on the meeting, then the HubSpot owner of the contact the meeting is with.
export function repOf(m: Meeting, owners: Record<string, string>, people: Contact[] = []): string {
  if (!isSharedOwner(owners[m.ownerId] ?? '')) return m.ownerId
  const isRep = (id?: string) => !!id && !!owners[id] && !isSharedOwner(owners[id])
  return m.attendeeOwnerIds.find(isRep) ?? people.map(c => c.ownerId).find(isRep) ?? m.ownerId
}

// Meetings that count as sales meetings (internal / group / vendor ones left out), each credited to the rep and with a status.
export function meetingRows(data: ReportData, now: Date) {
  const monthStart = monthStartIST(now)
  void monthStart
  return data.meetings
    .filter(m => {
      const title = m.title.toLowerCase()
      if (EXCLUDED_TITLES.some(t => title.includes(t))) return false
      const people = data.contacts[m.id] ?? []
      return people.length === 0 || people.some(c => !isTeam(c)) // staff only = internal
    })
    .map(m => ({ ...m, ownerId: repOf(m, data.owners, data.contacts[m.id] ?? []), status: statusOf(m, now), people: (data.contacts[m.id] ?? []).filter(c => !isTeam(c)) }))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
}

export function buildReport(data: ReportData, now: Date, greeting: string) {
  const monthStart = monthStartIST(now)
  const rows = meetingRows(data, now)
  type Row = (typeof rows)[number]

  const past = rows.filter(r => r.start >= monthStart && r.start < now)
  const ahead = rows.filter(r => r.start >= now)
  const upcoming = ahead.filter(r => r.status !== 'Cancelled')
  const count = (list: Row[], ...s: Status[]) => list.filter(r => s.includes(r.status)).length

  const totals = {
    due: past.length,
    booked: rows.filter(r => r.created >= monthStart).length,
    completed: count(past, 'Completed'),
    next7: upcoming.filter(r => r.start.getTime() < now.getTime() + 7 * DAY).length,
    upcoming: upcoming.length,
    rescheduled: count([...past, ...ahead], 'Rescheduled'),
    lost: count([...past, ...ahead], 'No show', 'Cancelled'),
    notLogged: count(past, 'Not logged'),
  }

  // Team-wise numbers (one line per sales owner), shown right under the headline tiles
  const ownerName = (id: string) => {
    const n = (data.owners[id] ?? '').replace(/(\S)\s+Finsmart Accounting$/, '$1')
    return !n ? '(no owner)' : n === 'Finsmart Accounting' ? 'Website bookings, no rep attached' : n
  }
  const ownerIds = [...new Set(rows.map(r => r.ownerId))]
  const teamRows = ownerIds.map(id => {
    const mine = (list: Row[]) => list.filter(r => r.ownerId === id)
    return {
      name: ownerName(id),
      due: mine(past).length,
      completed: count(mine(past), 'Completed'),
      booked: rows.filter(r => r.ownerId === id && r.created >= monthStart).length,
      next7: mine(upcoming).filter(r => r.start.getTime() < now.getTime() + 7 * DAY).length,
      upcoming: mine(upcoming).length,
      notLogged: count(mine(past), 'Not logged'),
    }
  }).sort((a, b) => b.due - a.due || a.name.localeCompare(b.name))
  const tcell = (v: string | number, bold = false, color = '#202124') =>
    `<td align="center" style="padding:8px 10px;border-bottom:1px solid #e3e7ee;font-size:13px;color:${color};${bold ? 'font-weight:bold;' : ''}">${v}</td>`
  const teamTable = teamRows.length ? `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;margin-top:14px"><tr>${
    ['Sales team', 'Held / due MTD', 'Completed MTD', 'Booked this month', 'Next 7 days', 'Total upcoming', 'Outcome not updated']
      .map((h, i) => `<td bgcolor="#0b2545" align="${i ? 'center' : 'left'}" style="font-size:11px;font-weight:bold;color:#ffffff;background-color:#0b2545;padding:9px 10px">${h}</td>`).join('')
  }</tr>${teamRows.map((t, i) => `<tr bgcolor="${i % 2 ? '#f6f8fb' : '#ffffff'}"><td style="padding:8px 10px;border-bottom:1px solid #e3e7ee;font-size:13px;font-weight:bold">${esc(t.name)}</td>${tcell(t.due)}${tcell(t.completed)}${tcell(t.booked)}${tcell(t.next7)}${tcell(t.upcoming)}${tcell(t.notLogged, t.notLogged > 0, t.notLogged > 0 ? '#b3261e' : '#202124')}</tr>`).join('')}</table>` : ''

  const tile = (value: number, label: string) =>
    `<td width="20%" style="padding:4px"><table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#f6f8fb" style="background-color:#f6f8fb;border:1px solid #e3e7ee;border-radius:6px;padding:14px 6px;text-align:center"><div style="font-size:26px;font-weight:bold;color:#0b2545;line-height:30px">${value}</div><div style="font-size:11px;color:#5f6368;line-height:15px">${label}</div></td></tr></table></td>`

  const td = (html: string, style = '') => `<td style="padding:9px 10px;border-bottom:1px solid #e3e7ee;${style}">${html}</td>`

  const withCell = (r: Row) => {
    const first = r.people[0]
    if (!first) return '<span style="color:#5f6368">(no contact linked)</span>'
    const domain = domainOf(first.email)
    const company = first.company || (FREE_MAIL.includes(domain) ? '' : domain)
    const more = r.people.length > 1 ? ` +${r.people.length - 1}` : ''
    return `<b>${esc(first.name)}${more}</b>${company ? `<div style="font-size:11px;color:#5f6368">${esc(company)}</div>` : ''}`
  }

  const table = (list: Row[]) => {
    if (!list.length) return '<p style="font-size:13px;color:#5f6368;margin:0">No meetings</p>'
    const head = ['#', 'Date (IST)', 'IST', 'US ET', 'With', 'Meeting', 'Owner', 'Status']
      .map(h => `<td bgcolor="#0b2545" style="font-size:11px;font-weight:bold;color:#ffffff;background-color:#0b2545;padding:9px 10px;white-space:nowrap">${h}</td>`).join('')
    const body = list.map((r, i) => {
      const [bg, fg] = PILL[r.status]
      const owner = ownerName(r.ownerId)
      return `<tr bgcolor="${i % 2 ? '#f6f8fb' : '#ffffff'}">${[
        td(String(i + 1), 'color:#5f6368'),
        td(dayLabel(r.start), 'white-space:nowrap'),
        td(timeLabel(r.start, 'Asia/Kolkata'), 'white-space:nowrap'),
        td(timeLabel(r.start, 'America/New_York'), 'white-space:nowrap;color:#5f6368'),
        td(withCell(r)),
        td(esc(r.title || '(No title)'), 'font-size:12px;color:#3c4043;width:30%'),
        td(esc(owner), 'white-space:nowrap;font-size:12px'),
        td(`<span style="display:inline-block;background-color:${bg};color:${fg};padding:3px 10px;border-radius:12px;font-size:11px;font-weight:bold;white-space:nowrap">${r.status}</span>`, 'white-space:nowrap'),
      ].join('')}</tr>`
    }).join('')
    return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif;font-size:13px"><tr>${head}</tr>${body}</table>`
  }
  const heading = (text: string) => `<div style="font-size:16px;font-weight:bold;color:#0b2545;margin:28px 0 10px 0">${text}</div>`

  const html = `<table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="background-color:#ffffff"><tr><td align="center"><table width="860" cellpadding="0" cellspacing="0" border="0" style="width:860px;max-width:860px"><tr><td style="font-family:Arial,sans-serif;color:#202124;padding:8px">
<p style="font-size:14px;margin:0 0 8px 0">Hi ${esc(greeting)},</p>
<p style="font-size:14px;margin:0 0 16px 0">Here&#39;s the daily meetings snapshot from HubSpot as of <b>${dayLabel(now, true)}, ${timeLabel(now, 'Asia/Kolkata')} IST</b>.</p>
<table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${tile(totals.due, 'Held / due MTD')}${tile(totals.booked, 'Booked this month')}${tile(totals.completed, 'Completed MTD')}${tile(totals.next7, 'Next 7 days')}${tile(totals.upcoming, 'Total upcoming')}</tr></table>
<p style="font-size:12px;color:#5f6368;margin:10px 0 0 4px">Rescheduled: ${totals.rescheduled} &nbsp;&middot;&nbsp; No-show/Cancelled: ${totals.lost} &nbsp;&middot;&nbsp; Past meetings with outcome not updated: <b style="color:#b3261e">${totals.notLogged}</b></p>
${teamTable}
${heading('1. Month-to-date meetings')}
${table(past)}
${heading('2. Upcoming meetings')}
${table(upcoming)}
<p style="font-size:11px;color:#80868b;margin:24px 0 0 0">Source: HubSpot Meetings. Excludes internal meetings, &ldquo;Connect with Maanoj&rdquo;, &ldquo;Calendly: Smart Outsourcing Talk&rdquo;, group meetings (team huddles, BNI chapter meetings) and Reevo. This is an automated email, sent Monday to Friday at about 9:00 AM IST.</p>
</td></tr></table></td></tr></table>`

  return {
    subject: `Daily Meetings Report – ${dayLabel(now, true)} | MTD: ${totals.due} · Upcoming: ${totals.upcoming}`,
    html,
    totals,
  }
}
