// Makes sure a firm has been researched before any automatic email is written to it.
// Used by the follow-up scheduler and the first-email top-up (service role).

import { runResearch, type ResearchResult } from './researcher'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any

const FRESH_DAYS = 30          // same window the draft writer reads
const RETRY_DAYS = 3           // nothing found: do not hammer the site and the free AI quota, try again later
const TIME_LIMIT_MS = 42_000   // the route has 60s; a run that is killed would leave no record and repeat forever

// 'ready': usable research exists, or we tried recently and found nothing. 'researched': a run just happened,
// which uses most of a 60s call, so the caller should write the email on its next call.
export async function ensureResearch(db: Db, account: any, contact: any): Promise<'ready' | 'researched'> {
  const since = new Date(Date.now() - FRESH_DAYS * 86_400_000).toISOString()
  const { data: rows, error } = await db.from('abm_research').select('facts, created_at').eq('account_id', account.id).gte('created_at', since)
  if (error) throw new Error(`could not read research: ${error.message}`)
  const retryAfter = Date.now() - RETRY_DAYS * 86_400_000
  if ((rows ?? []).some((r: any) => (r.facts ?? []).length > 0 || new Date(r.created_at).getTime() > retryAfter)) return 'ready'

  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<ResearchResult>(resolve => {
    timer = setTimeout(() => resolve({ facts: [], sources: [], status: 'failed', note: 'took too long, stopped' }), TIME_LIMIT_MS)
  })
  const r = await Promise.race([
    runResearch(account, contact).catch((e): ResearchResult => ({ facts: [], sources: [], status: 'failed', note: String((e as Error).message).slice(0, 200) })),
    timeout,
  ])
  clearTimeout(timer)
  const { error: insErr } = await db.from('abm_research').insert({
    account_id: account.id, contact_id: contact.id, owner_id: contact.owner_id ?? null,
    facts: r.facts, sources: r.sources, status: r.status, note: r.note,
  })
  if (insErr) throw new Error(`could not save research: ${insErr.message}`)
  return 'researched'
}
