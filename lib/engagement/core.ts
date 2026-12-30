// ABM Engagement: types, labels and the small rules shared by the screens and the morning email.

export type Kind = 'comment' | 'connection_note' | 'thank_you' | 'message' | 'intro_request' | 'resource_email' | 'founder_post'
export type DraftStatus = 'draft' | 'in_review' | 'changes' | 'approved' | 'posted'
export type Connection = 'not_checked' | 'not_connected' | 'request_sent' | 'connected' | 'declined'
export type ContactStatus = 'active' | 'in_conversation' | 'meeting_booked' | 'on_hold' | 'closed'

export interface Firm {
  id: string; name: string; website: string | null; linkedin_url: string | null; state: string | null; kind: 'cpa_firm' | 'pe_platform' | 'other'
  size: string | null; ownership: string | null; practices: string | null; bottom_line: string | null; locations: string | null
  vacancies: string | null; expansion: string | null; offshore_evidence: string | null; offshore_staff: number | null
  outsourcing_status: string | null; hiring_status: string | null; tax_leaders: string | null; cas_leaders: string | null
  unknowns: string | null; suggested_next_step: string | null
  website_done_at: string | null; capacity_done_at: string | null; people_done_at: string | null; notes: string | null
}
export interface Contact {
  id: string; firm_id: string; name: string; title: string | null; role_group: string; linkedin_url: string | null; email: string | null
  phone: string | null; location: string | null; source_list: string | null; batch: number | null; priority: 'high' | 'normal' | 'low'
  purpose: string | null; purpose_note: string | null; flag: string | null
  met_in_person: boolean; met_where: string | null; status: ContactStatus; status_note: string | null
  relationship_history: string | null; intro_route: string | null; connection_status: Connection; request_sent_on: string | null
  relationship_done_at: string | null; activity_done_at: string | null
  why_relevant: string | null; route: string | null; proposed_action: string | null; route_reason: string | null
  next_action: string | null; next_action_date: string | null; next_owner_id: string | null; last_activity_at: string | null
  firm?: Firm | null
}
export interface Finding {
  id: string; firm_id: string; contact_id: string | null; topic: string; description: string; source_url: string | null
  source_date: string | null; confirmed: boolean; created_by: string | null; created_at: string
}
export interface Draft {
  id: string; contact_id: string | null; idea_id: string | null; kind: Kind; title: string; body: string; target_url: string | null; status: DraftStatus
  review_note: string | null; submitted_at: string | null; reviewed_at: string | null; posted_at: string | null; created_by: string | null; created_at: string
  contact?: { id: string; firm_id: string; name: string; title: string | null; linkedin_url: string | null; email: string | null; firm: { name: string } | null } | null
}
export interface Touch { id: string; contact_id: string; kind: string; title: string; body: string | null; link: string | null; happened_on: string; created_at: string }
export interface Idea {
  id: string; kind: string; title: string; detail: string | null; theme: string | null; link: string | null; contact_id: string | null
  is_private: boolean; status: 'idea' | 'in_progress' | 'done' | 'dropped'; due_on: string | null; created_by: string | null; created_at: string
}
export interface Team { approver_id: string | null; engager_id: string | null; researcher_id: string | null }

export type Option = { value: string; label: string; cls?: string }
export const labelOf = (list: Option[], v: string | null | undefined) => list.find(o => o.value === v)?.label ?? '—'

