export interface FirmPerson { firm_id: string; email: string }
type Search = (type: 'contacts' | 'companies', property: string, values: string[]) => Promise<string[]>

const SHARED = /^(gmail|googlemail|yahoo|outlook|hotmail|live|msn|icloud|me|aol|comcast|protonmail|proton)\./

/** A firm is an existing customer when HubSpot marks the company, or anyone we list there, as a customer. */
export async function customerFirms(people: FirmPerson[], search: Search): Promise<string[]> {
  const list = people.map(p => ({ firm: p.firm_id, email: p.email.trim().toLowerCase() })).filter(p => p.email.includes('@'))
  const domain = (e: string) => e.split('@')[1]
  const emails = [...new Set(list.map(p => p.email))], domains = [...new Set(emails.map(domain))].filter(d => !SHARED.test(d))
  const [people_, companies] = [new Set(await search('contacts', 'email', emails)), new Set(await search('companies', 'domain', domains))]
  return [...new Set(list.filter(p => people_.has(p.email) || companies.has(domain(p.email))).map(p => p.firm))]
}
