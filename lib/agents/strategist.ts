// Strategist agent — decides WHAT to say and HOW to shape it, before any writing happens.
// 1. Picks one real, verifiable fact about the account (never invents).
// 2. Picks a random structural "variant" so no two emails share a skeleton
//    (identical skeletons are what spam filters cluster as bulk mail).

import type { AbmAccount, AbmContact, ResearchFact } from '@/lib/account-pursuit/types'

export interface Fact {
  key: string
  label: string
  text: string
  evidence?: string       // verbatim quote from a real source (research facts only)
  source_url?: string
  verified?: boolean
}

export interface Variant {
  opening: string
  structure: string
  targetWords: number
  cta: string
  subjectStyle: string
  greeting: string
}

export interface Brief {
  step: number
  stepGoal: string
  roleContext: string
  fact: Fact | null
  variant: Variant
  needsResearch: boolean
}

const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim()

// "Mix" in the imported list means "serves several industries". It is our own label, never a topic to write about.
export function verticalOf(a: AbmAccount): { label: string; text: string } | null {
  const v = clean(a.targeted_industry)
  if (v && !/^mix(ed)?$/i.test(v)) return { label: 'a vertical they focus on', text: v }
  const other = clean(a.other_industries)
  if (!other || /^(n\/?a|none|unknown|mix(ed)?|-+)$/i.test(other)) return null
  return { label: 'industries they serve (a list from our records: mention one or two at most, never the whole list)', text: other }
}

// Facts too generic to carry an email. Used only when nothing better is known.
const WEAK_FACTS = new Set(['size', 'location'])
export const isWeakFact = (key: string | null | undefined) => !key || WEAK_FACTS.has(key)

export function collectFacts(a: AbmAccount): Fact[] {
  const out: Fact[] = []
  const add = (key: string, label: string, raw: string | null | undefined, max = 280) => {
    const t = clean(raw)
    if (t.length > 2 && !/^(n\/?a|none|unknown|-+|null)$/i.test(t)) out.push({ key, label, text: t.slice(0, max) })
  }
  // ordered strongest → weakest
  add('compelling_event', 'a recent event / reason this is relevant now', a.compelling_event)
  add('pain', 'a problem we believe firms like theirs have', a.pain_hypothesis)
  add('associations', 'professional associations they belong to', a.associations)
  add('software', 'software / tech partners they work with', a.software_partnerships)
  add('offshore', 'their current offshore or outsourcing setup', a.offshore_presence)
  const vertical = verticalOf(a)
  if (vertical) add('vertical', vertical.label, vertical.text)
  if (a.employee_size) add('size', 'rough firm size', `about ${a.employee_size} people`)
  if (a.state) add('location', 'where the firm is based', [a.state, a.country].filter(Boolean).join(', '))
  return out
}

function pickOne<T>(pool: T[], avoid: T[]): T {
  const fresh = pool.filter(p => !avoid.includes(p))
  const from = fresh.length ? fresh : pool
  return from[Math.floor(Math.random() * from.length)]
}

const OPENINGS = [
  'open with one specific observation about their firm',
  'open with a direct, genuine question about how they handle something in their world',
  'open by naming the specific trigger that made you think of them',
  'open plainly with why you are writing to them specifically, in one sentence',
]
const STRUCTURES = [
  'two short paragraphs',
  'three separate one-to-two sentence lines',
  'a single compact paragraph',
  'one short paragraph then a one-line question on its own',
]
// Every ending is ONE specific question answerable in a line. Vague "open to a thought?" asks get ignored.
const CTAS = [
  'end with one specific either-or question about how they cover peak workload today (the existing team, temporary help, or a mix)',
  'end with one specific yes/no question about whether this particular pressure is real for them right now',
  'end by asking what they do when the workload outgrows the team',
  'end with one short, concrete question about their current setup for this exact task',
]
const SUBJECT_STYLES = [
  'two to four lowercase words about their firm or the trigger',
  'a short, honest question',
  'their firm name plus one topic word',
  'a plain statement, like a note between colleagues',
]
// Follow-ups are short, polite meeting requests (a style Chirag picked on 2026-12-31), worded differently each time
// so hundreds of them never share one skeleton.
const FOLLOWUP_OPENINGS = [
  'open by requesting a quick 15-minute virtual meeting to understand how something works for their team today',
  'open with the topic in a few words, then ask for a short virtual meeting about it',
  'open by asking whether a brief virtual meeting would be possible, naming the topic in the same sentence',
  'open by saying you would like to understand how their firm handles the topic, and suggest a 15-minute call for it',
]
const FOLLOWUP_STRUCTURES = ['one sentence that carries both the request and what they get from it', 'two short sentences: the request, then what you would share']
const FOLLOWUP_CTAS = [
  'ask whether any day this week or next would suit, and offer to send the invite',
  'ask them to share a time that works, and say you will send the invite',
  'ask which day is easiest for them in the coming days, and say you will work around it',
  'ask whether mornings or afternoons suit them better, and offer to send the invite',
]
const FOLLOWUP_LENGTHS = [30, 38, 45]
const GREETINGS = ['Hi {first},', 'Hi {first},', 'Hello {first},', '{first},']
const LENGTHS = [55, 75, 95]

