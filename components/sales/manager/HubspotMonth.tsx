import Link from 'next/link'
import { ChevronLeft, ChevronRight, AlertTriangle } from 'lucide-react'
import { dayIn, isWeekend } from '@/lib/activity-report'
import { getMonth, daysOfMonth, type Row } from '@/lib/sales-dashboard-data'

// Month-at-a-glance table straight from HubSpot, laid out like the Sales Activity Tracker workbook:
// one block per rep, metrics down the side, days across, totals at the end. Days follow the US Eastern day
// (the same rule as the tracker: one Eastern day holds both reps' full shifts).

const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) }

export function MonthNav({ ym, thisMonth }: { ym: string; thisMonth: string }) {
  return (
    <div className="flex items-center gap-2 mt-2">
      <Link href={`/sales/manager?month=${shiftMonth(ym, -1)}`} className="p-1.5 rounded-lg border border-[#E5E5EA] bg-white text-[#6E6E73] hover:text-[#DC2626]"><ChevronLeft size={14} /></Link>
      <span className="text-[13px] font-semibold text-[#1D1D1F] min-w-[120px] text-center">{monthName(ym)}</span>
      {ym < thisMonth
        ? <Link href={`/sales/manager?month=${shiftMonth(ym, 1)}`} className="p-1.5 rounded-lg border border-[#E5E5EA] bg-white text-[#6E6E73] hover:text-[#DC2626]"><ChevronRight size={14} /></Link>
        : <span className="p-1.5 rounded-lg border border-[#F0F0F3] text-[#D1D1D6]"><ChevronRight size={14} /></span>}
    </div>
  )
}

export async function HubspotMonth({ ym }: { ym: string }) {
  const todayET = dayIn(new Date(), 'America/New_York')
  let days: string[] = daysOfMonth(ym)
  let all: { name: string; rows: Row[] }[] = []
  let computedAt = ''
  try {
    const m = await getMonth(ym)
    days = m.days; all = m.blocks; computedAt = m.computedAt
  } catch (e) {
    return <div className="bg-white rounded-2xl border border-amber-200 p-6 text-sm text-amber-800 flex gap-2"><AlertTriangle size={16} className="mt-0.5" /> Could not read HubSpot right now: {(e instanceof Error ? e.message : String(e)).slice(0, 160)}</div>
  }

  const cell = 'px-1.5 py-1.5 text-center text-[12px] tabular-nums'
  return (
    <div className="space-y-6">
      <p className="text-[11px] text-[#AEAEB2]">Data as of {new Date(computedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })} IST. Refreshed automatically every morning at 9:00 AM IST.</p>
      {all.map(b => (
        <div key={b.name} className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden" style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
          <div className="px-4 py-3 border-b border-[#F0F0F3] flex items-center gap-2">
            <div className="w-7 h-7 rounded-full gradient-brand flex items-center justify-center text-white text-[12px] font-bold">{b.name[0]}</div>
            <p className="text-[14px] font-bold text-[#1D1D1F]">{b.name}</p>
            <span className="text-[11px] text-[#AEAEB2] ml-1">from HubSpot, US Eastern days</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[#0b2545] text-white text-[11px]">
                  <th className="sticky left-0 z-10 bg-[#0b2545] text-left px-3 py-2 font-semibold min-w-[150px]">{monthName(ym)}</th>
                  <th className="px-2 py-2 font-semibold min-w-[52px] bg-[#133a66]">Total</th>
                  {days.map(d => (
                    <th key={d} className={`px-1 py-2 font-medium min-w-[34px] ${d === todayET ? 'bg-[#DC2626]' : isWeekend(d) ? 'bg-[#35506f]' : ''}`}>
                      <div>{Number(d.slice(8))}</div>
                      <div className="text-[9px] font-normal opacity-70">{new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' })}</div>
                    </th>
                  ))}
                  <th className="px-2 py-2 font-semibold min-w-[56px] bg-[#133a66]">Total</th>
                </tr>
              </thead>
              <tbody>
                {b.rows.map(r => r.values.length === 0 ? (
                  <tr key={r.label} className="bg-[#F5F5F7]"><td colSpan={days.length + 3} className="sticky left-0 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[#6E6E73]">{r.label}</td></tr>
                ) : (
                  <tr key={r.label} className="border-t border-[#F0F0F3] hover:bg-[#FAFAFB]">
                    <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-[12px] text-[#1D1D1F] whitespace-nowrap" title={r.hint}>{r.label}</td>
                    <td className={`${cell} font-bold bg-[#F5F8FC] text-[#0b2545]`}>{r.values.reduce((a, c) => a + c, 0)}</td>
                    {r.values.map((v, i) => (
                      <td key={i} className={`${cell} ${days[i] > todayET ? 'text-[#D1D1D6]' : v === 0 ? 'text-[#C7C7CC]' : 'text-[#1D1D1F] font-medium'} ${isWeekend(days[i]) ? 'bg-[#FAFAFB]' : ''} ${days[i] === todayET ? 'bg-red-50' : ''}`}>
                        {days[i] > todayET && r.label !== 'Still to come' ? '' : v || '·'}
                      </td>
                    ))}
                    <td className={`${cell} font-bold bg-[#F5F8FC] text-[#0b2545]`}>{r.values.reduce((a, c) => a + c, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  )
}
