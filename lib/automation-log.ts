// Records one row per automation run so the Automations page can show what ran, when and whether it worked.
// Logging is best-effort: it must never break the job it is describing (and does nothing until the
// automation_runs table exists, see supabase/automation_runs_migration.sql).

import { createAdminClient } from '@/lib/supabase/server'

export async function logRun(job: string, status: 'ok' | 'failed' | 'skipped', message: string, durationMs: number) {
  try {
    const db = await createAdminClient()
    await db.from('automation_runs').insert({ job, status, message: message.slice(0, 300), duration_ms: Math.round(durationMs) })
  } catch { /* never break the job */ }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: any) => Promise<Response>

// Wraps a cron route handler: runs it, then logs ok / failed / skipped from the response it returned.
// Unauthorised calls (401) and previews are not logged.
export function withRunLog<T extends Handler>(job: string, handler: T): T {
  return (async (req: Parameters<T>[0]) => {
    const started = Date.now()
    let res: Response
    try {
      res = await handler(req)
    } catch (e) {
      await logRun(job, 'failed', e instanceof Error ? e.message : String(e), Date.now() - started)
      throw e
    }
    if (res.status === 401) return res
    const url = new URL(req.url)
    if (url.searchParams.get('preview') === '1' || url.searchParams.has('to')) return res
    let body: Record<string, unknown> = {}
    try { body = await res.clone().json() } catch { /* not json */ }
    const skipped = typeof body.skipped === 'string'
    const msg = res.ok
      ? (skipped ? `skipped: ${body.skipped}` : JSON.stringify(body).slice(0, 250))
      : String(body.error ?? JSON.stringify(body).slice(0, 250))
    await logRun(job, res.ok ? (skipped ? 'skipped' : 'ok') : 'failed', msg, Date.now() - started)
    return res
  }) as T
}
