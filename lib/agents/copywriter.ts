// Copywriter agent — turns the Strategist's brief into one plain-text cold email.
// The LLM writes ONLY subject + core body. Greeting and signature are assembled in code
// so the signature is always exactly the three lines Finsmart uses.

import { llmJson } from './llm'
import { ctaOk, timeAskOk } from './critic'
import type { Brief } from './strategist'
import type { AbmAccount, AbmContact, AbmAgentSettings } from '@/lib/account-pursuit/types'

export interface WriteInput {
  brief: Brief
  account: AbmAccount
  contact: AbmContact
  settings: AbmAgentSettings
  offer: { value_prop?: string | null; icp?: string | null; tone?: string | null } | null
  thread: string                 // earlier conversation, oldest first
  instructions?: string
  revisionNotes?: string[]       // critic feedback from a failed attempt
}

const SYSTEM = (s: AbmAgentSettings) => `You are ${s.sender_name}, ${s.sender_title} at ${s.sender_company}. You write the way a copywriter with 25+ years of B2B experience writes: you have written thousands of cold emails to busy executives and know what gets a reply. You think about the reader first: what is on this person's mind this week, what one line would make a partner or CEO stop and answer. You cut every word that does not earn its place, choose the specific over the clever, and never sound like marketing. Plainly, specifically, briefly. You are writing ONE email to ONE real person. It must not read like a campaign. Never state years of experience, a track record or credentials.

HOW YOU WRITE
- Plain text only. No bullets, no bold, no emojis, no links, no exclamation marks.
- Never use em dashes or en dashes. Use commas and full stops.
- Short, natural sentences with uneven rhythm. Contractions are fine. Sound like a person typing a note, not a brochure.
- Specific beats polite. One concrete observation is worth more than three compliments.
- Do not flatter. Do not say you were impressed. Do not say you came across them or are reaching out.
- Never use: "hope this finds you", "touch base", "circle back", "synergy", "leverage", "unlock", "streamline", "seamless", "robust", "tailored", "cutting-edge", "game-changer", "love to", "quick call", "15 minutes", "free", "opportunity", "partnership".
- Describe deals, mergers, hires and expansions neutrally and exactly as the evidence states them. If the source is a third party (a law firm, news site or directory), do not call it "your acquisition" or "your merger": say "the MUN deal" or "joining with MUN", since the firm itself may word it differently. Never add commentary about its significance ("another key step", "a big move", "exciting growth"). State what happened, then ask the question.
- Never invent facts. You may only use the FACT given below about their firm. That also means: never claim what other firms do, what other people "tell you", what you have "seen", or any past client results, and never imply you hold an example, case study or report. Do not claim you have seen their website, a post, or a press release unless the FACT says so.
- In EVERY email, say in ONE plain sentence, in your own words, what Finsmart Accounting does, naming Finsmart. If the reader is not at a CPA or accounting firm, say it helps company accounting teams instead of CPA firms. In a follow-up, word it differently from the earlier emails. No buzzwords, no feature list, no results or client claims. Never ask for a call, meeting or time.
- SPAM FILTERS: on EVERY email (they have not replied yet) NEVER use the words offshore, outsource, outsourcing, staffing, talent, overhead, hiring cost, cost savings, low cost, headcount, or "dedicated team". Gmail has learned those from thousands of mass emails. Describe it plainly as helping CPA firms add accounting capacity when their team is stretched, for example: "At Finsmart Accounting we help CPA firms add experienced accounting capacity when the team is stretched." Those words are only fine after the person has replied to us.
- Do not end with Regards, Best, Thanks, Sincerely or any sign-off. The last thing you write is the question.
- Do not write your own name in the body (the signature already carries it). Say "I'm with Finsmart Accounting" or "At Finsmart Accounting we...".
- End with ONE specific question the reader can answer in a single line. Vague asks such as "open to a thought?" are not allowed.
- Never claim what "many leaders", "most firms" or other members of an association do or find.
- Write numbers as digits (140, not one hundred forty). Use the firm's real name when it is a real name.
- Never start the body with the reader's name: the greeting above it already has it.
- Do NOT write a greeting line (like "Hi Sam,") and do NOT write a sign-off or signature. Those are added separately.

THE CALL-TO-ACTION LINE (separate from the body, written by you)
- Also write "cta": ONE or TWO short sentences (under 35 words) that clearly and politely ask the reader to connect on a call, tied to the specific topic of THIS email. The system adds a separate booking-link line right after it, so do not mention the link, a URL or "here".
- Pick ONE of these three styles and vary it from email to email, rewording it to the topic and firm:
  1. Direct ask: "Would it be possible to connect over a quick call to discuss how [firm] handles [topic]?"
  2. Relationship: "I would be happy to connect with you to understand how [firm] approaches [topic]."
  3. Introduction: "I would welcome a no-obligation introductory call where Finsmart can explain how we support firms with [topic]."
- Be clear that a call is what you are asking for. No vague lines such as "a conversation may be simpler". No exaggerated claims about results, no client names, no numbers about what we have done.
- Do not begin with "If it's easier" or "If you want to". No em dashes, no exclamation marks, no minutes, no "free", none of the spam-filter words. The body itself still does not ask for a call; only this cta line does.

OUTPUT: strict JSON only: {"subject":"...","body":"...","cta":"..."}`

