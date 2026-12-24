import { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { HubspotMonth, MonthNav } from '@/components/sales/manager/HubspotMonth'
import { todayIST, formatDisplayDate } from '@/lib/utils'

export const revalidate = 0

export default async function ManagerDashboard({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const today = todayIST()
  const { month: monthParam } = await searchParams
  const thisMonth = today.slice(0, 7)
  const ym = monthParam && /^\d{4}-\d{2}$/.test(monthParam) && monthParam <= thisMonth ? monthParam : thisMonth

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-[#1D1D1F] tracking-tight">Team Dashboard</h1>
          <div className="flex items-center gap-2 mt-1 text-sm text-[#6E6E73]">
            <CalendarDays size={14} />
            <span>{formatDisplayDate(today)}</span>
          </div>
          <MonthNav ym={ym} thisMonth={thisMonth} />
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <div className="bg-white border border-[#E5E5EA] rounded-2xl px-5 py-3 text-center max-w-[190px]" style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
            <p className="text-[13px] font-semibold text-[#1D1D1F]">Live from HubSpot</p>
            <p className="text-[11px] text-[#AEAEB2] mt-0.5">US Eastern day, no manual logging</p>
          </div>
          <Link href={`/sales/manager?month=${ym}`} className="flex items-center gap-1.5 text-[13px] text-[#6E6E73] hover:text-[#DC2626] transition border border-[#E5E5EA] rounded-xl px-3 py-2.5 bg-white hover:border-[#DC2626]" style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
            <RefreshCw size={14} />
            <span>Reload</span>
          </Link>
        </div>
      </div>

      <Suspense key={ym} fallback={<div className="bg-white rounded-2xl border border-[#E5E5EA] p-10 text-center text-sm text-[#6E6E73]">Reading the month from HubSpot… this can take up to 20 seconds the first time.</div>}>
        <HubspotMonth ym={ym} />
      </Suspense>
    </div>
  )
}
