// Daily top-up: keep the approval queue stocked so the sender always has approved emails to send.
// Writes FIRST-TOUCH drafts (status pending_approval) for firms we have never emailed. It NEVER sends anything.
// One call only has ~60 seconds on Vercel, so it writes a couple of drafts per call and the workflow calls it repeatedly.

import { createEmailDraft } from './draft-service'
import { ensureResearch } from './research-service'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any

export const TOPUP_TARGET = Number(process.env.ABM_TOPUP_TARGET || 30)

const TIER_RANK: Record<string, number> = { A: 0, B: 1, C: 2 }
const seniorRank = (job: string | null) => (/(owner|founder|partner|ceo|president|principal|managing|coo|cfo|director)/i.test(job ?? '') ? 0 : 1)

export interface TopupResult {
  stock: number
  target: number
  created: { firm: string; contact: string; qa: number | null }[]
  failed: { firm: string; error: string }[]
  done: boolean
  note: string
}

export async function topUpQueue(db: Db, opts: { maxNew?: number; budgetMs?: number } = {}): Promise<TopupResult> {
  const started = Date.now()
  const maxNew = opts.maxNew ?? 2
  const budgetMs = opts.budgetMs ?? 40_000

  const { count } = await db.from('abm_drafts').select('id', { count: 'exact', head: true })
    .eq('channel', 'email').in('status', ['pending_approval', 'approved'])
  const stock = count ?? 0
  if (stock >= TOPUP_TARGET) return { stock, target: TOPUP_TARGET, created: [], failed: [], done: true, note: 'queue already stocked' }

  // Firms that already have any draft are left to the follow-up scheduler.
  const { data: existing } = await db.from('abm_drafts').select('contact_id, account_id')
  const doneContacts = new Set((existing ?? []).map((d: any) => d.contact_id))
  const doneAccounts = new Set((existing ?? []).map((d: any) => d.account_id))

  const { data: accounts } = await db.from('abm_accounts').select('*').in('status', ['target', 'engaged'])
  const acc = new Map<string, any>((accounts ?? []).map((a: any) => [a.id, a]))
  const { data: contacts } = await db.from('abm_contacts')
    .select('id,account_id,first_name,last_name,job_title,email,email_status,do_not_contact,owner_id').not('email', 'is', null).limit(5000)

  const byAcc = new Map<string, any[]>()
  for (const c of contacts ?? []) {
    if (c.do_not_contact || c.email_status === 'bounced' || doneContacts.has(c.id) || doneAccounts.has(c.account_id) || !acc.has(c.account_id)) continue
    if (!byAcc.has(c.account_id)) byAcc.set(c.account_id, [])
    byAcc.get(c.account_id)!.push(c)
  }
  const picks = [...byAcc.entries()]
    .map(([id, cs]) => ({ a: acc.get(id)!, c: cs.sort((x, y) => seniorRank(x.job_title) - seniorRank(y.job_title))[0] }))
    .sort((x, y) => (TIER_RANK[x.a.tier ?? ''] ?? 3) - (TIER_RANK[y.a.tier ?? ''] ?? 3) || (y.a.fit_score ?? 0) - (x.a.fit_score ?? 0))

  const created: TopupResult['created'] = []
  const failed: TopupResult['failed'] = []
  for (const p of picks) {
    if (created.length >= maxNew || stock + created.length >= TOPUP_TARGET) break
    if (Date.now() - started > budgetMs) break
    try {
      if (await ensureResearch(db, p.a, p.c) === 'researched') break   // uses most of a call; the email is written on the next one
      const { draft } = await createEmailDraft(db, p.c.id, { step: 1 })
      created.push({ firm: p.a.name, contact: `${p.c.first_name} ${p.c.last_name ?? ''}`.trim(), qa: draft.qa_score ?? null })
    } catch (e) {
      failed.push({ firm: p.a.name, error: e instanceof Error ? e.message : String(e) })
      if (failed.length >= 3) break
    }
  }
  const now = stock + created.length
  const noMoreFirms = picks.length === 0
  return {
    stock: now, target: TOPUP_TARGET, created, failed,
    done: now >= TOPUP_TARGET || noMoreFirms || failed.length >= 3,
    note: noMoreFirms ? 'no uncontacted firms left' : `${created.length} new draft(s) waiting for approval`,
  }
}

// One-off "draft everyone" run: first-touch drafts for EVERY contact with an email who has no first-touch draft yet,
// not just one person per firm, regardless of how full the queue is. Still only WRITES drafts that wait for approval.
// Order: Tier A first, then by fit score, senior roles first within a firm.
export async function draftEveryone(db: Db, opts: { maxNew?: number; budgetMs?: number } = {}): Promise<TopupResult & { remaining: number }> {
  const started = Date.now()
  const maxNew = opts.maxNew ?? 3
  const budgetMs = opts.budgetMs ?? 42_000

  const { data: existing } = await db.from('abm_drafts').select('contact_id').eq('channel', 'email').eq('sequence_step', 1)
  const hasFirst = new Set((existing ?? []).map((d: any) => d.contact_id))

  const { data: accounts } = await db.from('abm_accounts').select('*').in('status', ['target', 'engaged'])
  const acc = new Map<string, any>((accounts ?? []).map((a: any) => [a.id, a]))
  const { data: contacts } = await db.from('abm_contacts')
    .select('id,account_id,first_name,last_name,job_title,email,email_status,do_not_contact,conversation_stage,owner_id').not('email', 'is', null).limit(5000)

  const todo = (contacts ?? [])
    .filter((c: any) => !c.do_not_contact && c.email_status !== 'bounced' && !hasFirst.has(c.id) && acc.has(c.account_id) && !['replied', 'in_conversation', 'meeting_booked'].includes(c.conversation_stage))
    .map((c: any) => ({ a: acc.get(c.account_id), c }))
    .sort((x: any, y: any) => (TIER_RANK[x.a.tier ?? ''] ?? 3) - (TIER_RANK[y.a.tier ?? ''] ?? 3) || (y.a.fit_score ?? 0) - (x.a.fit_score ?? 0) || seniorRank(x.c.job_title) - seniorRank(y.c.job_title))

  const created: TopupResult['created'] = []
  const failed: TopupResult['failed'] = []
  for (const p of todo) {
    if (created.length >= maxNew || Date.now() - started > budgetMs) break
    try {
      if (await ensureResearch(db, p.a, p.c) === 'researched') break   // uses most of a call; the email is written on the next one
      const { draft } = await createEmailDraft(db, p.c.id, { step: 1 })
      created.push({ firm: p.a.name, contact: `${p.c.first_name} ${p.c.last_name ?? ''}`.trim(), qa: draft.qa_score ?? null })
    } catch (e) {
      failed.push({ firm: p.a.name, error: e instanceof Error ? e.message : String(e) })
      if (failed.length >= 3) break
    }
  }
  const remaining = Math.max(0, todo.length - created.length - failed.length)
  return {
    stock: 0, target: 0, created, failed, remaining,
    done: remaining === 0 || failed.length >= 3,
    note: `${created.length} drafted, ${remaining} contact(s) still to draft`,
  }
}
