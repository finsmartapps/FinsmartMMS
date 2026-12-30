'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Draft, DraftStatus } from '@/lib/engagement/core'
import { Card, Empty, ErrorNote, Loading, Page, primary, useCtx } from '@/components/engagement/ui'
import { DRAFT_SELECT, DraftCard, NewDraft } from '@/components/engagement/draft-card'

const TABS: [DraftStatus, string][] = [['in_review', 'Waiting for approval'], ['changes', 'Changes asked'], ['approved', 'Ready to post'], ['draft', 'Drafts'], ['posted', 'Posted']]

function Drafts() {
  const { ctx, error: ctxError } = useCtx()
  const router = useRouter()
  const asked = useSearchParams().get('tab')
  const tab = TABS.find(t => t[0] === asked)?.[0] ?? 'in_review'
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const load = useCallback(async () => {
    const { data, error: e } = await createClient().from('eng_drafts').select(DRAFT_SELECT).order('updated_at', { ascending: false }).limit(500)
    if (e) setError(e.message)
    setDrafts((data ?? []) as unknown as Draft[])
  }, [])
  useEffect(() => { void load() }, [load])
  if (ctxError) return <Page title="Drafts & approvals"><ErrorNote>{ctxError}</ErrorNote></Page>
  if (!ctx || !drafts) return <Loading />
  const rows = drafts.filter(d => d.status === tab)
  if (tab === 'in_review') rows.sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''))
  const approver = ctx.people.find(p => p.id === ctx.team.approver_id)?.name
  return (
    <Page title="Drafts & approvals" sub={approver ? `Nothing is posted before ${approver} approves it.` : 'No approver is set yet. A manager can choose one on the Progress page.'}
      actions={<button className={primary} onClick={() => setAdding(true)}><Plus size={15} />New founder post</button>}>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => router.replace(`/engagement/drafts?tab=${k}`)} className={`px-3 py-1.5 rounded-full text-[13px] font-semibold border ${tab === k ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-[#D1D1D6] text-[#48484A] hover:border-violet-400'}`}>{l} ({drafts.filter(d => d.status === k).length})</button>)}
      </div>
      {rows.length === 0 ? <Card><Empty>Nothing here. To write a message, open a contact and choose New draft.</Empty></Card>
        : <div className="space-y-3">{rows.map(d => <DraftCard key={`${d.id}-${d.status}-${d.body.length}`} draft={d} ctx={ctx} onChanged={load} />)}</div>}
      {adding && <NewDraft contact={null} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void load() }} />}
    </Page>
  )
}
export default function DraftsPage() { return <Suspense fallback={<Loading />}><Drafts /></Suspense> }
