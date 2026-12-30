import { NextRequest, NextResponse } from 'next/server'
import { withRunLog } from '@/lib/automation-log'
import { createAdminClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/email'
import { todayIST, type Contact, type Team } from '@/lib/engagement/core'
import { buildDigest, type DigestDraft, type DigestPerson } from '@/lib/engagement/digest'

// Weekday morning reminder for the ABM Engagement module (schedule in vercel.json). ?preview=1 sends nothing.
export const dynamic = 'force-dynamic'

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const db = await createAdminClient(), today = todayIST()
  const [c, d, t, p] = await Promise.all([
    db.from('eng_contacts').select('*, firm:eng_firms(name)').lte('next_action_date', today),
    db.from('eng_drafts').select('id, title, status, created_by').in('status', ['in_review', 'changes', 'approved']),
    db.from('eng_settings').select('approver_id, engager_id, researcher_id').eq('id', 1).single(),
    db.from('profiles').select('id, name, email').eq('is_active', true).eq('has_engagement', true),
  ])
  const bad = c.error ?? d.error ?? t.error ?? p.error
  if (bad) return NextResponse.json({ error: bad.message }, { status: 500 })
  const mails = buildDigest(c.data as unknown as Contact[], d.data as DigestDraft[], t.data as Team, p.data as DigestPerson[], today, process.env.NEXT_PUBLIC_APP_URL || 'https://finsmart-mms-hazel.vercel.app')
  if (new URL(req.url).searchParams.get('preview') === '1') return NextResponse.json({ preview: mails.map(m => ({ to: m.to, subject: m.subject })) })
  let failed = 0
  for (const m of mails) try { await sendEmail(m) } catch { failed++ }
  return NextResponse.json(failed ? { error: `${failed} of ${mails.length} emails could not be sent` } : { ok: true, emailed: mails.length }, { status: failed ? 500 : 200 })
}
export const GET = withRunLog('engagement-digest', run)
