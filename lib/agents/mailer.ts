// Outreach mailer — a SEPARATE mailbox from the system mailer in lib/email.ts.
// Plain text always; an optional HTML part carries the branded signature. No tracking pixel, no wrapped links (deliverability killers).
// Configure with ABM_SMTP_HOST / ABM_SMTP_PORT / ABM_SMTP_USER / ABM_SMTP_PASS. No default host on
// purpose: sending from the wrong provider fails SPF/DMARC and lands in spam, so it must be explicit.

import nodemailer from 'nodemailer'

export interface OutboundMail {
  to: string
  subject: string
  text: string
  html?: string
  fromName: string
  inReplyTo?: string | null
  references?: string[]
}

// Optional Amazon SES sending: set ABM_SES_USER + ABM_SES_PASS (SES SMTP credentials) and ABM_FROM_EMAIL (a verified sender address).
// ABM_SES_HOST defaults to the us-east-1 endpoint; use the region where SES is set up. Replies still land in the
// ABM_SMTP_* mailbox, which the reply watcher reads, so keep those variables too.
const sesOn = () => !!(process.env.ABM_SES_USER && process.env.ABM_SES_PASS && process.env.ABM_FROM_EMAIL)

export function mailerConfigured(): boolean {
  if (sesOn()) return true
  return !!(process.env.ABM_SMTP_HOST && process.env.ABM_SMTP_USER && process.env.ABM_SMTP_PASS)
}

export function mailerFromAddress(): string {
  return (sesOn() ? process.env.ABM_FROM_EMAIL : process.env.ABM_SMTP_USER) ?? ''
}

export async function sendPlain(m: OutboundMail): Promise<{ messageId: string }> {
  if (!mailerConfigured()) {
    throw new Error('Outreach mailbox is not configured. Set ABM_SMTP_HOST, ABM_SMTP_USER and ABM_SMTP_PASS.')
  }
  const ses = sesOn()
  const port = Number(ses ? (process.env.ABM_SES_PORT ?? 465) : (process.env.ABM_SMTP_PORT ?? 465))
  const transport = nodemailer.createTransport({
    host: ses ? (process.env.ABM_SES_HOST ?? 'email-smtp.us-east-1.amazonaws.com') : process.env.ABM_SMTP_HOST,
    port,
    secure: port === 465,
    auth: ses ? { user: process.env.ABM_SES_USER, pass: process.env.ABM_SES_PASS } : { user: process.env.ABM_SMTP_USER, pass: process.env.ABM_SMTP_PASS },
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 15_000,
    socketTimeout: 20_000,
  })
  const from = mailerFromAddress()
  const info = await transport.sendMail({
    from: { name: m.fromName, address: from },
    to: m.to,
    subject: m.subject,
    text: m.text,
    html: m.html,
    inReplyTo: m.inReplyTo ?? undefined,
    references: m.references?.length ? m.references : undefined,
  })
  return { messageId: String(info.messageId ?? '') }
}
