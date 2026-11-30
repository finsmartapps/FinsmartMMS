'use client'

import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList, Legend } from 'recharts'
import { Panel } from '@/components/marketing/ui/panel'
import { CalendarCheck, X, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Lead } from '@/types'

const MONTHS = 12
const HUBSPOT_COLOR = '#0ea5e9'

export interface HubspotMeeting {
  id: string
  owner_key: string
  meeting_date: string
  title: string | null
  contact_name: string | null
  contact_email: string | null
  company: string | null
}

interface MonthMeta { key: string; label: string; from: string; to: string }
type Source = 'mms' | 'hubspot'

function fmtDate(iso: string | null) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('T')[0].split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
}

const th = 'px-4 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wide whitespace-nowrap'

function MeetingsModal({ owner, month, mmsLeads, hubspot, initial, onClose }: {
  owner: string; month: MonthMeta; mmsLeads: Lead[]; hubspot: HubspotMeeting[]; initial: Source; onClose: () => void
}) {
  const [tab, setTab] = useState<Source>(initial)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-white font-extrabold text-lg">{owner} — Successful Meetings, {month.label}</h3>
            <p className="text-amber-50 text-xs mt-0.5">MMS {mmsLeads.length} (by lead date) · HubSpot {hubspot.length} (by meeting date)</p>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white transition-colors"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex gap-2 px-6 pt-4 shrink-0">
          {([['mms', `MMS (${mmsLeads.length})`], ['hubspot', `HubSpot (${hubspot.length})`]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${tab === k ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'mms' ? (
          mmsLeads.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-slate-400 text-sm py-12">No successful meetings in MMS for {month.label}</div>
          ) : (
            <div className="flex-1 overflow-y-auto mt-3">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                  <tr>{['Name', 'Company', 'Lead Date', 'Lead Source', 'Status', 'Stage', 'Outcome', 'Assigned'].map(h => <th key={h} className={th}>{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {mmsLeads.map(l => (
                    <tr key={l.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{l.name || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{l.company_name || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap tabular-nums">{fmtDate(l.lead_date)}</td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{l.lead_source || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{l.lead_status || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{l.lead_stage || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{l.meeting_outcome || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{l.assigned_to || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : hubspot.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-slate-400 text-sm py-12">No completed meetings in HubSpot for {month.label}</div>
        ) : (
          <div className="flex-1 overflow-y-auto mt-3">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                <tr>{['Meeting date', 'Contact', 'Email', 'Company', 'Meeting name'].map(h => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {hubspot.map(m => (
                  <tr key={m.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap tabular-nums">{fmtDate(m.meeting_date)}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{m.contact_name || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{m.contact_email || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{m.company || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-500">{m.title || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// One card = one person. `match` finds the person in the free-text Assigned To column
// (e.g. "Maanoj", "Maanoj Shah", "Piyush + Sharvari" all count for their first name).
// Two bars per month: MMS (successful meetings by lead date) and HubSpot (completed meetings by meeting date).
export default function MeetingsByOwner({ leads, owner, match, color, hubspot = [] }: {
  leads: Lead[]
  owner: string
  match: string
  color: string
  hubspot?: HubspotMeeting[]
}) {
  const [offset, setOffset] = useState(0)
  const [active, setActive] = useState<{ month: MonthMeta; source: Source } | null>(null)

  const mine = useMemo(() => leads.filter(l => l.successful_meetings && (l.assigned_to ?? '').toLowerCase().includes(match.toLowerCase())), [leads, match])

  const { data, months } = useMemo(() => {
    const today = new Date()
    const anchor = new Date(today.getFullYear(), today.getMonth() - offset * MONTHS, 1)
    const months: MonthMeta[] = Array.from({ length: MONTHS }, (_, i) => {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() - (MONTHS - 1 - i), 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
      return { key, label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }), from: `${key}-01`, to: `${key}-${String(last).padStart(2, '0')}` }
    })
    const data = months.map(m => ({
      name: m.label,
      mms: mine.filter(l => (l.lead_date ?? '') >= m.from && (l.lead_date ?? '') <= m.to).length,
      hubspot: hubspot.filter(h => h.meeting_date >= m.from && h.meeting_date <= m.to).length,
    }))
    return { data, months }
  }, [mine, hubspot, offset])

  const mmsTotal = data.reduce((s, d) => s + d.mms, 0)
  const hsTotal = data.reduce((s, d) => s + d.hubspot, 0)

  const modalMms = useMemo(() => !active ? [] : mine
    .filter(l => (l.lead_date ?? '') >= active.month.from && (l.lead_date ?? '') <= active.month.to)
    .sort((a, b) => (b.lead_date ?? '').localeCompare(a.lead_date ?? '')), [mine, active])
  const modalHs = useMemo(() => !active ? [] : hubspot
    .filter(h => h.meeting_date >= active.month.from && h.meeting_date <= active.month.to)
    .sort((a, b) => b.meeting_date.localeCompare(a.meeting_date)), [hubspot, active])

  const open = (source: Source) => (d: { name?: string }) => {
    const m = months.find(m => m.label === d?.name)
    if (m) setActive({ month: m, source })
  }

  return (
    <>
      <Panel icon={CalendarCheck} title={`Successful Meetings — ${owner}`} accent="amber"
        caption={`${months[0].label} – ${months[months.length - 1].label} · MMS ${mmsTotal} · HubSpot ${hsTotal} · click any bar for details`}>
        <div style={{ height: 240 }} className="w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 20, right: 8, left: 0, bottom: 4 }} barCategoryGap="22%" barGap={2} style={{ cursor: 'pointer' }}>
              <CartesianGrid vertical={false} stroke="#eef0f5" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b', fontWeight: 600 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
              <Tooltip cursor={{ fill: 'rgba(245, 158, 11, 0.08)' }} />
              <Legend verticalAlign="bottom" height={22} iconType="square" wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="mms" name="MMS (by lead date)" fill={color} radius={[4, 4, 0, 0]} maxBarSize={22} onClick={open('mms')}>
                <LabelList dataKey="mms" position="top" fontSize={10} fontWeight={700} fill="#64748b"
                  formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
              </Bar>
              <Bar dataKey="hubspot" name="HubSpot (completed, by meeting date)" fill={HUBSPOT_COLOR} radius={[4, 4, 0, 0]} maxBarSize={22} onClick={open('hubspot')}>
                <LabelList dataKey="hubspot" position="top" fontSize={10} fontWeight={700} fill="#0369a1"
                  formatter={(v: unknown) => (Number(v) > 0 ? String(v) : '')} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center justify-between mt-2 px-1">
          <span className="text-[11px] text-slate-400">MMS = lead date of the meeting lead · HubSpot = date the meeting took place</span>
          <div className="flex items-center gap-1">
            <button onClick={() => setOffset(o => o + 1)} className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors">
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button onClick={() => setOffset(o => o - 1)} disabled={offset === 0}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Panel>
      {active && <MeetingsModal owner={owner} month={active.month} mmsLeads={modalMms} hubspot={modalHs} initial={active.source} onClose={() => setActive(null)} />}
    </>
  )
}
