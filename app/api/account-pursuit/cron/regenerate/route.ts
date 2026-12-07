import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { createEmailDraft } from '@/lib/agents/draft-service'

// Re-writes unsent drafts with the current writer (new CTA, Regards, signature). The new draft waits for approval;
// the old one is marked rejected ("replaced"). Never sends. FAILS CLOSED without CRON_SECRET.
// POST { "ids": ["<draft id>", ...] }  (keep to 2-3 ids per call, each draft takes several seconds)

export const maxDuration = 60

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  return req.headers.get('authorization') === `Bearer ${secret}`
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const ids: string[] = Array.isArray(body.ids) ? body.ids.slice(0, 3) : []
  const db = await createAdminClient()
  const out: { id: string; ok: boolean; newId?: string; error?: string }[] = []
  for (const id of ids) {
    const { data: old } = await db.from('abm_drafts').select('id, contact_id, sequence_step, status, channel').eq('id', id).single()
    if (!old || old.channel !== 'email' || !['approved', 'pending_approval'].includes(old.status)) {
      out.push({ id, ok: false, error: 'not an unsent email draft' })
      continue
    }
    try {
      const { draft } = await createEmailDraft(db, old.contact_id, { step: old.sequence_step })
      await db.from('abm_drafts').update({ status: 'rejected', send_error: 'replaced by a regenerated draft' }).eq('id', old.id)
      out.push({ id, ok: true, newId: draft.id })
    } catch (e) {
      out.push({ id, ok: false, error: e instanceof Error ? e.message : 'failed' })
    }
  }
  return NextResponse.json({ results: out })
}
