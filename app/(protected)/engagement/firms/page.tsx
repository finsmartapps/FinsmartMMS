'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { FIRM_KINDS, labelOf, type Firm } from '@/lib/engagement/core'
import { CustomerBadge, CustomerCheckFailed } from '@/components/engagement/customer'
import { Card, Empty, ErrorNote, inputCls, Loading, Page } from '@/components/engagement/ui'

type Row = Firm & { contacts: { id: string }[]; findings: { id: string }[] }

export default function FirmsPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const { data, error: e } = await createClient().from('eng_firms').select('*, contacts:eng_contacts(id), findings:eng_findings(id)').order('name')
    if (e) setError(e.message)
    setRows((data ?? []) as unknown as Row[])
  }, [])
  useEffect(() => { void load() }, [load])
  if (!rows) return <Loading />
  const done = (f: Firm) => [f.website_done_at, f.capacity_done_at, f.people_done_at].filter(Boolean).length
  const list = rows.filter(f => f.name.toLowerCase().includes(q.trim().toLowerCase()) && (!open || done(f) < 3))
  return (
    <Page title="Firms" sub={`${rows.filter(f => done(f) === 3).length} of ${rows.length} firms researched. Each firm is researched once for all its contacts.`}>
      <ErrorNote>{error}</ErrorNote>
      <CustomerCheckFailed />
      <div className="flex flex-wrap items-center gap-4 mb-4"><input aria-label="Search firms" placeholder="Search firms" className={`${inputCls} max-w-xs`} value={q} onChange={e => setQ(e.target.value)} /><label className="flex items-center gap-2 text-[13px] text-[#48484A]"><input type="checkbox" className="h-4 w-4 accent-violet-600" checked={open} onChange={e => setOpen(e.target.checked)} />Only firms still to research</label></div>
      {list.length === 0 ? <Card><Empty>No firms here.</Empty></Card> : (
        <ul className="bg-white border border-[#E5E5EA] rounded-2xl divide-y divide-[#F2F2F7]">
          {list.map(f => <li key={f.id}><Link href={`/engagement/firms/${f.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-[#FAFAFC]"><span className="flex-1 min-w-[200px]"><span className="block text-[13.5px] font-semibold text-[#1D1D1F]">{f.name}<CustomerBadge firmId={f.id} /></span><span className="text-[12.5px] text-[#6E6E73]">{[f.kind === 'cpa_firm' ? null : labelOf(FIRM_KINDS, f.kind), f.state, f.size].filter(Boolean).join(', ')}</span>{f.bottom_line && <span className="block text-[12.5px] text-[#1D1D1F]">{f.bottom_line}</span>}</span><span className="text-[12.5px] text-[#48484A]">{f.contacts.length} {f.contacts.length === 1 ? 'contact' : 'contacts'}, {f.findings.length} {f.findings.length === 1 ? 'finding' : 'findings'}</span><span className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${done(f) === 3 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>{done(f)} of 3 steps</span></Link></li>)}
        </ul>
      )}
    </Page>
  )
}
