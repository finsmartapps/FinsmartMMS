import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { withRunLog } from '@/lib/automation-log'
import { SALES_TAG, getMonth, getMeetings } from '@/lib/sales-dashboard-data'

// Daily 9:00 AM IST refresh of the Sales dashboard + Meetings pages. Visitors read cached data only, so opening
// those pages never calls HubSpot. The GitHub workflow sales-refresh.yml calls this in steps (each fits the 60 s limit):
//   ?step=clear      forget the cached HubSpot data
//   ?step=dashboard  read this month's activity table from HubSpot and cache it
//   ?step=meetings   read this month's meetings from HubSpot and cache them
// Needs CRON_SECRET.

export const maxDuration = 60

const thisMonthIST = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7)

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const step = req.nextUrl.searchParams.get('step') ?? ''
  const ym = thisMonthIST()
  try {
    if (step === 'clear') {
      revalidateTag(SALES_TAG, { expire: 0 })
      return NextResponse.json({ ok: true, step, note: 'cache cleared' })
    }
    if (step === 'dashboard') {
      const m = await getMonth(ym)
      return NextResponse.json({ ok: true, step, month: ym, computedAt: m.computedAt })
    }
    if (step === 'meetings') {
      const m = await getMeetings(ym)
      return NextResponse.json({ ok: true, step, month: ym, meetings: m.rows.length, computedAt: m.computedAt })
    }
    return NextResponse.json({ error: 'step must be clear, dashboard or meetings' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

// Only the last step is logged, so the Automations page shows one line per daily refresh.
export const GET = async (req: NextRequest) =>
  req.nextUrl.searchParams.get('step') === 'meetings' ? withRunLog('sales-refresh', run)(req) : run(req)
