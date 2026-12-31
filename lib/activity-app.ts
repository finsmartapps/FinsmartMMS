// Sends sign-ins, sign-outs and page opens to the activity log (supabase/activity_log_migration.sql).
// Data changes are recorded by the database itself. Best-effort: tracking must never block or break a screen.
import { createClient } from '@/lib/supabase/client'

const MODULES: [string, string][] = [
  ['/pms', 'Projects'], ['/sales', 'Sales'], ['/marketing', 'Marketing'], ['/ai-visibility', 'Marketing'], ['/account-pursuit', 'Account Pursuit'], ['/engagement', 'ABM Engagement'],
  ['/warehouse', 'Warehouse'], ['/advocacy', 'Advocacy'], ['/ms-social', 'MS Social'], ['/admin', 'Admin'], ['/settings', 'Admin'],
]
export const moduleOf = (path: string) => MODULES.find(([p]) => path === p || path.startsWith(p + '/'))?.[1] ?? 'App'

export async function track(kind: 'login' | 'logout' | 'visit', path?: string) {
  try {
    const call = createClient().rpc('log_visit', { p_kind: kind, p_module: path ? moduleOf(path) : 'App', p_path: path ?? null })
    await Promise.race([call, new Promise(r => setTimeout(r, 1500))])   // sign-out waits for this, so cap it
  } catch { /* ignore */ }
}
