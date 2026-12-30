'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { addWorkingDays, todayIST, type Contact } from '@/lib/engagement/core'
import { ErrorNote, Field, inputCls, Modal, NextStepFields, primary, secondary, type Ctx } from './ui'

export type Outcome = 'done' | 'accepted' | 'declined' | 'reply' | 'meeting' | 'note'
const TITLES: Record<Outcome, string> = { done: 'Step done', accepted: 'They accepted the request', declined: 'They declined the request', reply: 'They replied', meeting: 'Meeting', note: 'Add a note' }
const SUGGEST: Record<Outcome, [string, number]> = {
  done: ['', 3], accepted: ['Draft a thank-you message', 0], declined: ['Choose another route', 2], reply: ['Decide the next step from their reply', 0], meeting: ['Follow up after the meeting', 1], note: ['', 3],
}

/** Records what happened, then asks for the next action, so no contact is left without one. */
export function NextStepDialog({ contact, outcome, ctx, onClose, onSaved }: { contact: Contact; outcome: Outcome; ctx: Ctx; onClose: () => void; onSaved: () => void }) {
  const keep = outcome === 'note' && contact.next_action
  const [note, setNote] = useState('')
  const [link, setLink] = useState('')
  const [finish, setFinish] = useState(false)
  const [next, setNext] = useState({
    action: keep ? contact.next_action! : SUGGEST[outcome][0],
    date: keep ? contact.next_action_date! : addWorkingDays(todayIST(), SUGGEST[outcome][1]),
    owner: contact.next_owner_id ?? ctx.team.engager_id ?? ctx.me.id,
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const needsNote = ['reply', 'meeting', 'note'].includes(outcome) || finish

  async function save() {
    if (needsNote && !note.trim()) { setError(finish ? 'Please write why you are closing this contact.' : 'Please write what happened.'); return }
    if (!finish && (!next.action.trim() || !next.date || !next.owner)) { setError('Please fill in the next action, the date and who gets the reminder.'); return }
    setBusy(true); setError('')
    const db = createClient()
    const update: Partial<Contact> = finish
      ? { status: 'closed', status_note: note.trim(), next_action: null, next_action_date: null }
      : { next_action: next.action.trim(), next_action_date: next.date, next_owner_id: next.owner }
    if (outcome === 'accepted') update.connection_status = 'connected'
    if (outcome === 'declined') update.connection_status = 'declined'
    if (!finish && outcome === 'reply' && contact.status === 'active') update.status = 'in_conversation'
    if (!finish && outcome === 'meeting') update.status = 'meeting_booked'
    const { error: e1 } = await db.from('eng_contacts').update(update).eq('id', contact.id)
    if (e1) { setError(e1.message); setBusy(false); return }
    const title = outcome === 'done' ? `Done: ${contact.next_action ?? 'step'}` : TITLES[outcome]
    const { error: e2 } = await db.from('eng_touches').insert({ contact_id: contact.id, kind: outcome === 'done' ? 'note' : outcome, title, body: note.trim() || null, link: link.trim() || null })
    if (e2) { setError(`The next step was saved, but the history was not: ${e2.message}`); setBusy(false); return }
    onSaved()
  }

  return (
    <Modal title={`${TITLES[outcome]}: ${contact.name}`} onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      <div className="space-y-4">
        <Field label={needsNote ? 'What happened?' : 'What happened? (optional)'}><textarea rows={3} className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></Field>
        {outcome !== 'done' && <Field label="Link (optional)"><input className={inputCls} value={link} onChange={e => setLink(e.target.value)} placeholder="https://" /></Field>}
        {!finish && <NextStepFields value={next} onChange={setNext} people={ctx.people} />}
        <label className="flex items-center gap-2 text-[13px] text-[#48484A]"><input type="checkbox" className="h-4 w-4 accent-violet-600" checked={finish} onChange={e => setFinish(e.target.checked)} />No next step: close this contact</label>
        <div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={onClose}>Cancel</button><button type="button" className={primary} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></div>
      </div>
    </Modal>
  )
}