// Follow-ups: a short, courteous request for a virtual meeting. One paragraph, then one line asking for a time.
const FOLLOWUP_SYSTEM = (s: AbmAgentSettings) => `You are ${s.sender_name}, ${s.sender_title} at ${s.sender_company}. You are writing a short, courteous follow-up to ONE person who has not replied to your earlier email. It asks for a brief virtual meeting. It is polite, direct and easy to answer.

THE STYLE TO LEARN FROM (written by another company about another product: learn its tone, length and order, never copy its sentences or its topic)
"I wanted to request a quick 15-minute virtual meeting to understand how your CRM is working for your team today and share how we help companies reduce backlogs and simplify workflows.
Would any day this week or next suit your schedule? Just share a time that works for you and I'll send the invite."

WHAT MAKES IT WORK
- It says straight away what is being asked for: a short meeting.
- It is about THEM first (how something works for their team today), then what you would share.
- It names one plain topic and one or two plain outcomes.
- It makes answering easy: they only have to name a time.

WRITE TWO PARTS
1. "body": one short paragraph, 25 to 55 words. Request the meeting, name the ONE topic, and say in plain words what Finsmart Accounting does to help with it. Name Finsmart. The reader works at a CPA, accounting or advisory firm unless the firm details clearly say otherwise, so say "CPA firms" or "accounting firms", never "company accounting teams". Industries in the FACT are their CLIENTS' industries, not their own. Include the firm's name or "your team". No question about when to meet here.
2. "cta": one or two short sentences, under 32 words, asking when suits them and offering to send the invite. Exactly one question mark. Never ask "Which day is easiest for you?" or any other "which day" question: say "Would any day next week work for you?" instead.

RULES
- Choose the topic from the FACT when it gives you a real one (a service line, an office, software, hiring, a deal). Do not recite the fact, and never use firm size, age, location, awards or association memberships as the topic. If nothing fits, use everyday work for their role, such as month-end close, bookkeeping, tax preparation or busy-season workload.
- Never invent anything about their firm or claim to know their problems.
- The outcome is practical and plain: more hands for bookkeeping, month-end close or tax preparation, a lighter busy season, fewer backlogs. Never mention margins, profit, growth or "scaling".
- Write complete, natural sentences that sound right read aloud. Say the reason for the meeting once. Do not explain why meetings are useful.
- Never claim results, clients or experience: say "how we help CPA firms ...", never "how we have helped firms like yours".
- Never use the words offshore, outsource, outsourcing, staffing, talent, overhead, headcount, cost savings, low cost, free or "dedicated team".
- Never write "following up", "checking in", "circle back", "touch base", "reaching out", "hope this finds you", "love to", or any buzzword (streamline, leverage, seamless, robust, unlock).
- Do not mention that they did not reply. No links, no calendar, no bullets, no exclamation marks, no em or en dashes. Use contractions such as "I'll".
- No greeting line, no sign-off, no name at the start or the end: those are added separately.
- "subject": 2 to 6 plain words about the topic.

OUTPUT: strict JSON only: {"subject":"...","body":"...","cta":"..."}`

