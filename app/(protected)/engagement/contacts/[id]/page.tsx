'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Check, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { addWorkingDays, CONNECTIONS, daysBetween, fmtDay, isClear, isWorking, labelOf, OUTSOURCING, PURPOSES, ROLE_GROUPS, ROUTES, STATUSES, STEPS, stepsDone, todayIST, TOUCH_KINDS, type Contact, type Draft, type Finding, type StepKey, type Touch } from '@/lib/engagement/core'
import { Card, Empty, ErrorNote, Field, inputCls, Loading, NextStepFields, OutLink, Page, primary, secondary, Select, Tag, useCtx } from '@/components/engagement/ui'
import { CustomerNotice } from '@/components/engagement/customer'
import { Findings } from '@/components/engagement/findings'
import { DRAFT_SELECT, DraftCard, NewDraft } from '@/components/engagement/draft-card'
import { NextStepDialog, type Outcome } from '@/components/engagement/next-step-dialog'
import { ContactForm } from '@/components/engagement/contact-form'

type Overlap = { contact_id: string; last_email_at: string | null; waiting: number; stopped: boolean }
type HubSpot = { found: boolean; owner?: string | null; stage?: string | null; lastContacted?: string | null; notes?: number; url?: string | null }

const FirmColumn: Partial<Record<StepKey, 'website_done_at' | 'capacity_done_at' | 'people_done_at'>> = { website: 'website_done_at', capacity: 'capacity_done_at', people: 'people_done_at' }

