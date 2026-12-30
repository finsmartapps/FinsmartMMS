'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Plus, Search, Upload } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { CONNECTIONS, fmtDay, isWorking, PURPOSES, STATUSES, STEPS, stepsDone, todayIST, type Contact } from '@/lib/engagement/core'
import { Card, Empty, ErrorNote, inputCls, Loading, Page, primary, secondary, Select, Tag, useCtx } from '@/components/engagement/ui'
import { CustomerBadge, CustomerCheckFailed } from '@/components/engagement/customer'
import { ContactForm } from '@/components/engagement/contact-form'
import { ImportDialog } from '@/components/engagement/import-dialog'

const SHOW = [{ value: 'working', label: 'Active contacts' }, { value: 'no_next', label: 'Without a next step' }, { value: 'overdue', label: 'Overdue' }, { value: 'met', label: 'Met in person' }, { value: 'waiting', label: 'Request sent, no answer' }, { value: 'on_hold', label: 'On hold' }, { value: 'closed', label: 'Closed' }, { value: 'all', label: 'Everyone' }]

function Contacts() {
  const { ctx, error: ctxError } = useCtx()
  const router = useRouter(), params = useSearchParams()
  const show = SHOW.find(s => s.value === params.get('show'))?.value ?? 'working', batch = params.get('batch') ?? '', purpose = params.get('purpose') ?? ''
  const [rows, setRows] = useState<Contact[] | null>(null)
  const [drafted, setDrafted] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const today = todayIST()
  const load = useCallback(async () => {
    const db = createClient()
    const [c, d] = await Promise.all([db.from('eng_contacts').select('*, firm:eng_firms(*)').limit(2000), db.from('eng_drafts').select('contact_id').not('contact_id', 'is', null).limit(5000)])
    if (c.error || d.error) setError((c.error ?? d.error)!.message)
    setRows((c.data ?? []) as unknown as Contact[]); setDrafted(new Set((d.data ?? []).map(x => x.contact_id as string)))
  }, [])
  useEffect(() => { void load() }, [load])
  const filter = (k: string, v: string) => { const p = new URLSearchParams(params.toString()); if (v) p.set(k, v); else p.delete(k); router.replace(`/engagement/contacts?${p}`) }
  const list = useMemo(() => {
    const rank = { high: 0, normal: 1, low: 2 }, term = q.trim().toLowerCase()
    return (rows ?? []).filter(c => {
      if (purpose && (c.purpose ?? 'none') !== purpose) return false
      if (batch && String(c.batch ?? 'none') !== batch) return false
      if (term && ![c.name, c.title, c.firm?.name, c.email].some(v => v?.toLowerCase().includes(term))) return false
      if (show === 'all') return true
      if (show === 'on_hold' || show === 'closed') return c.status === show
      if (!isWorking(c)) return false
      return show === 'no_next' ? !c.next_action_date : show === 'overdue' ? !!c.next_action_date && c.next_action_date < today : show === 'met' ? c.met_in_person : show === 'waiting' ? c.connection_status === 'request_sent' : true
    }).sort((a, b) => (a.batch ?? 999) - (b.batch ?? 999) || Number(b.met_in_person) - Number(a.met_in_person) || rank[a.priority] - rank[b.priority] || (a.firm?.name ?? '').localeCompare(b.firm?.name ?? '') || a.name.localeCompare(b.name))
  }, [rows, q, show, batch, purpose, today])
  if (ctxError) return <Page title="Contacts"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (!ctx || !rows) return <Loading />
  const batches = [...new Set(rows.map(c => c.batch).filter((b): b is number => b != null))].sort((a, b) => a - b)
  const firms = [...new Set(rows.map(c => c.firm?.name ?? ''))].filter(Boolean).sort()
  return (
    <Page wide title="Contacts" sub={`${list.length} of ${rows.length} contacts`} actions={<><button className={secondary} onClick={() => setImporting(true)}><Upload size={15} />Import list</button><button className={primary} onClick={() => setAdding(true)}><Plus size={15} />Add contact</button></>}>
      <ErrorNote>{error}</ErrorNote>
      <CustomerCheckFailed />
      <div className="grid sm:grid-cols-2 lg:grid-cols-[1fr_190px_190px_140px] gap-2 mb-4">
        <div className="relative"><Search size={15} className="absolute left-3 top-2.5 text-[#6E6E73]" /><input aria-label="Search contacts" className={`${inputCls} pl-9`} placeholder="Search name, title or firm" value={q} onChange={e => setQ(e.target.value)} /></div>
        <Select label="Which contacts" list={SHOW} value={show} onChange={v => filter('show', v)} />
        <Select label="Purpose" list={[...PURPOSES, { value: 'none', label: 'Not decided' }]} blank="All purposes" value={purpose} onChange={v => filter('purpose', v)} />
        <Select label="Batch" list={[...batches.map(b => ({ value: String(b), label: `Batch ${b}` })), { value: 'none', label: 'No batch' }]} blank="All batches" value={batch} onChange={v => filter('batch', v)} />
      </div>
      {list.length === 0 ? <Card><Empty>{rows.length ? 'No contacts match this selection.' : 'No contacts yet. Import a list or add one.'}</Empty></Card> : (
        <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="text-[12px] text-[#6E6E73] border-b border-[#E5E5EA]"><tr>{['Contact', 'Purpose', 'Batch', 'Steps', 'LinkedIn', 'Status', 'Next step'].map(h => <th key={h} scope="col" className="px-4 py-2.5 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#F2F2F7]">
              {list.map(c => {
                const s = stepsDone(c, c.firm, drafted.has(c.id)), n = STEPS.filter(x => s[x.key]).length, open = STEPS.find(x => !s[x.key])
                return (
                  <tr key={c.id} className="hover:bg-[#FAFAFC] align-top">
                    <td className="px-4 py-3 min-w-[230px]"><Link href={`/engagement/contacts/${c.id}`} className="font-semibold text-[#1D1D1F] hover:text-violet-700 hover:underline">{c.name}</Link><CustomerBadge firmId={c.firm_id} />{c.met_in_person && <span className="ml-1.5 text-[11px] font-semibold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded-full">Met</span>}<span className="block text-[12px] text-[#6E6E73]">{[c.title, c.firm?.name].filter(Boolean).join(', ')}</span>{c.flag && <span className="block text-[12px] text-amber-800">Flag: {c.flag}</span>}</td>
                    <td className="px-4 py-3 min-w-[150px]"><Tag list={PURPOSES} value={c.purpose} />{c.purpose_note && <span className="block text-[12px] text-[#6E6E73] mt-0.5">{c.purpose_note}</span>}</td>
                    <td className="px-4 py-3 tabular-nums">{c.batch ?? '—'}</td>
                    <td className="px-4 py-3 min-w-[150px]"><span className="font-semibold tabular-nums">{n} of 7</span><span className="block text-[12px] text-[#6E6E73]">{open ? open.label : 'All done'}</span></td>
                    <td className="px-4 py-3"><Tag list={CONNECTIONS} value={c.connection_status} /></td>
                    <td className="px-4 py-3"><Tag list={STATUSES} value={c.status} /></td>
                    <td className="px-4 py-3 min-w-[180px]">{c.next_action ? <>{c.next_action}<span className={`block text-[12px] ${c.next_action_date! < today && isWorking(c) ? 'text-rose-700 font-semibold' : 'text-[#6E6E73]'}`}>{fmtDay(c.next_action_date)}</span></> : <span className="text-[#6E6E73]">{isWorking(c) ? 'Not planned' : c.status_note ?? '—'}</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {adding && <ContactForm firms={firms} onClose={() => setAdding(false)} onSaved={id => router.push(`/engagement/contacts/${id}`)} />}
      {importing && <ImportDialog nextBatch={(batches.at(-1) ?? 0) + 1} onClose={() => setImporting(false)} onSaved={load} />}
    </Page>
  )
}
export default function ContactsPage() { return <Suspense fallback={<Loading />}><Contacts /></Suspense> }