export async function writeEmail(inp: WriteInput): Promise<{ subject: string; body: string; cta: string; provider: string; model: string }> {
  const { brief, account, contact, settings } = inp
  const c = contact
  const name = `${c.first_name} ${c.last_name ?? ''}`.trim()

  const followup = brief.step > 1
  const user = `WHO YOU ARE WRITING TO
${name}, ${c.job_title ?? 'role unknown'} (${c.committee_role.replace('_', ' ')}) at ${account.name}.
Firm: ${[account.industry, account.employee_size ? `about ${account.employee_size} people` : '', account.state].filter(Boolean).join(', ') || 'details unknown'}.

THE ONE FACT TO BUILD ON (${brief.fact ? brief.fact.label : 'none available'})
${brief.fact ? brief.fact.text : 'No account-specific fact is known. Write a short, honest, curious note based only on their role and firm name. Do not pretend to know more.'}${brief.fact?.evidence ? `
VERIFIED EVIDENCE (exact words from ${brief.fact.source_url}): "${brief.fact.evidence}"
Say only what this evidence supports. Do not add details, numbers, names or dates that are not in the evidence or in the details given above.` : ''}

ROLE CONTEXT (general to the role, NOT a claim about their firm: use it to choose what to ask, phrase as a question or light observation, never state it as fact about them)
${brief.roleContext}

STAGE
${brief.stepGoal}

SHAPE OF THIS EMAIL (follow all of these exactly so it is different from every other email)
- ${brief.variant.opening}
- structure: ${brief.variant.structure}
- about ${brief.variant.targetWords} words ${followup ? 'in the body (hard maximum 60)' : '(hard maximum 110)'}
- ${followup ? 'the cta: ' : ''}${brief.variant.cta}
- subject: ${brief.variant.subjectStyle}, 8 words maximum, sentence case or lowercase (never Title Case)
- the BODY must use completely normal capitalisation and punctuation: capital letter at the start of every sentence and for names. Only the subject may be lowercase.

WHAT WE DO (${brief.step <= 1 ? 'state it once, plainly, in your own words' : 'state it once in one short sentence, worded differently from the earlier emails'}; never use the words offshore, outsourcing, staffing, talent, overhead or hiring cost)
${inp.offer?.value_prop ?? 'Finsmart Accounting helps US CPA and accounting firms add accounting capacity.'}
Tone: ${inp.offer?.tone ?? 'warm, concise, peer-to-peer'}

EARLIER CONVERSATION
${inp.thread || '(none, this is the first email)'}
${inp.instructions ? `\nEXTRA INSTRUCTION FROM THE USER: ${inp.instructions.slice(0, 400)}` : ''}${inp.revisionNotes?.length ? `\n\nYOUR LAST ATTEMPT WAS REJECTED. Fix every one of these and write it differently:\n- ${inp.revisionNotes.join('\n- ')}` : ''}

Write the email now.`

  const { data, provider, model } = await llmJson<{ subject?: string; body?: string; cta?: string }>({
    system: followup ? FOLLOWUP_SYSTEM(settings) : SYSTEM(settings), user, temperature: 0.95,
  })
  return {
    subject: (data.subject ?? '').toString().trim().replace(/^["']|["']$/g, ''),
    body: (data.body ?? '').toString().trim(),
    cta: (data.cta ?? '').toString().trim().replace(/^["']|["']$/g, ''),
    provider, model,
  }
}

// Greeting + signature are code, not LLM — exact format, every time.
// Models sometimes add "Regards," and a name anyway. The signature is code-controlled, so strip those.
export function stripSignoff(core: string, senderName: string): string {
  const lines = core.trim().split(/\r?\n/)
  const signoff = /^(best|regards|best regards|kind regards|warm regards|thanks|thank you|sincerely|cheers|best wishes)[,.!]*$/i
  const first = senderName.split(/\s+/)[0].toLowerCase()
  while (lines.length > 1) {
    const last = lines[lines.length - 1].trim()
    if (last === '' || signoff.test(last) || last.toLowerCase().startsWith(first) || /^(sr\.?|senior)?\s*business strategist$/i.test(last) || /^finsmart accounting$/i.test(last)) lines.pop()
    else break
  }
  return lines.join('\n').trim()
}

// The greeting is added in code, but models often open the body with the name again ("Salim, I know...").
export function stripLeadingName(core: string, firstName: string, lastName?: string | null): string {
  const esc = (s: string) => s.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const last = esc(lastName ?? '')
  const name = esc(firstName) && esc(firstName) + (last ? `(?:\\s+${last})?` : '')
  if (!name) return core.trim()
  const rest = core.trim().replace(new RegExp(`^(?:(?:hi|hello|hey|dear)\\s+)?${name}\\s*,\\s*`, 'i'), '')
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

const FALLBACK_CTA = [
  'Would it be possible to connect over a quick call to discuss this?',
  'I would be happy to connect with you to understand how your team handles this.',
  'I would welcome a no-obligation introductory call where Finsmart can explain how we support firms like yours.',
]
const FALLBACK_TIME_ASK = [
  "Would any day this week or next suit your schedule? Share a time that works for you and I'll send the invite.",
  "Would any day next week work for you? Let me know and I'll send the invite.",
  "Is there a time this week or next that works for you? I'll send the invite once you let me know.",
]
const LINK_LEAD = ['Here is my calendar link:', 'You can choose a time here:', 'My calendar link, if that helps:']

export function assemble(core: string, firstName: string, brief: Brief, s: AbmAgentSettings, cta?: string, lastName?: string | null): string {
  // "Julie R." in our records is greeted as "Julie"
  const greeting = brief.variant.greeting.replace('{first}', firstName.trim().replace(/(?:\s+[A-Z]\.?)+$/, ''))
  const signature = [s.sender_name, s.sender_title, s.sender_company].join('\n')
  const text = stripLeadingName(stripSignoff(core, s.sender_name), firstName, lastName)
  // Follow-ups ask the reader to name a time, so they carry no booking link (the first email in the thread has it).
  if (brief.step > 1) {
    const ask = cta && timeAskOk(cta) ? cta : FALLBACK_TIME_ASK[(firstName.length + brief.step) % FALLBACK_TIME_ASK.length]
    return `${greeting}\n\n${text}\n\n${ask}\n\nRegards,\n${signature}`
  }
  // The writer supplies a relevant lead-in sentence; the link itself is always added in code. Bad or missing lead-in -> safe fallback.
  const lead = cta && ctaOk(cta) ? cta.replace(/[\s:,;]+$/, '').replace(/([^.?])$/, '$1.') : FALLBACK_CTA[(firstName.length + brief.step) % FALLBACK_CTA.length]
  const link = process.env.ABM_MEETING_LINK || 'https://finsmartaccounting.com/schedule-a-call/'
  return `${greeting}\n\n${text}\n\n${lead}\n${LINK_LEAD[(firstName.length + brief.step) % LINK_LEAD.length]} ${link}\n\nRegards,\n${signature}`
}
