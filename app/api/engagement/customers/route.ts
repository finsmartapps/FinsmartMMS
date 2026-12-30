import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { customerFirms, type FirmPerson } from '@/lib/engagement/customers'

// Which firms in the module are existing customers according to HubSpot. READ ONLY: the POSTs are HubSpot's search endpoint.
export const dynamic = 'force-dynamic'

async function search(type: 'contacts' | 'companies', property: string, values: string[], token: string): Promise<string[]> {
  const found: string[] = []
  for (let i = 0; i < values.length; i += 100) {
    let after: string | undefined
    do {
      const res = await fetch(`https://api.hubapi.com/crm/v3/objects/${type}/search`, {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: property, operator: 'IN', values: values.slice(i, i + 100) }, { propertyName: 'lifecyclestage', operator: 'EQ', value: 'customer' }] }], properties: [property], limit: 100, after }),
      })
      if (!res.ok) throw new Error(`HubSpot ${res.status}`)
      const page = await res.json()
      for (const r of page.results ?? []) if (r.properties?.[property]) found.push(String(r.properties[property]).toLowerCase())
      after = page.paging?.next?.after
    } while (after)
  }
  return found
}

export async function GET() {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
  const { data, error } = await db.from('eng_contacts').select('firm_id, email').not('email', 'is', null).limit(2000)   // access rules decide who can read it
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const token = process.env.HUBSPOT_TOKEN
  if (!token) return NextResponse.json({ error: 'HubSpot is not connected.' }, { status: 503 })
  try {
    return NextResponse.json({ firms: await customerFirms(data as FirmPerson[], (type, property, values) => search(type, property, values, token)) }, { headers: { 'Cache-Control': 'private, max-age=600' } })
  } catch {
    return NextResponse.json({ error: 'HubSpot could not be read right now.' }, { status: 502 })
  }
}
