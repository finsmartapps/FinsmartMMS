import { createHash, timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { createAuthAdminClient } from '@/lib/supabase/server'

// Lets a newly added person choose their own password from the private link in their welcome email.
// app_metadata.invite = { hash, exp }: only the server can write it, only the SHA-256 of the token is stored,
// and it is removed as soon as a password is set, so each link works once.
export async function POST(req: Request) {
  const { id, token, password } = await req.json().catch(() => ({}))
  const bad = NextResponse.json({ error: 'This link is not valid any more. Please ask your manager for a new one.' }, { status: 400 })
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id) || typeof token !== 'string' || token.length < 40) return bad

  const auth = createAuthAdminClient().auth.admin
  const { data } = await auth.getUserById(id)
  const invite = data?.user?.app_metadata?.invite as { hash?: string; exp?: number } | undefined
  if (!invite?.hash || !invite.exp || invite.exp < Date.now()) return bad
  const given = createHash('sha256').update(token).digest(), kept = Buffer.from(invite.hash, 'hex')
  if (given.length !== kept.length || !timingSafeEqual(given, kept)) return bad
  if (typeof password !== 'string' || password.length < 8) return NextResponse.json({ error: 'Please use at least 8 characters.' }, { status: 422 })

  const { error } = await auth.updateUserById(id, { password, app_metadata: { invite: null } })
  if (error) return NextResponse.json({ error: error.message }, { status: 422 })
  return NextResponse.json({ ok: true })
}
