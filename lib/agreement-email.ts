// Email sent when a new-business deal enters "Agreement Sent" in HubSpot, with the meeting summary.
// Text used, in this order: HubSpot's AI meeting summary, a Fathom summary, the reps' HubSpot notes.
// HubSpot is only read.

import { batchRead, esc, format, hubspot, type Page, type Props } from './meetings-report'

const PIPELINE = '1004112626' // "Finsmart Pipeline", new business
export const AGREEMENT_SENT = '1540431578'
const CLOSED_WON = '1540431584'
const ENTERED = `hs_v2_date_entered_${AGREEMENT_SENT}`
const EXISTING_CLIENT_DEAL = /\b(upgrade|downgrade|exit)\b/i
const DEAL_FIELDS = ['dealname', 'pipeline', 'dealstage', 'amount', 'closedate', 'hubspot_owner_id']

export type DealEmail = {
  id: string; name: string; prospect: string; company: string; amount: number; closeDate: Date | null
  ownerName: string; ownerEmail: string
  source: 'summary' | 'fathom' | 'notes' | 'none'
  meeting: { title: string; start: Date } | null
  parts: { heading: string; html: string }[]
  /** In the new-business pipeline, at Agreement Sent or already won, and not an existing client's upgrade */
  qualifies: boolean
}

/** New-business deals that entered Agreement Sent since `since` and have not been moved back. */
export async function dealsInAgreementSent(token: string, since: Date) {
  const page = await hubspot<Page>(token, '/crm/v3/objects/deals/search', {
    filterGroups: [{ filters: [
      { propertyName: 'pipeline', operator: 'EQ', value: PIPELINE },
      { propertyName: ENTERED, operator: 'GTE', value: String(since.getTime()) },
      { propertyName: 'dealstage', operator: 'IN', values: [AGREEMENT_SENT, CLOSED_WON] },
    ] }],
    properties: ['dealname'], sorts: [{ propertyName: ENTERED, direction: 'ASCENDING' }], limit: 100,
  })
  return page.results.map(d => ({ id: d.id, name: (d.properties.dealname ?? '').trim() })).filter(d => !EXISTING_CLIENT_DEAL.test(d.name))
}

async function linked(token: string, from: string, to: string, ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const res = await hubspot<{ results?: { to: { toObjectId: number | string }[] }[] }>(
    token, `/crm/v4/associations/${from}/${to}/batch/read`, { inputs: ids.map(id => ({ id })) },
  )
  return (res.results ?? []).flatMap(r => r.to.map(t => String(t.toObjectId)))
}

/** Keeps simple formatting and web links, drops everything else (styles, images, scripts). */
export function cleanHtml(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|<|>/gi, (tag, slash: string | undefined, name: string | undefined, rest: string | undefined) => {
      if (!name) return tag === '<' ? '&lt;' : '&gt;'
      const n = name.toLowerCase()
      if (/^h[1-6]$/.test(n)) return slash ? '</div>' : '<div style="font-size:15px;font-weight:bold;color:#0b2545;margin:16px 0 6px 0">'
      if (n === 'a') {
        if (slash) return '</a>'
        const href = rest?.match(/href\s*=\s*["'](https?:\/\/[^"'<>\s]+)["']/i)?.[1]
        return href ? `<a href="${href}">` : '<a>'
      }
      if (n === 'div') return slash ? '</div>' : '<div>'
      if (n === 'p') return slash ? '</p>' : '<p style="margin:0 0 8px 0">'
      if (n === 'ul' || n === 'ol') return slash ? `</${n}>` : `<${n} style="margin:4px 0 12px 0;padding-left:22px">`
      if (n === 'li') return slash ? '</li>' : '<li style="margin:3px 0">'
      return ['b', 'strong', 'i', 'em', 'u', 'br'].includes(n) ? `<${slash ?? ''}${n}>` : ''
    })
}

