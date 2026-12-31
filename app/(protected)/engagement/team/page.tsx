'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fmtDay, todayIST } from '@/lib/engagement/core'
import { bounds, daysIn, describe, METRICS, rangeOf, step, summarise, type LogRow, type Period, type TouchRow } from '@/lib/engagement/team-activity'
import { Card, Empty, ErrorNote, Loading, Page, secondary, useCtx } from '@/components/engagement/ui'

const PERIODS: { value: Period; label: string; now: string }[] = [{ value: 'day', label: 'Day', now: 'Today' }, { value: 'week', label: 'Week', now: 'This week' }, { value: 'month', label: 'Month', now: 'This month' }]
const PAGE = 1000, SHOWN = 50
const date = (day: string, o: Intl.DateTimeFormatOptions) => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' })
const clock = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
type Data = { key: string; log: LogRow[]; touches: TouchRow[] }

export default function TeamActivityPage() {
  const { ctx, error: ctxError } = useCtx()
  const [period, setPeriod] = useState<Period>('day')
  const [day, setDay] = useState(todayIST)
  const [data, setData] = useState<Data | null>(null)
  const [person, setPerson] = useState('')
  const [shown, setShown] = useState(SHOWN)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef('')
  const { from, to } = rangeOf(period, day), key = `${from}:${to}`, today = todayIST()
  const allowed = !!ctx?.me.canSeeActivity

  const load = useCallback(async () => {
    const wanted = `${from}:${to}`
    latest.current = wanted; setBusy(true); setError('')
    const db = createClient(), b = bounds(from, to), log: LogRow[] = []
    let failed = ''
    for (let i = 0; ; i += PAGE) {
      const r = await db.from('activity_log').select('id, at, user_id, user_name, kind, item_type, item_id, label, context, changes')
        .eq('module', 'ABM Engagement').neq('kind', 'visit').gte('at', b.gte).lt('at', b.lt).order('id', { ascending: false }).range(i, i + PAGE - 1)
      if (r.error) { failed = r.error.message; break }
      log.push(...(r.data as LogRow[]))
      if (r.data.length < PAGE) break
    }
    const t = await db.from('eng_touches').select('id, kind, draft_id, created_by, created_at, contact:eng_contacts(id, name)').gte('created_at', b.gte).lt('created_at', b.lt).order('created_at', { ascending: false }).limit(PAGE)
    if (latest.current !== wanted) return   // another period was chosen meanwhile
    setBusy(false); setError(failed || t.error?.message || '')
    setData({ key: wanted, log, touches: (t.data ?? []) as unknown as TouchRow[] }); setShown(SHOWN)
  }, [from, to])
  useEffect(() => { if (allowed) void load() }, [load, allowed])

  if (ctxError) return <Page title="Team activity"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (!ctx) return <Loading />
  if (!allowed) return <Page title="Team activity"><Card><Empty>You do not have access to this page. A manager can turn it on in Users & Access.</Empty></Card></Page>

  const ready = data?.key === key ? data : null
  const stats = ready ? summarise(ctx.people, ready.log, ready.touches) : []
  const cols = period === 'day' ? [] : daysIn(from, to), touchById = new Map(ready?.touches.map(t => [t.id, t]))
  const feed = (ready?.log ?? []).filter(r => !person || r.user_id === person).map(r => ({ r, t: touchById.get(r.item_id ?? ''), text: describe(r, touchById.get(r.item_id ?? '')) })).filter(x => x.text)
  const title = period === 'day' ? date(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : period === 'week' ? `${fmtDay(from)} to ${fmtDay(to)}` : date(from, { month: 'long', year: 'numeric' })
  const nav = 'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D1D1D6] bg-white hover:border-violet-400 disabled:opacity-40'
  const isNow = from <= today && today <= to
  const th = 'px-2.5 py-2.5 text-right font-semibold align-bottom leading-tight'

  return (
    <Page wide title="Team activity" sub="What each person did in ABM Engagement. Visible to managers and to people they allow in Users & Access."
      actions={<button className={secondary} onClick={() => void load()} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />Refresh</button>}>
      <ErrorNote>{error}</ErrorNote>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Period" className="inline-flex rounded-xl border border-[#D1D1D6] bg-white p-1">
          {PERIODS.map(p => <button key={p.value} aria-pressed={period === p.value} onClick={() => setPeriod(p.value)} className={`rounded-lg px-4 py-1.5 text-[13px] font-semibold ${period === p.value ? 'bg-violet-600 text-white' : 'text-[#48484A] hover:text-violet-700'}`}>{p.label}</button>)}
        </div>
        <div className="flex items-center gap-2">
          <button className={nav} aria-label={`Previous ${period}`} onClick={() => setDay(step(period, day, -1))}><ChevronLeft size={16} /></button>
          <button className={nav} aria-label={`Next ${period}`} disabled={to >= today} onClick={() => setDay(step(period, day, 1))}><ChevronRight size={16} /></button>
          <h2 aria-live="polite" className="text-[14px] font-bold text-[#1D1D1F]">{title}</h2>
          {!isNow && <button className="text-[12.5px] font-semibold text-violet-700 hover:underline" onClick={() => setDay(today)}>{PERIODS.find(p => p.value === period)!.now}</button>}
        </div>
      </div>
      {!ready ? <Loading /> : (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-x-auto"><table className="w-full text-[13px]">
            <thead className="text-[12px] text-[#6E6E73] border-b border-[#E5E5EA]"><tr><th scope="col" className="px-4 py-2.5 text-left font-semibold align-bottom">Person</th>{METRICS.map(m => <th key={m.key} scope="col" className={th}>{m.label}</th>)}{period !== 'day' && <th scope="col" className={th}>Active days</th>}<th scope="col" className="px-4 py-2.5 text-right font-semibold align-bottom">Last action</th></tr></thead>
            <tbody className="divide-y divide-[#F2F2F7]">{stats.map(s => <tr key={s.id}>
              <th scope="row" className="px-4 py-3 text-left font-semibold whitespace-nowrap">{s.name}</th>
              {METRICS.map(m => <td key={m.key} className={`px-2.5 py-3 text-right tabular-nums ${s.counts[m.key] ? 'font-semibold text-[#1D1D1F]' : 'text-[#8E8E93]'}`}>{s.counts[m.key]}</td>)}
              {period !== 'day' && <td className="px-2.5 py-3 text-right tabular-nums">{s.activeDays}</td>}
              <td className="px-4 py-3 text-right whitespace-nowrap text-[#6E6E73]">{s.lastAt ? clock(s.lastAt) : 'None'}</td>
            </tr>)}</tbody>
          </table></div>

          {cols.length > 0 && <Card title="Day by day" hint="How many different firms, contacts, drafts and other items each person worked on. Saving the same item several times in a day counts once.">
            <div className="overflow-x-auto"><table className="w-full text-[12px]">
              <thead><tr><th scope="col" className="pr-3 py-1 text-left font-semibold text-[#6E6E73]">Person</th>{cols.map(d => <th key={d} scope="col" className={`px-1 py-1 text-center font-semibold ${d === today ? 'text-violet-700' : 'text-[#6E6E73]'}`}><span className="block">{date(d, { weekday: period === 'week' ? 'short' : 'narrow' })}</span>{Number(d.slice(8))}</th>)}</tr></thead>
              <tbody>{stats.map(s => <tr key={s.id}><th scope="row" className="pr-3 py-1 text-left font-semibold whitespace-nowrap">{s.name}</th>{cols.map(d => { const n = s.perDay[d] ?? 0; return <td key={d} className="p-0.5"><span className={`block min-w-[24px] rounded-md py-1.5 text-center tabular-nums ${n === 0 ? 'bg-[#F7F7FA] text-[#8E8E93]' : n < 5 ? 'bg-violet-100 text-violet-900' : n < 15 ? 'bg-violet-300 text-violet-950' : 'bg-violet-700 text-white'}`}>{d > today ? '' : n}</span></td> })}</tr>)}</tbody>
            </table></div>
          </Card>}

          <Card title="What was done" right={<select aria-label="Person" className="rounded-xl border border-[#D1D1D6] bg-white px-3 py-1.5 text-[13px]" value={person} onChange={e => { setPerson(e.target.value); setShown(SHOWN) }}><option value="">Everyone</option>{stats.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}>
            {feed.length === 0 ? <Empty>Nothing recorded in this period.</Empty> : <ul className="divide-y divide-[#F2F2F7] text-[13px]">{feed.slice(0, shown).map(({ r, t, text }) => {
              const name = t?.contact?.name ?? r.label, href = r.kind === 'delete' ? null : r.item_type === 'firm' ? `/engagement/firms/${r.item_id}` : r.item_type === 'contact' ? `/engagement/contacts/${r.item_id}` : t?.contact ? `/engagement/contacts/${t.contact.id}` : null
              return <li key={r.id} className="flex flex-wrap justify-between gap-x-4 py-2"><span className="min-w-0"><b>{r.user_name}</b> <span className="text-[#48484A]">{text}</span>{name && <>: {href ? <Link href={href} className="font-semibold text-violet-700 hover:underline">{name}</Link> : <span>{name}</span>}</>}</span><span className="whitespace-nowrap text-[#6E6E73]">{clock(r.at)}</span></li>
            })}</ul>}
            {feed.length > shown && <button className={`${secondary} mt-3`} onClick={() => setShown(shown + SHOWN)}>Show more ({feed.length - shown} left)</button>}
          </Card>
        </div>
      )}
    </Page>
  )
}
