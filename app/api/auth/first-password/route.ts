import { createHash, timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { tooMany } from '@/lib/rate-limit'
import { createAuthAdminClient } from '@/lib/supabase/server'

type Link = { hash?: string; exp?: number } | null | undefined

function matches(link: Link, token: string) {
  if (!link?.hash || !link.exp || link.exp < Date.now()) return false
  const given = createHash('sha256').update(token).digest(), kept = Buffer.from(link.hash, 'hex')
  return given.length === kept.length && timingSafeEqual(given, kept)
}

// Lets a person choose their own password from the private link in their welcome email (app_metadata.invite)
// or their "Forgot password" email (app_metadata.reset, written by /api/auth/forgot-password).
// Both are { hash, exp }: only the server can write them, only the SHA-256 of the token is stored,
// and both are removed as soon as a password is set, so each link works once.
export async function POST(req: Request) {
  if (tooMany(req, 'first-password', 20, 15 * 60_000)) {
    return NextResponse.json({ error: 'Too many tries. Please wait 15 minutes and try again.' }, { status: 429 })
  }
  const { id, token, password } = (await req.json().catch(() => null)) ?? {}
  const bad = NextResponse.json({ error: 'This link is not valid any more. On the sign-in page, choose "Forgot password?" to get a new one.' }, { status: 400 })
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id) || typeof token !== 'string' || token.length < 40) return bad

  const auth = createAuthAdminClient().auth.admin
  const { data } = await auth.getUserById(id)
  const meta = data?.user?.app_metadata
  if (!matches(meta?.invite, token) && !matches(meta?.reset, token)) return bad
  if (typeof password !== 'string' || password.length < 8) return NextResponse.json({ error: 'Please use at least 8 characters.' }, { status: 422 })

  const { error } = await auth.updateUserById(id, { password, app_metadata: { invite: null, reset: null } })
  if (error) return NextResponse.json({ error: error.message }, { status: 422 })
  return NextResponse.json({ ok: true })
}