// General, role-based context (true of the role, NOT a claim about this firm).
export function roleContext(title: string | null | undefined): string {
  const t = (title ?? '').toLowerCase()
  if (/controller|accounting manager|financial reporting|bookkeep/.test(t)) return 'Controllers usually own the month-end close, reconciliations, audit prep and staffing the accounting team.'
  if (/cfo|chief financial|finance director|vp finance|treasurer/.test(t)) return 'Finance leaders are usually judged on close speed, cost per transaction and team capacity without adding headcount.'
  if (/coo|operations|ops\b/.test(t)) return 'Operations leaders usually own throughput, the hiring pipeline and how fully the team is used.'
  if (/partner|owner|principal|president|ceo|founder|managing|shareholder/.test(t)) return 'Firm leaders usually care about busy-season capacity, keeping staff, and protecting margin as the firm grows.'
  if (/hr|talent|recruit|people/.test(t)) return 'People leaders usually deal with hiring pace, retention and cost of local hires.'
  return 'People in this kind of role usually feel the pressure of staffing and capacity during busy periods.'
}

export function stepGoal(step: number): string {
  if (step <= 1) return 'TOUCH 1 — a clear, specific cold email with exactly three parts: (1) one sentence tying to the FACT or their role, (2) one plain sentence saying who you are and what Finsmart does , (3) ONE specific question they can answer in a single line. The body itself does not ask for a call or time; a separate calendar line is added after it.'
  if (step === 2) return 'TOUCH 2: they did not reply to the first email. Politely ask for a short virtual meeting about ONE topic that matters to them, different from the first email, and say what they would get from it.'
  return 'TOUCH 3: the last email. The same polite request for a short virtual meeting, on a topic not used before, a little shorter and with no pressure.'
}

const RESEARCH_PRIORITY: Record<string, number> = { trigger: 0, people: 1, hiring: 2, growth: 3, award: 4, service: 5, tech: 6, other: 7 }
const RESEARCH_LABEL: Record<string, string> = {
  trigger: 'a recent event at the firm', people: 'something about this specific person (professional)', hiring: 'a hiring signal',
  growth: 'growth of the firm', award: 'a recognition the firm received', service: 'what the firm specialises in',
  tech: 'software the firm uses', other: 'a fact about the firm',
}

// Verified research first (best = recent trigger events), then the imported account columns.
export function researchToFacts(research: ResearchFact[]): Fact[] {
  return [...research]
    .sort((a, b) => (RESEARCH_PRIORITY[a.type] ?? 9) - (RESEARCH_PRIORITY[b.type] ?? 9) || (b.date ?? '').localeCompare(a.date ?? ''))
    .map(f => ({
      key: `r:${f.claim.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40)}`,
      label: f.subject === 'contact' ? RESEARCH_LABEL.people : (RESEARCH_LABEL[f.type] ?? RESEARCH_LABEL.other),
      text: f.claim, evidence: f.evidence, source_url: f.source_url, verified: true,
    }))
}

export function plan(input: {
  account: AbmAccount
  contact: AbmContact
  step: number
  usedFactKeys: string[]          // facts already used in recent drafts to this account
  recentVariants: Partial<Variant>[]
  research?: ResearchFact[]
}): Brief {
  const facts = [...researchToFacts(input.research ?? []), ...collectFacts(input.account)]
  // a membership is not something to hold a meeting about, so follow-ups never build on one
  const strong = facts.filter(f => !isWeakFact(f.key) && !(input.step > 1 && f.key === 'associations'))
  const top = (strong.length ? strong : facts).slice(0, 5)
  // an unused fact first; when all were used, the one used longest ago (usedFactKeys is newest first)
  const age = (f: Fact) => { const i = input.usedFactKeys.indexOf(f.key); return i < 0 ? Infinity : i }
  const fact = top.length ? top.reduce((best, f) => (age(f) > age(best) ? f : best)) : null

  const rv = input.recentVariants
  const followup = input.step > 1
  const variant: Variant = {
    opening: pickOne(followup ? FOLLOWUP_OPENINGS : OPENINGS, rv.map(v => v.opening as string)),
    structure: pickOne(followup ? FOLLOWUP_STRUCTURES : STRUCTURES, rv.map(v => v.structure as string)),
    targetWords: pickOne(followup ? FOLLOWUP_LENGTHS : LENGTHS, rv.map(v => v.targetWords as number)),
    cta: pickOne(followup ? FOLLOWUP_CTAS : CTAS, rv.map(v => v.cta as string)),
    subjectStyle: pickOne(SUBJECT_STYLES, rv.map(v => v.subjectStyle as string)),
    greeting: pickOne(GREETINGS, []),
  }

  return { step: input.step, stepGoal: stepGoal(input.step), roleContext: roleContext(input.contact.job_title), fact, variant, needsResearch: !fact }
}
