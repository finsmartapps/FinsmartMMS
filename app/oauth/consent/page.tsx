'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { isBoss } from '@/lib/permissions'

// Only Claude may be connected. Any other app asking for access is refused.
const CLAUDE = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']

export default function ConsentPage() {
  const [ask, setAsk] = useState<{ id: string; email: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      const id = new URLSearchParams(window.location.search).get('authorization_id') ?? ''
      if (!/^[\w-]{1,200}$/.test(id)) { setError('This link is not complete. Please start again from Claude.'); return }
      const db = createClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) { window.location.replace(`/login?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`); return }
      const { data: p } = await db.from('profiles').select('role, is_active, has_engagement').eq('id', user.id).maybeSingle()
      if (!p?.is_active || !(p.has_engagement || isBoss(p.role))) { setError(`${user.email} does not have access to ABM Engagement. A manager can switch it on in Users & Access.`); return }
      const { data, error: e } = await db.auth.oauth.getAuthorizationDetails(id)
      if (e || !data) { setError('This request has expired. Please start again from Claude.'); return }
      if (!('authorization_id' in data)) { window.location.replace(data.redirect_url); return }   // already allowed earlier
      if (!CLAUDE.includes(data.redirect_uri)) { setError('This request did not come from Claude, so it was not allowed.'); return }
      setAsk({ id, email: user.email ?? '' })
    })().catch(() => setError('Could not connect. Please try again from Claude.'))
  }, [])

  async function decide(allow: boolean) {
    setBusy(true); setError('')
    const oauth = createClient().auth.oauth
    const { data, error: e } = await (allow ? oauth.approveAuthorization(ask!.id, { skipBrowserRedirect: true }) : oauth.denyAuthorization(ask!.id, { skipBrowserRedirect: true }))
    if (e || !data) { setError('That did not work. Please start again from Claude.'); setBusy(false); return }
    window.location.replace(data.redirect_url)
  }
  async function switchAccount() {
    await createClient().auth.signOut({ scope: 'local' })
    window.location.replace(`/login?next=${encodeURIComponent(`/oauth/consent?authorization_id=${ask!.id}`)}`)
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-[#F5F5F7] px-4 py-8">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/finsmart-logo.png" alt="Finsmart" className="mb-6 h-auto w-[220px]" />
      <div className="w-full max-w-[420px] bg-white rounded-2xl border border-[#E5E5EA] shadow-sm p-7">
        <h1 className="text-[20px] font-semibold text-[#1D1D1F]">Connect Claude to ABM Engagement</h1>
        {error && <p role="alert" className="mt-4 bg-red-50 border border-red-100 text-red-700 text-[13.5px] rounded-xl px-4 py-3">{error}</p>}
        {!ask && !error && <p className="mt-4 flex items-center gap-2 text-sm text-[#6E6E73]"><Loader2 size={16} className="animate-spin" />Checking…</p>}
        {ask && <>
          <p className="mt-2 text-sm text-[#48484A]">Signed in as <b>{ask.email}</b>. <button type="button" onClick={switchAccount} disabled={busy} className="text-violet-700 hover:underline">Use another account</button></p>
          <p className="mt-5 text-sm font-semibold text-[#1D1D1F]">Claude will be able to</p>
          <ul className="mt-1.5 list-disc pl-5 space-y-1 text-sm text-[#48484A]"><li>Read, add and edit firms, contacts, research, ideas and drafts</li><li>Send drafts for approval and set reminders</li><li>Look up contacts and companies in HubSpot, view only</li></ul>
          <p className="mt-4 text-sm font-semibold text-[#1D1D1F]">The connector has no option to</p>
          <ul className="mt-1.5 list-disc pl-5 space-y-1 text-sm text-[#48484A]"><li>Approve drafts or post on LinkedIn</li><li>Delete anything or change HubSpot</li></ul>
          <p className="mt-4 text-[13px] text-[#6E6E73]">Changes are saved under your name.</p>
          <div className="mt-6 flex gap-3">
            <button type="button" disabled={busy} onClick={() => decide(false)} className="flex-1 rounded-xl border border-[#D1D1D6] py-3 text-sm font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] disabled:opacity-50">Cancel</button>
            <button type="button" disabled={busy} onClick={() => decide(true)} className="flex-1 rounded-xl bg-violet-700 py-3 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50">{busy ? 'Please wait…' : 'Allow'}</button>
          </div>
        </>}
      </div>
    </main>
  )
}
