'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { labelOf, ROLE_GROUPS, STEPS, type Contact, type Finding, type Firm } from '@/lib/engagement/core'
import { Card, ErrorNote, Field, inputCls, Loading, OutLink, Page, primary, secondary, Select, useCtx } from '@/components/engagement/ui'
import { CustomerNotice } from '@/components/engagement/customer'
import { Findings } from '@/components/engagement/findings'
import { ContactForm } from '@/components/engagement/contact-form'

const CHECKS = [['website_done_at', 'website'], ['capacity_done_at', 'capacity'], ['people_done_at', 'people']] as const
const HINTS = { website: 'About, Leadership, Tax, CAS, Careers and News pages.', capacity: 'Vacancies, acquisitions, expansion and offshore operations.', people: 'Tax leader, CAS leader and COO or Managing Partner. Add the CHRO where we have a relationship.' }

export default function FirmPage() {
  const { id } = useParams<{ id: string }>()
  const { ctx, error: ctxError } = useCtx()
  const [firm, setFirm] = useState<Firm | null | undefined>()
  const [contacts, setContacts] = useState<Contact[]>([])
  const [findings, setFindings] = useState<Finding[]>([])
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const db = createClient()
    const [f, c, r] = await Promise.all([db.from('eng_firms').select('*').eq('id', id).maybeSingle(), db.from('eng_contacts').select('*').eq('firm_id', id).order('name'), db.from('eng_findings').select('*').eq('firm_id', id).order('created_at', { ascending: false })])
    setError((f.error ?? c.error ?? r.error)?.message ?? ''); setFirm((f.data as Firm) ?? null); setContacts((c.data ?? []) as Contact[]); setFindings((r.data ?? []) as Finding[])
  }, [id])
  useEffect(() => { void load() }, [load])
  if (ctxError) return <Page title="Firm"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (firm === undefined || !ctx) return <Loading />
  if (!firm) return <Page title="Firm not found"><ErrorNote>{error}</ErrorNote><Link className={secondary} href="/engagement/firms">Back to firms</Link></Page>
  async function save(fields: Partial<Firm>) {
    const { error: e } = await createClient().from('eng_firms').update(fields).eq('id', id)
    if (e) setError(e.code === '23505' ? 'Another firm already has this name.' : e.message); else await load()
  }
  const missing = ['tax_leader', 'cas_leader', 'coo_mp'].filter(r => !contacts.some(c => c.role_group === r)).map(r => labelOf(ROLE_GROUPS, r))
  return (
    <Page title={firm.name} sub={<span className="flex gap-4"><OutLink href={firm.website}>Website</OutLink><OutLink href={firm.linkedin_url}>LinkedIn page</OutLink></span>} actions={<Link className={secondary} href="/engagement/firms">All firms</Link>}>
      <ErrorNote>{error}</ErrorNote>
      <CustomerNotice firmId={firm.id} firmName={firm.name} />
      <div className="space-y-4">
        <Card title="Research steps" hint="Tick a step when it is finished. It counts for every contact at this firm.">
          <ul className="space-y-2.5">{CHECKS.map(([col, key]) => <li key={col}><label className="flex items-start gap-2.5 text-[13px] text-[#1D1D1F]"><input type="checkbox" className="h-4 w-4 mt-0.5 accent-violet-600" checked={!!firm[col]} onChange={e => void save({ [col]: e.target.checked ? new Date().toISOString() : null })} /><span><b>{STEPS.find(s => s.key === key)!.label}</b><span className="block text-[12.5px] text-[#6E6E73]">{HINTS[key]}</span></span></label></li>)}</ul>
        </Card>
        <Details key={JSON.stringify([firm.name, firm.website, firm.linkedin_url, firm.size, firm.ownership, firm.practices, firm.offshore, firm.kind, firm.state, firm.notes])} firm={firm} save={save} />
        <Card title="Findings" hint="Each finding needs a source link to count as confirmed."><Findings firmId={firm.id} rows={findings.filter(f => !f.contact_id)} topics={['news', 'vacancy', 'acquisition', 'expansion', 'offshore', 'portfolio', 'other']} ctx={ctx} onChanged={load} /></Card>
        <Card title="People at this firm" hint={missing.length ? `Not found yet: ${missing.join(', ')}.` : 'Tax leader, CAS leader and COO or Managing Partner are all here.'} right={<button className={secondary} onClick={() => setAdding(true)}>Add person</button>}>
          <ul className="space-y-2 text-[13px]">{contacts.map(c => <li key={c.id}><Link href={`/engagement/contacts/${c.id}`} className="font-semibold hover:text-violet-700 hover:underline">{c.name}</Link><span className="text-[#6E6E73]">{c.title && `, ${c.title}`} ({labelOf(ROLE_GROUPS, c.role_group)})</span></li>)}</ul>
        </Card>
      </div>
      {adding && <ContactForm firmName={firm.name} firms={[firm.name]} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void load() }} />}
    </Page>
  )
}

function Details({ firm, save }: { firm: Firm; save: (f: Partial<Firm>) => Promise<void> }) {
  const start = { name: firm.name, kind: firm.kind, website: firm.website ?? '', linkedin_url: firm.linkedin_url ?? '', size: firm.size ?? '', ownership: firm.ownership ?? '', state: firm.state ?? '', offshore: firm.offshore, practices: firm.practices ?? '', notes: firm.notes ?? '' }
  const [f, setF] = useState(start)
  const text = (k: 'name' | 'website' | 'linkedin_url' | 'size' | 'ownership' | 'state', label: string) => <Field label={label}><input className={inputCls} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></Field>
  const dirty = JSON.stringify(f) !== JSON.stringify(start)
  return (
    <Card title="Firm details">
      <div className="grid sm:grid-cols-2 gap-3">
        {text('name', 'Name')}<Field label="Type"><Select list={[{ value: 'cpa_firm', label: 'CPA firm' }, { value: 'pe_platform', label: 'PE platform' }]} value={f.kind} onChange={v => setF({ ...f, kind: v as Firm['kind'] })} /></Field>
        {text('website', 'Website')}{text('linkedin_url', 'LinkedIn page')}{text('size', 'Size')}{text('ownership', 'Ownership')}{text('state', 'State')}
        <Field label="Offshore team"><Select list={[{ value: 'unknown', label: 'Unknown' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} value={f.offshore} onChange={v => setF({ ...f, offshore: v as Firm['offshore'] })} /></Field>
        <div className="sm:col-span-2"><Field label="Relevant practices"><textarea rows={2} className={inputCls} value={f.practices} onChange={e => setF({ ...f, practices: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><Field label="Notes"><textarea rows={2} className={inputCls} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></Field></div>
      </div>
      {dirty && <div className="mt-3 flex items-center gap-3"><button className={primary} disabled={!f.name.trim()} onClick={() => void save(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null])) as Partial<Firm>)}>Save</button><span className="text-[12.5px] text-amber-800">Not saved yet</span></div>}
    </Card>
  )
}
