'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { track } from '@/lib/activity-app'
import { Eye, EyeOff, Loader2, CheckCircle } from 'lucide-react'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [isRecovery, setIsRecovery] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)
  const [resetDone, setResetDone] = useState(false)

  const [forgotMode, setForgotMode] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotLoading, setForgotLoading] = useState(false)
  const [forgotSent, setForgotSent] = useState(false)
  const [forgotError, setForgotError] = useState('')

  useEffect(() => {
    const hash = window.location.hash
    if (!hash.includes('access_token') || !hash.includes('type=recovery')) return
    const params = new URLSearchParams(hash.substring(1))
    const accessToken = params.get('access_token')
    const refreshToken = params.get('refresh_token')
    if (!accessToken || !refreshToken) return
    const supabase = createClient()
    supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(() => {
        setIsRecovery(true)
        window.history.replaceState({}, '', window.location.pathname)
      })
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const supabase = createClient()
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password })

    if (authError) {
      setError('Invalid email or password. Please try again.')
      setLoading(false)
      return
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, has_sales, has_marketing, has_warehouse, has_advocacy, has_ms_social, has_account_pursuit, has_engagement, has_pms, is_active')
      .eq('id', data.user.id)
      .single()

    if (!profile || !profile.is_active) {
      await supabase.auth.signOut()
      setError('Your account is inactive. Contact your administrator.')
      setLoading(false)
      return
    }

    await track('login')

    if (profile.has_sales) {
      router.push(profile.role === 'manager' || profile.role === 'admin' ? '/sales/manager' : '/sales/telecaller')
    } else if (profile.has_marketing) {
      router.push('/marketing')
    } else if (profile.has_warehouse) {
      router.push('/warehouse')
    } else if (profile.has_advocacy) {
      router.push('/advocacy')
    } else if (profile.has_ms_social) {
      router.push('/ms-social')
    } else if (profile.has_account_pursuit) {
      router.push('/account-pursuit')
    } else if (profile.has_engagement) {
      router.push('/engagement')
    } else if (profile.has_pms) {
      router.push('/pms')
    } else {
      setError('No modules assigned to your account. Contact your administrator.')
      await supabase.auth.signOut()
      setLoading(false)
      return
    }

    router.refresh()
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault()
    setForgotError('')
    setForgotLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail, {
      redirectTo: `${window.location.origin}/login`,
    })
    if (error) {
      setForgotError(error.message)
      setForgotLoading(false)
      return
    }
    setForgotSent(true)
    setForgotLoading(false)
  }

  async function handlePasswordReset(e: React.FormEvent) {
    e.preventDefault()
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    setError('')
    setResetLoading(true)
    const supabase = createClient()
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })
    if (updateError) {
      setError(updateError.message)
      setResetLoading(false)
      return
    }
    setResetDone(true)
    setResetLoading(false)
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, has_sales, has_marketing, has_warehouse')
        .eq('id', user.id)
        .single()
      if (profile) {
        setTimeout(() => {
          if (profile.has_sales) router.push(profile.role === 'manager' ? '/sales/manager' : '/sales/telecaller')
          else if (profile.has_marketing) router.push('/marketing')
          else if (profile.has_warehouse) router.push('/warehouse')
        }, 1500)
      }
    }
  }

  if (isRecovery) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F5F7] px-4">
        <div className="mb-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/finsmart-logo.png" alt="Finsmart - Outsource Accounting Partner" className="mx-auto mb-5 h-auto w-[260px]" />
          <h1 className="text-[22px] font-semibold text-[#1D1D1F] tracking-tight">Set New Password</h1>
          <p className="text-[#6E6E73] mt-1 text-sm">Choose a new password for your account</p>
        </div>
        <div className="w-full max-w-[360px] bg-white rounded-2xl border border-[#E5E5EA] shadow-sm p-8">
          {resetDone ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <CheckCircle className="text-green-500" size={40} />
              <p className="text-[#1D1D1F] font-medium">Password updated!</p>
              <p className="text-[#6E6E73] text-sm">Redirecting you now…</p>
            </div>
          ) : (
            <form onSubmit={handlePasswordReset} className="space-y-5">
              <div>
                <label className="block text-[13px] font-medium text-[#1D1D1F] mb-1.5">New password</label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    required
                    autoFocus
                    placeholder="Min. 8 characters"
                    className="w-full border border-[#E5E5EA] rounded-xl px-4 py-3 text-[#1D1D1F] text-sm placeholder-[#AEAEB2] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/10 transition bg-[#FAFAFA] pr-12"
                  />
                  <button type="button" onClick={() => setShowNewPassword(!showNewPassword)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#AEAEB2] hover:text-[#6E6E73] transition">
                    {showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
              {error && (
                <div className="bg-red-50 border border-red-100 text-red-600 text-[13px] rounded-xl px-4 py-3">{error}</div>
              )}
              <button type="submit" disabled={resetLoading} className="w-full bg-[#DC2626] hover:bg-[#C91C1C] active:bg-[#B91C1C] text-white font-semibold py-3 rounded-xl disabled:opacity-50 transition flex items-center justify-center gap-2 text-sm mt-1">
                {resetLoading && <Loader2 size={16} className="animate-spin" />}
                {resetLoading ? 'Updating…' : 'Set Password'}
              </button>
            </form>
          )}
        </div>
        <p className="text-[#AEAEB2] text-xs mt-6">© {new Date().getFullYear()} Finsmart Accounting</p>
      </div>
    )
  }

  if (forgotMode) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F5F7] px-4">
        <div className="mb-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/finsmart-logo.png" alt="Finsmart - Outsource Accounting Partner" className="mx-auto mb-5 h-auto w-[260px]" />
          <h1 className="text-[22px] font-semibold text-[#1D1D1F] tracking-tight">Reset Password</h1>
          <p className="text-[#6E6E73] mt-1 text-sm">We'll send a reset link to your email</p>
        </div>
        <div className="w-full max-w-[360px] bg-white rounded-2xl border border-[#E5E5EA] shadow-sm p-8">
          {forgotSent ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <CheckCircle className="text-green-500" size={40} />
              <p className="text-[#1D1D1F] font-medium">Check your email</p>
              <p className="text-[#6E6E73] text-sm">A reset link was sent to <span className="font-medium text-[#1D1D1F]">{forgotEmail}</span></p>
              <button
                onClick={() => { setForgotMode(false); setForgotSent(false) }}
                className="mt-2 text-[13px] text-[#DC2626] hover:underline"
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={handleForgotPassword} className="space-y-5">
              <div>
                <label className="block text-[13px] font-medium text-[#1D1D1F] mb-1.5">Email address</label>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={e => setForgotEmail(e.target.value)}
                  required
                  autoFocus
                  placeholder="you@example.com"
                  className="w-full border border-[#E5E5EA] rounded-xl px-4 py-3 text-[#1D1D1F] text-sm placeholder-[#AEAEB2] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/10 transition bg-[#FAFAFA]"
                />
              </div>
              {forgotError && (
                <div className="bg-red-50 border border-red-100 text-red-600 text-[13px] rounded-xl px-4 py-3">{forgotError}</div>
              )}
              <button type="submit" disabled={forgotLoading} className="w-full bg-[#DC2626] hover:bg-[#C91C1C] active:bg-[#B91C1C] text-white font-semibold py-3 rounded-xl disabled:opacity-50 transition flex items-center justify-center gap-2 text-sm mt-1">
                {forgotLoading && <Loader2 size={16} className="animate-spin" />}
                {forgotLoading ? 'Sending…' : 'Send Reset Link'}
              </button>
              <button type="button" onClick={() => setForgotMode(false)} className="w-full text-[13px] text-[#6E6E73] hover:text-[#1D1D1F] transition text-center">
                Back to sign in
              </button>
            </form>
          )}
        </div>
        <p className="text-[#AEAEB2] text-xs mt-6">© {new Date().getFullYear()} Finsmart Accounting</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F5F7] px-4">

      <div className="mb-8 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/finsmart-logo.png" alt="Finsmart - Outsource Accounting Partner" className="mx-auto mb-5 h-auto w-[260px]" />
        <h1 className="text-[22px] font-semibold text-[#1D1D1F] tracking-tight">Finsmart MMS</h1>
        <p className="text-[#6E6E73] mt-1 text-sm">Management & Marketing Suite</p>
      </div>

      <div className="w-full max-w-[360px] bg-white rounded-2xl border border-[#E5E5EA] shadow-sm p-8">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-[13px] font-medium text-[#1D1D1F] mb-1.5">
              Email address
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoComplete="email"
              autoFocus
              placeholder="you@example.com"
              className="w-full border border-[#E5E5EA] rounded-xl px-4 py-3 text-[#1D1D1F] text-sm placeholder-[#AEAEB2] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/10 transition bg-[#FAFAFA]"
            />
          </div>

          <div>
            <label className="block text-[13px] font-medium text-[#1D1D1F] mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                className="w-full border border-[#E5E5EA] rounded-xl px-4 py-3 text-[#1D1D1F] text-sm placeholder-[#AEAEB2] focus:outline-none focus:border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/10 transition bg-[#FAFAFA] pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#AEAEB2] hover:text-[#6E6E73] transition"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <div className="flex justify-end -mt-2">
            <button
              type="button"
              onClick={() => { setForgotMode(true); setForgotEmail(email); setError('') }}
              className="text-[12px] text-[#6E6E73] hover:text-[#DC2626] transition"
            >
              Forgot password?
            </button>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-100 text-red-600 text-[13px] rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#DC2626] hover:bg-[#C91C1C] active:bg-[#B91C1C] text-white font-semibold py-3 rounded-xl disabled:opacity-50 transition flex items-center justify-center gap-2 text-sm mt-1"
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>

      <p className="text-[#AEAEB2] text-xs mt-6">
        © {new Date().getFullYear()} Finsmart Accounting
      </p>
    </div>
  )
}
