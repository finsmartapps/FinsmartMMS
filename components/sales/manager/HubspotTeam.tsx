import { PhoneCall, Mail, CalendarCheck, AlertTriangle } from 'lucide-react'
import { REPS, fetchActivity, startOfDayET, addDays } from '@/lib/activity-report'
import { hubspot, type Page } from '@/lib/meetings-report'

// Team activity for one US Eastern day, straight from HubSpot (replaces the manual "submit your daily log" cards).
// Same day rule as the sales tracker: one Eastern day holds both reps' full shifts.

const CONNECTED = 'f240bbac-87c9-4f6e-bf70-924b57d47db7' // HubSpot's built-in "Connected" call outcome
const NOT_SALES = ['team huddle', 'chapter meeting', 'daily sales huddle', 'reevo', 'connect with maanoj', 'smart outsourcing talk']
const BULK_FROM = 4

type Stat = {
  name: string
  callsOut: number; connected: number; callsIn: number
  emailsSent: number; bulk: number; emailsIn: number
  meetingsHeld: number; meetingsNotLogged: number; meetingsScheduled: number
}

async function meetingsFor(token: string, ownerId: string, day: string) {
  const from = String(startOfDayET(day).getTime()), to = String(startOfDayET(addDays(day, 1)).getTime())
  const range = [{ propertyName: 'hs_timestamp', operator: 'GTE', value: from }, { propertyName: 'hs_timestamp', operator: 'LT', value: to }]
  const page = await hubspot<Page>(token, '/crm/v3/objects/meetings/search', {
    // meetings the rep owns OR attends (forwarded website bookings list the rep as an attendee)
    filterGroups: [
      { filters: [...range, { propertyName: 'hubspot_owner_id', operator: 'EQ', value: ownerId }] },
      { filters: [...range, { propertyName: 'hs_attendee_owner_ids', operator: 'CONTAINS_TOKEN', value: ownerId }] },
    ],
    properties: ['hs_meeting_title', 'hs_meeting_outcome', 'hs_meeting_start_time'],
    limit: 100,
  })
  return page.results.map(r => r.properties).filter(p => !NOT_SALES.some(t => (p.hs_meeting_title ?? '').toLowerCase().includes(t)))
}

async function statFor(token: string, repKey: string, day: string, now: Date): Promise<Stat> {
  const rep = REPS.find(r => r.key === repKey)!
  const [{ calls, emails }, meetings] = await Promise.all([fetchActivity(token, rep.ownerId, day), meetingsFor(token, rep.ownerId, day)])
  const outCalls = calls.filter(c => (c.hs_call_direction ?? '').toUpperCase() === 'OUTBOUND')
  const sentEmails = emails.filter(e => (e.hs_email_direction ?? '').toUpperCase() === 'EMAIL')
  const bySubject = new Map<string, number>()
  for (const e of sentEmails) bySubject.set((e.hs_email_subject ?? '').trim().toLowerCase(), (bySubject.get((e.hs_email_subject ?? '').trim().toLowerCase()) ?? 0) + 1)
  const bulk = sentEmails.filter(e => (bySubject.get((e.hs_email_subject ?? '').trim().toLowerCase()) ?? 0) >= BULK_FROM).length
  const started = (m: Record<string, string | null>) => new Date(m.hs_meeting_start_time ?? '').getTime()
  return {
    name: rep.firstName,
    callsOut: outCalls.length,
    connected: outCalls.filter(c => c.hs_call_disposition === CONNECTED).length,
    callsIn: calls.filter(c => (c.hs_call_direction ?? '').toUpperCase() === 'INBOUND').length,
    emailsSent: sentEmails.length - bulk, bulk,
    emailsIn: emails.filter(e => (e.hs_email_direction ?? '').toUpperCase() === 'INCOMING_EMAIL').length,
    meetingsHeld: meetings.filter(m => m.hs_meeting_outcome === 'COMPLETED' && started(m) < now.getTime()).length,
    meetingsNotLogged: meetings.filter(m => started(m) < now.getTime() && !['COMPLETED', 'NO_SHOW', 'CANCELED', 'RESCHEDULED'].includes(m.hs_meeting_outcome ?? '')).length,
    meetingsScheduled: meetings.filter(m => started(m) >= now.getTime()).length,
  }
}

export async function HubspotTeam({ day }: { day: string }) {
  const token = process.env.HUBSPOT_TOKEN
  if (!token) return <div className="bg-white rounded-2xl border border-[#E5E5EA] p-6 text-sm text-[#6E6E73]">HubSpot is not connected (HUBSPOT_TOKEN is not set).</div>
  let stats: Stat[] = []
  let error = ''
  try {
    const now = new Date()
    stats = await Promise.all(REPS.map(r => statFor(token, r.key, day, now)))
  } catch (e) { error = e instanceof Error ? e.message : String(e) }
  if (error) return <div className="bg-white rounded-2xl border border-amber-200 p-6 text-sm text-amber-800 flex gap-2"><AlertTriangle size={16} className="mt-0.5" /> Could not read HubSpot right now: {error.slice(0, 160)}</div>

  const Row = ({ icon: Icon, label, value, sub }: { icon: typeof PhoneCall; label: string; value: number; sub?: string }) => (
    <div className="flex items-center gap-3 py-2.5 border-t border-[#F0F0F3] first:border-t-0">
      <div className="w-8 h-8 rounded-lg bg-[#F5F5F7] flex items-center justify-center"><Icon size={15} className="text-[#6E6E73]" /></div>
      <div className="flex-1"><p className="text-[13px] font-medium text-[#1D1D1F]">{label}</p>{sub && <p className="text-[11px] text-[#AEAEB2]">{sub}</p>}</div>
      <p className="text-[20px] font-bold text-[#1D1D1F] tabular-nums">{value}</p>
    </div>
  )

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {stats.map(s => (
        <div key={s.name} className="bg-white border border-[#E5E5EA] rounded-2xl p-5" style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-full gradient-brand flex items-center justify-center text-white font-bold">{s.name[0]}</div>
            <p className="text-[16px] font-semibold text-[#1D1D1F]">{s.name}</p>
            <span className="ml-auto text-[11px] text-[#AEAEB2]">from HubSpot</span>
          </div>
          <Row icon={PhoneCall} label="Calls made" value={s.callsOut} sub={`${s.connected} connected${s.callsIn ? ` · ${s.callsIn} inbound` : ''}`} />
          <Row icon={Mail} label="Emails sent" value={s.emailsSent} sub={`${s.bulk ? `${s.bulk} bulk not counted · ` : ''}${s.emailsIn} received`} />
          <Row icon={CalendarCheck} label="Meetings held" value={s.meetingsHeld} sub={`${s.meetingsScheduled} still to come${s.meetingsNotLogged ? ` · ${s.meetingsNotLogged} outcome not logged` : ''}`} />
        </div>
      ))}
    </div>
  )
}