export default function ContactPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { ctx, error: ctxError } = useCtx()
  const [c, setC] = useState<Contact | null>(null)
  const [missing, setMissing] = useState(false)
  const [mates, setMates] = useState<Contact[]>([])
  const [firms, setFirms] = useState<string[]>([])
  const [findings, setFindings] = useState<Finding[]>([])
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [touches, setTouches] = useState<Touch[]>([])
  const [overlap, setOverlap] = useState<Overlap | null>(null)
  const [hub, setHub] = useState<HubSpot | string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const db = createClient()
    const { data, error: e } = await db.from('eng_contacts').select('*, firm:eng_firms(*)').eq('id', id).maybeSingle()
    if (e || !data) { if (e) setError(e.message); setMissing(true); return }
    const contact = data as unknown as Contact
    const [m, f, d, t, o, n] = await Promise.all([
      db.from('eng_contacts').select('*').eq('firm_id', contact.firm_id).neq('id', id).order('name'),
      db.from('eng_findings').select('*').eq('firm_id', contact.firm_id).order('created_at', { ascending: false }),
      db.from('eng_drafts').select(DRAFT_SELECT).eq('contact_id', id).order('created_at', { ascending: false }),
      db.from('eng_touches').select('*').eq('contact_id', id).order('created_at', { ascending: false }),
      db.rpc('eng_overlap'),
      db.from('eng_firms').select('name').order('name'),
    ])
    const bad = [m, f, d, t, o, n].find(r => r.error)
    setError(bad?.error?.message ?? '')
    setC(contact); setMates((m.data ?? []) as Contact[]); setFindings((f.data ?? []) as Finding[]); setDrafts((d.data ?? []) as unknown as Draft[]); setTouches((t.data ?? []) as Touch[])
    setOverlap(((o.data ?? []) as Overlap[]).find(x => x.contact_id === id) ?? null); setFirms((n.data ?? []).map(x => x.name))
  }, [id])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    let live = true
    fetch(`/api/engagement/contacts/${id}/hubspot`).then(async r => { const j = await r.json(); if (live) setHub(r.ok ? j : j.error ?? 'HubSpot could not be read.') }).catch(() => { if (live) setHub('HubSpot could not be read.') })
    return () => { live = false }
  }, [id])

  if (ctxError) return <Page title="Contact"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (missing) return <Page title="Contact not found"><ErrorNote>{error}</ErrorNote><Link className={secondary} href="/engagement/contacts">Back to contacts</Link></Page>
  if (!c || !ctx) return <Loading />

  const firm = c.firm!
  const steps = stepsDone(c, firm, drafts.length > 0)
  const own = findings.filter(f => f.contact_id === c.id), shared = findings.filter(f => !f.contact_id)
  const today = todayIST()
  const waited = c.connection_status === 'request_sent' && c.request_sent_on ? daysBetween(c.request_sent_on, today) : 0

  async function save(fields: Partial<Contact>) {
    const { error: e } = await createClient().from('eng_contacts').update(fields).eq('id', c!.id)
    if (e) { setError(e.message); return false }
    await load(); return true
  }
  async function toggle(key: StepKey) {
    const at = steps[key] ? null : new Date().toISOString(), col = FirmColumn[key]
    if (key === 'relationship') { await save({ relationship_done_at: at }); return }
    if (key === 'activity') { await save({ activity_done_at: at }); return }
    if (!col) { document.getElementById(key === 'draft' ? 'drafts' : 'opening')?.scrollIntoView({ behavior: 'smooth' }); return }
    const { error: e } = await createClient().from('eng_firms').update({ [col]: at }).eq('id', firm.id)
    if (e) setError(e.message); else await load()
  }

  return (
    <Page wide title={c.name} sub={<>{[c.title, labelOf(ROLE_GROUPS, c.role_group) !== 'Other' ? labelOf(ROLE_GROUPS, c.role_group) : null].filter(Boolean).join(', ')}{c.title && ' at '}<Link href={`/engagement/firms/${firm.id}`} className="font-semibold text-violet-700 hover:underline">{firm.name}</Link></>}
      actions={<><button className={secondary} onClick={() => router.back()}><ArrowLeft size={14} />Back</button><button className={secondary} onClick={() => setEditing(true)}>Edit details</button><button className={primary} onClick={() => setDrafting(true)}><Plus size={15} />New draft</button></>}>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-[#48484A] mb-4">
        <Tag list={PURPOSES} value={c.purpose} /><Tag list={STATUSES} value={c.status} /><Tag list={CONNECTIONS} value={c.connection_status} />
        <OutLink href={c.linkedin_url}>LinkedIn profile</OutLink>{c.email && <span className="break-all">{c.email}</span>}{c.phone && <span>{c.phone}</span>}{c.location && <span>{c.location}</span>}
        {c.batch && <span>Batch {c.batch}</span>}{c.met_in_person && <span className="font-semibold text-violet-700">Met Maanoj in person{c.met_where && `: ${c.met_where}`}</span>}
      </div>
      <CustomerNotice firmId={firm.id} firmName={firm.name} />
      {overlap && !overlap.stopped && <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900"><b>Also in Account Pursuit.</b> {overlap.last_email_at ? `This person got a cold email on ${fmtDay(overlap.last_email_at)}. ` : 'This person is on the cold email list. '}{overlap.waiting > 0 && `${overlap.waiting} more waiting there. `}Please check with Chirag before contacting them, so they do not hear from us twice.</p>}
      {c.purpose_note && <p className="mb-3 text-[13px] text-[#48484A]"><b>{c.purpose ? labelOf(PURPOSES, c.purpose) : 'Purpose'}:</b> {c.purpose_note}</p>}
      {c.flag && <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900"><b>Flag:</b> {c.flag}</p>}
      {c.status_note && !isWorking(c) && <p className="mb-4 text-[13px] text-[#48484A]"><b>{labelOf(STATUSES, c.status)}:</b> {c.status_note}</p>}

      <div className="grid lg:grid-cols-[1fr_330px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <Card title="Steps" hint={mates.length ? `The first three steps are shared with ${mates.length} other ${mates.length === 1 ? 'contact' : 'contacts'} at ${firm.name}.` : undefined}>
            <ul className="grid sm:grid-cols-2 gap-1.5">
              {STEPS.map((s, i) => (
                <li key={s.key}><button onClick={() => toggle(s.key)} aria-pressed={steps[s.key]} className="w-full flex items-center gap-2.5 text-left rounded-xl px-2.5 py-2 hover:bg-[#F5F5F7]">
                  <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${steps[s.key] ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-[#AEAEB2]'}`}>{steps[s.key] && <Check size={12} strokeWidth={3} />}</span>
                  <span className="text-[13px] text-[#1D1D1F]">{i + 1}. {s.label}<span className="block text-[11.5px] text-[#6E6E73]">{s.key === 'opening' ? 'Ticks itself when the opening is filled in' : s.key === 'draft' ? 'Ticks itself when a draft is saved' : s.who === 'research' ? 'Research' : 'Engagement'}</span></span>
                </button></li>
              ))}
            </ul>
          </Card>

          <Card title={`Firm research: ${firm.name}`} right={<Link href={`/engagement/firms/${firm.id}`} className="text-[13px] font-semibold text-violet-700 hover:underline whitespace-nowrap">Edit firm</Link>}>
            {firm.bottom_line && <p className="mb-3 text-[13.5px] font-semibold text-[#1D1D1F]">{firm.bottom_line}</p>}
            <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-2 text-[13px] mb-3">{([['Size', firm.size], ['Key services', firm.practices], ['Vacancies', firm.vacancies], ['Acquisitions and expansion', firm.expansion], ['Outsourcing status', firm.outsourcing_status && labelOf(OUTSOURCING, firm.outsourcing_status)], ['Offshore evidence', firm.offshore_evidence], ['Tax leaders', firm.tax_leaders], ['CAS leaders', firm.cas_leaders], ['Unknowns', firm.unknowns], ['Suggested next step', firm.suggested_next_step]] as const).map(([k, v]) => <div key={k}><dt className="text-[12px] text-[#6E6E73]">{k}</dt><dd className="text-[#1D1D1F] break-words">{v || 'Not filled in'}</dd></div>)}</dl>
            <Findings firmId={firm.id} rows={shared} topics={['news', 'vacancy', 'acquisition', 'expansion', 'offshore', 'portfolio', 'other']} ctx={ctx} onChanged={load} />
          </Card>

          <Relationship key={`r${c.relationship_history}${c.intro_route}${c.connection_status}`} c={c} save={save} />

          <Card title="Their posts and articles" hint="Recent topics we can add something to, with links."><Findings firmId={firm.id} contactId={c.id} rows={own} topics={['post', 'article', 'other']} ctx={ctx} onChanged={load} /></Card>

          <div id="opening"><Opening key={`o${c.why_relevant}${c.route}${c.proposed_action}${c.route_reason}`} c={c} save={save} /></div>

          <div id="drafts"><Card title="Drafts" right={<button className={secondary} onClick={() => setDrafting(true)}><Plus size={14} />New draft</button>}>
            {drafts.length === 0 ? <Empty>No drafts yet.</Empty> : <div className="space-y-3">{drafts.map(d => <DraftCard key={`${d.id}-${d.status}-${d.body.length}`} draft={d} ctx={ctx} onChanged={load} showContact={false} />)}</div>}
          </Card></div>
        </div>

        <div className="space-y-4 lg:sticky lg:top-4">
          <Card title="Next step">
            {isWorking(c) ? <>
              <NextStepForm key={`${c.next_action}${c.next_action_date}${c.next_owner_id}`} c={c} people={ctx.people} fallback={ctx.team.engager_id ?? ctx.me.id} save={save} onDone={() => setOutcome('done')} />
              <p className={`mt-3 text-[12.5px] ${isClear(c) ? 'text-emerald-700' : 'text-amber-800'}`}>{isClear(c) ? 'Clear plan: why, how and what next are all filled in.' : `Still missing: ${[!c.why_relevant?.trim() && 'why relevant', (!c.route || !c.proposed_action?.trim()) && 'how to approach', !c.next_action_date && 'what next'].filter(Boolean).join(', ')}.`}</p>
            </> : <button className={primary} onClick={() => save({ status: 'active' })}>Make active again</button>}
          </Card>
          {isWorking(c) && <Card title="What happened?" hint={waited >= 7 ? `Request sent ${waited} days ago with no answer yet.` : 'Record it here. You will be asked for the next step.'}>
            <div className="flex flex-wrap gap-2">
              {c.connection_status === 'request_sent' && <><button className={secondary} onClick={() => setOutcome('accepted')}>Accepted</button><button className={secondary} onClick={() => setOutcome('declined')}>Declined</button></>}
              <button className={secondary} onClick={() => setOutcome('reply')}>They replied</button><button className={secondary} onClick={() => setOutcome('meeting')}>Meeting</button><button className={secondary} onClick={() => setOutcome('note')}>Add a note</button>
              <button className={secondary} onClick={() => { const why = window.prompt('Why put this contact on hold?'); if (why?.trim()) void save({ status: 'on_hold', status_note: why.trim() }) }}>Put on hold</button>
            </div>
          </Card>}
          <Card title="HubSpot" hint="Read only. Nothing is sent to HubSpot.">
            {hub === null ? <p className="text-[13px] text-[#6E6E73]">Reading…</p> : typeof hub === 'string' ? <p className="text-[13px] text-[#6E6E73]">{hub}</p> : !hub.found ? <p className="text-[13px] text-[#6E6E73]">This person is not in HubSpot.</p>
              : <dl className="text-[13px] space-y-1">{([['Owner', hub.owner ?? 'No owner'], ['Stage', hub.stage ?? 'Not set'], ['Last contacted', fmtDay(hub.lastContacted)], ['Activities logged', String(hub.notes ?? 0)]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-[#6E6E73]">{k}</dt><dd className="text-right text-[#1D1D1F]">{v}</dd></div>)}{hub.url && <div className="pt-1"><OutLink href={hub.url}>Open in HubSpot</OutLink></div>}</dl>}
          </Card>
          <Card title="History">
            {touches.length === 0 ? <p className="text-[13px] text-[#6E6E73]">Nothing recorded yet.</p> : <ol className="space-y-3">{touches.map(t => <li key={t.id} className="text-[13px] border-l-2 border-violet-200 pl-3"><span className="font-semibold text-[#1D1D1F]">{t.kind === 'note' ? t.title : labelOf(TOUCH_KINDS, t.kind)}</span><span className="block text-[12px] text-[#6E6E73]">{fmtDay(t.happened_on)}</span>{t.body && <p className="whitespace-pre-wrap break-words text-[#48484A] line-clamp-6">{t.body}</p>}<OutLink href={t.link}>Link</OutLink></li>)}</ol>}
          </Card>
          {mates.length > 0 && <Card title={`Others at ${firm.name}`}><ul className="space-y-1.5 text-[13px]">{mates.map(m => <li key={m.id}><Link href={`/engagement/contacts/${m.id}`} className="font-semibold hover:text-violet-700 hover:underline">{m.name}</Link>{m.title && <span className="text-[#6E6E73]">, {m.title}</span>}</li>)}</ul></Card>}
        </div>
      </div>
      {drafting && <NewDraft contact={c} onClose={() => setDrafting(false)} onSaved={() => { setDrafting(false); void load() }} />}
      {editing && <ContactForm contact={c} firmName={firm.name} firms={firms} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void load() }} />}
      {outcome && <NextStepDialog contact={c} outcome={outcome} ctx={ctx} onClose={() => setOutcome(null)} onSaved={() => { setOutcome(null); void load() }} />}
    </Page>
  )
}

type Save = (f: Partial<Contact>) => Promise<boolean>
function SaveBar({ dirty, onSave }: { dirty: boolean; onSave: () => void }) {
  return dirty ? <div className="mt-3 flex items-center gap-3"><button className={primary} onClick={onSave}>Save</button><span className="text-[12.5px] text-amber-800">Not saved yet</span></div> : null
}
function Relationship({ c, save }: { c: Contact; save: Save }) {
  const start = { relationship_history: c.relationship_history ?? '', intro_route: c.intro_route ?? '', connection_status: c.connection_status }
  const [f, setF] = useState(start)
  return (
    <Card title="Our relationship" hint="Check HubSpot and event lists. Do we know them, and who could introduce us?">
      <div className="space-y-3">
        <Field label="LinkedIn connection"><Select list={CONNECTIONS} value={f.connection_status} onChange={v => setF({ ...f, connection_status: v as Contact['connection_status'] })} /></Field>
        <Field label="Relationship history"><textarea rows={2} className={inputCls} value={f.relationship_history} onChange={e => setF({ ...f, relationship_history: e.target.value })} /></Field>
        <Field label="Who could introduce us?"><input className={inputCls} value={f.intro_route} onChange={e => setF({ ...f, intro_route: e.target.value })} /></Field>
      </div>
      <SaveBar dirty={JSON.stringify(f) !== JSON.stringify(start)} onSave={() => void save({ relationship_history: f.relationship_history.trim() || null, intro_route: f.intro_route.trim() || null, connection_status: f.connection_status, request_sent_on: f.connection_status === 'request_sent' ? c.request_sent_on ?? todayIST() : c.request_sent_on })} />
    </Card>
  )
}
function Opening({ c, save }: { c: Contact; save: Save }) {
  const start = { why_relevant: c.why_relevant ?? '', route: c.route ?? '', proposed_action: c.proposed_action ?? '', route_reason: c.route_reason ?? '' }
  const [f, setF] = useState(start)
  return (
    <Card title="Recommended opening" hint="Why they are relevant and how we should approach them.">
      <div className="space-y-3">
        <Field label="Why are they relevant?"><textarea rows={2} className={inputCls} value={f.why_relevant} onChange={e => setF({ ...f, why_relevant: e.target.value })} /></Field>
        <Field label="Best route"><Select list={ROUTES} blank="Choose a route" value={f.route} onChange={route => setF({ ...f, route })} /></Field>
        <Field label="Proposed action"><textarea rows={2} className={inputCls} value={f.proposed_action} onChange={e => setF({ ...f, proposed_action: e.target.value })} /></Field>
        <Field label="Why this route?"><input className={inputCls} value={f.route_reason} onChange={e => setF({ ...f, route_reason: e.target.value })} /></Field>
      </div>
      <SaveBar dirty={JSON.stringify(f) !== JSON.stringify(start)} onSave={() => void save({ why_relevant: f.why_relevant.trim() || null, route: f.route || null, proposed_action: f.proposed_action.trim() || null, route_reason: f.route_reason.trim() || null })} />
    </Card>
  )
}
function NextStepForm({ c, people, fallback, save, onDone }: { c: Contact; people: { id: string; name: string }[]; fallback: string; save: Save; onDone: () => void }) {
  const start = { action: c.next_action ?? '', date: c.next_action_date ?? addWorkingDays(todayIST(), 1), owner: c.next_owner_id ?? fallback }
  const [f, setF] = useState(start)
  const [error, setError] = useState('')
  const dirty = JSON.stringify(f) !== JSON.stringify(start)
  return <>
    <ErrorNote>{error}</ErrorNote>
    <NextStepFields value={f} onChange={setF} people={people} />
    <div className="mt-3 flex flex-wrap gap-2">
      {(dirty || !c.next_action) && <button className={primary} onClick={() => { if (!f.action.trim() || !f.date || !f.owner) setError('Please fill in the action, the date and the person.'); else { setError(''); void save({ next_action: f.action.trim(), next_action_date: f.date, next_owner_id: f.owner }) } }}>Save next step</button>}
      {c.next_action && !dirty && <button className={primary} onClick={onDone}><Check size={14} />Done</button>}
    </div>
  </>
}
