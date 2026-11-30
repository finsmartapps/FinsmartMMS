'use client'

import { useMemo, useState } from 'react'
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { PageHero, Panel } from '@/components/marketing/ui/panel'
import { BadgeDollarSign, Gauge, Layers, CalendarDays, Wallet, Lightbulb, BookOpen, Target } from 'lucide-react'
import { summarize, monthly, eventRows, onlineOffline, customerRows, sqlRows, ONLINE_SOURCES_LABEL, OFFLINE_SOURCES_LABEL, MONTH_KEYS, fmtUSD, fmtNum, type CplLead, type GroupStats } from '@/lib/cpl/calc'
import { BUDGET_ROWS } from '@/lib/cpl/budget-data'
import { SPEND_ROWS } from '@/lib/cpl/spend-data'

const monthLabel = (k: string) => new Date(k + '-01T00:00:00').toLocaleDateString('en-US', { month: 'short', year: '2-digit' })

function Kpi({ label, value, sub, tone = 'slate', onClick }: { label: string; value: string; sub?: string; tone?: 'slate' | 'indigo' | 'emerald' | 'rose' | 'amber'; onClick?: () => void }) {
  const bar = { slate: 'bg-slate-300', indigo: 'bg-indigo-500', emerald: 'bg-emerald-500', rose: 'bg-rose-500', amber: 'bg-amber-500' }[tone]
  return (
    <div onClick={onClick} title={onClick ? 'Click for details' : undefined}
      className={`relative bg-white rounded-2xl ring-1 ring-slate-200/70 shadow-sm p-4 overflow-hidden ${onClick ? 'cursor-pointer hover:ring-indigo-300 hover:shadow-md transition' : ''}`}>
      <span className={`absolute left-0 top-0 bottom-0 w-1 ${bar}`} />
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{label}</p>
      <p className="text-2xl font-extrabold text-slate-800 tabular-nums mt-1">{value}</p>
      {sub && <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{sub}</p>}
    </div>
  )
}

const th = 'px-3 py-2.5 text-right text-[11px] font-bold text-slate-400 uppercase tracking-wider whitespace-nowrap'
const td = 'px-3 py-2.5 text-right tabular-nums whitespace-nowrap'

function ChannelBlock({ title, subtitle, spendNote, g, margin, tone, onSql }: { title: string; subtitle: string; spendNote: string; g: GroupStats; margin: number; tone: 'indigo' | 'amber'; onSql: () => void }) {
  const payback = g.cac !== null && g.avgMrr > 0 && margin > 0 ? g.cac / (g.avgMrr * (margin / 100)) : null
  const revPayback = g.cac !== null && g.avgMrr > 0 ? g.cac / g.avgMrr : null
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-base font-extrabold text-slate-800">{title}</h2>
        <span className="text-[11px] text-slate-400">{subtitle}</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <Kpi label={`${title} spend`} value={fmtUSD(g.spend)} sub={spendNote} tone={tone} />
        <Kpi label="MQLs (all leads)" value={fmtNum(g.mqls)} sub="Leads from these sources" />
        <Kpi label="Cost per MQL" value={fmtUSD(g.cpl)} sub="Spend ÷ MQLs" tone="amber" />
        <Kpi label="SQL (meeting booked)" value={fmtNum(g.sqls)} sub={`${fmtNum(g.meetings)} meetings held`} onClick={onSql} />
        <Kpi label="Cost per SQL" value={fmtUSD(g.costPerSql)} sub="Per booked meeting" tone="amber" />
        <Kpi label="Cost per meeting" value={fmtUSD(g.costPerMeeting)} sub="Per meeting held" />
        <Kpi label="Customer Acquisition Cost" value={fmtUSD(g.cac)} sub={`${fmtNum(g.customers)} new customers · spend ÷ customers`} tone="rose" />
        <Kpi label="ARR per $1 spent" value={g.arrPerDollar === null ? '—' : g.arrPerDollar.toFixed(2) + 'x'} sub={`${fmtUSD(g.arr)} new ARR`} tone="emerald" />
        <Kpi label="Cost per seat" value={fmtUSD(g.costPerSeat)} sub={`${fmtNum(g.seats, 2)} seats · 160 hrs = 1 seat`} />
        <Kpi label="CAC payback (profit)" value={payback === null ? '—' : payback.toFixed(1) + ' mo'} sub={`At ${margin}% margin · on revenue alone ${revPayback === null ? '—' : revPayback.toFixed(1) + ' mo'}`} tone={payback !== null && payback > 12 ? 'rose' : 'emerald'} />
      </div>
    </section>
  )
}

