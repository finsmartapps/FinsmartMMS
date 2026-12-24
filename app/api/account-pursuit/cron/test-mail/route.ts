import { NextRequest, NextResponse } from 'next/server'
import { sendPlain, mailerConfigured, mailerFromAddress } from '@/lib/agents/mailer'
import { htmlFromPlain } from '@/lib/agents/signature'

// Sends ONE plain delivery-test email through the outreach mailer, to our own test addresses only
// (ABM_TEST_EMAIL, a finsmartaccounting.com address, or a mail-tester.com test address). FAILS CLOSED without CRON_SECRET.
export const maxDuration = 30

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const to = (new URL(req.url).searchParams.get('to') ?? '').trim().toLowerCase()
  const allowed = to === (process.env.ABM_TEST_EMAIL ?? '').toLowerCase() || to.endsWith('@finsmartaccounting.com') || /^test-[a-z0-9]+@srv1\.mail-tester\.com$/.test(to)
  if (!to || !allowed) return NextResponse.json({ error: 'to must be the test address, a finsmartaccounting.com address or a mail-tester.com test address' }, { status: 400 })
  if (!mailerConfigured()) return NextResponse.json({ error: 'mailer not configured' }, { status: 503 })
  try {
    const real = new URL(req.url).searchParams.get('real') === '1'   // ?real=1 sends a realistic first email (with signature) for spam scoring
    const text = real
      ? 'Hi Alex,\n\nQuick question: how is your firm planning tax-season capacity this year?\n\nWe help CPA firms add trained US tax and bookkeeping staff without hiring in-house. If it is useful, I can share how a few firms of your size use us.\n\nWould a short call next week make sense?\n\nPiyush Devnani\nSr. Business Strategist\nFinsmart Accounting'
      : 'Hi,\n\nThis is a delivery test of our sending setup. No action needed.\n\nPiyush Devnani\nFinsmart Accounting'
    const r = await sendPlain({
      to, subject: real ? 'Tax season capacity at your firm' : 'Quick question about your firm', text,
      html: real ? htmlFromPlain(text, 'Piyush Devnani') : undefined,
      fromName: 'Piyush Devnani',
    })
    return NextResponse.json({ ok: true, from: mailerFromAddress(), messageId: r.messageId })
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message.slice(0, 300) }, { status: 500 })
  }
}