const day = (d: Date, timeZone = 'America/New_York') => {
  const p = format(d, timeZone, { day: 'numeric', month: 'short', year: 'numeric' })
  return `${p('day')} ${p('month')} ${p('year')}`
}

export async function readDeal(token: string, id: string, now: Date): Promise<DealEmail> {
  const [found, contactIds, owners] = await Promise.all([
    batchRead(token, 'deals', [id], DEAL_FIELDS),
    linked(token, 'deals', 'contacts', [id]),
    hubspot<{ results: { id: string; firstName: string; lastName: string; email: string }[] }>(token, '/crm/v3/owners?limit=500'),
  ])
  const deal = found.get(id)
  if (!deal) throw new Error(`HubSpot has no deal ${id}`)

  // Activities can hang on the contact, the deal, or both
  const read = async (type: string, fields: string[]) => {
    const ids = await Promise.all([linked(token, 'deals', type, [id]), linked(token, 'contacts', type, contactIds)])
    return [...(await batchRead(token, type, [...new Set(ids.flat())], fields)).values()]
  }
  const [contacts, meetings, notes, calls] = await Promise.all([
    batchRead(token, 'contacts', contactIds, ['firstname', 'lastname', 'email', 'company']),
    read('meetings', ['hs_meeting_title', 'hs_meeting_start_time', 'hs_meeting_outcome', 'hs_meeting_summary', 'hs_meeting_body', 'hs_internal_meeting_notes']),
    read('notes', ['hs_note_body', 'hs_timestamp', 'hubspot_owner_id']),
    read('calls', ['hs_call_title', 'hs_call_body', 'hs_timestamp']),
  ])

  const at = (p: Props, field: string) => new Date(p[field] ?? 0)
  const held = meetings.filter(m => m.hs_meeting_start_time && at(m, 'hs_meeting_start_time') <= now && !['CANCELED', 'NO_SHOW', 'RESCHEDULED'].includes(m.hs_meeting_outcome ?? ''))
    .sort((a, b) => at(b, 'hs_meeting_start_time').getTime() - at(a, 'hs_meeting_start_time').getTime())
  const ownerOf = (oid?: string | null) => owners.results.find(o => o.id === oid)
  const nameOf = (oid?: string | null) => { const o = ownerOf(oid); return o ? `${o.firstName} ${o.lastName}`.replace(/\s*Finsmart Accounting$/i, '').trim() || 'Finsmart Accounting' : '' }

  let source: DealEmail['source'] = 'none'
  let meeting: DealEmail['meeting'] = null
  let parts: DealEmail['parts'] = []
  const withSummary = held.find(m => m.hs_meeting_summary?.trim())
  const fathom = [
    ...held.flatMap(m => [m.hs_internal_meeting_notes, m.hs_meeting_body].map(body => ({ body, title: m.hs_meeting_title, when: at(m, 'hs_meeting_start_time') }))),
    ...notes.map(n => ({ body: n.hs_note_body, title: '', when: at(n, 'hs_timestamp') })),
    ...calls.map(c => ({ body: c.hs_call_body, title: c.hs_call_title, when: at(c, 'hs_timestamp') })),
  ].filter(x => /fathom/i.test(x.body ?? '') && (x.body ?? '').length > 300).sort((a, b) => b.when.getTime() - a.when.getTime())[0]
  const written = notes.filter(n => n.hs_note_body?.trim()).sort((a, b) => at(b, 'hs_timestamp').getTime() - at(a, 'hs_timestamp').getTime())

  if (withSummary) {
    source = 'summary'
    meeting = { title: withSummary.hs_meeting_title ?? '', start: at(withSummary, 'hs_meeting_start_time') }
    parts = [{ heading: '', html: cleanHtml(withSummary.hs_meeting_summary!) }]
  } else if (fathom) {
    source = 'fathom'
    meeting = { title: fathom.title ?? '', start: fathom.when }
    parts = [{ heading: '', html: cleanHtml(fathom.body!) }]
  } else if (written.length) {
    source = 'notes'
    parts = written.slice(0, 10).map(n => ({
      heading: [day(at(n, 'hs_timestamp')), nameOf(n.hubspot_owner_id)].filter(Boolean).join(', '), html: cleanHtml(n.hs_note_body!),
    }))
  }

  const person = [...contacts.values()][0]
  const name = (deal.dealname ?? '').trim()
  return {
    id, name, source, meeting, parts,
    prospect: [person?.firstname, person?.lastname].filter(Boolean).join(' ').trim() || name.split(' - ')[0],
    company: person?.company ?? '', amount: Number(deal.amount) || 0,
    closeDate: deal.closedate ? new Date(deal.closedate) : null,
    ownerName: nameOf(deal.hubspot_owner_id), ownerEmail: (ownerOf(deal.hubspot_owner_id)?.email ?? '').toLowerCase(),
    qualifies: deal.pipeline === PIPELINE && [AGREEMENT_SENT, CLOSED_WON].includes(deal.dealstage ?? '') && !EXISTING_CLIENT_DEAL.test(name),
  }
}

