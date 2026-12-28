import { NextRequest, NextResponse } from 'next/server'
import { withRunLog } from '@/lib/automation-log'
import { sendEmail } from '@/lib/email'
import { buildReport, fetchReportData } from '@/lib/meetings-report'

// Daily Meetings Report, emailed Monday to Friday by Vercel Cron (see vercel.json).
//
// Environment variables:
//   HUBSPOT_TOKEN             read-only HubSpot private app key
//   DAILY_MEETINGS_TO         main recipient(s), comma separated. Nothing is sent while this is empty.
//   DAILY_MEETINGS_CC         optional, comma separated
//   DAILY_MEETINGS_GREETING   optional name for "Hi ...,"
//   DAILY_MEETINGS_ALERT_TO   optional, told when the report could not be made
//   CRON_SECRET               required
//
// ?preview=1 returns the email as a web page and sends nothing.

export const maxDuration = 60

const list = (v?: string) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean)

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const token = process.env.HUBSPOT_TOKEN
    if (!token) throw new Error('HUBSPOT_TOKEN is not set')

    const now = new Date()
    const report = buildReport(await fetchReportData(token, now), now, process.env.DAILY_MEETINGS_GREETING || 'team')

    if (req.nextUrl.searchParams.get('preview') === '1') {
      return new NextResponse(report.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    }

    // ?to=name@finsmartaccounting.com sends this one copy to that person only (no cc), for checks
    const only = (req.nextUrl.searchParams.get('to') ?? '').trim().toLowerCase()
    if (only) {
      if (!only.endsWith('@finsmartaccounting.com')) throw new Error('to must be a finsmartaccounting.com address')
      await sendEmail({ to: [only], subject: report.subject, html: report.html })
      return NextResponse.json({ ok: true, sentTo: only })
    }

    const to = list(process.env.DAILY_MEETINGS_TO)
    if (!to.length) throw new Error('DAILY_MEETINGS_TO is not set')
    await sendEmail({ to, cc: list(process.env.DAILY_MEETINGS_CC), subject: report.subject, html: report.html })
    return NextResponse.json({ ok: true, totals: report.totals })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('daily-meetings:', message)
    const alertTo = list(process.env.DAILY_MEETINGS_ALERT_TO)
    if (alertTo.length) {
      await sendEmail({
        to: alertTo,
        subject: 'Daily Meetings Report was not sent today',
        html: `<p>The report could not be made or sent.</p><p>Reason: ${message.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)}</p>`,
      }).catch(() => {})
    }
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export const GET = withRunLog('daily-meetings', run)
