'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { PRIORITIES, PURPOSES, ROLE_GROUPS, safeUrl, type Contact } from '@/lib/engagement/core'
import { ErrorNote, Field, inputCls, Modal, primary, secondary, Select } from './ui'

/** Finds a firm by name (any upper or lower case) or creates it. */
export async function firmIdFor(name: string, extra: Record<string, unknown> = {}): Promise<{ id?: string; error?: string }> {
  const db = createClient(), clean = name.trim()
  const { data, error } = await db.from('eng_firms').select('id, name')
  if (error) return { error: error.message }
  const hit = data.find(f => f.name.trim().toLowerCase() === clean.toLowerCase())
  if (hit) return { id: hit.id }
  const made = await db.from('eng_firms').insert({ name: clean, ...extra }).select('id').single()
  return made.error ? { error: made.error.message } : { id: made.data.id }
}

export function ContactForm({ contact, firmName = '', firms, onClose, onSaved }: { contact?: Contact; firmName?: string; firms: string[]; onClose: () => void; onSaved: (id: string) => void }) {
  const [f, setF] = useState({
    name: contact?.name ?? '', firm: firmName, title: contact?.title ?? '', role_group: contact?.role_group ?? 'other', linkedin_url: contact?.linkedin_url ?? '',
    email: contact?.email ?? '', phone: contact?.phone ?? '', location: contact?.location ?? '', batch: contact?.batch?.toString() ?? '', priority: contact?.priority ?? 'normal',
    met_in_person: contact?.met_in_person ?? false, met_where: contact?.met_where ?? '',
    purpose: contact?.purpose ?? '', purpose_note: contact?.purpose_note ?? '', flag: contact?.flag ?? '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string | boolean) => setF(p => ({ ...p, [k]: v }))
  async function save() {
    if (!f.name.trim() || !f.firm.trim()) { setError('Name and firm are required.'); return }
    if (f.linkedin_url.trim() && !safeUrl(f.linkedin_url)) { setError('That LinkedIn link does not look right.'); return }
    if (f.batch && !/^[1-9]\d{0,3}$/.test(f.batch)) { setError('Batch must be a number such as 1 or 2.'); return }
    setBusy(true); setError('')
    const firm = await firmIdFor(f.firm)
    if (!firm.id) { setError(firm.error ?? 'Could not save the firm.'); setBusy(false); return }
    const row = {
      firm_id: firm.id, name: f.name.trim(), title: f.title.trim() || null, role_group: f.role_group, linkedin_url: f.linkedin_url.trim() || null, email: f.email.trim().toLowerCase() || null,
      phone: f.phone.trim() || null, location: f.location.trim() || null, batch: f.batch ? Number(f.batch) : null, priority: f.priority, met_in_person: f.met_in_person, met_where: f.met_in_person ? f.met_where.trim() || null : null,
      purpose: f.purpose || null, purpose_note: f.purpose_note.trim() || null, flag: f.flag.trim() || null,
    }
    const db = createClient()
    const { data, error: e } = contact ? await db.from('eng_contacts').update(row).eq('id', contact.id).select('id').single() : await db.from('eng_contacts').insert(row).select('id').single()
    setBusy(false)
    if (e) { setError(e.code === '23505' ? 'A contact with this email is already in the list.' : e.message); return }
    onSaved(data.id)
  }
  const text = (k: 'name' | 'title' | 'email' | 'phone' | 'location' | 'linkedin_url' | 'batch' | 'met_where' | 'purpose_note' | 'flag', label: string) => <Field label={label}><input className={inputCls} value={f[k]} onChange={e => set(k, e.target.value)} /></Field>
  return (
    <Modal title={contact ? 'Edit contact' : 'Add contact'} onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <div className="grid sm:grid-cols-2 gap-3">
        {text('name', 'Name')}
        <Field label="Firm"><input className={inputCls} list="eng-firms" value={f.firm} onChange={e => set('firm', e.target.value)} /><datalist id="eng-firms">{firms.map(n => <option key={n} value={n} />)}</datalist></Field>
        {text('title', 'Job title')}<Field label="Role"><Select list={ROLE_GROUPS} value={f.role_group} onChange={v => set('role_group', v)} /></Field>
        {text('linkedin_url', 'LinkedIn profile')}{text('email', 'Email')}{text('phone', 'Phone')}{text('location', 'City and state')}
        {text('batch', 'Batch')}<Field label="Priority"><Select list={PRIORITIES} value={f.priority} onChange={v => set('priority', v)} /></Field>
        <Field label="Sales prospect or content partner"><Select list={PURPOSES} blank="Not decided" value={f.purpose} onChange={v => set('purpose', v)} /></Field>{text('purpose_note', 'Reason')}
        <div className="sm:col-span-2">{text('flag', 'Flag (anything odd about this record)')}</div>
        <label className="flex items-center gap-2 text-[13px] text-[#48484A] sm:pt-6"><input type="checkbox" className="h-4 w-4 accent-violet-600" checked={f.met_in_person} onChange={e => set('met_in_person', e.target.checked)} />Maanoj met them in person</label>
        {f.met_in_person && text('met_where', 'Where they met')}
      </div>
      <div className="flex justify-end gap-2 mt-5"><button className={secondary} onClick={onClose}>Cancel</button><button className={primary} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></div>
    </Modal>
  )
}
