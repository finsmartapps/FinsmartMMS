'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { addWorkingDays, CONNECTIONS, daysBetween, fmtDay, isWorking, reminderOwner, todayIST, type Contact } from '@/lib/engagement/core'
import { Card, Empty, ErrorNote, Loading, Page, primary, secondary, Tag, useCtx } from '@/components/engagement/ui'
import { CustomerBadge, CustomerCheckFailed } from '@/components/engagement/customer'
import { NextStepDialog } from '@/components/engagement/next-step-dialog'

type DraftLite = { id: string; status: string }

export default function TodayPage() {
  const { ctx, error: ctxError } = useCtx()
  const [contacts, setContacts] = useState<Contact[] | null>(null)
  const [drafts, setDrafts] = useState<DraftLite[]>([])
  const [everyone, setEveryone] = useState<boolean | null>(null)
  const [done, setDone] = useState<Contact | null>(null)
  const [error, setError] = useState('')
  const today = todayIST()

  const load = useCallback(async () => {
    const db = createClient()
    const [c, d] = await Promise.all([
      db.from('eng_contacts').select('*, firm:eng_firms(name)').order('next_action_date', { ascending: true, nullsFirst: false }).order('name'),
      db.from('eng_drafts').select('id, status').neq('status', 'posted'),
    ])
    if (c.error || d.error) { setError((c.error ?? d.error)!.message); setContacts([]); return }
    setContacts(c.data as unknown as Contact[]); setDrafts(d.data as DraftLite[])
  }, [])
  useEffect(() => { void load() }, [load])

  if (ctxError) return <Page title="Today"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (!ctx || !contacts) return <Loading />

  const working = contacts.filter(isWorking)
  const isWorker = ctx.me.id === ctx.team.engager_id || ctx.me.id === ctx.team.researcher_id
  const all = everyone ?? !isWorker
  const dated = working.filter(c => c.next_action_date && (all || reminderOwner(c, ctx.team) === ctx.me.id))
  const groups = [
    { title: 'Overdue', dot: 'bg-rose-500', rows: dated.filter(c => c.next_action_date! < today) },
    { title: 'Due today', dot: 'bg-amber-500', rows: dated.filter(c => c.next_action_date === today) },
    { title: 'Next 7 days', dot: 'bg-slate-400', rows: dated.filter(c => c.next_action_date! > today && daysBetween(today, c.next_action_date!) <= 7) },
  ]
  const later = dated.filter(c => daysBetween(today, c.next_action_date!) > 7).length
  const count = (s: string) => drafts.filter(d => d.status === s).length
  const noNext = working.filter(c => !c.next_action_date).length
  const isApprover = ctx.me.id === ctx.team.approver_id
  const cards = [
    { label: isApprover ? 'Drafts for you to approve' : 'Waiting for approval', n: count('in_review'), href: '/engagement/drafts?tab=in_review', hot: isApprover },
    { label: 'Changes asked', n: count('changes'), href: '/engagement/drafts?tab=changes', hot: !isApprover },
    { label: 'Approved, ready to post', n: count('approved'), href: '/engagement/drafts?tab=approved', hot: !isApprover },
    { label: 'Contacts without a next step', n: noNext, href: '/engagement/contacts?show=no_next', hot: false },
  ]

  async function snooze(c: Contact, days: number) {
    const base = c.next_action_date! > today ? c.next_action_date! : today
    const { error: e } = await createClient().from('eng_contacts').update({ next_action_date: addWorkingDays(base, days) }).eq('id', c.id)
    if (e) setError(e.message); else void load()
  }

  return (
    <Page title="Today" sub={`${fmtDay(today)}. ${groups[0].rows.length} overdue, ${groups[1].rows.length} due today.`}
      actions={<div role="group" aria-label="Whose reminders" className="flex rounded-xl border border-[#D1D1D6] bg-white p-0.5">
        {([[false, 'Mine'], [true, 'Everyone']] as const).map(([v, l]) => <button key={l} aria-pressed={all === v} onClick={() => setEveryone(v)} className={`px-3 py-1.5 rounded-[10px] text-[13px] font-semibold ${all === v ? 'bg-violet-600 text-white' : 'text-[#48484A]'}`}>{l}</button>)}
      </div>}>
      <ErrorNote>{error}</ErrorNote>
      <CustomerCheckFailed />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {cards.map(c => <Link key={c.label} href={c.href} className={`rounded-2xl border p-4 transition hover:border-violet-400 ${c.hot && c.n > 0 ? 'bg-violet-50 border-violet-300' : 'bg-white border-[#E5E5EA]'}`}><span className="block text-[22px] font-bold text-[#1D1D1F] tabular-nums">{c.n}</span><span className="text-[12.5px] text-[#48484A]">{c.label}</span></Link>)}
      </div>
      {groups.every(g => g.rows.length === 0) && <Card><Empty>{all ? 'No reminders in the next 7 days.' : 'You have no reminders in the next 7 days.'}{noNext > 0 && <> <Link className="text-violet-700 font-semibold underline" href="/engagement/contacts?show=no_next">Plan the {noNext} contacts without a next step</Link></>}</Empty></Card>}
      <div className="space-y-6">
        {groups.filter(g => g.rows.length).map(g => (
          <section key={g.title}>
            <h2 className="flex items-center gap-2 mb-2 text-[13px] font-bold text-[#48484A]"><span className={`w-2 h-2 rounded-full ${g.dot}`} />{g.title} ({g.rows.length})</h2>
            <ul className="bg-white border border-[#E5E5EA] rounded-2xl divide-y divide-[#F2F2F7]">
              {g.rows.map(c => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Link href={`/engagement/contacts/${c.id}`} className="flex-1 min-w-[220px] group">
                    <span className="block text-[13.5px] font-semibold text-[#1D1D1F] group-hover:text-violet-700">{c.next_action}</span>
                    <span className="block text-[12.5px] text-[#6E6E73]">{c.name}, {c.firm?.name}<CustomerBadge firmId={c.firm_id} /></span>
                    <span className="flex flex-wrap items-center gap-2 mt-1 text-[12px] text-[#6E6E73]"><Tag list={CONNECTIONS} value={c.connection_status} /><span className={g.title === 'Overdue' ? 'text-rose-700 font-semibold' : ''}>{fmtDay(c.next_action_date)}</span>{all && <span>{ctx.people.find(p => p.id === reminderOwner(c, ctx.team))?.name}</span>}</span>
                  </Link>
                  <button className={secondary} onClick={() => snooze(c, 1)}>+1 day</button>
                  <button className={secondary} onClick={() => snooze(c, 3)}>+3 days</button>
                  <button className={primary} onClick={() => setDone(c)}>Done</button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {later > 0 && <p className="mt-4 text-[12.5px] text-[#6E6E73]">{later} more after that.</p>}
      {done && <NextStepDialog contact={done} outcome="done" ctx={ctx} onClose={() => setDone(null)} onSaved={() => { setDone(null); void load() }} />}
    </Page>
  )
}
