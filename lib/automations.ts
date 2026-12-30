// Registry of everything that runs by itself, plus the logic that turns "last run" facts into a status.
// Add a new automation here and it shows up on /admin/automations.

export type Source = 'github' | 'log' | 'db'
export interface Automation {
  key: string
  name: string
  area: string
  what: string            // plain-language description
  schedule: string        // human readable
  runsOn: string          // where it runs
  everyHours: number      // expected gap between runs (for "late" detection); weekday-only jobs allow a weekend gap
  weekdaysOnly?: boolean
  source: Source
  workflow?: string       // GitHub workflow file
  since: string           // date it went live
  paused?: string         // set when it is switched off on purpose
  howTo: string           // where to change it (code file, Vercel settings, recipients)
}

export const AUTOMATIONS: Automation[] = [
  { key: 'abm-send', name: 'Outreach sender + follow-up writer', area: 'Account Pursuit', what: 'Sends approved outreach emails through Amazon SES, then writes touch 2 / touch 3 follow-up drafts for approval.', schedule: 'Every 15 min, weekdays, US business hours', runsOn: 'GitHub Actions', everyHours: 1, weekdaysOnly: true, source: 'github', workflow: 'abm-send.yml', since: '2026-10-30', howTo: 'Code: lib/agents/sender.ts, followups.ts. Workflow: .github/workflows/abm-send.yml. Limits and kill switch: Account Pursuit settings. Sending via Amazon SES (Vercel settings ABM_SES_*).' },
  { key: 'abm-topup', name: 'First-email draft top-up', area: 'Account Pursuit', what: 'Writes fresh first-touch email drafts each weekday so the approval queue never runs dry. Nothing sends until you approve.', schedule: 'Weekdays, 5:30 AM New York', runsOn: 'GitHub Actions', everyHours: 24, weekdaysOnly: true, source: 'github', workflow: 'abm-topup.yml', since: '2026-11-15', howTo: 'Code: lib/agents/topup.ts. Workflow: .github/workflows/abm-topup.yml.' },
  { key: 'abm-digest', name: 'Outreach morning summary', area: 'Account Pursuit', what: 'Emails each owner how many drafts wait for approval and which manual steps are due.', schedule: 'Weekdays, 8:30 AM IST', runsOn: 'Vercel Cron', everyHours: 24, weekdaysOnly: true, source: 'log', since: '2026-07-23', howTo: 'Code: app/api/account-pursuit/cron/digest/route.ts. Schedule: vercel.json.' },
  { key: 'abm-replies', name: 'Reply checker', area: 'Account Pursuit', what: 'Reads the outreach mailbox for replies and bounces, classifies them, takes those people out of the follow-up queue and alerts the owner when someone is interested.', schedule: 'Every 15 min, weekdays, with the sender', runsOn: 'GitHub Actions', everyHours: 1, weekdaysOnly: true, source: 'log', since: '2026-12-24', howTo: 'Code: lib/agents/reply-watcher.ts, route cron/replies. Runs first in .github/workflows/abm-send.yml.' },
  { key: 'abm-handoff', name: 'Warm reply handoff to HubSpot', area: 'Account Pursuit', what: 'When a prospect replies with interest, a question or a referral, creates the contact in HubSpot, adds one note with the whole email conversation and a task for the rep. Runs inside the reply checker; shows a run only when a warm reply arrives.', schedule: 'When a warm reply arrives', runsOn: 'Inside the reply checker', everyHours: 0, source: 'log', since: '2026-12-24', howTo: 'Code: lib/agents/handoff.ts. Needs the HubSpot key (Vercel setting HUBSPOT_TOKEN) to have write access for contacts, notes and tasks.', paused: undefined as string | undefined },
  { key: 'engagement-digest', name: 'ABM Engagement morning reminder', area: 'ABM Engagement', what: 'Emails each person their due and overdue steps, and tells the approver how many drafts are waiting. No email when there is nothing to do.', schedule: 'Weekdays, about 9:45 AM IST', runsOn: 'Vercel Cron', everyHours: 24, weekdaysOnly: true, source: 'log', since: '2026-12-30', howTo: 'Code: lib/engagement/digest.ts, route api/engagement/cron/digest. Who does what: Progress page, Team. Schedule: vercel.json.' },
  { key: 'daily-meetings', name: 'Daily Meetings Report', area: 'Sales', what: 'Emails the HubSpot meetings snapshot (MTD, upcoming, outcomes not logged, team-wise numbers).', schedule: 'Weekdays, about 9:00 AM IST', runsOn: 'Vercel Cron', everyHours: 24, weekdaysOnly: true, source: 'log', since: '2026-12-22', howTo: 'Recipients: Vercel settings DAILY_MEETINGS_TO / DAILY_MEETINGS_CC. Content: lib/meetings-report.ts. Schedule: vercel.json.' },
  { key: 'activity-report', name: 'Rep activity report', area: 'Sales', what: 'Emails Piyush, Nathan and Rajesh their previous-day activity and refreshes the tracker sheet.', schedule: 'Weekdays, about 9:30 AM IST', runsOn: 'Vercel Cron', everyHours: 24, weekdaysOnly: true, source: 'log', since: '2026-12-22', howTo: 'Recipients: Vercel settings ACTIVITY_REPORT_CC / ACTIVITY_REPORT_ALERT_TO. Code: lib/activity-report.ts, api/tracker-refresh.py. Schedule: vercel.json.' },
  { key: 'weekly-report', name: 'Weekly Lead and Deal Report', area: 'Sales', what: 'Monday email built from the leads sheet and HubSpot, sent to Maanoj and Chirag.', schedule: 'Mondays, about 9:30 AM IST', runsOn: 'Vercel Cron', everyHours: 24 * 7, source: 'log', since: '2026-12-23', howTo: 'Recipients: Vercel setting WEEKLY_REPORT_TO. Code: lib/weekly-report.ts. Schedule: vercel.json.' },
  { key: 'sales-refresh', name: 'Sales dashboard and meetings refresh', area: 'Sales', what: 'Reads this month\'s calls, emails and meetings from HubSpot once a day and caches them for the Team Dashboard and Team Meetings pages, so opening them does not call HubSpot.', schedule: 'Every day, 9:00 AM IST', runsOn: 'GitHub Actions', everyHours: 24, source: 'github', workflow: 'sales-refresh.yml', since: '2026-12-24', howTo: 'Code: lib/sales-dashboard-data.ts, route api/reports/sales-refresh. Workflow: .github/workflows/sales-refresh.yml.' },
  { key: 'ai-visibility', name: 'AI Visibility weekly run', area: 'Marketing', what: 'Asks free AI models our tracked questions, reads competitor sitemaps, checks AI readiness and Search Console.', schedule: 'Mondays, 8:00 AM IST', runsOn: 'GitHub Actions', everyHours: 24 * 7, source: 'github', workflow: 'ai-visibility.yml', since: '2026-09-01', howTo: 'Code: lib/ai-visibility, route api/ai-visibility/cron. Workflow: .github/workflows/ai-visibility.yml.' },
]