export const ROLE_GROUPS: Option[] = [
  { value: 'tax_leader', label: 'Tax leader' }, { value: 'cas_leader', label: 'CAS leader' }, { value: 'coo_mp', label: 'COO / Managing Partner' },
  { value: 'chro', label: 'CHRO / HR' }, { value: 'operating_leader', label: 'Operating leader' }, { value: 'pe_contact', label: 'PE contact' }, { value: 'other', label: 'Other' },
]
export const STATUSES: Option[] = [
  { value: 'active', label: 'Active', cls: 'bg-slate-100 text-slate-700' },
  { value: 'in_conversation', label: 'In conversation', cls: 'bg-blue-50 text-blue-700' },
  { value: 'meeting_booked', label: 'Meeting booked', cls: 'bg-emerald-50 text-emerald-700' },
  { value: 'on_hold', label: 'On hold', cls: 'bg-amber-50 text-amber-800' },
  { value: 'closed', label: 'Closed', cls: 'bg-slate-100 text-slate-500' },
]
export const CONNECTIONS: Option[] = [
  { value: 'not_checked', label: 'Not checked', cls: 'bg-slate-100 text-slate-600' },
  { value: 'not_connected', label: 'Not connected', cls: 'bg-slate-100 text-slate-700' },
  { value: 'request_sent', label: 'Request sent', cls: 'bg-amber-50 text-amber-800' },
  { value: 'connected', label: 'Connected', cls: 'bg-emerald-50 text-emerald-700' },
  { value: 'declined', label: 'Declined', cls: 'bg-rose-50 text-rose-700' },
]
export const FIRM_KINDS: Option[] = [{ value: 'cpa_firm', label: 'Accounting firm' }, { value: 'pe_platform', label: 'PE platform' }, { value: 'other', label: 'Vendor, consultant or other' }]
export const OUTSOURCING: Option[] = [{ value: 'own_team', label: 'Has own offshore or global team' }, { value: 'signals', label: 'Signals of outsourcing' }, { value: 'in_house', label: 'No evidence, appears in-house' }]
export const HIRING: Option[] = [{ value: 'active', label: 'Actively hiring' }, { value: 'light', label: 'Light hiring' }, { value: 'unclear', label: 'Unclear' }, { value: 'none', label: 'Not hiring' }]
export const PURPOSES: Option[] = [
  { value: 'sales_prospect', label: 'Sales prospect', cls: 'bg-blue-50 text-blue-700' },
  { value: 'content_partner', label: 'Content partner', cls: 'bg-violet-50 text-violet-700' },
  { value: 'both', label: 'Sales and content', cls: 'bg-emerald-50 text-emerald-700' },
  { value: 'existing_client', label: 'Existing client', cls: 'bg-orange-50 text-orange-800' },
  { value: 'needs_research', label: 'Needs research', cls: 'bg-amber-50 text-amber-800' },
  { value: 'low_priority', label: 'Low priority', cls: 'bg-slate-100 text-slate-600' },
  { value: 'do_not_contact', label: 'Do not contact', cls: 'bg-rose-50 text-rose-700' },
]
export const PRIORITIES: Option[] = [{ value: 'high', label: 'High' }, { value: 'normal', label: 'Medium' }, { value: 'low', label: 'Low' }]
export const ROUTES: Option[] = [
  { value: 'introduction', label: 'Introduction' }, { value: 'follow_up', label: 'Personal follow-up' }, { value: 'comment', label: 'Thoughtful comment' },
  { value: 'resource_email', label: 'Resource email' }, { value: 'direct', label: 'Direct outreach' },
]
export const TOPICS: Option[] = [
  { value: 'news', label: 'Recent news' }, { value: 'vacancy', label: 'Job opening' }, { value: 'acquisition', label: 'Acquisition' },
  { value: 'expansion', label: 'Expansion' }, { value: 'offshore', label: 'Offshore team' }, { value: 'portfolio', label: 'Portfolio firm' },
  { value: 'post', label: 'LinkedIn post' }, { value: 'article', label: 'Article' }, { value: 'other', label: 'Other' },
]
export const KINDS: Option[] = [
  { value: 'comment', label: 'Comment' }, { value: 'connection_note', label: 'Connection note' }, { value: 'thank_you', label: 'Thank-you message' },
  { value: 'message', label: 'LinkedIn message' }, { value: 'intro_request', label: 'Introduction request' }, { value: 'resource_email', label: 'Resource email' },
  { value: 'founder_post', label: 'Founder post' },
]
export const DRAFT_STATUSES: Option[] = [
  { value: 'draft', label: 'Draft', cls: 'bg-slate-100 text-slate-700' }, { value: 'in_review', label: 'Waiting for approval', cls: 'bg-amber-50 text-amber-800' },
  { value: 'changes', label: 'Changes asked', cls: 'bg-rose-50 text-rose-700' }, { value: 'approved', label: 'Approved, ready to post', cls: 'bg-emerald-50 text-emerald-700' },
  { value: 'posted', label: 'Posted', cls: 'bg-slate-100 text-slate-500' },
]
export const IDEA_KINDS: Option[] = [
  { value: 'founder_post', label: 'Founder post' }, { value: 'theme', label: 'Recurring concern' }, { value: 'resource', label: 'Resource or gap' },
  { value: 'podcast', label: 'Podcast guest' }, { value: 'joint_content', label: 'Joint content' }, { value: 'question', label: 'Question from a conversation' },
]
export const IDEA_STATUSES: Option[] = [{ value: 'idea', label: 'Idea' }, { value: 'in_progress', label: 'In progress' }, { value: 'done', label: 'Done' }, { value: 'dropped', label: 'Dropped' }]
export const TOUCH_KINDS: Option[] = [...KINDS, { value: 'accepted', label: 'Accepted the request' }, { value: 'declined', label: 'Declined the request' }, { value: 'reply', label: 'Replied' }, { value: 'meeting', label: 'Meeting' }, { value: 'note', label: 'Note' }]

