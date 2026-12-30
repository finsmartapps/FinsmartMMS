// Hands a warm reply over to the sales reps in HubSpot: finds or creates the contact, writes ONE note with the whole
// email conversation (so the rep knows what was said and what came back) and creates a task for the rep, due today.
// Needs a HubSpot key with write access (contacts, notes, tasks). If the key is read-only this fails softly and the
// owner still gets the alert email and the in-app "Reply today" step.

import { logRun } from '@/lib/automation-log'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any

export interface HandoffResult { ok: boolean; note: string }

const HS = 'https://api.hubapi.com'
const SHARED_OWNERS = ['159146718', '159406794'] // the shared company accounts (connect@, smartaccounting@), not a rep
const esc = (s: string) => s.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)

async function hs(token: string, path: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${HS}${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  let json: any = null
  try { json = text ? JSON.parse(text) : null } catch { /* not json */ }
  return { ok: res.ok, status: res.status, json, text }
}

async function hubspotOwnerId(token: string, db: Db, profileId: string | null): Promise<string | undefined> {
  if (!profileId) return undefined
  const { data: p } = await db.from('profiles').select('email').eq('id', profileId).single()
  if (!p?.email) return undefined
  const r = await hs(token, `/crm/v3/owners?email=${encodeURIComponent(p.email)}&limit=1`)
  return r.json?.results?.[0]?.id
}

export async function handoffToHubSpot(db: Db, contact: any, account: any, cls: string, summary: string): Promise<HandoffResult> {
  const token = process.env.HUBSPOT_TOKEN
  if (!token) return { ok: false, note: 'HUBSPOT_TOKEN is not set' }
  if (!contact.email) return { ok: false, note: 'contact has no email address' }
  const name = `${contact.first_name} ${contact.last_name ?? ''}`.trim()
  try {
    const ownerId = await hubspotOwnerId(token, db, contact.owner_id)

    // 1) find or create the contact
    const found = await hs(token, '/crm/v3/objects/contacts/search', { filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: contact.email }] }], properties: ['hubspot_owner_id'], limit: 1 })
    if (!found.ok) return { ok: false, note: found.status === 403 ? 'HubSpot key has no access to contacts' : `HubSpot contact search failed (${found.status})` }
    let contactId: string | undefined = found.json?.results?.[0]?.id
    if (!contactId) {
      const created = await hs(token, '/crm/v3/objects/contacts', { properties: {
        email: contact.email, firstname: contact.first_name, lastname: contact.last_name ?? '', jobtitle: contact.job_title ?? '',
        company: account?.name ?? '', ...(ownerId ? { hubspot_owner_id: ownerId } : {}),
      } })
      if (!created.ok) return { ok: false, note: created.status === 403 ? 'HubSpot key is read-only: add write access for contacts, notes and tasks' : `HubSpot could not create the contact (${created.status})` }
      contactId = created.json.id
    } else if (ownerId) {
      // Give the contact to the rep so it shows up in their HubSpot, unless a named rep already owns it.
      const current: string | undefined = found.json?.results?.[0]?.properties?.hubspot_owner_id || undefined
      if (!current || SHARED_OWNERS.includes(current)) {
        await hs(token, `/crm/v3/objects/contacts/${contactId}`, { properties: { hubspot_owner_id: ownerId } }, 'PATCH')
      }
    }

    // 2) one note with the whole conversation
    const { data: msgs } = await db.from('abm_messages').select('direction, channel, subject, body, occurred_at').eq('contact_id', contact.id).eq('channel', 'email').order('occurred_at', { ascending: true })
    const thread = (msgs ?? []).map((m: any) => `<p><b>${m.direction === 'sent' ? 'We wrote' : `${esc(name)} wrote`}</b> · ${new Date(m.occurred_at).toISOString().slice(0, 10)}${m.subject ? ` · ${esc(m.subject)}` : ''}<br>${esc(String(m.body ?? '')).slice(0, 1500).replace(/\n/g, '<br>')}</p>`).join('<hr>')
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://finsmart-mms-hazel.vercel.app'
    const noteBody = `<p><b>Outreach reply (${esc(cls)}):</b> ${esc(summary)}</p><p>Account: ${esc(account?.name ?? '')}. Full conversation in the app: ${appUrl}/account-pursuit/contacts/${contact.id}</p><hr>${thread}`
    const note = await hs(token, '/crm/v3/objects/notes', {
      properties: { hs_note_body: noteBody, hs_timestamp: new Date().toISOString(), ...(ownerId ? { hubspot_owner_id: ownerId } : {}) },
      associations: [{ to: { id: contactId }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 202 }] }],
    })
    if (!note.ok) return { ok: false, note: `contact ok but the note failed (${note.status})` }

    // 3) a task for the rep, due now
    const label = cls === 'interested' ? 'interested' : cls === 'question' ? 'asked a question' : cls === 'referral' ? 'referred someone' : 'replied'
    const task = await hs(token, '/crm/v3/objects/tasks', {
      properties: {
        hs_task_subject: `Reply to ${name} (${account?.name ?? ''}): ${label}`,
        hs_task_body: `${summary}\n\nThe full email history is in the note on this contact.`,
        hs_task_status: 'NOT_STARTED', hs_task_priority: 'HIGH', hs_timestamp: new Date().toISOString(),
        ...(ownerId ? { hubspot_owner_id: ownerId } : {}),
      },
      associations: [{ to: { id: contactId }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 204 }] }],
    })
    if (!task.ok) return { ok: false, note: `note saved, task failed (${task.status})` }
    return { ok: true, note: `HubSpot task and note created for ${name}` }
  } catch (e) {
    return { ok: false, note: `HubSpot handoff error: ${(e as Error).message.slice(0, 120)}` }
  }
}

export async function handoffAndLog(db: Db, contact: any, account: any, cls: string, summary: string) {
  const started = Date.now()
  const r = await handoffToHubSpot(db, contact, account, cls, summary)
  await logRun('abm-handoff', r.ok ? 'ok' : 'failed', r.note, Date.now() - started)
  return r
}
