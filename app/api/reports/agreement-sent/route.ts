import { timingSafeEqual } from 'node:crypto'
import { after, NextRequest, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { createAuthAdminClient } from '@/lib/supabase/server'
import { AGREEMENT_SENT, buildDealEmail, dealsInAgreementSent, readDeal } from '@/lib/agreement-email'

// Emails the team when a new-business deal moves to Agreement Sent.
//
// POST  HubSpot calls this the moment a deal changes stage (webhook of the HubSpot app "Deal stage alerts").
//       The message is only a hint: the deal is read again from HubSpot before anything is sent.
// GET   once a day (vercel.json), sends for any deal whose alert was missed or failed.
//       ?preview=<deal id> returns the email as a web page. ?test=<deal id> sends it to AGREEMENT_EMAIL_ALERT_TO only.
//
// What was sent is kept as one small file per deal in a private Supabase storage bucket.
//
// Environment variables:
//   HUBSPOT_TOKEN             read-only HubSpot key
//   AGREEMENT_WEBHOOK_KEY     random text at the end of the webhook address (?key=...)
//   AGREEMENT_EMAIL_TO        recipients, comma separated; the deal owner is added. Nothing is sent while this is empty.
//   AGREEMENT_EMAIL_SINCE     ISO time; the daily run ignores deals that entered the stage earlier
//   AGREEMENT_EMAIL_ALERT_TO  told when an email could not be sent
//   CRON_SECRET               opens GET

export const maxDuration = 60

const BUCKET = 'automation-state'
const list = (v?: string) => (v ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
const text = (e: unknown) => e instanceof Error ? e.message : String(e)
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

function hubspotToken() {
  if (!process.env.HUBSPOT_TOKEN) throw new Error('HUBSPOT_TOKEN is not set')
  return process.env.HUBSPOT_TOKEN
}

/** One marker file per deal. Creating it fails when it exists, so two runs can never both send. */
async function claim(id: string, name: string) {
  const store = createAuthAdminClient().storage
  const file = `agreement-sent/${id}.json`
  const body = (data: object) => new Blob([JSON.stringify({ deal: name, at: new Date().toISOString(), ...data })], { type: 'application/json' })
  const create = () => store.from(BUCKET).upload(file, body({ status: 'sending' }), { upsert: false })
  let { error } = await create()
  if (error && /bucket not found/i.test(error.message)) {
    await store.createBucket(BUCKET, { public: false })
    ;({ error } = await create())
  }
  if (error) {
    if (/exists|duplicate/i.test(error.message)) return null
    throw new Error(`Storage: ${error.message}`)
  }
  return {
    sent: (data: object) => store.from(BUCKET).upload(file, body({ status: 'sent', ...data }), { upsert: true }),
    release: () => store.from(BUCKET).remove([file]),
  }
}

async function emailDeal(id: string): Promise<string> {
  const to = list(process.env.AGREEMENT_EMAIL_TO)
  if (!to.length) return 'switched off'
  const deal = await readDeal(hubspotToken(), id, new Date())
  if (!deal.qualifies) return 'not a new business deal at Agreement Sent'
  const marker = await claim(id, deal.name)
  if (!marker) return 'already sent'
  const recipients = [...new Set([...to, ...(deal.ownerEmail ? [deal.ownerEmail] : [])])]
  try {
    await sendEmail({ to: recipients, ...buildDealEmail(deal) })
  } catch (e) {
    await marker.release() // the daily run tries again
    throw e
  }
  await marker.sent({ source: deal.source, recipients })
  return `sent (${deal.source})`
}

async function alert(what: string, reason: string) {
  console.error('agreement-sent:', what, reason)
  const to = list(process.env.AGREEMENT_EMAIL_ALERT_TO)
  const safe = (s: string) => s.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)
  if (to.length) {
    await sendEmail({
      to, subject: 'Agreement Sent email could not be sent',
      html: `<p>${safe(what)}</p><p>Reason: ${safe(reason)}</p><p>It is tried again once a day.</p>`,
    }).catch(() => {})
  }
}

type StageEvent = { objectId?: number | string; propertyName?: string; propertyValue?: string }

export async function POST(req: NextRequest) {
  const key = process.env.AGREEMENT_WEBHOOK_KEY
  if (!key || !same(req.nextUrl.searchParams.get('key') ?? '', key)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await req.json().catch(() => null)) as StageEvent | StageEvent[] | null
  const ids = [...new Set((Array.isArray(body) ? body : [body])
    .filter(e => e?.propertyName === 'dealstage' && e.propertyValue === AGREEMENT_SENT)
    .map(e => String(e!.objectId)).filter(id => /^\d+$/.test(id)))]

  // Answer HubSpot at once, then do the work
  if (ids.length) {
    after(async () => {
      for (const id of ids) {
        await emailDeal(id).then(r => console.log('agreement-sent:', id, r), e => alert(`HubSpot deal ${id} moved to Agreement Sent.`, text(e)))
      }
    })
  }
  return NextResponse.json({ ok: true, deals: ids.length })
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const query = req.nextUrl.searchParams
  const one = query.get('preview') ?? query.get('test')
  try {
    if (one !== null) {
      if (!/^\d+$/.test(one)) return NextResponse.json({ error: 'A deal id is needed' }, { status: 400 })
      const { subject, html } = buildDealEmail(await readDeal(hubspotToken(), one, new Date()))
      if (query.has('preview')) return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      const to = list(process.env.AGREEMENT_EMAIL_ALERT_TO)
      if (!to.length) throw new Error('AGREEMENT_EMAIL_ALERT_TO is not set')
      await sendEmail({ to, subject: `[TEST] ${subject}`, html })
      return NextResponse.json({ ok: true, test: true })
    }

    const since = new Date(process.env.AGREEMENT_EMAIL_SINCE ?? '')
    if (Number.isNaN(since.getTime())) throw new Error('AGREEMENT_EMAIL_SINCE is not set')
    const result: Record<string, string> = {}
    for (const { id, name } of await dealsInAgreementSent(hubspotToken(), since)) {
      result[id] = await emailDeal(id).catch(async e => { await alert(`Deal "${name}" is at Agreement Sent.`, text(e)); return 'failed' })
    }
    return NextResponse.json({ ok: true, result })
  } catch (e) {
    if (one === null) await alert('The daily check for deals at Agreement Sent did not run.', text(e))
    return NextResponse.json({ error: text(e) }, { status: 500 })
  }
}