/** What to do after each kind of draft is posted: the reminder suggested to the user (days = working days). */
export const AFTER_POST: Record<Kind, { action: string; days: number } | null> = {
  connection_note: { action: 'Check if they accepted the request', days: 5 },
  comment: { action: 'Check for a reply to the comment', days: 2 },
  thank_you: { action: 'Check for a reply to the thank-you message', days: 3 },
  message: { action: 'Check for a reply', days: 4 },
  intro_request: { action: 'Check if the introduction was made', days: 4 },
  resource_email: { action: 'Check for a reply to the email', days: 4 },
  founder_post: { action: 'Check if they reacted to the post', days: 2 },
}
export const CONNECT_NOTE_LIMIT = 300

// ── Dates (India time) ──
export const todayIST = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
export function addWorkingDays(from: string, days: number): string {
  const d = new Date(from + 'T00:00:00Z')
  for (let left = days; left > 0;) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6 !== 0) left-- }
  return d.toISOString().slice(0, 10)
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000)
export function fmtDay(iso: string | null | undefined): string {
  if (!iso) return '—'
  const day = iso.length > 10 ? todayIST(new Date(iso)) : iso
  return new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

// ── The 7 steps from the process document ──
export type StepKey = 'website' | 'capacity' | 'people' | 'relationship' | 'activity' | 'opening' | 'draft'
export const STEPS: { key: StepKey; label: string; who: 'research' | 'engagement'; shared?: boolean }[] = [
  { key: 'website', label: 'Review the website', who: 'research', shared: true },
  { key: 'capacity', label: 'Check capacity signals', who: 'research', shared: true },
  { key: 'people', label: 'Identify relevant people', who: 'research', shared: true },
  { key: 'relationship', label: 'Check our relationship', who: 'research' },
  { key: 'activity', label: 'Review public activity', who: 'engagement' },
  { key: 'opening', label: 'Recommend the opening', who: 'engagement' },
  { key: 'draft', label: 'Draft the communication', who: 'engagement' },
]
export function stepsDone(c: Contact, f: Firm | null | undefined, hasDraft: boolean): Record<StepKey, boolean> {
  return {
    website: !!f?.website_done_at, capacity: !!f?.capacity_done_at, people: !!f?.people_done_at,
    relationship: !!c.relationship_done_at, activity: !!c.activity_done_at,
    opening: !!(c.why_relevant?.trim() && c.route && c.proposed_action?.trim()), draft: hasDraft,
  }
}
export const isWorking = (c: Pick<Contact, 'status'>) => c.status !== 'on_hold' && c.status !== 'closed'
/** "Why relevant, how to approach, what next": all three must be filled in. */
export const isClear = (c: Contact) => !!(c.why_relevant?.trim() && c.route && c.proposed_action?.trim() && c.next_action?.trim() && c.next_action_date)
/** Who gets the reminder: the chosen person, otherwise the engagement lead. */
export const reminderOwner = (c: Pick<Contact, 'next_owner_id'>, team: Team) => c.next_owner_id ?? team.engager_id

export function safeUrl(raw: string | null | undefined): string | null {
  const s = raw?.trim()
  if (!s) return null
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return u.hostname.includes('.') ? u.href : null } catch { return null }
}
