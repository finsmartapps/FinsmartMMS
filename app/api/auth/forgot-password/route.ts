import { createHash, randomBytes } from 'crypto'
import { after, NextResponse } from 'next/server'
import { sendEmail } from '@/lib/email'
import { tooMany } from '@/lib/rate-limit'
import { createAuthAdminClient } from '@/lib/supabase/server'

const MINUTE = 60_000
const VALID_FOR = 60 * MINUTE
// Fixed on the server. Never build the link from the request's Host header: a forged one would leak the token.
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://finsmart-mms-hazel.vercel.app').replace(/\/$/, '')

type Reset = { hash: string; exp: number; sent?: number[] }

// Emails a one-time link to /welcome, where the person picks a new password (saved by /api/auth/first-password).
// The answer is the same, and equally fast, whether or not the address has an account: the lookup runs after the reply.
export async function POST(req: Request) {
  if (tooMany(req, 'forgot-password', 10, 15 * MINUTE)) {
    return NextResponse.json({ error: 'Too many requests. Please wait 15 minutes and try again.' }, { status: 429 })
  }
  const body = await req.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (email.length > 254 || !/^[a-z0-9._'+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })
  }

  after(async () => {
    try { await sendResetLink(email) }
    catch (e) { console.error('forgot-password: link not sent:', (e as { code?: string })?.code ?? 'unknown error') }   // no address in the log
  })
  return NextResponse.json({ ok: true })
}

async function sendResetLink(email: string) {
  const db = createAuthAdminClient()
  const { data: rows, error } = await db.from('profiles').select('id, email, is_active').ilike('email', email)
  if (error) throw error
  // "_" is a wildcard in ilike, so compare again
  const profile = rows.find(r => r.email.trim().toLowerCase() === email)
  if (!profile?.is_active) return

  const { data, error: userError } = await db.auth.admin.getUserById(profile.id)
  if (userError) throw userError
  if (!data.user.email) return

  // Per account: at most one email every 2 minutes and 3 an hour. Stored with the account, so it holds on every server.
  const now = Date.now()
  const previous = data.user.app_metadata?.reset as Reset | undefined
  const sent = (previous?.sent ?? []).filter(t => t > now - 60 * MINUTE)
  if (sent.length >= 3 || sent.some(t => t > now - 2 * MINUTE)) return

  // Same shape as app_metadata.invite: only the SHA-256 of the token is stored
  const token = randomBytes(32).toString('base64url')
  const reset: Reset = { hash: createHash('sha256').update(token).digest('hex'), exp: now + VALID_FOR, sent: [...sent, now] }
  const { error: saveError } = await db.auth.admin.updateUserById(profile.id, { app_metadata: { reset } })
  if (saveError) throw saveError

  const link = `${APP_URL}/welcome#${profile.id}.${token}`
  try {
    await sendEmail({
      to: data.user.email,
      subject: 'Reset your Finsmart MMS password',
      text: `Someone asked to reset the password for your Finsmart MMS account.\n\nChoose a new password here:\n${link}\n\nThe link works once and is valid for 1 hour. If you did not ask for this, ignore this email. Your password stays the same.`,
      html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1D1D1F;line-height:1.5">
<p>Someone asked to reset the password for your Finsmart MMS account.</p>
<p><a href="${link}" style="display:inline-block;background:#DC2626;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px">Choose a new password</a></p>
<p>The link works once and is valid for 1 hour.</p>
<p>If you did not ask for this, ignore this email. Your password stays the same.</p>
</div>`,
    })
  } catch (e) {
    await db.auth.admin.updateUserById(profile.id, { app_metadata: { reset: previous ?? null } })   // let them try again
    throw e
  }
}
