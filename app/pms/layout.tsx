import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { Nunito, Nunito_Sans } from 'next/font/google'
import { ActivityBeacon } from '@/components/ActivityBeacon'
import { PmsShell } from '@/components/pms/PmsShell'

const nunitoSans = Nunito_Sans({ subsets: ['latin'], variable: '--font-nunito-sans', display: 'swap' })
const nunito = Nunito({ subsets: ['latin'], variable: '--font-nunito', display: 'swap' })
const fontVars = `${nunitoSans.variable} ${nunito.variable}`

export const metadata: Metadata = { title: 'Finsmart Projects' }

export default async function PmsLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('name, role, has_pms, is_active, has_sales, has_marketing, has_warehouse, has_advocacy, has_ms_social, has_account_pursuit, has_engagement')
    .eq('id', user.id)
    .single()

  if (!profile || !profile.is_active) redirect('/login')
  if (!profile.has_pms) {
    return (
      <div className={`${fontVars} flex min-h-screen items-center justify-center bg-[#FAFAF9] p-6`} style={{ fontFamily: "var(--font-nunito-sans), sans-serif" }}>
        <div className="max-w-sm rounded-2xl bg-white p-8 text-center shadow-lg">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-red-600 to-orange-500 text-xl font-extrabold text-white">F</div>
          <h1 className="text-lg font-bold text-slate-900">Finsmart Projects</h1>
          <p className="mt-2 text-sm text-slate-500">You do not have access yet. Ask an admin to switch on Projects for your account.</p>
          <a href="/" className="mt-5 inline-block text-sm font-semibold text-red-600">Back to FinsmartHQ</a>
        </div>
      </div>
    )
  }

  return <div className={fontVars}><ActivityBeacon /><PmsShell me={{ id: user.id, name: profile.name, isAdmin: profile.role === 'admin', canSeeActivity: ['admin', 'manager'].includes(profile.role ?? ''), hasMms: Boolean(profile.has_sales || profile.has_marketing || profile.has_warehouse || profile.has_advocacy || profile.has_ms_social || profile.has_account_pursuit || profile.has_engagement) }}>{children}</PmsShell></div>
}
