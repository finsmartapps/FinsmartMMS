import { NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { createAuthAdminClient } from '@/lib/supabase/server'
import { buildDealEmail, dealsInAgreementSent, readDeal, shouldWait } from '@/lib/agreement-email'

// Emails the team when a new-business deal moves to Agreement Sent.
// Called every 5 minutes by the database timer in supabase/agreement_sent_email_migration.sql.
//
// Environment variables:
//   HUBSPOT_TOKEN             read-only HubSpot key
//   AGREEMENT_EMAIL_TO        recipients, comma separated; the deal owner is added automatically
//   AGREEMENT_EMAIL_SINCE     ISO time; deals that entered the stage earlier are ignored
//   AGREEMENT_EMAIL_ALERT_TO  told when emails keep failing; also the only recipient of ?test
//   CRON_SECRET               opens this route by hand (the timer uses its own key)
//
// ?preview=<deal id> returns the email as a web page. ?test=<deal id> sends it to AGREEMENT_EMAIL_ALERT_TO only.

export const maxDuration = 60

const JOB = 'agreement-sent'
const MAX_TRIES = 5
const list = (v?: string) => (v ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)

export async function GET(req: NextRequest) {
  const db = createAuthAdminClient()
  const { data: state, error: stateError } = await db.from('automation_keys').select('secret, fails').eq('name', JOB).maybeSingle()
  const auth = req.headers.get('authorization')
  const byHand = !!process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`
  if (!byHand && !(state?.secret && auth === `Bearer ${state.secret}`)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const now = new Date()
  const alertTo = list(process.env.AGREEMENT_EMAIL_ALERT_TO)
  const query = req.nextUrl.searchParams
  try {
    const token = process.env.HUBSPOT_TOKEN
    if (!token) throw new Error('HUBSPOT_TOKEN is not set')

    const one = query.get('preview') ?? query.get('test')
    if (one !== null) {
      if (!byHand || !/^\d+$/.test(one)) return NextResponse.json({ error: 'Not allowed' }, { status: 400 })
      const { subject, html } = buildDealEmail(await readDeal(token, one, now))
      if (query.has('preview')) return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      if (!alertTo.length) throw new Error('AGREEMENT_EMAIL_ALERT_TO is not set')
      await sendEmail({ to: alertTo, subject: `[TEST] ${subject}`, html })
      return NextResponse.json({ ok: true, test: true })
    }

    // Before the migration has run there is nowhere to record what was sent, so send nothing
    if (!state) return NextResponse.json({ ok: false, off: true, reason: stateError?.message ?? 'not set up' })
    const to = list(process.env.AGREEMENT_EMAIL_TO)
    const since = new Date(process.env.AGREEMENT_EMAIL_SINCE ?? '')
    if (!to.length || Number.isNaN(since.getTime())) throw new Error('AGREEMENT_EMAIL_TO or AGREEMENT_EMAIL_SINCE is not set')

    const deals = await dealsInAgreementSent(token, since)
    const { data: rows, error } = await db.from('deal_stage_emails').select('deal_id, status, attempts').in('deal_id', deals.map(d => d.id))
    if (error) throw new Error(`Database: ${error.message}`)
    const known = new Map((rows ?? []).map(r => [r.deal_id as string, r as { status: string; attempts: number }]))

    const result: Record<string, string> = {}
    for (const { id, name } of deals) {
      const before = known.get(id)
      if (before && (before.status !== 'failed' || before.attempts >= MAX_TRIES)) continue
      const attempts = (before?.attempts ?? 0) + 1
      const save = (fields: object) => db.from('deal_stage_emails').update({ ...fields, updated_at: new Date().toISOString() }).eq('deal_id', id)
      let claimed = false
      try {
        const deal = await readDeal(token, id, now)
        if (shouldWait(deal, now)) { result[id] = 'waiting for the meeting summary'; continue }

        // Claim the deal first: if two runs overlap, only one of them gets it
        const claim = before
          ? await db.from('deal_stage_emails').update({ status: 'sending', attempts }).eq('deal_id', id).eq('status', 'failed').select('deal_id')
          : await db.from('deal_stage_emails').insert({ deal_id: id, deal_name: name, status: 'sending' }).select('deal_id')
        if (claim.error || !claim.data?.length) { result[id] = 'taken by another run'; continue }
        claimed = true

        const recipients = [...new Set([...to, ...(deal.ownerEmail ? [deal.ownerEmail] : [])])]
        await sendEmail({ to: recipients, ...buildDealEmail(deal) })
        await save({ status: 'sent', source: deal.source, recipients, error: null })
        result[id] = `sent (${deal.source})`
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        console.error('agreement-sent:', id, message)
        result[id] = 'failed'
        if (!claimed) throw e
        await save({ status: 'failed', error: message.slice(0, 500) })
        if (attempts >= MAX_TRIES) await alert(alertTo, `The Agreement Sent email for "${name}" failed ${MAX_TRIES} times and will not be tried again.`, message)
      }
    }
    await db.from('automation_keys').update({ fails: 0, last_run: now.toISOString() }).eq('name', JOB)
    return NextResponse.json({ ok: true, checked: deals.length, result })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('agreement-sent:', message)
    if (state && query.size === 0) {
      const fails = state.fails + 1
      await db.from('automation_keys').update({ fails, last_run: now.toISOString() }).eq('name', JOB)
      if (fails === 6) await alert(alertTo, 'The check for deals moved to Agreement Sent has failed for about 30 minutes. It keeps trying.', message)
    }
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

async function alert(to: string[], text: string, reason: string) {
  if (!to.length) return
  const safe = (s: string) => s.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)
  await sendEmail({ to, subject: 'Agreement Sent email needs attention', html: `<p>${safe(text)}</p><p>Reason: ${safe(reason)}</p>` }).catch(() => {})
}
