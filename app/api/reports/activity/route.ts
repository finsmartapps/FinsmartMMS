import { NextRequest, NextResponse } from 'next/server'
import { withRunLog } from '@/lib/automation-log'
import { sendEmail } from '@/lib/email'
import {
  REPS, buildActivityEmail, dayIn, downloadWorkbook, fetchActivity, isWeekend, readTeamEntry, reportDays, startOfDayET,
} from '@/lib/activity-report'
import { fetchReportData } from '@/lib/meetings-report'

// Activity report for each sales rep, emailed every working morning by Vercel Cron (see vercel.json).
//
// Environment variables:
//   HUBSPOT_TOKEN                       read-only HubSpot key; also needs the emails read scope
//   DRIVE_SERVICE_ACCOUNT_JSON          Google service account key file (whole JSON); share the tracker folder with it (Viewer)
//   ACTIVITY_REPORT_TO_PIYUSH, _TO_NATHAN, _TO_RAJESH   recipients. A rep with no address is skipped.
//   ACTIVITY_REPORT_CC                  optional, comma separated
//   ACTIVITY_REPORT_ALERT_TO            optional, told when a report could not be made
//   CRON_SECRET                         required
//
// ?preview=piyush, nathan or rajesh returns that email as a web page and sends nothing.

export const maxDuration = 60

const list = (v?: string) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean)
const text = (e: unknown) => e instanceof Error ? e.message : String(e)

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()
  const preview = req.nextUrl.searchParams.get('preview')
  if (preview === null && isWeekend(dayIn(now, 'Asia/Kolkata'))) {
    return NextResponse.json({ ok: true, skipped: 'weekend' })
  }
  const reps = preview === null
    ? REPS.filter(r => list(process.env[`ACTIVITY_REPORT_TO_${r.key.toUpperCase()}`]).length)
    : REPS.filter(r => r.key === preview)
  if (!reps.length) return NextResponse.json({ error: 'No matching rep, or no recipients are set' }, { status: 400 })

  const days = reportDays(now)
  const due = preview === null ? reps.filter(r => !r.firstDay || days.previous >= r.firstDay) : reps
  const sent: Record<string, unknown> = {}
  const failed: Record<string, string> = {}
  try {
    const token = process.env.HUBSPOT_TOKEN
    if (!token) throw new Error('HUBSPOT_TOKEN is not set')
    const [data, workbook] = await Promise.all([
      fetchReportData(token, now, startOfDayET(days.previous)),
      downloadWorkbook(days.previous),
    ])

    for (const rep of due) {
      try {
        const email = buildActivityEmail({
          rep, now, days, data,
          activity: await fetchActivity(token, rep.ownerId, days.previous),
          previousEntry: readTeamEntry(workbook, rep.sheet, days.previous),
        })
        if (preview !== null) {
          return new NextResponse(email.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
        }
        await sendEmail({
          to: list(process.env[`ACTIVITY_REPORT_TO_${rep.key.toUpperCase()}`]),
          cc: list(process.env.ACTIVITY_REPORT_CC),
          subject: email.subject, html: email.html,
        })
        sent[rep.key] = email.totals
      } catch (e) {
        failed[rep.key] = text(e)
      }
    }
  } catch (e) {
    for (const rep of due) failed[rep.key] = text(e)
  }

  if (!Object.keys(failed).length) return NextResponse.json({ ok: true, sent })

  console.error('activity-report:', JSON.stringify(failed))
  const alertTo = list(process.env.ACTIVITY_REPORT_ALERT_TO)
  if (alertTo.length && preview === null) {
    const safe = (s: string) => s.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)
    await sendEmail({
      to: alertTo,
      subject: `Activity report was not sent today: ${Object.keys(failed).join(', ')}`,
      html: Object.entries(failed).map(([rep, why]) => `<p><b>${safe(rep)}</b>: ${safe(why)}</p>`).join(''),
    }).catch(() => {})
  }
  return NextResponse.json({ sent, failed }, { status: 500 })
}

export const GET = withRunLog('activity-report', run)
