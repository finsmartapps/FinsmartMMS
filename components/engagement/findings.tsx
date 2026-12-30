'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { fmtDay, labelOf, safeUrl, TOPICS, type Finding } from '@/lib/engagement/core'
import { ErrorNote, Field, inputCls, OutLink, primary, secondary, Select, type Ctx } from './ui'

/** Research findings with a source and a date. Without a source a finding stays "unconfirmed". */
export function Findings({ firmId, contactId, rows, topics, ctx, onChanged }: { firmId: string; contactId?: string; rows: Finding[]; topics: string[]; ctx: Ctx; onChanged: () => void }) {
  const blank = { topic: topics[0], description: '', source_url: '', source_date: '', confirmed: false }
  const [open, setOpen] = useState(false)
  const [f, setF] = useState(blank)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function add() {
    if (!f.description.trim()) { setError('Please write what you found.'); return }
    if (f.source_url.trim() && !safeUrl(f.source_url)) { setError('That source link does not look right.'); return }
    setBusy(true); setError('')
    const { error: e } = await createClient().from('eng_findings').insert({ firm_id: firmId, contact_id: contactId ?? null, topic: f.topic, description: f.description.trim(), source_url: f.source_url.trim() || null, source_date: f.source_date || null, confirmed: f.confirmed && !!f.source_url.trim() })
    setBusy(false)
    if (e) { setError(e.message); return }
    setF(blank); setOpen(false); onChanged()
  }
  async function remove(id: string) {
    if (!window.confirm('Delete this finding?')) return
    const { error: e } = await createClient().from('eng_findings').delete().eq('id', id)
    if (e) setError(e.message); else onChanged()
  }
  return (
    <div>
      <ErrorNote>{error}</ErrorNote>
      {rows.length > 0 && <ul className="divide-y divide-[#F2F2F7] mb-3">
        {rows.map(r => (
          <li key={r.id} className="py-2.5 text-[13px]">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6E6E73]"><b className="text-[#1D1D1F]">{labelOf(TOPICS, r.topic)}</b><span className={`px-1.5 rounded-full font-semibold ${r.confirmed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{r.confirmed ? 'Confirmed' : 'Unconfirmed'}</span>{r.source_date && <span>{fmtDay(r.source_date)}</span>}<OutLink href={r.source_url}>Source</OutLink>
              {(r.created_by === ctx.me.id || ctx.me.isManager) && <button className="ml-auto text-rose-700 hover:underline" onClick={() => remove(r.id)}>Delete</button>}</div>
            <p className="whitespace-pre-wrap break-words mt-0.5 text-[#1D1D1F]">{r.description}</p>
          </li>
        ))}
      </ul>}
      {!open ? <button className={secondary} onClick={() => setOpen(true)}>Add a finding</button> : (
        <div className="space-y-3 rounded-xl bg-[#F9F9FB] border border-[#E5E5EA] p-3">
          <div className="grid sm:grid-cols-2 gap-3"><Field label="Type"><Select list={TOPICS.filter(t => topics.includes(t.value))} value={f.topic} onChange={topic => setF({ ...f, topic })} /></Field><Field label="Date of the source"><input type="date" className={inputCls} value={f.source_date} onChange={e => setF({ ...f, source_date: e.target.value })} /></Field></div>
          <Field label="What you found"><textarea rows={3} className={inputCls} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="Source link"><input className={inputCls} placeholder="https://" value={f.source_url} onChange={e => setF({ ...f, source_url: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-[13px] text-[#48484A]"><input type="checkbox" className="h-4 w-4 accent-violet-600" disabled={!f.source_url.trim()} checked={f.confirmed && !!f.source_url.trim()} onChange={e => setF({ ...f, confirmed: e.target.checked })} />Confirmed by the source{!f.source_url.trim() && ' (add a link first)'}</label>
          <div className="flex gap-2"><button className={primary} disabled={busy} onClick={add}>Save finding</button><button className={secondary} onClick={() => { setOpen(false); setError('') }}>Cancel</button></div>
        </div>
      )}
    </div>
  )
}
