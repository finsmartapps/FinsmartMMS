'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { addWorkingDays, daysBetween, fmtDay, isClear, isWorking, labelOf, STEPS, stepsDone, todayIST, TOUCH_KINDS, type Contact, type Team } from '@/lib/engagement/core'
import { Card, Empty, ErrorNote, Field, Loading, Page, Select, useCtx, type Ctx } from '@/components/engagement/ui'

type D = { contact_id: string | null; status: string; submitted_at: string | null }
type T = { id: string; kind: string; title: string; happened_on: string; contact: { id: string; name: string } | null }

export default function ProgressPage() {
  const { ctx, error: ctxError } = useCtx()
  const [contacts, setContacts] = useState<Contact[] | null>(null)
  const [drafts, setDrafts] = useState<D[]>([])
  const [touches, setTouches] = useState<T[]>([])
  const [error, setError] = useState('')
  const today = todayIST()
  const load = useCallback(async () => {
    const db = createClient()
    const [c, d, t] = await Promise.all([
      db.from('eng_contacts').select('*, firm:eng_firms(*)').limit(2000), db.from('eng_drafts').select('contact_id, status, submitted_at').limit(5000),
      db.from('eng_touches').select('id, kind, title, happened_on, contact:eng_contacts(id, name)').order('created_at', { ascending: false }).limit(1000),
    ])
    setError((c.error ?? d.error ?? t.error)?.message ?? ''); setContacts((c.data ?? []) as unknown as Contact[]); setDrafts((d.data ?? []) as D[]); setTouches((t.data ?? []) as unknown as T[])
  }, [])
  useEffect(() => { void load() }, [load])
  if (ctxError) return <Page title="Progress"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (!ctx || !contacts) return <Loading />
  const drafted = new Set(drafts.map(d => d.contact_id)), posted = new Set(drafts.filter(d => d.status === 'posted').map(d => d.contact_id)), replied = new Set(touches.filter(t => t.kind === 'reply').map(t => t.contact?.id))
  const working = contacts.filter(isWorking), batches = [...new Set(working.map(c => c.batch))].sort((a, b) => (a ?? 999) - (b ?? 999))
  const counts = (list: Contact[]) => {
    const s = list.map(c => stepsDone(c, c.firm, drafted.has(c.id)))
    return [list.length, s.filter(x => x.website && x.capacity && x.people && x.relationship).length, list.filter(isClear).length, list.filter(c => drafted.has(c.id)).length, list.filter(c => posted.has(c.id)).length, list.filter(c => c.connection_status === 'connected').length, list.filter(c => replied.has(c.id) || c.status !== 'active').length, list.filter(c => c.status === 'meeting_booked').length, list.filter(c => c.next_action_date && c.next_action_date < today).length]
  }
  const HEAD = ['Contacts', 'Researched', 'Clear plan', 'Drafted', 'Posted or sent', 'Connected', 'Replied', 'Meetings', 'Overdue']
  const week = touches.filter(t => daysBetween(t.happened_on, today) < 7)
  const byKind = Object.entries(week.reduce<Record<string, number>>((m, t) => ({ ...m, [t.kind]: (m[t.kind] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])
  const waiting = drafts.filter(d => d.status === 'in_review'), slow = waiting.filter(d => d.submitted_at && addWorkingDays(d.submitted_at.slice(0, 10), 2) <= today).length
  const stuck = STEPS.map(s => ({ s, n: working.filter(c => STEPS.find(x => !stepsDone(c, c.firm, drafted.has(c.id))[x.key])?.key === s.key).length })).filter(x => x.n)
  return (
    <Page wide title="Progress" sub="How each batch is moving. On-hold and closed contacts are not counted.">
      <ErrorNote>{error}</ErrorNote>
      <div className="space-y-4">
        {working.length === 0 ? <Card><Empty>No active contacts yet.</Empty></Card> : (
          <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-x-auto"><table className="w-full text-[13px]">
            <thead className="text-[12px] text-[#6E6E73] border-b border-[#E5E5EA]"><tr><th scope="col" className="px-4 py-2.5 text-left font-semibold">Batch</th>{HEAD.map(h => <th key={h} scope="col" className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#F2F2F7]">{batches.map(b => <tr key={b ?? 'none'}><th scope="row" className="px-4 py-3 text-left"><Link className="font-semibold text-violet-700 hover:underline" href={`/engagement/contacts?batch=${b ?? 'none'}`}>{b ? `Batch ${b}` : 'No batch'}</Link></th>{counts(working.filter(c => c.batch === b)).map((n, i) => <td key={HEAD[i]} className={`px-3 py-3 text-right tabular-nums ${i === 8 && n ? 'text-rose-700 font-semibold' : ''}`}>{n}</td>)}</tr>)}
              <tr className="font-bold bg-[#FAFAFC]"><th scope="row" className="px-4 py-3 text-left">Total</th>{counts(working).map((n, i) => <td key={HEAD[i]} className="px-3 py-3 text-right tabular-nums">{n}</td>)}</tr></tbody>
          </table></div>
        )}
        <div className="grid md:grid-cols-2 gap-4 items-start">
          <Card title="Where contacts are now" hint="The first step that is still open.">{stuck.length ? <ul className="text-[13px] space-y-1.5">{stuck.map(({ s, n }) => <li key={s.key} className="flex justify-between"><span>{s.label}</span><b className="tabular-nums">{n}</b></li>)}</ul> : <p className="text-[13px] text-[#6E6E73]">All steps are done.</p>}</Card>
          <Card title="Last 7 days" hint={`${waiting.length} drafts waiting for approval${slow ? `, ${slow} for 2 working days or more` : ''}.`}>{byKind.length ? <ul className="text-[13px] space-y-1.5">{byKind.map(([k, n]) => <li key={k} className="flex justify-between"><span>{labelOf(TOUCH_KINDS, k)}</span><b className="tabular-nums">{n}</b></li>)}</ul> : <p className="text-[13px] text-[#6E6E73]">Nothing recorded in the last 7 days.</p>}</Card>
        </div>
        {touches.length > 0 && <Card title="Latest activity"><ul className="text-[13px] divide-y divide-[#F2F2F7]">{touches.slice(0, 15).map(t => <li key={t.id} className="py-2 flex flex-wrap justify-between gap-x-4"><span>{t.kind === 'note' ? t.title : labelOf(TOUCH_KINDS, t.kind)}: {t.contact && <Link className="font-semibold hover:text-violet-700 hover:underline" href={`/engagement/contacts/${t.contact.id}`}>{t.contact.name}</Link>}</span><span className="text-[#6E6E73]">{fmtDay(t.happened_on)}</span></li>)}</ul></Card>}
        {ctx.me.isManager && <TeamCard ctx={ctx} />}
      </div>
    </Page>
  )
}

function TeamCard({ ctx }: { ctx: Ctx }) {
  const [team, setTeam] = useState<Team>(ctx.team)
  const [note, setNote] = useState('')
  async function change(k: keyof Team, v: string) {
    if (k === 'approver_id' && !window.confirm('Change who can approve drafts?')) return
    const { data, error } = await createClient().from('eng_settings').update({ [k]: v || null }).eq('id', 1).select('id')
    if (error || !data?.length) { setNote(error?.message ?? 'This was not saved.'); return }
    setTeam({ ...team, [k]: v || null }); setNote('Saved.')
  }
  const list = ctx.people.map(p => ({ value: p.id, label: p.name }))
  return <Card title="Team" hint="Only managers see this. People appear here once they have access to ABM Engagement on the Users & Access page.">
    <div className="grid sm:grid-cols-3 gap-3">{([['approver_id', 'Approves drafts'], ['engager_id', 'LinkedIn engagement'], ['researcher_id', 'Research']] as const).map(([k, l]) => <Field key={k} label={l}><Select list={list} blank="Not set" value={team[k] ?? ''} onChange={v => void change(k, v)} /></Field>)}</div>
    <p role="status" className="mt-2 text-[12.5px] text-[#48484A]">{note}</p>
  </Card>
}
