import { Suspense } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft, ChevronRight, ExternalLink, AlertTriangle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { fetchReportData, meetingRows, timeLabel, format, type Status } from '@/lib/meetings-report'

export const revalidate = 0

const HUBSPOT_MEETING = (id: string) => `https://app-na2.hubspot.com/contacts/242729172/record/0-47/${id}`
const IST = 'Asia/Kolkata'
const PILL: Record<Status, string> = {
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Scheduled: 'bg-blue-50 text-blue-700 border-blue-200',
  Rescheduled: 'bg-amber-50 text-amber-700 border-amber-200',
  'No show': 'bg-slate-100 text-slate-600 border-slate-200',
  Cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
  'Not logged': 'bg-red-50 text-red-700 border-red-200',
}
const STATUS_FILTERS: { key: string; label: string; match: (s: Status) => boolean }[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'completed', label: 'Completed', match: s => s === 'Completed' },
  { key: 'scheduled', label: 'Upcoming', match: s => s === 'Scheduled' },
  { key: 'notlogged', label: 'Outcome not logged', match: s => s === 'Not logged' },
  { key: 'rescheduled', label: 'Rescheduled', match: s => s === 'Rescheduled' },
  { key: 'lost', label: 'No show / cancelled', match: s => s === 'No show' || s === 'Cancelled' },
]

const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) }
const monthStartIST = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1) - 330 * 60_000)

type Q = { month: string; rep: string; status: string }
const href = (q: Q) => `/sales/manager/meetings?month=${q.month}&rep=${encodeURIComponent(q.rep)}&status=${q.status}`

export default async function ManagerMeetingsPage({ searchParams }: { searchParams: Promise<{ month?: string; rep?: string; status?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const sp = await searchParams
  const thisMonth = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7)
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) && sp.month <= shiftMonth(thisMonth, 1) ? sp.month : thisMonth
  const q: Q = { month, rep: sp.rep ?? 'all', status: STATUS_FILTERS.some(f => f.key === sp.status) ? sp.status! : 'all' }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] font-bold text-[#1D1D1F] tracking-tight">Team Meetings</h1>
        <p className="text-sm text-[#6E6E73] mt-0.5">Live from HubSpot. Website bookings are credited to the rep who attends or owns the contact.</p>
        <div className="flex items-center gap-2 mt-3">
          <Link href={href({ ...q, month: shiftMonth(month, -1) })} className="p-1.5 rounded-lg border border-[#E5E5EA] bg-white text-[#6E6E73] hover:text-[#DC2626]"><ChevronLeft size={14} /></Link>
          <span className="text-[13px] font-semibold text-[#1D1D1F] min-w-[130px] text-center">{monthName(month)}</span>
          {month < shiftMonth(thisMonth, 1)
            ? <Link href={href({ ...q, month: shiftMonth(month, 1) })} className="p-1.5 rounded-lg border border-[#E5E5EA] bg-white text-[#6E6E73] hover:text-[#DC2626]"><ChevronRight size={14} /></Link>
            : <span className="p-1.5 rounded-lg border border-[#F0F0F3] text-[#D1D1D6]"><ChevronRight size={14} /></span>}
        </div>
      </div>
      <Suspense key={`${q.month}|${q.rep}|${q.status}`} fallback={<div className="bg-white rounded-2xl border border-[#E5E5EA] p-10 text-center text-sm text-[#6E6E73]">Reading meetings from HubSpot…</div>}>
        <Meetings q={q} />
      </Suspense>
    </div>
  )
}

