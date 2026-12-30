// Follow-up scheduler agent — finds people we emailed who have not replied and whose follow-up is due,
// and writes the next touch (2 or 3) into the approval queue. It NEVER sends. After the third email goes
// unanswered for a week it marks the contact Cold so the sequence ends cleanly.

import { createEmailDraft, DraftError } from './draft-service'
import { ensureResearch } from './research-service'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any

export interface FollowupRun {
  created: { contactId: string; name: string; firm: string; step: number }[]
  markedCold: number
  skipped: number
  note: string
}

const today = () => new Date().toISOString().slice(0, 10)

export async function scheduleFollowups(db: Db, opts: { max?: number } = {}): Promise<FollowupRun> {
  const max = opts.max ?? 2
  const created: FollowupRun['created'] = []
  let researched = ''
  let skipped = 0
  let markedCold = 0

  const { data: settings } = await db.from('abm_agent_settings').select('kill_switch').eq('id', 1).single()
  if (settings?.kill_switch) return { created, markedCold, skipped, note: 'kill switch is ON, no follow-ups prepared' }

  // ── end of sequence: 3 emails, no reply, a week of silence → Cold ──
  const { data: cand } = await db.from('abm_contacts').select('id, last_touch_at')
    .eq('conversation_stage', 'opener_sent').eq('do_not_contact', false).gte('touch_count', 3)
    .lte('last_touch_at', new Date(Date.now() - 7 * 86_400_000).toISOString()).limit(50)
  for (const c of cand ?? []) {
    const { count } = await db.from('abm_messages').select('id', { count: 'exact', head: true }).eq('contact_id', c.id).eq('channel', 'email').eq('direction', 'sent')
    if ((count ?? 0) >= 3) {
      await db.from('abm_contacts').update({ conversation_stage: 'cold', next_action: null, next_action_date: null }).eq('id', c.id)
      markedCold++
    }
  }

  // ── who is due a follow-up? ──
  const { data: due } = await db.from('abm_contacts').select('*')
    .eq('conversation_stage', 'opener_sent').eq('do_not_contact', false)
    .not('email', 'is', null).lte('next_action_date', today()).ilike('next_action', 'Follow-up email%')
    .order('next_action_date', { ascending: true }).limit(40)

  for (const c of due ?? []) {
    if (created.length >= max) break
    if (c.email_status === 'bounced') { skipped++; continue }

    const { data: sent } = await db.from('abm_messages').select('occurred_at').eq('contact_id', c.id).eq('channel', 'email').eq('direction', 'sent').order('occurred_at', { ascending: false })
    const n = sent?.length ?? 0
    if (n < 1 || n >= 3) { skipped++; continue }
    if (Date.now() - new Date(sent![0].occurred_at).getTime() < 3 * 86_400_000) { skipped++; continue }   // never nag within 3 days
    const step = n + 1

    // one draft per step per contact, ever: if a human rejected it, respect that
    const { count: existing } = await db.from('abm_drafts').select('id', { count: 'exact', head: true }).eq('contact_id', c.id).eq('sequence_step', step).eq('channel', 'email')
    if ((existing ?? 0) > 0) { skipped++; continue }

    try {
      const { data: acct } = await db.from('abm_accounts').select('*').eq('id', c.account_id).single()
      if (acct && await ensureResearch(db, acct, c) === 'researched') { researched = acct.name; break }   // the email is written on the next call
      await createEmailDraft(db, c.id, { step })
      created.push({ contactId: c.id, name: `${c.first_name} ${c.last_name ?? ''}`.trim(), firm: acct?.name ?? '', step })
    } catch (e) {
      skipped++
      if (!(e instanceof DraftError)) console.error('followup draft failed', c.id, e)
    }
  }

  // No email per run: the daily digest (cron/digest) tells each owner how many drafts wait for approval.

  if (researched) return { created, markedCold, skipped, note: `researched ${researched} first, its follow-up is written on the next call` }
  return { created, markedCold, skipped, note: created.length ? `${created.length} follow-up draft${created.length === 1 ? '' : 's'} created` : 'no follow-ups due' }
}
