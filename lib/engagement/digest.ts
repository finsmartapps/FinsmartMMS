import { fmtDay, isWorking, reminderOwner, type Contact, type Team } from './core'

export interface DigestDraft { id: string; title: string; status: string; created_by: string | null }
export interface DigestMail { to: string; subject: string; html: string }
export interface DigestPerson { id: string; name: string; email: string }

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const s = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** One morning email per person, and only when there is something for them to do. */
export function buildDigest(contacts: Contact[], drafts: DigestDraft[], team: Team, people: DigestPerson[], today: string, appUrl: string): DigestMail[] {
  const mails: DigestMail[] = []
  for (const p of people) {
    const due = contacts.filter(c => isWorking(c) && c.next_action_date && c.next_action_date <= today && reminderOwner(c, team) === p.id).sort((a, b) => a.next_action_date!.localeCompare(b.next_action_date!))
    const overdue = due.filter(c => c.next_action_date! < today).length
    const own = (d: DigestDraft) => (d.created_by ?? team.engager_id) === p.id
    const approve = p.id === team.approver_id ? drafts.filter(d => d.status === 'in_review') : []
    const changes = drafts.filter(d => d.status === 'changes' && own(d)), post = drafts.filter(d => d.status === 'approved' && own(d))
    if (!due.length && !approve.length && !changes.length && !post.length) continue
    const box = (n: number, text: string, tab: string) => n ? `<p style="font-size:14px;margin:0 0 8px;"><a href="${appUrl}/engagement/drafts?tab=${tab}" style="color:#6d28d9;font-weight:600;">${esc(text)}</a></p>` : ''
    const rows = due.slice(0, 40).map(c => `<tr><td style="padding:7px 8px;border-bottom:1px solid #eee;font-size:13px;"><a href="${appUrl}/engagement/contacts/${c.id}" style="color:#1d1d1f;font-weight:600;">${esc(c.name)}</a><br><span style="color:#666;">${esc(c.firm?.name ?? '')}</span></td><td style="padding:7px 8px;border-bottom:1px solid #eee;font-size:13px;">${esc(c.next_action ?? '')}</td><td style="padding:7px 8px;border-bottom:1px solid #eee;font-size:13px;white-space:nowrap;color:${c.next_action_date! < today ? '#be123c' : '#444'};">${c.next_action_date! < today ? 'Overdue, ' : ''}${fmtDay(c.next_action_date)}</td></tr>`).join('')
    const parts = [approve.length && `${s(approve.length, 'draft')} to approve`, due.length && `${s(due.length, 'step')} due`, changes.length && `${s(changes.length, 'draft')} to change`, post.length && `${post.length} ready to post`].filter(Boolean)
    mails.push({
      to: p.email, subject: `ABM Engagement: ${parts.join(', ')}`,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:640px;margin:0 auto;color:#1d1d1f;">
<p style="font-size:14px;">Good morning ${esc(p.name.split(' ')[0])},</p>
${box(approve.length, `${s(approve.length, 'draft')} waiting for your approval`, 'in_review')}${box(changes.length, `${s(changes.length, 'draft')} to change`, 'changes')}${box(post.length, `${s(post.length, 'approved draft')} ready to post`, 'approved')}
${due.length ? `<p style="font-size:14px;margin:14px 0 6px;"><b>${s(due.length, 'step')} due</b>${overdue ? `, ${overdue} overdue` : ''}</p><table style="width:100%;border-collapse:collapse;">${rows}</table>${due.length > 40 ? `<p style="font-size:13px;">And ${due.length - 40} more in the app.</p>` : ''}` : ''}
<p style="margin-top:18px;"><a href="${appUrl}/engagement" style="background:#6d28d9;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600;">Open today's list</a></p></div>`,
    })
  }
  return mails
}
