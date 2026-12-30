'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { addWorkingDays, AFTER_POST, CONNECT_NOTE_LIMIT, DRAFT_STATUSES, fmtDay, KINDS, labelOf, todayIST, type Contact, type Draft, type Kind } from '@/lib/engagement/core'
import { CustomerBadge } from './customer'
import { CopyButton, ErrorNote, Field, inputCls, Modal, OutLink, primary, secondary, Select, Tag, type Ctx } from './ui'

const tooLong = (k: string, body: string) => k === 'connection_note' && body.trim().length > CONNECT_NOTE_LIMIT
const Count = ({ kind, body }: { kind: string; body: string }) => kind !== 'connection_note' ? null
  : <span className={`text-[12px] ${tooLong(kind, body) ? 'text-rose-700 font-semibold' : 'text-[#6E6E73]'}`}>{body.trim().length} of {CONNECT_NOTE_LIMIT} characters</span>

export function NewDraft({ contact, ideaId, ideaTitle, initialKind, onClose, onSaved }: { contact: Pick<Contact, 'id' | 'name'> | null; ideaId?: string; ideaTitle?: string; initialKind?: Kind; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<Kind>(contact ? initialKind ?? 'comment' : 'founder_post')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(status: 'draft' | 'in_review') {
    if (!body.trim()) { setError('Please write the text first.'); return }
    if (tooLong(kind, body)) { setError(`LinkedIn allows up to ${CONNECT_NOTE_LIMIT} characters in a connection note.`); return }
    if (kind === 'comment' && !url.trim()) { setError('Please add the link of the post you want to comment on.'); return }
    setBusy(true); setError('')
    const title = contact ? `${labelOf(KINDS, kind)} for ${contact.name}` : `Founder post${ideaTitle ? `: ${ideaTitle}` : ''}`
    const { error: e } = await createClient().from('eng_drafts').insert({ contact_id: contact?.id ?? null, idea_id: ideaId ?? null, kind, title: title.slice(0, 160), body: body.trim(), target_url: url.trim() || null, status })
    if (e) { setError(e.message); setBusy(false); return }
    onSaved()
  }
  return (
    <Modal title={contact ? `New draft for ${contact.name}` : 'New founder post'} onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <div className="space-y-4">
        {contact && <Field label="Type"><Select list={KINDS} value={kind} onChange={v => setKind(v as Kind)} /></Field>}
        <Field label={kind === 'comment' ? 'Link of the post' : 'Link (optional)'}><input className={inputCls} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" /></Field>
        <Field label="Text"><textarea rows={8} className={inputCls} value={body} onChange={e => setBody(e.target.value)} /></Field>
        <Count kind={kind} body={body} />
        <div className="flex flex-wrap justify-end gap-2"><button type="button" className={secondary} disabled={busy} onClick={() => save('draft')}>Save for later</button><button type="button" className={primary} disabled={busy} onClick={() => save('in_review')}>Send for approval</button></div>
      </div>
    </Modal>
  )
}

export function DraftCard({ draft, ctx, onChanged, showContact = true }: { draft: Draft; ctx: Ctx; onChanged: () => void; showContact?: boolean }) {
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(draft.body)
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const [posting, setPosting] = useState(false)
  const after = AFTER_POST[draft.kind]
  const [next, setNext] = useState({ action: after?.action ?? '', date: addWorkingDays(todayIST(), after?.days ?? 3) })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isApprover = ctx.me.id === ctx.team.approver_id
  const approver = ctx.people.find(p => p.id === ctx.team.approver_id)?.name

  async function run(work: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true); setError('')
    const { error: e } = await work()
    setBusy(false)
    if (e) { setError(e.message); return }
    setEditing(false); setAsking(false); setPosting(false); onChanged()
  }
  const change = (fields: Partial<Draft>) => run(() => createClient().from('eng_drafts').update(fields).eq('id', draft.id).select('id').single())
  const text = editing ? body.trim() : draft.body
  const bad = !text ? 'The text is empty.' : tooLong(draft.kind, text) ? `LinkedIn allows up to ${CONNECT_NOTE_LIMIT} characters in a connection note.` : ''
  const guarded = (f: () => void) => () => { if (bad) setError(bad); else f() }

  return (
    <article className="border border-[#E5E5EA] rounded-2xl bg-white p-4">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <span className="text-[13px] font-bold text-[#1D1D1F]">{labelOf(KINDS, draft.kind)}</span><Tag list={DRAFT_STATUSES} value={draft.status} />
        {draft.posted_at && <span className="text-[12px] text-[#6E6E73]">{fmtDay(draft.posted_at)}</span>}
      </div>
      {showContact && (draft.contact
        ? <p className="text-[13px] text-[#48484A] mb-2"><Link className="font-semibold hover:text-violet-700 hover:underline" href={`/engagement/contacts/${draft.contact.id}`}>{draft.contact.name}</Link>{[draft.contact.title, draft.contact.firm?.name].filter(Boolean).map(x => `, ${x}`).join('')}<CustomerBadge firmId={draft.contact.firm_id} /></p>
        : <p className="text-[13px] text-[#48484A] mb-2">{draft.title}</p>)}
      <ErrorNote>{error}</ErrorNote>
      {draft.status === 'changes' && draft.review_note && <p className="mb-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[13px] text-rose-900"><b>Change asked:</b> {draft.review_note}</p>}
      {editing
        ? <div className="mb-2"><textarea aria-label="Draft text" rows={8} className={inputCls} value={body} onChange={e => setBody(e.target.value)} />{draft.status === 'approved' && !isApprover && <p className="text-[12px] text-amber-800 mt-1">Saving a change removes the approval. You will need to send it for approval again.</p>}</div>
        : <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[#1D1D1F] mb-2">{draft.body}</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] mb-3"><OutLink href={draft.target_url}>Open the link</OutLink>{draft.contact?.linkedin_url && <OutLink href={draft.contact.linkedin_url}>LinkedIn profile</OutLink>}<Count kind={draft.kind} body={editing ? body : draft.body} /></div>

      {asking && <div className="mb-3"><Field label="What should change?"><textarea rows={3} className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></Field></div>}
      {posting && draft.contact_id && (
        <div className="mb-3 grid sm:grid-cols-[1fr_170px] gap-3"><Field label="Next action"><input className={inputCls} value={next.action} onChange={e => setNext({ ...next, action: e.target.value })} /></Field><Field label="Reminder date"><input type="date" className={inputCls} value={next.date} onChange={e => setNext({ ...next, date: e.target.value })} /></Field></div>
      )}

      {draft.status !== 'posted' && (
        <div className="flex flex-wrap gap-2">
          {editing ? <>
            <button className={primary} disabled={busy} onClick={guarded(() => change({ body: body.trim() }))}>Save text</button>
            <button className={secondary} onClick={() => { setEditing(false); setBody(draft.body); setError('') }}>Cancel</button>
          </> : asking ? <>
            <button className={primary} disabled={busy} onClick={() => note.trim() ? change({ status: 'changes', review_note: note.trim() }) : setError('Please write what should change.')}>Send back</button>
            <button className={secondary} onClick={() => setAsking(false)}>Cancel</button>
          </> : posting ? <>
            <button className={primary} disabled={busy} onClick={() => {
              if (draft.contact_id && (!next.action.trim() || !next.date)) { setError('Please fill in the next action and the date.'); return }
              void run(() => createClient().rpc('eng_mark_posted', draft.contact_id ? { p_draft: draft.id, p_next: next.action.trim(), p_next_date: next.date } : { p_draft: draft.id }))
            }}>Yes, it is posted</button>
            <button className={secondary} onClick={() => setPosting(false)}>Cancel</button>
          </> : <>
            {draft.status === 'in_review' && isApprover && <><button className={primary} disabled={busy} onClick={guarded(() => change({ status: 'approved' }))}>Approve</button><button className={secondary} onClick={() => setAsking(true)}>Ask for changes</button></>}
            {draft.status === 'approved' && <><CopyButton text={draft.body} /><button className={primary} onClick={() => setPosting(true)}>{draft.kind === 'resource_email' ? 'Mark as sent' : 'Mark as posted'}</button></>}
            {(draft.status === 'draft' || draft.status === 'changes') && <button className={primary} disabled={busy} onClick={guarded(() => change({ status: 'in_review' }))}>Send for approval</button>}
            <button className={secondary} onClick={() => { setBody(draft.body); setEditing(true) }}>Edit</button>
            {(draft.created_by === ctx.me.id || ctx.me.isManager) && <button className={`${secondary} text-rose-700`} disabled={busy} onClick={() => { if (window.confirm('Delete this draft? This cannot be undone.')) void run(() => createClient().from('eng_drafts').delete().eq('id', draft.id)) }}>Delete</button>}
          </>}
        </div>
      )}
      {draft.status === 'in_review' && !isApprover && <p className="mt-2 text-[12px] text-[#6E6E73]">{approver ? `Waiting for ${approver} since ${fmtDay(draft.submitted_at)}.` : 'No approver is set. A manager can choose one on the Progress page.'}</p>}
    </article>
  )
}
export const DRAFT_SELECT = '*, contact:eng_contacts(id, firm_id, name, title, linkedin_url, email, firm:eng_firms(name))'
