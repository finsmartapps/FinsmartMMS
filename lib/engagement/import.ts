// Reads a contact list spreadsheet (Boomer's Circle, IPA and similar lists) into firms and contacts.
export interface ImportContact {
  name: string; firm: string; title: string | null; email: string | null; linkedin_url: string | null; phone: string | null; location: string | null
  state: string | null; tier: string | null; hold: string | null; role_group: string; priority: 'high' | 'normal' | 'low'
}
const HEADERS: Record<string, string[]> = {
  name: ['name', 'fullname', 'contactname'], first: ['firstname'], last: ['lastname'], title: ['titledesignation', 'title', 'jobtitle', 'designation'],
  firm: ['companyname', 'company', 'firm', 'firmname'], email: ['email', 'emailaddress'], linkedin: ['linkedin', 'linkedinurl', 'contactslinkedin', 'linkedinprofile'],
  phone: ['phone', 'phonenumber', 'directnumber'], location: ['citystate', 'location', 'state'], tier: ['abmtier', 'tier'], flag: ['dataflag'],
}
const norm = (h: unknown) => String(h ?? '').toLowerCase().replace(/[^a-z]/g, '')
const clean = (v: unknown) => { const s = String(v ?? '').replace(/\uFFFD/g, '').replace(/\s+/g, ' ').trim(); return s === '' || s === '-' || s === '—' ? null : s }

export function roleOf(title: string | null): string {
  const t = (title ?? '').toLowerCase()
  if (/\b(people|human|hr|talent|recruit\w*|chro)\b/.test(t)) return 'chro'
  if (/\btax\b/.test(t)) return 'tax_leader'
  if (/\b(cas|client accounting|client advisory)\b/.test(t)) return 'cas_leader'
  if (/\b(coo|chief operating|managing (partner|director|shareholder|principal)|ceo|chief executive)\b/.test(t)) return 'coo_mp'
  if (/\b(operations|integration)\b/.test(t)) return 'operating_leader'
  return 'other'
}

export function parseContacts(rows: unknown[][]): { contacts: ImportContact[]; skipped: string[]; error?: string } {
  const at = rows.findIndex(r => { const n = (r ?? []).map(norm); return HEADERS.firm.some(h => n.includes(h)) && (HEADERS.name.some(h => n.includes(h)) || n.includes('firstname')) })
  if (at < 0) return { contacts: [], skipped: [], error: 'Could not find a header row with a name column and a company column.' }
  const head = rows[at].map(norm)
  const col = (k: string) => { for (const h of HEADERS[k]) { const i = head.indexOf(h); if (i >= 0) return i } return -1 }
  const idx = Object.fromEntries(Object.keys(HEADERS).map(k => [k, col(k)]))
  const get = (r: unknown[], k: string) => (idx[k] < 0 ? null : clean(r[idx[k]]))
  const contacts: ImportContact[] = [], skipped: string[] = [], seen = new Set<string>()
  for (const r of rows.slice(at + 1)) {
    if (!r?.some(v => clean(v))) continue
    const name = get(r, 'name') ?? clean([get(r, 'first'), get(r, 'last')].filter(Boolean).join(' ')), firm = get(r, 'firm')
    if (!name || !firm) { skipped.push(`${name ?? firm ?? 'A row'}: name or company missing`); continue }
    const rawEmail = get(r, 'email')?.toLowerCase() ?? null
    const email = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : null
    const key = email ?? `${name}|${firm}`.toLowerCase()
    if (seen.has(key)) { skipped.push(`${name}: listed twice`); continue }
    seen.add(key)
    const title = get(r, 'title'), tier = get(r, 'tier'), flag = get(r, 'flag')
    const location = get(r, 'location')?.replace(/,\s*nan$/i, '') ?? null
    const hold = /^hold/i.test(tier ?? '') ? (flag ?? 'On hold in the source list') : null
    contacts.push({
      name, firm, title, email, linkedin_url: get(r, 'linkedin')?.replace(/\s/g, '') ?? null, phone: get(r, 'phone'), location,
      state: location?.match(/,\s*([A-Z]{2})$/)?.[1] ?? null, tier, hold, role_group: roleOf(title),
      priority: /tier 1/i.test(tier ?? '') ? 'high' : /tier 3/i.test(tier ?? '') ? 'low' : 'normal',
    })
  }
  return { contacts, skipped }
}

/** Batches of 20, highest priority first, in list order. On-hold people get no batch. */
export function assignBatches<T extends { firm: string; priority: string; hold: string | null }>(list: T[], start: number, size = 20): (T & { batch: number | null })[] {
  const rank = { high: 0, normal: 1, low: 2 } as Record<string, number>
  const order = list.map((c, i) => ({ c, i })).filter(x => !x.c.hold).sort((a, b) => rank[a.c.priority] - rank[b.c.priority] || a.i - b.i)
  const batch = new Map(order.map((x, n) => [x.i, start + Math.floor(n / size)]))
  return list.map((c, i) => ({ ...c, batch: batch.get(i) ?? null }))
}