export type Level = 'ok' | 'late' | 'failing' | 'paused' | 'unknown'
export interface Run { at: string; ok: boolean | null; message?: string }

const HOUR = 3_600_000

/** True when Date `d` falls on Saturday/Sunday in IST. */
function isWeekendIST(d: Date) {
  const day = new Date(d.getTime() + 330 * 60_000).getUTCDay()
  return day === 0 || day === 6
}

export function statusOf(a: Automation, last: Run | null, now: Date): { level: Level; label: string; detail: string } {
  if (a.paused) return { level: 'paused', label: 'Paused', detail: a.paused }
  if (!last) return { level: 'unknown', label: 'No run recorded yet', detail: a.source === 'log' ? 'Waiting for the first logged run (or the run log is not set up yet).' : 'No runs found.' }
  const ageH = (now.getTime() - new Date(last.at).getTime()) / HOUR
  if (last.ok === false) return { level: 'failing', label: 'Last run failed', detail: last.message ?? '' }
  // allow a long gap over the weekend for weekday-only jobs, and a grace of 1.5x the expected interval
  let allowed = a.everyHours * 1.5
  if (a.weekdaysOnly && isWeekendIST(now)) allowed = Math.max(allowed, 72)
  if (a.weekdaysOnly && now.getUTCDay() === 1) allowed = Math.max(allowed, 72)
  if (a.weekdaysOnly && a.everyHours <= 1) allowed = Math.max(allowed, 12) // business-hours-only schedules go quiet at night
  if (ageH > allowed) return { level: 'late', label: 'Running late', detail: `No run for ${Math.round(ageH)} hours (expected about every ${a.everyHours >= 24 ? Math.round(a.everyHours / 24) + ' day(s)' : a.everyHours + ' hour(s)'}).` }
  return { level: 'ok', label: 'Running', detail: last.message ?? '' }
}
