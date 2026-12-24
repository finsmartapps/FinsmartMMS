import { NextRequest, NextResponse } from 'next/server'
import { withRunLog } from '@/lib/automation-log'
import { sendEmail } from '@/lib/email'
import { buildWeeklyReport, fetchWeeklyData } from '@/lib/weekly-report'

// Weekly Lead and Deal Report, emailed every Monday morning by Vercel Cron (see vercel.json).
//
// Environment variables:
//   HUBSPOT_TOKEN                read-only HubSpot key; also needs crm.objects.deals.read
//   DRIVE_SERVICE_ACCOUNT_JSON   Google service account key file (whole JSON); share the leads workbook with it (Viewer)
//   WEEKLY_REPORT_LEADS_FILE_ID  Google Drive ID of the leads workbook
//   WEEKLY_REPORT_TO             recipients, comma separated. Nothing is sent while this is empty.
//   WEEKLY_REPORT_GREETING       optional name for "Hi ...,"
//   WEEKLY_REPORT_ALERT_TO       optional, told when the report could not be made
//   CRON_SECRET                  required
//
// ?preview=email or ?preview=full returns the email or the attachment as a web page and sends nothing.

export const maxDuration = 60

const list = (v?: string) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean)

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const preview = req.nextUrl.searchParams.get('preview')
  try {
    const token = process.env.HUBSPOT_TOKEN
    const fileId = process.env.WEEKLY_REPORT_LEADS_FILE_ID
    if (!token) throw new Error('HUBSPOT_TOKEN is not set')
    if (!fileId) throw new Error('WEEKLY_REPORT_LEADS_FILE_ID is not set')

    const now = new Date()
    const report = buildWeeklyReport(await fetchWeeklyData(token, fileId, now), now, process.env.WEEKLY_REPORT_GREETING || 'team')

    if (preview !== null) {
      return new NextResponse(preview === 'full' ? report.full : report.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    }

    // ?to=name@finsmartaccounting.com sends this one copy to that person only, for checks
    const only = (req.nextUrl.searchParams.get('to') ?? '').trim().toLowerCase()
    if (only && !only.endsWith('@finsmartaccounting.com')) throw new Error('to must be a finsmartaccounting.com address')
    const to = only ? [only] : list(process.env.WEEKLY_REPORT_TO)
    if (!to.length) throw new Error('WEEKLY_REPORT_TO is not set')
    await sendEmail({
      to, subject: report.subject, html: report.html,
      attachments: [{ filename: report.filename, content: report.full, contentType: 'text/html; charset=utf-8' }],
    })
    return NextResponse.json({ ok: true, totals: report.totals, ...(only ? { sentTo: only } : {}) })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('weekly-report:', message)
    const alertTo = list(process.env.WEEKLY_REPORT_ALERT_TO)
    if (alertTo.length && preview === null) {
      await sendEmail({
        to: alertTo,
        subject: 'Weekly Lead and Deal Report was not sent today',
        html: `<p>The report could not be made or sent.</p><p>Reason: ${message.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`)}</p>`,
      }).catch(() => {})
    }
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export const GET = withRunLog('weekly-report', run)