export default function CplView({ leads }: { leads: CplLead[] }) {
  const [from, setFrom] = useState<string>(MONTH_KEYS[0])
  const [to, setTo] = useState<string>('2026-11')
  const [est, setEst] = useState(true)
  const [margin, setMargin] = useState(60) // gross margin %, used for the profit-based payback
  const [custOpen, setCustOpen] = useState<'online' | 'offline' | 'all' | null>(null)
  const [sqlOpen, setSqlOpen] = useState<'online' | 'offline' | 'all' | null>(null)
  const f = from <= to ? from : to
  const t = from <= to ? to : from

  const S = useMemo(() => summarize(leads, f, t, est), [leads, f, t, est])
  const M = useMemo(() => monthly(leads, f, t, est), [leads, f, t, est])
  const OO = useMemo(() => onlineOffline(leads, f, t, est), [leads, f, t, est])
  const E = useMemo(() => eventRows(leads, f, t, est), [leads, f, t, est])
  const paybackProfit = S.paybackMonths !== null && margin > 0 ? S.paybackMonths / (margin / 100) : null
  const fullPeriod = f === MONTH_KEYS[0] && t === MONTH_KEYS[MONTH_KEYS.length - 1]

  // ── CMO read: plain-language observations computed from the numbers (online vs offline) ──
  const insights = useMemo(() => {
    const out: { tone: 'good' | 'bad' | 'info'; text: string }[] = []
    const on = OO.online, off = OO.offline
    const pb = (g: GroupStats) => (g.cac !== null && g.avgMrr > 0 && margin > 0 ? g.cac / (g.avgMrr * (margin / 100)) : null)
    if (on.cac !== null && off.cac !== null) {
      const cheap = on.cac <= off.cac ? ['Online', on, 'Offline', off] as const : ['Offline', off, 'Online', on] as const
      out.push({ tone: 'info', text: `${cheap[0]} wins customers more cheaply: ${fmtUSD(cheap[1].cac)} per customer against ${fmtUSD(cheap[3].cac)} for ${cheap[2]} (${(cheap[3].cac! / Math.max(cheap[1].cac!, 1)).toFixed(1)}x more).` })
    }
    if (OO.total > 0 && (on.arr + off.arr) > 0) {
      const offShare = (off.spend / OO.total) * 100, offArr = (off.arr / (on.arr + off.arr)) * 100
      out.push({ tone: offArr < offShare ? 'bad' : 'good', text: `Offline takes ${offShare.toFixed(0)}% of spend (${fmtUSD(off.spend)}) and brings ${offArr.toFixed(0)}% of new ARR (${fmtUSD(off.arr)}). Online takes ${(100 - offShare).toFixed(0)}% of spend for ${(100 - offArr).toFixed(0)}% of ARR.` })
    }
    if (on.mqls > 0 && off.mqls > 0) {
      const onRate = (on.meetings / on.mqls) * 100, offRate = (off.meetings / off.mqls) * 100
      out.push({ tone: 'info', text: `Offline gives more leads for less (${fmtUSD(off.cpl)} vs ${fmtUSD(on.cpl)} per MQL) but fewer of them turn into meetings: ${offRate.toFixed(0)}% of offline MQLs reach a held meeting against ${onRate.toFixed(0)}% online. Cost per meeting held: offline ${fmtUSD(off.costPerMeeting)}, online ${fmtUSD(on.costPerMeeting)}.` })
    }
    const bookedHeld = (g: GroupStats) => (g.sqls > 0 ? (g.meetings / g.sqls) * 100 : null)
    if (bookedHeld(on) !== null && bookedHeld(off) !== null) {
      out.push({ tone: 'info', text: `Booked meetings that actually take place: ${bookedHeld(on)!.toFixed(0)}% online and ${bookedHeld(off)!.toFixed(0)}% offline. The rest are no-shows, cancellations, reschedules or not yet recorded.` })
    }
    const zero = E.rows.filter(r => r.total >= 2000 && r.customers === 0)
    if (zero.length) {
      const sp = zero.reduce((s, r) => s + r.total, 0)
      out.push({ tone: 'bad', text: `${zero.length} offline event${zero.length > 1 ? 's' : ''} with $2K+ spend ha${zero.length > 1 ? 've' : 's'} no customer yet (${fmtUSD(sp)} in total): ${zero.slice(0, 4).map(r => r.event).join(', ')}${zero.length > 4 ? '…' : ''}.` })
    }
    const winners = E.rows.filter(r => r.arr > 0 && r.arrPerDollar !== null).sort((a, b) => (b.arrPerDollar ?? 0) - (a.arrPerDollar ?? 0))
    if (winners[0]) out.push({ tone: 'good', text: `Best event return: ${winners[0].event} — ${fmtUSD(winners[0].arr)} ARR on ${fmtUSD(winners[0].total)} spend (${(winners[0].arrPerDollar ?? 0).toFixed(1)}x).` })
    if (pb(on) !== null || pb(off) !== null) {
      out.push({ tone: [pb(on), pb(off)].some(v => v !== null && v > 12) ? 'bad' : 'good', text: `CAC payback on profit at ${margin}% gross margin: online ${pb(on) === null ? '—' : pb(on)!.toFixed(1) + ' months'}, offline ${pb(off) === null ? '—' : pb(off)!.toFixed(1) + ' months'} (under 12 is healthy).` })
    }
    if (S.spend.total > 0) out.push({ tone: 'info', text: `Each $1 spent has produced ${(S.arrPerDollar ?? 0).toFixed(2)} of new ARR overall: online ${(on.arrPerDollar ?? 0).toFixed(2)}x, offline ${(off.arrPerDollar ?? 0).toFixed(2)}x.` })
    return out
  }, [OO, E, S, margin])

  const heads = Object.entries(S.spend.byHead).sort((a, b) => b[1] - a[1])
  const maxHead = Math.max(...heads.map(h => h[1]), 1)

  // ── Budget vs actual (USD, Apr–Nov 26 from the workbook) ──
  const budget = useMemo(() => {
    const g = new Map<string, { b: number; a: number; bfy: number; afy: number }>()
    for (const r of BUDGET_ROWS) {
      const cur = g.get(r.head) ?? { b: 0, a: 0, bfy: 0, afy: 0 }
      g.set(r.head, { b: cur.b + r.b, a: cur.a + r.a, bfy: cur.bfy + r.bfy, afy: cur.afy + r.afy })
    }
    return [...g.entries()].map(([head, v]) => ({ head, ...v }))
  }, [])
  const budgetTotal = budget.reduce((s, r) => ({ b: s.b + r.b, a: s.a + r.a, bfy: s.bfy + r.bfy, afy: s.afy + r.afy }), { b: 0, a: 0, bfy: 0, afy: 0 })

  // Spend by head and month, Apr–Mar (scheduled Dec–Mar costs follow the tick box above)
  const matrix = useMemo(() => {
    const heads = ['People', 'Events', 'Travel', 'Podcast & Virtual', 'Tools']
    const cell = (h: string, m: string) => SPEND_ROWS.filter(r => r.head === h && r.m === m && (est || !r.est)).reduce((s, r) => s + r.usd, 0)
    const isEst = (h: string, m: string) => est && SPEND_ROWS.some(r => r.head === h && r.m === m && r.est)
    const keys = MONTH_KEYS.filter(m => m >= f && m <= t)
    const rows = heads.map(h => ({ h, vals: keys.map(m => ({ v: cell(h, m), e: isEst(h, m) })) }))
    const totals = keys.map((_, i) => rows.reduce((s, r) => s + r.vals[i].v, 0))
    return { keys, rows, totals }
  }, [est, f, t])

  return (
    <div className="space-y-6">
      <PageHero icon={BadgeDollarSign} title="CPL Calculation"
        subtitle="What each lead, meeting and customer really costs — marketing spend from the Budget vs Actuals workbook set against MMS leads and closed-won deals." />

      {/* Period */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Period</span>
        <select value={from} onChange={e => setFrom(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white">
          {MONTH_KEYS.map(k => <option key={k} value={k}>{monthLabel(k)}</option>)}
        </select>
        <span className="text-xs text-slate-400">to</span>
        <select value={to} onChange={e => setTo(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white">
          {MONTH_KEYS.map(k => <option key={k} value={k}>{monthLabel(k)}</option>)}
        </select>
        {<button onClick={() => { setFrom(MONTH_KEYS[0]); setTo('2026-11') }} className="text-xs font-semibold text-indigo-600 hover:underline">Actual to date (Apr–Nov 26)</button>}
        {!fullPeriod && <button onClick={() => { setFrom(MONTH_KEYS[0]); setTo(MONTH_KEYS[MONTH_KEYS.length - 1]) }} className="text-xs font-semibold text-indigo-600 hover:underline">Full year Apr 26–Mar 27</button>}
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
          <input type="checkbox" checked={est} onChange={e => setEst(e.target.checked)} className="accent-indigo-600" />
          Include scheduled Dec–Mar costs
        </label>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          Gross margin
          <input type="number" min={1} max={100} value={margin} onChange={e => setMargin(Math.min(100, Math.max(1, Number(e.target.value) || 60)))}
            className="w-16 text-sm border border-slate-200 rounded-lg px-2 py-1 bg-white" />%
        </label>
        <span className="text-[11px] text-slate-400 basis-full">
          Financial year Apr 26–Mar 27, as in the workbook. Actual spend exists to Nov 26 ($316,656). Dec–Mar show only salaries and tools already scheduled in the workbook (about {fmtUSD(67110)}), with no programs or leads yet, so cost per MQL and CAC read high for the full year. Use &quot;Actual to date&quot; for a like-for-like view, or untick the box to drop the scheduled costs. Leads count by lead date, customers by closed date.
        </span>
      </div>

      {/* KPIs: total, then online and offline side by side in the same layout */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Total spend" value={fmtUSD(OO.total)} sub="Online + offline" tone="indigo" />
        <Kpi label="Online spend" value={fmtUSD(OO.online.spend)} sub={`${OO.total > 0 ? Math.round((OO.online.spend / OO.total) * 100) : 0}% · salary + online events + tools`} />
        <Kpi label="Offline spend" value={fmtUSD(OO.offline.spend)} sub={`${OO.total > 0 ? Math.round((OO.offline.spend / OO.total) * 100) : 0}% · events + conferences + travel`} tone="amber" />
        <Kpi label="Total leads" value={fmtNum(OO.online.mqls + OO.offline.mqls)} sub={`Online ${fmtNum(OO.online.mqls)} · Offline ${fmtNum(OO.offline.mqls)}`} tone="emerald" />
      </div>
      <ChannelBlock title="Online" subtitle={ONLINE_SOURCES_LABEL} spendNote="Salary + online events + tools" g={OO.online} margin={margin} tone="indigo" onSql={() => setSqlOpen('online')} />
      <ChannelBlock title="Offline" subtitle={OFFLINE_SOURCES_LABEL} spendNote="Events + conferences + travel" g={OO.offline} margin={margin} tone="amber" onSql={() => setSqlOpen('offline')} />

      {/* Quick glossary */}
      <div className="rounded-2xl bg-indigo-50/60 ring-1 ring-indigo-100 px-5 py-3 text-[12px] text-slate-600 leading-relaxed">
        <span className="font-bold text-indigo-700">Quick guide · </span>
        <b>MQL</b> = every lead · <b>SQL</b> = a meeting was booked · <b>Meeting held</b> = the meeting took place · <b>Cost per MQL</b> = total spend ÷ MQLs ·
        <b> CAC (Customer Acquisition Cost)</b> = total spend ÷ new customers, i.e. what it costs to win one customer ·
        <b> ARR</b> = yearly revenue (MRR × 12 + one-time) · <b>CAC payback</b> = months to earn the CAC back from a new customer&apos;s gross profit (average monthly revenue × gross margin; margin is set at the top, default 60%).
      </div>

      {/* CMO read */}
      <Panel icon={Lightbulb} title="CMO read" accent="amber" caption="Plain-language observations generated from the numbers for the selected period">
        <ul className="space-y-2">
          {insights.map((i, k) => (
            <li key={k} className="flex gap-2.5 text-[13px] text-slate-700 leading-snug">
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${i.tone === 'good' ? 'bg-emerald-500' : i.tone === 'bad' ? 'bg-rose-500' : 'bg-indigo-400'}`} />
              <span>{i.text}</span>
            </li>
          ))}
        </ul>
      </Panel>

      {/* Channels: online vs offline */}
      <Panel icon={Layers} title="Channel economics" accent="indigo" caption="Online = webinar, organic, direct, sales self generated, LinkedIn, email, Meta Ads, calling, social media · Offline = event, referral" noPad>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr>
                <th className={th + ' text-left'}>Channel</th><th className={th}>Spend</th><th className={th}>MQL</th><th className={th}>Cost / MQL</th><th className={th}>SQL (booked)</th><th className={th}>Cost / SQL</th>
                <th className={th}>Meetings held</th><th className={th}>Customers</th><th className={th}>Seats</th><th className={th} title="Customer Acquisition Cost = spend ÷ new customers">CAC</th><th className={th}>Cost / seat</th><th className={th}>New ARR</th><th className={th}>ARR / $1</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {([['Online', OO.online], ['Offline', OO.offline]] as const).map(([name, g]) => (
                <tr key={name} className="hover:bg-slate-50/60">
                  <td className="px-3 py-2.5 font-bold text-slate-800">{name}</td>
                  <td className={td + ' font-semibold text-slate-700'}>{fmtUSD(g.spend)}</td>
                  <td className={td}>{fmtNum(g.mqls)}</td>
                  <td className={td + ' font-bold text-amber-600'}>{fmtUSD(g.cpl)}</td>
                  <td className={td}><button onClick={() => setSqlOpen(name === 'Online' ? 'online' : 'offline')} className="underline decoration-dotted underline-offset-2 hover:text-indigo-700" title="Click for details">{fmtNum(g.sqls)}</button></td>
                  <td className={td}>{fmtUSD(g.costPerSql)}</td>
                  <td className={td}>{fmtNum(g.meetings)}</td>
                  <td className={td + ' text-emerald-700 font-semibold'}>
                    <button onClick={() => setCustOpen(name === 'Online' ? 'online' : 'offline')} className="underline decoration-dotted underline-offset-2 hover:text-emerald-900" title="Click for customer details">{fmtNum(g.customers)}</button>
                  </td>
                  <td className={td + ' font-semibold text-slate-700'}>{g.seats > 0 ? fmtNum(g.seats, 2) : '—'}</td>
                  <td className={td + ' font-bold text-rose-600'}>{fmtUSD(g.cac)}</td>
                  <td className={td}>{fmtUSD(g.costPerSeat)}</td>
                  <td className={td}>{fmtUSD(g.arr)}</td>
                  <td className={td}>{g.arrPerDollar === null || g.arr <= 0 ? '—' : g.arrPerDollar.toFixed(2) + 'x'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t-2 border-slate-200">
              <tr className="font-extrabold text-slate-800">
                <td className="px-3 py-2.5 text-[11px] uppercase tracking-wider">Blended</td>
                <td className={td}>{fmtUSD(OO.total)}</td><td className={td}>{fmtNum(OO.online.mqls + OO.offline.mqls)}</td><td className={td + ' text-amber-600'}>{fmtUSD(S.cpl)}</td>
                <td className={td}><button onClick={() => setSqlOpen('all')} className="underline decoration-dotted underline-offset-2 hover:text-indigo-700" title="Click for details">{fmtNum(OO.online.sqls + OO.offline.sqls)}</button></td><td className={td}>{fmtUSD(S.costPerSql)}</td><td className={td}>{fmtNum(OO.online.meetings + OO.offline.meetings)}</td>
                <td className={td + ' text-emerald-700'}><button onClick={() => setCustOpen('all')} className="underline decoration-dotted underline-offset-2 hover:text-emerald-900" title="Click for customer details">{fmtNum(S.customers)}</button></td><td className={td}>{fmtNum(S.seats, 2)}</td><td className={td + ' text-rose-600'}>{fmtUSD(S.cac)}</td><td className={td}>{fmtUSD(S.costPerSeat)}</td>
                <td className={td}>{fmtUSD(S.arr)}</td><td className={td}>{S.arrPerDollar === null ? '—' : S.arrPerDollar.toFixed(2) + 'x'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100">
          Spend follows the workbook&apos;s own split: Online = salaries, podcast/virtual and tools; Offline = events, conferences and travel. Leads, meetings and customers are grouped by lead source. See Definitions below.
        </p>
      </Panel>
      {sqlOpen && (() => {
        const rows = sqlRows(leads, f, t, sqlOpen)
        const label = sqlOpen === 'all' ? 'All channels' : sqlOpen === 'online' ? 'Online' : 'Offline'
        const held = rows.filter(r => r.held).length
        const fd = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => setSqlOpen(null)}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
              <div className="bg-gradient-to-r from-indigo-600 to-violet-500 px-6 py-4 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-white font-extrabold text-lg">{label} SQLs (meeting booked), {f} to {t}</h3>
                  <p className="text-indigo-50 text-xs mt-0.5">{rows.length} SQLs · {held} meetings held · by lead date</p>
                </div>
                <button onClick={() => setSqlOpen(null)} className="text-white/80 hover:text-white text-xl leading-none" aria-label="Close">×</button>
              </div>
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                    <tr>{['Lead', 'Company', 'Source', 'Event / data source', 'Lead date', 'Stage', 'Meeting outcome', 'Held', 'Assigned'].map(h => <th key={h} className="px-3 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {rows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{r.name || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.company || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.source || '—'}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{r.dataSource || '—'}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fd(r.leadDate)}</td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.stage || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.outcome || '—'}</td>
                        <td className={`px-3 py-2 font-semibold ${r.held ? 'text-emerald-700' : 'text-slate-400'}`}>{r.held ? 'Yes' : 'No'}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{r.assigned || '—'}</td>
                      </tr>
                    ))}
                    {rows.length === 0 && <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-400">No SQLs in this period</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      })()}
      {custOpen && (() => {
        const rows = customerRows(leads, f, t, custOpen)
        const label = custOpen === 'all' ? 'All channels' : custOpen === 'online' ? 'Online' : 'Offline'
        const seats = rows.reduce((s, r) => s + r.seats, 0), arr = rows.reduce((s, r) => s + r.arr, 0)
        const people = new Set(rows.map(r => (r.email || r.name).toLowerCase())).size
        const fd = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => setCustOpen(null)}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
              <div className="bg-gradient-to-r from-emerald-600 to-teal-500 px-6 py-4 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-white font-extrabold text-lg">{label} customers, {f} to {t}</h3>
                  <p className="text-emerald-50 text-xs mt-0.5">{people} customers · {rows.length} seat packages · {fmtNum(seats, 2)} seats · {fmtUSD(arr)} new ARR · by closed date</p>
                </div>
                <button onClick={() => setCustOpen(null)} className="text-white/80 hover:text-white text-xl leading-none" aria-label="Close">×</button>
              </div>
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                    <tr>{['Customer', 'Company', 'Source', 'Seat type', 'Seats', 'MRR', 'ARR', 'Lead date', 'Closed', 'Assigned'].map(h => <th key={h} className="px-3 py-2.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wide whitespace-nowrap">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {rows.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{r.name || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.company || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.source || '—'}</td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{r.seatType || '—'}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtNum(r.seats, 2)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtUSD(r.mrr)}</td>
                        <td className="px-3 py-2 tabular-nums">{fmtUSD(r.arr)}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fd(r.leadDate)}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fd(r.closedDate)}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{r.assigned || '—'}</td>
                      </tr>
                    ))}
                    {rows.length === 0 && <tr><td colSpan={10} className="px-3 py-8 text-center text-slate-400">No customers in this period</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Trends */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel icon={CalendarDays} title="Spend and cost per MQL by month" accent="amber" caption="Bars = spend by layer · line = cost per MQL (right axis)">
          <div style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={M} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef0f5" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="l" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={48} tickFormatter={(v: number) => '$' + Math.round(v / 1000) + 'k'} />
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={44} tickFormatter={(v: number) => '$' + v} />
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                <Tooltip formatter={(v: any, n: any) => [fmtUSD(Number(v)), n]} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="l" dataKey="program" name="Programs" stackId="s" fill="#6366f1" />
                <Bar yAxisId="l" dataKey="marketing" name="Marketing team" stackId="s" fill="#a78bfa" />
                <Bar yAxisId="l" dataKey="sales" name="Sales-dev team" stackId="s" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Line yAxisId="r" type="monotone" dataKey="cpl" name="Cost per MQL" stroke="#e11d48" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
                </Panel>

        <Panel icon={Target} title="Customers won and CAC by month" accent="emerald" caption="Bars = customers closed · line = fully-loaded CAC (right axis, months with a close)">
          <div style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={M} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef0f5" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="l" allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={32} />
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={48} tickFormatter={(v: number) => '$' + Math.round(v / 1000) + 'k'} />
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                <Tooltip formatter={(v: any, n: any) => [n === 'CAC' ? fmtUSD(Number(v)) : v, n]} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="l" dataKey="customers" name="Customers" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Line yAxisId="r" type="monotone" dataKey="cac" name="CAC" stroke="#e11d48" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Spend mix */}
      <Panel icon={Wallet} title="Where the money went" accent="violet" caption="Actual spend by head for the selected period">
        <div className="space-y-2.5">
          {heads.map(([h, v]) => (
            <div key={h} className="flex items-center gap-3">
              <span className="w-36 text-xs font-semibold text-slate-600 shrink-0">{h}</span>
              <div className="flex-1 h-3 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{ width: `${(v / maxHead) * 100}%` }} /></div>
              <span className="w-24 text-right text-xs font-bold tabular-nums text-slate-700">{fmtUSD(v)}</span>
              <span className="w-12 text-right text-[11px] text-slate-400 tabular-nums">{S.spend.total > 0 ? ((v / S.spend.total) * 100).toFixed(0) : 0}%</span>
            </div>
          ))}
        </div>
      </Panel>

      {/* Events */}
      <Panel icon={Gauge} title="Event return on spend" accent="fuchsia" noPad
        caption={`Direct spend per event + share of ${fmtUSD(E.general)} shared event costs (team hotels, trips, gifts) spread by direct spend`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr>
                <th className={th + ' text-left'}>Event</th><th className={th}>Direct</th><th className={th}>Shared</th><th className={th}>Total cost</th><th className={th}>MQL</th><th className={th}>Cost / MQL</th>
                <th className={th}>SQL (booked)</th><th className={th}>Meetings held</th><th className={th}>Customers</th><th className={th}>CAC</th><th className={th}>New ARR</th><th className={th}>ARR / $1</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {E.rows.map(r => {
                const bad = r.total >= 2000 && r.customers === 0
                return (
                  <tr key={r.event} className={bad ? 'bg-rose-50/40' : 'hover:bg-slate-50/60'}>
                    <td className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{r.event}</td>
                    <td className={td}>{fmtUSD(r.direct)}</td><td className={td + ' text-slate-400'}>{fmtUSD(r.shared)}</td><td className={td + ' font-bold text-slate-800'}>{fmtUSD(r.total)}</td>
                    <td className={td}>{fmtNum(r.leads)}</td><td className={td + ' text-amber-600 font-semibold'}>{fmtUSD(r.cpl)}</td>
                    <td className={td}>{fmtNum(r.sqls)}</td><td className={td}>{fmtNum(r.meetings)}</td>
                    <td className={td + ' text-emerald-700 font-semibold'}>{fmtNum(r.customers)}</td><td className={td + ' text-rose-600 font-semibold'}>{fmtUSD(r.cac)}</td>
                    <td className={td}>{fmtUSD(r.arr)}</td><td className={td}>{r.arrPerDollar ? r.arrPerDollar.toFixed(1) + 'x' : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100">
          Rows shaded red: $2K+ spent and no customer yet. Events booked late in the period (e.g. Sept–Nov) may still convert. MMS event names are matched to ledger events (e.g. “SNH 2026” and “SNH Raffle 2026” → SNH).
        </p>
      </Panel>

      {/* Budget */}
      <Panel icon={Wallet} title="Budget vs actual" accent="emerald" noPad caption="From the workbook (USD) — Apr–Nov 26 and the full year Apr 26–Mar 27">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr><th className={th + ' text-left'}>Head</th><th className={th}>Budget Apr–Nov</th><th className={th}>Actual Apr–Nov</th><th className={th}>Used</th><th className={th}>Budget FY</th><th className={th}>Actual / est. FY</th><th className={th}>Budget left Dec–Mar</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {budget.map(b => (
                <tr key={b.head}>
                  <td className="px-3 py-2.5 font-semibold text-slate-800">{b.head}</td>
                  <td className={td}>{fmtUSD(b.b)}</td><td className={td + ' font-semibold'}>{fmtUSD(b.a)}</td>
                  <td className={td}>
                    <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-bold ${b.b > 0 && b.a / b.b > 1 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>{b.b > 0 ? Math.round((b.a / b.b) * 100) + '%' : '—'}</span>
                  </td>
                  <td className={td}>{fmtUSD(b.bfy)}</td><td className={td}>{fmtUSD(b.afy)}</td><td className={td + ' text-slate-500'}>{fmtUSD(b.bfy - b.b)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t-2 border-slate-200">
              <tr className="font-extrabold text-slate-800">
                <td className="px-3 py-2.5 text-[11px] uppercase tracking-wider">Total</td>
                <td className={td}>{fmtUSD(budgetTotal.b)}</td><td className={td}>{fmtUSD(budgetTotal.a)}</td>
                <td className={td}>{budgetTotal.b > 0 ? Math.round((budgetTotal.a / budgetTotal.b) * 100) + '%' : '—'}</td>
                <td className={td}>{fmtUSD(budgetTotal.bfy)}</td><td className={td}>{fmtUSD(budgetTotal.afy)}</td><td className={td + ' text-slate-500'}>{fmtUSD(budgetTotal.bfy - budgetTotal.b)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      {/* Month by month */}
      <Panel icon={CalendarDays} title="Spend by month" accent="indigo" noPad
        caption={`${monthLabel(f)} – ${monthLabel(t)} (follows the period above) · italic = scheduled, not yet paid (Dec–Mar salaries and tools)`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr><th className={th + ' text-left'}>Head</th>{matrix.keys.map(m => <th key={m} className={th}>{monthLabel(m)}</th>)}<th className={th}>Total</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {matrix.rows.map(r => (
                <tr key={r.h}>
                  <td className="px-3 py-2.5 font-semibold text-slate-800 whitespace-nowrap">{r.h}</td>
                  {r.vals.map((c, i) => <td key={i} className={td + (c.e ? ' italic text-slate-400' : '')}>{c.v ? fmtUSD(c.v) : '—'}</td>)}
                  <td className={td + ' font-bold'}>{fmtUSD(r.vals.reduce((s, c) => s + c.v, 0))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t-2 border-slate-200">
              <tr className="font-extrabold text-slate-800">
                <td className="px-3 py-2.5 text-[11px] uppercase tracking-wider">Total</td>
                {matrix.totals.map((v, i) => <td key={i} className={td}>{v ? fmtUSD(v) : '—'}</td>)}
                <td className={td}>{fmtUSD(matrix.totals.reduce((s, v) => s + v, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100">
          April includes about $47.6K of event costs paid early in Jan–Mar (mostly SNH and Xerocon booths), exactly as in the workbook&apos;s Apr–Nov actual of $316,655. Dec–Mar italics are the scheduled salaries and tools behind the workbook&apos;s full-year estimate of $383,765.
        </p>
      </Panel>

      {/* Definitions */}
      <Panel icon={BookOpen} title="Definitions and assumptions" accent="indigo" caption="How every number is calculated">
        <ul className="space-y-1.5 text-[12.5px] text-slate-600 leading-relaxed list-disc pl-5">
          <li><b>Spend</b> comes from the Budget vs Actuals workbook: people cost from the People cost tab (INR ÷ 92), event, travel and podcast actuals from the expense ledger, tools from the Tools lines (spread evenly across months because the ledger has no monthly split). Rows marked “Ignore” and personal expenses are excluded. Actuals tie to the workbook ($316,655 for Apr–Nov 26, with the Jan–Mar early-paid event costs counted in April; $383,765 for the full year incl. scheduled costs). Dec–Mar show only costs already scheduled in the workbook (salaries and tools); programs for those months are not booked yet. The scheduled costs can be switched off above.</li>
          <li><b>Cost layers:</b> Programs (events, travel, tools, podcast) · Marketing team (content, SEO, social, design, CRM, database, marketing head) · Sales-development team (BDRs, tele-callers, Nathan).</li>
          <li><b>Lead (MQL)</b> = every lead in MMS by lead date. <b>SQL</b> = Lead Status SQL, meaning a meeting was booked (same as the Funnel table and Marketing dashboard; for Event leads a successful meeting also makes it SQL). <b>Meeting held</b> = Successful Meeting ticked. Cost per SQL is per booked meeting; cost per meeting held is shown under it. <b>Customer</b> = Closed Won, counted once per email, by closed date. <b>New ARR</b> = MRR × 12 + one-time revenue.</li>
          <li><b>Cost per MQL (CPL)</b> = total spend ÷ MQLs (every lead is an MQL). <b>Programs-only</b> excludes salaries. <b>CAC</b> = total spend ÷ new customers (fully loaded). <b>Program CAC</b> uses programs only; <b>Marketing CAC</b> adds marketing-team salaries.</li>
          <li><b>Online vs offline:</b> spend follows the workbook&apos;s Summary by Spend Type. Online = people salaries + podcast/virtual + tools; Offline = events, conferences and travel. Leads and customers are grouped by lead source: Event and Referral are offline, every other source is online.</li>
          <li><b>CAC payback</b> = CAC ÷ (average MRR per new customer × gross margin). The gross margin is set at the top (default 60%); the revenue-only payback is shown beside it.</li>
          <li>Leads and customers are matched by period, not cohort: a customer closed in the period may have come from an earlier lead. Influencer / email promotion ($5K budget) and Google/LinkedIn ads ($30K budget) show no spend yet.</li>
          <li>Spend data is a snapshot of the workbook. To refresh it, send the updated workbook and ask for “update CPL data”.</li>
        </ul>
      </Panel>
    </div>
  )
}
