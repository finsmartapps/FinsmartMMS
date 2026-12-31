// HubSpot lookups for the Claude connector. READ ONLY: the POST is HubSpot's search endpoint, nothing here writes.
const HS = 'https://api.hubapi.com'
export const HUBSPOT_MAX = 10

const PROPS = {
  contacts: ['firstname', 'lastname', 'email', 'phone', 'jobtitle', 'company', 'lifecyclestage', 'hubspot_owner_id', 'notes_last_contacted'],
  companies: ['name', 'domain', 'phone', 'city', 'state', 'country', 'industry', 'numberofemployees', 'lifecyclestage', 'hubspot_owner_id', 'notes_last_contacted'],
}
export type HubspotType = keyof typeof PROPS

async function hs(path: string, body?: unknown) {
  const token = process.env.HUBSPOT_TOKEN
  if (!token) throw new Error('HubSpot is not connected.')
  const res = await fetch(HS + path, {
    method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new Error('HubSpot did not answer. Try again later.') })
  if (!res.ok) throw new Error(res.status === 429 ? 'HubSpot is busy. Try again in a minute.' : 'HubSpot could not be read right now.')
  return res.json()
}

// Owner and stage names change rarely, so they are kept for ten minutes.
const cache = new Map<string, { at: number; names: Map<string, string> }>()
async function names(key: string, load: () => Promise<[string, string][]>) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 600_000) return hit.names
  try {
    const fresh = new Map(await load())
    cache.set(key, { at: Date.now(), names: fresh })
    return fresh
  } catch { return hit?.names ?? new Map<string, string>() }
}
type Owner = { id: string; firstName?: string; lastName?: string; email?: string }
const ownerNames = () => names('owners', async () => ((await hs('/crm/v3/owners?limit=500')).results as Owner[]).map(o => [String(o.id), [o.firstName, o.lastName].filter(Boolean).join(' ') || o.email || 'Unknown owner']))
const stageNames = (type: HubspotType) => names(`stage:${type}`, async () => ((await hs(`/crm/v3/properties/${type}/lifecyclestage`)).options as { value: string; label: string }[]).map(o => [o.value, o.label]))

export async function searchHubspot(type: HubspotType, query: string) {
  const [page, owners, stages] = await Promise.all([
    hs(`/crm/v3/objects/${type}/search`, { query, properties: PROPS[type], limit: HUBSPOT_MAX }), ownerNames(), stageNames(type),
  ])
  const rows = (page.results ?? []) as { id: string; url?: string; properties: Record<string, string | null> }[]
  return {
    total: Number(page.total ?? rows.length),
    results: rows.map(({ properties: p, url }) => ({
      name: type === 'contacts' ? [p.firstname, p.lastname].filter(Boolean).join(' ') || null : p.name,
      ...(type === 'contacts'
        ? { title: p.jobtitle, company: p.company, email: p.email }
        : { domain: p.domain, city: p.city, state: p.state, country: p.country, industry: p.industry, employees: p.numberofemployees }),
      phone: p.phone, stage: p.lifecyclestage ? stages.get(p.lifecyclestage) ?? p.lifecyclestage : null,
      owner: p.hubspot_owner_id ? owners.get(p.hubspot_owner_id) ?? 'Unknown owner' : null,
      last_contacted: p.notes_last_contacted, link: url ?? null,
    })),
  }
}
