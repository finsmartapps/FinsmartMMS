import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { isBoss } from '@/lib/permissions'

export interface Me { id: string; name: string }
export type Access = { db: SupabaseClient; me: Me } | { status: 401 | 403; message: string }

/** Only tokens issued through the consent page carry client_id. Ordinary app sessions are not accepted here. */
export function clientIdOf(token: string): string | null {
  try {
    const id = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).client_id
    return typeof id === 'string' && id ? id : null
  } catch { return null }
}

/** The connector works as the signed-in person: the database applies the same access rules as in the app. */
export async function connectorAccess(req: Request): Promise<Access> {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1]
  if (!token || !clientIdOf(token)) return { status: 401, message: 'Please connect again.' }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: { user } } = await db.auth.getUser(token)   // Supabase checks the signature, the expiry and that the session still exists
  if (!user) return { status: 401, message: 'Please connect again.' }
  const { data: p } = await db.from('profiles').select('name, role, is_active, has_engagement').eq('id', user.id).maybeSingle()
  if (!p?.is_active || !(p.has_engagement || isBoss(p.role))) return { status: 403, message: 'This account does not have access to ABM Engagement.' }
  return { db, me: { id: user.id, name: p.name } }
}