async function Meetings({ q }: { q: Q }) {
  const token = process.env.HUBSPOT_TOKEN
  if (!token) return <div className="bg-white rounded-2xl border border-[#E5E5EA] p-6 text-sm text-[#6E6E73]">HubSpot is not connected (HUBSPOT_TOKEN is not set).</div>
  const now = new Date()
  const from = monthStartIST(q.month), to = monthStartIST(shiftMonthStr(q.month))
  let all: ReturnType<typeof meetingRows>
  let owners: Record<string, string>
  try {
    const data = await fetchReportData(token, now, from)
    owners = data.owners
    all = meetingRows(data, now).filter(r => r.start >= from && r.start < to)
  } catch (e) {
    return <div className="bg-white rounded-2xl border border-amber-200 p-6 text-sm text-amber-800 flex gap-2"><AlertTriangle size={16} className="mt-0.5" /> Could not read HubSpot right now: {(e instanceof Error ? e.message : String(e)).slice(0, 160)}</div>
  }
  const repName = (id: string) => {
    const n = (owners[id] ?? '').replace(/(\S)\s+Finsmart Accounting$/, '$1')
    return !n ? '(no owner)' : n === 'Finsmart Accounting' ? 'Website, no rep attached' : n
  }
  const reps = [...new Set(all.map(r => r.ownerId))].sort((a, b) => repName(a).localeCompare(repName(b)))
  const byRep = q.rep === 'all' ? all : all.filter(r => r.ownerId === q.rep)
  const sf = STATUS_FILTERS.find(f => f.key === q.status)!
  const rows = byRep.filter(r => sf.match(r.status)).sort((a, b) => b.start.getTime() - a.start.getTime())
  const n = (s: (x: Status) => boolean) => byRep.filter(r => s(r.status)).length

  const tile = (v: number, label: string, tone = 'text-[#1D1D1F]') => (
    <div className="bg-white border border-[#E5E5EA] rounded-xl px-4 py-3"><p className={`text-[24px] font-bold leading-none ${tone}`}>{v}</p><p className="text-[11px] text-[#6E6E73] mt-1">{label}</p></div>
  )
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full text-[12px] font-medium border ${active ? 'bg-[#1D1D1F] text-white border-[#1D1D1F]' : 'bg-white text-[#6E6E73] border-[#E5E5EA] hover:text-[#1D1D1F]'}`

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {tile(byRep.length, 'Meetings this month')}
        {tile(n(s => s === 'Completed'), 'Completed', 'text-emerald-700')}
        {tile(n(s => s === 'Scheduled'), 'Upcoming', 'text-blue-700')}
        {tile(n(s => s === 'Not logged'), 'Outcome not logged', 'text-red-700')}
        {tile(n(s => s === 'Rescheduled' || s === 'No show' || s === 'Cancelled'), 'Rescheduled / lost')}
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href={href({ ...q, rep: 'all' })} className={chip(q.rep === 'all')}>Everyone</Link>
        {reps.map(id => <Link key={id} href={href({ ...q, rep: id })} className={chip(q.rep === id)}>{repName(id)}</Link>)}
      </div>
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map(f => <Link key={f.key} href={href({ ...q, status: f.key })} className={chip(q.status === f.key)}>{f.label}</Link>)}
      </div>

      <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[#F5F5F7] text-[11px] font-bold uppercase tracking-wide text-[#6E6E73]">
                {['Date (IST)', 'IST', 'US ET', 'With', 'Meeting', 'Rep', 'Status', ''].map(h => <th key={h} className="px-4 py-3 whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-[#6E6E73]">No meetings match.</td></tr>}
              {rows.map(r => {
                const p = r.people[0]
                const d = format(r.start, IST, { weekday: 'short', day: '2-digit', month: 'short' })
                return (
                  <tr key={r.id} className="border-t border-[#F0F0F3] align-top">
                    <td className="px-4 py-3 text-[13px] whitespace-nowrap">{`${d('weekday')}, ${d('day')} ${d('month')}`}</td>
                    <td className="px-4 py-3 text-[13px] whitespace-nowrap">{timeLabel(r.start, IST)}</td>
                    <td className="px-4 py-3 text-[12px] whitespace-nowrap text-[#6E6E73]">{timeLabel(r.start, 'America/New_York')}</td>
                    <td className="px-4 py-3">
                      {p ? <><div className="text-[13px] font-semibold text-[#1D1D1F]">{p.name}{r.people.length > 1 ? ` +${r.people.length - 1}` : ''}</div><div className="text-[11px] text-[#6E6E73]">{p.company || p.email}</div></> : <span className="text-[12px] text-[#AEAEB2]">(no contact linked)</span>}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#4A4A4F] max-w-[280px]">{r.title || '(No title)'}</td>
                    <td className="px-4 py-3 text-[12px] whitespace-nowrap">{repName(r.ownerId)}</td>
                    <td className="px-4 py-3"><span className={`inline-block rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${PILL[r.status]}`}>{r.status}</span></td>
                    <td className="px-4 py-3"><a href={HUBSPOT_MEETING(r.id)} target="_blank" rel="noreferrer" className="text-[#6E6E73] hover:text-[#DC2626]" title="Open in HubSpot"><ExternalLink size={14} /></a></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-[#AEAEB2]">Excludes internal meetings, &ldquo;Connect with Maanoj&rdquo;, Smart Outsourcing Talks, team huddles, BNI chapter meetings and Reevo. Times: India (IST) and US Eastern.</p>
    </>
  )
}

const shiftMonthStr = (ym: string) => shiftMonth(ym, 1)
