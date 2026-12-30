'use client'

import { useState } from 'react'
import Link from 'next/link'

const input = 'w-full border border-[#D1D1D6] rounded-xl px-3 py-2.5 text-[14px] text-[#1D1D1F] bg-white focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/10'

/** Set a password from an emailed link: a newly added person, or anyone who used "Forgot password?". The link is /welcome#<user id>.<token>; the part after # never reaches server logs. */
export default function WelcomePage() {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) { setError('Please use at least 8 characters.'); return }
    if (password !== again) { setError('The two passwords are not the same.'); return }
    const [id, token] = window.location.hash.slice(1).split('.')
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/auth/first-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, token, password }) })
      const data = await res.json()
      if (res.ok) { setDone(true); window.history.replaceState({}, '', '/welcome') } else setError(data.error)
    } catch { setError('Could not connect. Please try again.') }
    setBusy(false)
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-[#F5F5F7] px-4 py-10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/finsmart-logo.png" alt="Finsmart - Outsource Accounting Partner" className="mb-6 h-auto w-[240px]" />
      <div className="w-full max-w-[380px] bg-white border border-[#E5E5EA] rounded-2xl p-6">
        {done ? (
          <div role="status" className="text-center">
            <h1 className="text-[18px] font-bold text-[#1D1D1F]">Your password is saved</h1>
            <p className="text-[14px] text-[#48484A] mt-2 mb-5">Sign in with your work email and this password.</p>
            <Link href="/login" className="block rounded-xl bg-[#DC2626] text-white text-[14px] font-semibold py-2.5">Go to sign in</Link>
          </div>
        ) : (
          <form onSubmit={save} className="space-y-4">
            <div><h1 className="text-[18px] font-bold text-[#1D1D1F]">Set your password</h1><p className="text-[13px] text-[#48484A] mt-1">Use at least 8 characters. This link works once.</p></div>
            <label className="block text-[13px] font-medium text-[#1D1D1F]">New password<input type={show ? 'text' : 'password'} autoComplete="new-password" className={`${input} mt-1.5`} value={password} onChange={e => setPassword(e.target.value)} /></label>
            <label className="block text-[13px] font-medium text-[#1D1D1F]">Type it again<input type={show ? 'text' : 'password'} autoComplete="new-password" className={`${input} mt-1.5`} value={again} onChange={e => setAgain(e.target.value)} /></label>
            <label className="flex items-center gap-2 text-[13px] text-[#48484A]"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="h-4 w-4" />Show password</label>
            {error && <p role="alert" className="text-[13px] text-rose-700">{error}</p>}
            <button disabled={busy} className="w-full rounded-xl bg-[#DC2626] text-white text-[14px] font-semibold py-2.5 disabled:opacity-50">{busy ? 'Saving…' : 'Save password'}</button>
          </form>
        )}
      </div>
    </main>
  )
}
