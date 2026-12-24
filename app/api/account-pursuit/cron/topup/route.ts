import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { topUpQueue, draftEveryone } from '@/lib/agents/topup'

// Top-up cron: writes a couple of first-touch drafts per call until the approval queue has enough emails in it.
// Called by GitHub Actions (.github/workflows/abm-topup.yml) in a loop each weekday morning.
// It only WRITES drafts that wait for approval. It never sends. FAILS CLOSED without CRON_SECRET.

export const maxDuration = 60

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  return req.headers.get('authorization') === `Bearer ${secret}`
}

async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = await createAdminClient()
  // ?all=1: one-off run that drafts a first email for every contact (not only one per firm)
  const everyone = req.nextUrl.searchParams.get('all') === '1'
  const result = everyone ? await draftEveryone(db, { maxNew: 3, budgetMs: 40_000 }) : await topUpQueue(db, { maxNew: 2, budgetMs: 38_000 })
  return NextResponse.json(result)
}

export const GET = run
export const POST = run
