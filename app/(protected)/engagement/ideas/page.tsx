'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fmtDay, IDEA_KINDS, IDEA_STATUSES, labelOf, todayIST, type Idea } from '@/lib/engagement/core'
import { Card, Empty, ErrorNote, Field, inputCls, Loading, Modal, OutLink, Page, primary, secondary, Select, useCtx } from '@/components/engagement/ui'
import { NewDraft } from '@/components/engagement/draft-card'

type Row = Idea & { contact: { id: string; name: string } | null }

export default function IdeasPage() {
  const { ctx, error: ctxError } = useCtx()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [contacts, setContacts] = useState<{ id: string; name: string }[]>([])
  const [kind, setKind] = useState('')
  const [old, setOld] = useState(false)
  const [edit, setEdit] = useState<Row | 'new' | null>(null)
  const [draft, setDraft] = useState<Row | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const db = createClient()
    const [i, c] = await Promise.all([db.from('eng_ideas').select('*, contact:eng_contacts(id, name)').order('created_at', { ascending: false }), db.from('eng_contacts').select('id, name').order('name')])
    setError((i.error ?? c.error)?.message ?? ''); setRows((i.data ?? []) as unknown as Row[]); setContacts(c.data ?? [])
  }, [])
  useEffect(() => { void load() }, [load])
  if (ctxError) return <Page title="Content ideas"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (!rows || !ctx) return <Loading />
  const list = rows.filter(r => (!kind || r.kind === kind) && (old || !['done', 'dropped'].includes(r.status)))
  const themes = Object.entries(rows.reduce<Record<string, number>>((m, r) => { const t = r.theme?.trim(); if (t) m[t] = (m[t] ?? 0) + 1; return m }, {})).sort((a, b) => b[1] - a[1])
  const setStatus = async (r: Row, status: string) => { const { error: e } = await createClient().from('eng_ideas').update({ status }).eq('id', r.id); if (e) setError(e.message); else void load() }
  return (
    <Page title="Content ideas" sub="Founder posts, recurring concerns, resources, podcast guests and questions from conversations." actions={<button className={primary} onClick={() => setEdit('new')}><Plus size={15} />New idea</button>}>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap items-center gap-4 mb-4"><Select label="Type of idea" className="max-w-[220px]" list={IDEA_KINDS} blank="All types" value={kind} onChange={setKind} /><label className="flex items-center gap-2 text-[13px] text-[#48484A]"><input type="checkbox" className="h-4 w-4 accent-violet-600" checked={old} onChange={e => setOld(e.target.checked)} />Show done and dropped</label></div>
      {themes.length > 0 && <p className="mb-4 text-[13px] text-[#48484A]"><b>Themes so far:</b> {themes.slice(0, 8).map(([t, n]) => `${t} (${n})`).join(', ')}</p>}
      {list.length === 0 ? <Card><Empty>No ideas here yet.</Empty></Card> : <div className="space-y-3">{list.map(r => (
        <Card key={r.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1"><p className="text-[12px] text-[#6E6E73]">{labelOf(IDEA_KINDS, r.kind)}{r.theme && `, ${r.theme}`}{r.due_on && <span className={r.due_on < todayIST() && !['done', 'dropped'].includes(r.status) ? 'text-rose-700 font-semibold' : ''}>, due {fmtDay(r.due_on)}</span>}</p>
              <h2 className="text-[14px] font-bold text-[#1D1D1F] break-words">{r.title}</h2>{r.detail && <p className="mt-1 text-[13px] text-[#48484A] whitespace-pre-wrap break-words">{r.detail}</p>}
              <p className="mt-1.5 flex flex-wrap gap-x-4 text-[13px]">{r.contact && <Link className="text-violet-700 font-medium hover:underline" href={`/engagement/contacts/${r.contact.id}`}>{r.contact.name}</Link>}<OutLink href={r.link}>Link</OutLink></p>
              {r.is_private && <p className="mt-1.5 text-[12.5px] font-semibold text-amber-800">From a private conversation. Do not name the person unless they agreed.</p>}</div>
            <div className="w-[140px]"><Select label={`Status of ${r.title}`} list={IDEA_STATUSES} value={r.status} onChange={v => void setStatus(r, v)} /></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2"><button className={secondary} onClick={() => setDraft(r)}>Write founder post</button><button className={secondary} onClick={() => setEdit(r)}>Edit</button></div>
        </Card>
      ))}</div>}
      {edit && <IdeaForm idea={edit === 'new' ? null : edit} contacts={contacts} canDelete={edit !== 'new' && (ctx.me.isManager || edit.created_by === ctx.me.id)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void load() }} />}
      {draft && <NewDraft contact={null} ideaId={draft.id} ideaTitle={draft.title} onClose={() => setDraft(null)} onSaved={() => { if (draft.status === 'idea') void setStatus(draft, 'in_progress'); setDraft(null) }} />}
    </Page>
  )
}

function IdeaForm({ idea, contacts, canDelete, onClose, onSaved }: { idea: Idea | null; contacts: { id: string; name: string }[]; canDelete: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ kind: idea?.kind ?? 'founder_post', title: idea?.title ?? '', detail: idea?.detail ?? '', theme: idea?.theme ?? '', link: idea?.link ?? '', contact_id: idea?.contact_id ?? '', due_on: idea?.due_on ?? '', is_private: idea?.is_private ?? false })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!f.title.trim()) { setError('Please give the idea a title.'); return }
    setBusy(true)
    const row = { kind: f.kind, title: f.title.trim(), detail: f.detail.trim() || null, theme: f.theme.trim() || null, link: f.link.trim() || null, contact_id: f.contact_id || null, due_on: f.due_on || null, is_private: f.is_private }
    const db = createClient()
    const { error: e } = idea ? await db.from('eng_ideas').update(row).eq('id', idea.id) : await db.from('eng_ideas').insert(row)
    setBusy(false); if (e) setError(e.message); else onSaved()
  }
  async function remove() {
    if (!idea || !window.confirm('Delete this idea? This cannot be undone.')) return
    const { error: e } = await createClient().from('eng_ideas').delete().eq('id', idea.id)
    if (e) setError(e.message); else onSaved()
  }
  return (
    <Modal title={idea ? 'Edit idea' : 'New idea'} onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3"><Field label="Type"><Select list={IDEA_KINDS} value={f.kind} onChange={kind => setF({ ...f, kind })} /></Field><Field label="Due date (optional)"><input type="date" className={inputCls} value={f.due_on} onChange={e => setF({ ...f, due_on: e.target.value })} /></Field></div>
        <Field label="Title"><input className={inputCls} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Details"><textarea rows={4} className={inputCls} value={f.detail} onChange={e => setF({ ...f, detail: e.target.value })} /></Field>
        <div className="grid sm:grid-cols-2 gap-3"><Field label="Theme"><input className={inputCls} placeholder="For example: tax review bottlenecks" value={f.theme} onChange={e => setF({ ...f, theme: e.target.value })} /></Field><Field label="Contact"><Select list={contacts.map(c => ({ value: c.id, label: c.name }))} blank="None" value={f.contact_id} onChange={contact_id => setF({ ...f, contact_id })} /></Field></div>
        <Field label="Link"><input className={inputCls} placeholder="https://" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-[13px] text-[#48484A]"><input type="checkbox" className="h-4 w-4 accent-violet-600" checked={f.is_private} onChange={e => setF({ ...f, is_private: e.target.checked })} />From a private conversation</label>
        <div className="flex flex-wrap justify-end gap-2">{canDelete && <button className={`${secondary} text-rose-700 mr-auto`} onClick={remove}>Delete</button>}<button className={secondary} onClick={onClose}>Cancel</button><button className={primary} disabled={busy} onClick={save}>Save</button></div>
      </div>
    </Modal>
  )
}
