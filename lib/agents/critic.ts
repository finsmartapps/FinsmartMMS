// Critic agent — deterministic "does this read like a mass/AI-written email?" checks.
// Pure functions, no imports, so it is cheap, free and unit-testable.

export interface QaResult {
  score: number          // 0-100
  passed: boolean
  issues: string[]       // hard problems — trigger a rewrite
  warnings: string[]     // soft problems — shown to the human reviewer
}

// Phrases that mark text as templated / LLM-written / mass outreach.
export const BANNED: { re: RegExp; why: string }[] = [
  { re: /\bi hope this (email|message|note) finds you\b/i, why: 'generic opener "hope this finds you"' },
  { re: /\bi (came|stumbled) across\b/i, why: '"I came across" is a mass-outreach tell' },
  { re: /\b(i wanted to|i am|i\'m) (reach|reaching) out\b|\breaching out\b/i, why: '"reaching out" is a mass-outreach tell' },
  { re: /\btouch(ing)? base\b|\bcircle back\b|\bchecking in\b|\bfollowing up on my (last|previous)\b/i, why: 'stock follow-up phrasing' },
  { re: /\b(synerg|leverag|game[- ]chang|cutting[- ]edge|state[- ]of[- ]the[- ]art|world[- ]class|best[- ]in[- ]class|turnkey|end[- ]to[- ]end)\w*/i, why: 'buzzword' },
  { re: /\b(unlock|streamline|revolutioni[sz]e|elevate|empower|seamless(ly)?|robust|holistic|tailored solutions?|innovative)\b/i, why: 'AI-flavoured buzzword' },
  { re: /\bdelve\b|\btapestry\b|\blandscape\b|\bin today'?s (fast[- ]paced|ever[- ]evolving|digital)\b|\bever[- ]evolving\b/i, why: 'classic LLM phrasing' },
  { re: /\bi('d| would) love to\b|\bpick your brain\b|\bhop on a (quick )?call\b|\b(15|10|20|30)[- ]?(min|minute)s?\b/i, why: 'salesy ask / meeting-grab' },
  { re: /\bi noticed (that )?you\b|\bimpressed (by|with)\b|\bI('ve| have) been following\b/i, why: 'fake-flattery opener' },
  { re: /\b(free|guarantee|limited time|act now|exclusive offer|no obligation|risk[- ]free)\b/i, why: 'spam-trigger word' },
  { re: /\bas an ai\b|\bcertainly\b|\babsolutely\b|\bI trust this\b/i, why: 'assistant-style phrasing' },
]

// Claims about experience / other firms that the data can't back up. The writer is only
// allowed to use the one account fact it was given, so these are invented.
export const UNVERIFIABLE = /\b(tell|told) me\b|\bi('ve| have) (seen|worked with|helped|talked to|spoken|heard|spent|been (doing|working))\b|\bdecades\b|\b\d+\+? years\b|\byears of experience\b|\bin my experience\b|\bwe('ve| have) (helped|worked|seen)\b|\b(our|my) (clients?|customers?)\b|\bother (\w+ ){0,2}(firms|practices|partners|cpas)\b|\bmost (\w+ ){0,3}(firms|partners|owners|directors|leaders)\b|\bmany (\w+ ){0,3}(firms|partners|owners|directors|leaders)\b|\bfirms (like yours|i work with)\b/i

const SUBJECT_BAD = /\b(free|quick|opportunity|partnership|proposal|offer|exclusive|urgent|invitation|re:|fwd:)\b/i

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const BS = String.fromCharCode(92)

// The call-to-action line is separate from the body: it may offer a conversation, but must still read like a person.
export function ctaOk(cta: string): boolean {
  const t = cta.trim()
  if (t.length < 20 || t.length > 220) return false
  if (/https?:\/\/|www\.|[–—]|!/.test(t)) return false
  if (!/\b(call|connect|conversation|chat|talk)\b/i.test(t)) return false   // it must actually ask for a conversation
  if (/\b(\d+[- ]?(min|minute)s?|free|offshore|outsourc\w*|staffing|talent|overhead|headcount|guarantee)\b/i.test(t)) return false
  // The call ask may use "quick call" and "no-obligation introductory call"; the generic ban lists would otherwise reject them.
  const u = t.replace(/no[- ]obligation/ig, '').replace(/quick call/ig, 'call')
  if (BANNED.some(b => b.re.test(u)) || UNVERIFIABLE.test(u)) return false
  if (/\bif (it'?s|it is) easier\b|\bif you want to\b|\bhttps?\b|\bcalendar\b/i.test(t)) return false
  return true
}

// The closing line of a follow-up: it must ask for a time, and read like a person.
export function timeAskOk(ask: string): boolean {
  const t = ask.trim()
  if (t.length < 25 || t.length > 220 || (t.match(/\?/g) ?? []).length !== 1) return false
  if (/https?:\/\/|www\.|[–—]|!|\bcalendar\b|\blink\b/i.test(t)) return false
  if (!/\b(time|day|days|week|schedule|mornings?|afternoons?)\b/i.test(t)) return false
  if (/\b(which|what) day\b|\beasiest\b/i.test(t)) return false     // Chirag prefers "Would any day next week work for you?"
  return !BANNED.some(b => b.re.test(t)) && !UNVERIFIABLE.test(t)
}

export function wordCount(s: string): number {
  return (s.match(/\b[\w'’-]+\b/g) ?? []).length
}

function sentences(s: string): string[] {
  return s.split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean)
}

function trigrams(s: string): Set<string> {
  const w = s.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').split(/\s+/).filter(Boolean)
  const out = new Set<string>()
  for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`)
  return out
}

export function similarity(a: string, b: string): number {
  const A = trigrams(a), B = trigrams(b)
  if (A.size === 0 || B.size === 0) return 0
  let inter = 0
  for (const t of A) if (B.has(t)) inter++
  return inter / (A.size + B.size - inter)
}

// Remove greeting line + signature so we compare only the written part.
export function stripFrame(text: string, senderName: string): string {
  let t = text.trim()
  const sig = Math.max(t.lastIndexOf(`\n\nRegards,\n${senderName}`), t.lastIndexOf(`\n\n${senderName}`))
  if (sig > 0) t = t.slice(0, sig)
  t = t.replace(/\n*[^\n]*https?:\/\/\S+\s*$/i, '')
  t = t.replace(/^(hi|hello|hey)?\s*[\w'’-]+,\s*\n+/i, '')
  return t.trim()
}

export interface CriticInput {
  subject: string
  body: string                 // core body: no greeting, no signature
  step: number
  accountName: string
  factText: string | null      // the account fact the email was meant to use
  corpus: string[]             // earlier drafts/messages (core text) for duplicate detection
  senderName?: string          // the body should not repeat it (the signature has it)
  allowedText?: string         // every fact the writer may use; names outside it are unsupported
  weakFact?: boolean           // only a generic fact (size / location) was available
  numbersText?: string         // numbers may ONLY come from here (the chosen fact + the account's size/revenue)
}

export function critique(inp: CriticInput): QaResult {
  const issues: string[] = []
  const warnings: string[] = []
  let score = 100
  const hard = (m: string, p = 18) => { issues.push(m); score -= p }
  const soft = (m: string, p = 6) => { warnings.push(m); score -= p }

  const { subject, body } = inp
  const followup = inp.step > 1      // follow-ups are short meeting requests, with their own limits

  // ── formatting that reads as marketing mail ──
  if (/[—–]/.test(body + subject)) hard('contains em/en dashes (strong AI tell) — use commas or periods')
  if (/!/.test(body + subject)) hard('contains exclamation marks')
  if (EMOJI.test(body + subject)) hard('contains emoji')
  if (/(^|\n)\s*([-*•]|\d+[.)])\s/.test(body)) hard('contains bullets or numbered lists')
  if (/\*\*|__|`|^#{1,6}\s/m.test(body)) hard('contains markdown formatting')
  if (/https?:\/\/|www\./i.test(body)) hard('contains a link (links hurt cold-email deliverability)')

  // ── banned phrases ──
  for (const b of BANNED) {
    const m = (followup ? body.replace(/\b(10|15|20)[- ]minutes?\b/gi, 'short') : body).match(b.re)
    if (m) hard(`"${m[0]}" — ${b.why}`, 14)
  }

  // body must use normal sentence capitalisation (a lowercase style is only for the subject)
  const sents = sentences(body)
  const lower = sents.filter(s => /^[a-z]/.test(s)).length
  if (sents.length > 0 && lower / sents.length >= 0.34) hard('body sentences are not capitalised normally')

  const claim = body.match(UNVERIFIABLE)
  if (claim) hard(`"${claim[0]}" — invented claim about other firms or your experience; only state the given fact`, 16)

  // ── subject ──
  const sw = wordCount(subject)
  if (!subject.trim()) hard('missing subject', 25)
  else {
    if (sw > 8) hard('subject too long (max 8 words)')
    if (SUBJECT_BAD.test(subject)) hard('subject has a spam/marketing trigger word')
    if (subject === subject.toUpperCase() && /[A-Z]{4,}/.test(subject)) hard('subject is ALL CAPS')
  }

  // ── length ──
  const wc = wordCount(body)
  if (followup) {
    if (wc < 18) hard(`too short (${wc} words)`)
    if (wc > 70) hard(`too long (${wc} words), a follow-up should be under 60`)
    if (!/\b(meeting|call|conversation|meet)\b/i.test(body)) hard('does not ask for a short meeting', 25)
    if (/\bmargins?\b|\bprofit\w*|\bscal(e|ing)\b/i.test(body)) hard('talks about margins or scaling, name a plain practical outcome instead', 21)
    if (/\bcompany accounting teams?\b/i.test(body)) soft('says "company accounting teams", check this is not a CPA firm', 8)
  }
  else if (wc < 35) hard(`too short (${wc} words)`)
  else if (wc > 130) hard(`too long (${wc} words) — cold emails should be under ~110`)
  else if (wc > 110) soft(`a bit long (${wc} words)`, 4)

  // ── rhythm: LLM text has uniform sentence length ──
  const lens = sentences(body).map(wordCount)
  if (lens.length >= 3) {
    const mean = lens.reduce((a, b) => a + b, 0) / lens.length
    const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length)
    if (sd < 3) soft('sentence lengths too uniform (reads machine-written)')
  }

  // ── say what we do, and never leak our own labels ──
  // Every email must say what Finsmart does: a reader who missed the first one has no other reason to answer.
  const saysOffer = sentences(body).some(s => /\bfinsmart\b/i.test(s) && /\b(help\w*|support\w*|add\w*|provid\w*|giv\w*|work\w*|bring\w*|tak\w*|handl\w*|cover\w*)\b/i.test(s))
  if (!saysOffer) hard('does not say in one plain sentence what Finsmart Accounting does', 25)
  // "Mix" is a label from our own import list. "a mix of" is normal English.
  if (/\bmix\b/i.test(subject) || /\bmix\b(?! of\b)/i.test(body)) hard('uses "mix" as if it were a topic, it is only our internal label', 25)
  // Words that Gmail has learned from mass offshore-accounting outreach. Fine after they reply, fatal on touch 1.
  {
    const trig = body.match(/\b(off-?shore|outsourc\w*|staffing|talent|overhead|hiring costs?|cost sav\w*|low[- ]cost|cheaper|headcount|virtual (assistants?|teams?)|dedicated (teams?|accountants?))\b/i)
    if (trig) hard(`"${trig[0]}" is a classic spam-filter trigger in cold email about accounting support; say it plainly (e.g. "add accounting capacity")`, 18)
  }
  if (/(^|\n)\s*(best|regards|best regards|kind regards|warm regards|thanks|thank you|sincerely|cheers)[,.!]?\s*$/i.test(body)) hard('ends with a sign-off line (the signature is added separately)', 10)
  const senderFirst = (inp.senderName ?? '').split(/\s+/)[0]
  if (senderFirst && new RegExp(`\\b${senderFirst}\\b`, 'i').test(body)) soft('repeats your own name in the body, the signature already has it', 6)
  const qs = (body.match(/\?/g) ?? []).length
  if (!followup && qs === 0) hard('no question, end with one specific easy-to-answer question', 16)
  if (qs > 1) hard('asks more than one question, keep it to a single one', 12)
  if (/\b(thought or two|open to (hearing|swapping|exchanging|a chat|connecting)|if you would find that useful|worth a (chat|conversation))\b/i.test(body)) hard('vague ask, replace with one specific question', 14)
  if (/\b(one|two|three|four|five|six|seven|eight|nine)\s+(hundred|thousand)\b|\bone hundred\b/i.test(body)) soft('numbers should be digits (e.g. 140)', 4)

  // ── personalisation ──
  const firm = inp.accountName.toLowerCase().replace(/\b(llc|llp|cpas?|inc|pc|p\.c\.|co|company|group|&|and)\b/g, ' ').replace(/[^a-z0-9\s]/g, ' ').trim()
  const firmTokens = firm.split(/\s+/).filter(t => t.length > 3)
  const lowerBody = body.toLowerCase()
  const mentionsFirm = firmTokens.length === 0 || firmTokens.some(t => lowerBody.includes(t))
  if (!mentionsFirm && !(followup && /\byour (team|firm)\b/i.test(body))) soft('does not mention the firm by name', 8)

  if (inp.factText) {
    const keys = inp.factText.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length > 4)
    const hits = keys.filter(k => lowerBody.includes(k)).length
    if (keys.length > 0 && hits === 0 && !followup) hard('does not actually use the account-specific fact it was given', 20)
    if (keys.length > 0 && hits === 0 && followup && !inp.weakFact) soft('general topic, does not use what we know about the firm', 6)
    if (inp.weakFact && !followup) soft('built only on firm size or location, research the firm for a sharper email', 12)
  } else {
    soft('no account-specific fact available — add a compelling event / pain to the account for a sharper email', 10)
  }

  // ── grounding: numbers and proper names must come from the research / account data ──
  if (inp.allowedText) {
    const allowed = ' ' + inp.allowedText.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9$%.' ]+/g, ' ').replace(/\s+/g, ' ') + ' '
    const nums = [...new Set(((followup ? body.replace(/\b(10|15|20)[- ]minutes?\b/gi, 'short') : body).match(/\b\d[\d,]*(?:\.\d+)?%?/g) ?? []).map(n => n.replace(/,/g, '')))]
      .filter(n => n.replace(/\D/g, '').length >= 2)
    const numSrc = ' ' + (inp.numbersText ?? inp.allowedText).toLowerCase().replace(/,/g, '') + ' '
    const badNums = nums.filter(n => !new RegExp('(?<![0-9.])' + n.replace('%', '').replace(/[.]/g, BS + '.') + '(?![0-9])').test(numSrc))
    if (badNums.length) hard(`number(s) not found in the research: ${badNums.join(', ')}`, 18)

    const stop = new Set(['finsmart', 'accounting', 'hello', 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'cpas', 'quickbooks'])
    const names = new Set<string>()
    for (const sent of sentences(body)) {
      sent.split(/\s+/).slice(1).forEach(w => {
        const t = w.replace(/^[^A-Za-z]+|[^A-Za-z'&]+$/g, '').replace(/'s$/i, '')
        if (t.length >= 4 && /^[A-Z]/.test(t) && !stop.has(t.toLowerCase())) names.add(t)
      })
    }
    // the subject must not contain words that appear nowhere in the email or the research (models invent names there)
    const bodyLower = ' ' + body.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ') + ' '
    const COMMON = new Set(['growth', 'growing', 'capacity', 'office', 'offices', 'season', 'busy', 'workload', 'workloads', 'team', 'teams', 'practice', 'practices', 'clients', 'client', 'firm', 'firms', 'about', 'question', 'questions', 'plans', 'planning', 'coverage', 'handle', 'handling', 'managing', 'manage', 'expansion', 'merger', 'acquisition', 'integration', 'integrating', 'closing', 'close', 'month', 'quarter', 'review', 'reviews', 'tax', 'audit', 'accounting', 'advisory', 'staff', 'peak', 'periods', 'period', 'thoughts', 'idea', 'ideas', 'quick', 'general', 'support', 'process', 'processes', 'balance', 'balancing', 'scaling', 'scale', 'ahead', 'before', 'after', 'during', 'across', 'multi', 'multiple', 'location', 'locations', 'workflow', 'workflows', 'bandwidth', 'prep', 'seasonal', 'strategy', 'operations', 'operational', 'partners', 'partner', 'leadership', 'role', 'work'])
    const strangeSubject = (subject.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter(w => !COMMON.has(w) && !allowed.includes(w) && !bodyLower.includes(w))
    // a follow-up goes out under the first email's subject, so its own subject is never seen
    if (strangeSubject.length && !followup) hard(`subject has word(s) not found in the email or research: ${strangeSubject.slice(0, 3).join(', ')}`, 16)

    const badNames = [...names].filter(n => !allowed.includes(n.toLowerCase()))
    if (badNames.length) hard(`name(s) not found in the research: ${badNames.slice(0, 4).join(', ')}`, 16)
  }

  // ── duplicate / template detection against earlier drafts ──
  let maxSim = 0
  let sameOpening = false
  const openLen = followup ? 12 : 5     // meeting requests start alike, so compare more of the sentence
  const myFirst = (sentences(body)[0] ?? '').toLowerCase().split(/\s+/).slice(0, openLen).join(' ')
  for (const prev of inp.corpus) {
    maxSim = Math.max(maxSim, similarity(body, prev))
    const pf = (sentences(prev)[0] ?? '').toLowerCase().split(/\s+/).slice(0, openLen).join(' ')
    if (myFirst && pf && myFirst === pf) sameOpening = true
  }
  // short meeting requests share more wording than first emails do
  if (maxSim > (followup ? 0.55 : 0.3)) hard(`too similar to an earlier email (${Math.round(maxSim * 100)}% overlap) — reads as a template`, 25)
  else if (maxSim > (followup ? 0.45 : 0.18)) soft(`overlaps ${Math.round(maxSim * 100)}% with an earlier email`, 6)
  if (sameOpening) hard('starts the same way as an earlier email', 15)

  score = Math.max(0, Math.min(100, score))
  return { score, passed: issues.length === 0 && score >= 80, issues, warnings }
}
