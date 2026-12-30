import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Shows what HubSpot knows about a contact. READ ONLY: this module must never write to HubSpot.
// (The POST below is HubSpot's search endpoint, which only reads.)
const HS = 'https://api.hubapi.com'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
  const { data: c, error } = await db.from('eng_contacts').select('email').eq('id', id).maybeSingle()   // access rules decide who can read it
  if (error || !c) return NextResponse.json({ error: 'Contact not found.' }, { status: 404 })
  if (!c.email) return NextResponse.json({ error: 'Add an email address to look this person up in HubSpot.' }, { status: 422 })
  const token = process.env.HUBSPOT_TOKEN
  if (!token) return NextResponse.json({ error: 'HubSpot is not connected.' }, { status: 503 })
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  try {
    const res = await fetch(`${HS}/crm/v3/objects/contacts/search`, {
      method: 'POST', headers, signal: AbortSignal.timeout(10_000), cache: 'no-store',
      body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: c.email }] }], properties: ['hubspot_owner_id', 'lifecyclestage', 'notes_last_contacted', 'num_notes'], limit: 1 }),
    })
    if (!res.ok) return NextResponse.json({ error: 'HubSpot could not be read right now.' }, { status: 502 })
    const hit = (await res.json()).results?.[0], p = hit?.properties
    if (!p) return NextResponse.json({ found: false })
    let owner: string | null = null
    if (p.hubspot_owner_id) {
      const o = await fetch(`${HS}/crm/v3/owners/${encodeURIComponent(p.hubspot_owner_id)}`, { headers, signal: AbortSignal.timeout(8_000), cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
      owner = o ? [o.firstName, o.lastName].filter(Boolean).join(' ') || o.email : 'Unknown owner'
    }
    const stage = p.lifecyclestage ? String(p.lifecyclestage).replace(/^\d+$/, 'Custom stage') : null
    return NextResponse.json({ found: true, owner, stage, lastContacted: p.notes_last_contacted ?? null, notes: Number(p.num_notes ?? 0), url: typeof hit.url === 'string' ? hit.url : null })
  } catch {
    return NextResponse.json({ error: 'HubSpot did not answer. Try again later.' }, { status: 504 })
  }
}
