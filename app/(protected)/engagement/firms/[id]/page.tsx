'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { CONNECTIONS, FIRM_KINDS, HIRING, labelOf, OUTSOURCING, ROLE_GROUPS, STEPS, type Option, type Contact, type Finding, type Firm } from '@/lib/engagement/core'
import { Card, ErrorNote, Field, inputCls, Loading, OutLink, Page, primary, secondary, Select, Tag, useCtx } from '@/components/engagement/ui'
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
        <Details key={JSON.stringify(KEYS.map(k => firm[k]))} firm={firm} save={save} />
        <Card title="Sources" hint="Add the link and date behind what you wrote above. A finding needs a source link to count as confirmed."><Findings firmId={firm.id} rows={findings.filter(f => !f.contact_id)} topics={['news', 'vacancy', 'acquisition', 'expansion', 'offshore', 'portfolio', 'other']} ctx={ctx} onChanged={load} /></Card>
        <Card title="People at this firm" hint={missing.length ? `Not found yet: ${missing.join(', ')}.` : 'Tax leader, CAS leader and COO or Managing Partner are all here.'} right={<button className={secondary} onClick={() => setAdding(true)}>Add person</button>}>
          <ul className="space-y-2 text-[13px]">{contacts.map(c => <li key={c.id}><Link href={`/engagement/contacts/${c.id}`} className="font-semibold hover:text-violet-700 hover:underline">{c.name}</Link><span className="text-[#6E6E73]">{c.title && `, ${c.title}`} ({labelOf(ROLE_GROUPS, c.role_group)})</span> <Tag list={CONNECTIONS} value={c.connection_status} />{c.met_in_person && <span className="ml-1.5 text-[11px] font-semibold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded-full">Met Maanoj</span>}</li>)}</ul>
        </Card>
      </div>
      {adding && <ContactForm firmName={firm.name} firms={[firm.name]} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void load() }} />}
    </Page>
  )
}

type Key = 'name' | 'website' | 'linkedin_url' | 'state' | 'kind' | 'bottom_line' | 'size' | 'practices' | 'locations' | 'ownership' | 'vacancies' | 'hiring_status' | 'expansion' | 'offshore_evidence' | 'outsourcing_status' | 'offshore_staff' | 'tax_leaders' | 'cas_leaders' | 'unknowns' | 'suggested_next_step' | 'notes'
const KEYS: Key[] = ['name', 'website', 'linkedin_url', 'state', 'kind', 'bottom_line', 'size', 'practices', 'locations', 'ownership', 'vacancies', 'hiring_status', 'expansion', 'offshore_evidence', 'outsourcing_status', 'offshore_staff', 'tax_leaders', 'cas_leaders', 'unknowns', 'suggested_next_step', 'notes']

function Details({ firm, save }: { firm: Firm; save: (f: Partial<Firm>) => Promise<void> }) {
  const start = Object.fromEntries(KEYS.map(k => [k, String(firm[k] ?? '')])) as Record<Key, string>
  const [f, setF] = useState(start)
  const [error, setError] = useState('')
  const set = (k: Key) => (v: string) => setF(p => ({ ...p, [k]: v }))
  const line = (k: Key, label: string, hint?: string) => <Field label={label} hint={hint}><input className={inputCls} value={f[k]} onChange={e => set(k)(e.target.value)} /></Field>
  const area = (k: Key, label: string, placeholder?: string) => <Field label={label}><textarea rows={2} className={inputCls} placeholder={placeholder} value={f[k]} onChange={e => set(k)(e.target.value)} /></Field>
  const pick = (k: Key, label: string, list: Option[], blank?: string) => <Field label={label}><Select list={list} blank={blank} value={f[k]} onChange={set(k)} /></Field>
  const head = (t: string) => <h3 className="sm:col-span-2 pt-2 text-[13px] font-bold text-violet-800 border-t border-[#F2F2F7]">{t}</h3>
  const dirty = KEYS.some(k => f[k] !== start[k])
  function submit() {
    if (!f.name.trim()) { setError('The firm needs a name.'); return }
    if (f.offshore_staff.trim() && !/^\d{1,6}$/.test(f.offshore_staff.trim())) { setError('India and Philippines staff must be a whole number.'); return }
    setError('')
    void save(Object.fromEntries(KEYS.map(k => [k, k === 'offshore_staff' ? (f[k].trim() ? Number(f[k]) : null) : f[k].trim() || null])) as Partial<Firm>)
  }
  return (
    <Card title="Firm research" hint="If you looked and found nothing, write “Not found”, so others know it was checked.">
      <ErrorNote>{error}</ErrorNote>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">{area('bottom_line', 'Bottom line', 'One line: is this firm worth pursuing, and why?')}</div>
        {head('About the firm')}
        {line('name', 'Firm')}{pick('kind', 'Type', FIRM_KINDS)}{line('website', 'Website')}{line('linkedin_url', 'LinkedIn page')}
        {area('size', 'Size', 'Staff, revenue, ranking')}{area('practices', 'Key services')}{area('locations', 'Locations')}{area('ownership', 'Ownership')}{line('state', 'State')}
        {head('Capacity signals')}
        {area('vacancies', 'Vacancies')}{pick('hiring_status', 'Hiring status', HIRING, 'Not checked')}
        {area('expansion', 'Acquisitions and expansion')}{pick('outsourcing_status', 'Outsourcing status', OUTSOURCING, 'Not checked')}
        {area('offshore_evidence', 'Offshore evidence')}{line('offshore_staff', 'India and Philippines staff on LinkedIn', 'Number only')}
        {head('Key people')}
        {area('tax_leaders', 'Tax leaders', 'Name and title')}{area('cas_leaders', 'CAS leaders', 'Name and title')}
        {head('What next')}
        {area('unknowns', 'Unknowns', 'What we still need to find out')}{area('suggested_next_step', 'Suggested next step')}
        <div className="sm:col-span-2">{area('notes', 'Notes')}</div>
      </div>
      {dirty && <div className="fixed bottom-5 right-5 z-40 flex items-center gap-3 rounded-xl border border-[#E5E5EA] bg-white p-3 shadow-lg"><button className={primary} onClick={submit}>Save</button><span className="text-[12.5px] text-amber-800">Not saved yet</span></div>}
    </Card>
  )
}