export function buildDealEmail(d: DealEmail) {
  const row = (k: string, v: string) => v ? `<tr><td style="padding:5px 14px 5px 0;color:#5f6368;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:5px 0"><b>${esc(v)}</b></td></tr>` : ''
  const intro = {
    summary: 'Meeting summary and notes', fathom: 'Meeting summary and notes (Fathom)', notes: 'Notes from HubSpot', none: 'Meeting notes',
  }[d.source]
  const remark = d.source === 'notes' ? 'No recorded meeting summary was found, so these are the notes the team wrote in HubSpot.'
    : d.source === 'none' ? 'No meeting summary or notes were found in HubSpot for this deal.' : ''
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#202124;line-height:1.5;max-width:720px">
<p style="margin:0 0 12px 0">Hi team,</p>
<div style="background-color:#e8f5e9;border-left:4px solid #2e7d32;padding:12px 16px;margin:0 0 16px 0"><b>Congratulations!</b> The deal with <b>${esc(d.prospect)}</b> has moved to the <b>Agreement Sent</b> stage.${d.ownerName ? ` Well done, ${esc(d.ownerName)}.` : ''}</div>
<table cellpadding="0" cellspacing="0" border="0" style="font-size:14px">
${row('Deal', d.name)}${row('Company', d.company)}${row('Amount', d.amount ? `$${d.amount.toLocaleString('en-US')}` : 'Not entered')}${row('Deal owner', d.ownerName)}${row('Expected close', d.closeDate ? day(d.closeDate) : '')}${row('Meeting', d.meeting ? [d.meeting.title, day(d.meeting.start)].filter(Boolean).join(', ') : '')}
</table>
<p style="margin:10px 0 0 0"><a href="https://app-na2.hubspot.com/contacts/242729172/record/0-3/${esc(d.id)}">Open the deal in HubSpot</a></p>
<div style="font-size:17px;font-weight:bold;color:#0b2545;border-bottom:2px solid #0b2545;padding-bottom:4px;margin:24px 0 12px 0">${esc(intro)}</div>
${remark ? `<p style="color:#5f6368;margin:0 0 12px 0">${esc(remark)}</p>` : ''}
${d.parts.map(p => `${p.heading ? `<div style="font-weight:bold;color:#0b2545;margin:14px 0 4px 0">${esc(p.heading)}</div>` : ''}<div>${p.html}</div>`).join('')}
<p style="font-size:11px;color:#80868b;margin:24px 0 0 0">This is an automated email, sent when a new business deal moves to Agreement Sent in HubSpot.${d.source === 'summary' || d.source === 'fathom' ? ' The summary was written by AI from the meeting recording, so please check important details.' : ''}</p>
</div>`
  return { subject: `Congratulations! ${d.prospect} moved to Agreement Sent: Meeting Summary and Notes`, html }
}
