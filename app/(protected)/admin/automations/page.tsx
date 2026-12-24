import { redirect } from 'next/navigation'
import { Activity, CheckCircle2, AlertTriangle, XCircle, PauseCircle, HelpCircle, Clock } from 'lucide-react'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { AUTOMATIONS, statusOf, type Level, type Run } from '@/lib/automations'

export const dynamic = 'force-dynamic'

const REPO = 'finsmartapps/FinsmartMMS'

const LEVEL: Record<Level, { dot: string; chip: string; icon: typeof Activity }> = {
  ok:      { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  late:    { dot: 'bg-amber-500',   chip: 'bg-amber-50 text-amber-700 border-amber-200',       icon: AlertTriangle },
  failing: { dot: 'bg-red-500',     chip: 'bg-red-50 text-red-700 border-red-200',             icon: XCircle },
  paused:  { dot: 'bg-slate-400',   chip: 'bg-slate-100 text-slate-600 border-slate-200',      icon: PauseCircle },
  unknown: { dot: 'bg-slate-300',   chip: 'bg-slate-50 text-slate-500 border-slate-200',       icon: HelpCircle },
}

const ist = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })

function ago(iso: string, now: Date) {
  const m = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000))
  if (m < 2) return 'just now'
  if (m < 90) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 36) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}

async function githubLast(workflow: string): Promise<Run | null> {
  try {
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' }
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
    const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/runs?per_page=10&status=completed`, { headers, next: { revalidate: 60 } })
    if (!res.ok) return null
    const json = await res.json() as { workflow_runs: { conclusion: string; updated_at: string; html_url: string }[] }
    const runs = json.workflow_runs ?? []
    if (!runs.length) return null
    const latest = runs[0]
    const lastGood = runs.find(r => r.conclusion === 'success')
    // GitHub runs can fail on one slow call yet still do their work, so judge by the latest run but note the last success
    return {
      at: latest.updated_at,
      ok: latest.conclusion === 'success',
      message: latest.conclusion === 'success' ? 'Completed' : `Latest run ${latest.conclusion}${lastGood ? `; last success ${new Date(lastGood.updated_at).toISOString().slice(0, 10)}` : ''}`,
    }
  } catch { return null }
}

export default async function AutomationsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role, is_active').eq('id', user.id).single()
  if (!me?.is_active || !['manager', 'admin'].includes(me.role ?? '')) redirect('/')

  const now = new Date()
  const db = await createAdminClient()

  // run log (may not exist until the SQL has been run)
  let logReady = true
  const lastByJob = new Map<string, Run>()
  let recent: { job: string; status: string; message: string | null; ran_at: string }[] = []
  {
    const { data, error } = await db.from('automation_runs').select('job, status, message, ran_at').order('ran_at', { ascending: false }).limit(300)
    if (error) logReady = false
    else {
      recent = data ?? []
      for (const r of recent) if (!lastByJob.has(r.job)) lastByJob.set(r.job, { at: r.ran_at, ok: r.status === 'failed' ? false : true, message: r.message ?? undefined })
    }
  }

  const gh = await Promise.all(AUTOMATIONS.map(a => (a.source === 'github' && a.workflow ? githubLast(a.workflow) : Promise.resolve(null))))

  const rows = AUTOMATIONS.map((a, i) => {
    const last = a.source === 'github' ? gh[i] : (lastByJob.get(a.key) ?? null)
    return { a, last, st: statusOf(a, last, now) }
  })
  const count = (l: Level) => rows.filter(r => r.st.level === l).length

  // outreach health straight from the database
  const since = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString()
  const [lastSent, pending, approved, sent24, fupMade, settings] = await Promise.all([
    db.from('abm_drafts').select('sent_at').eq('status', 'sent').order('sent_at', { ascending: false }).limit(1),
    db.from('abm_drafts').select('id', { count: 'exact', head: true }).eq('status', 'pending_approval'),
    db.from('abm_drafts').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
    db.from('abm_drafts').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', since(24)),
    db.from('abm_drafts').select('created_at').gt('sequence_step', 1).order('created_at', { ascending: false }).limit(1),
    db.from('abm_agent_settings').select('kill_switch, daily_cap').eq('id', 1).single(),
  ])

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <div className="flex items-center gap-3 mb-1">
        <div className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center"><Activity size={18} className="text-white" /></div>
        <div>
          <h1 className="text-[20px] font-bold text-[#1D1D1F] leading-tight">Automations</h1>
          <p className="text-[12px] text-[#6E6E73]">What runs by itself, when it last ran, and whether it worked. Visible to managers only.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 my-6">
        {([['ok', 'Running'], ['late', 'Running late'], ['failing', 'Failing'], ['paused', 'Paused'], ['unknown', 'No run recorded']] as [Level, string][]).map(([l, label]) => (
          <div key={l} className="bg-white border border-[#E5E5EA] rounded-xl px-4 py-3 flex items-center gap-3">
            <span className={`w-2.5 h-2.5 rounded-full ${LEVEL[l].dot}`} />
            <div><div className="text-[22px] font-bold leading-none text-[#1D1D1F]">{count(l)}</div><div className="text-[11px] text-[#6E6E73] mt-1">{label}</div></div>
          </div>
        ))}
      </div>

      {!logReady && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900">
          The run log table is not set up yet, so jobs that log their own runs show &ldquo;No run recorded yet&rdquo;. Run <code>supabase/automation_runs_migration.sql</code> once in the Supabase SQL editor.
        </div>
      )}

      <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-[#F5F5F7] text-[11px] font-bold uppercase tracking-wide text-[#6E6E73]">
              <th className="px-4 py-3">Automation</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Last run (IST)</th><th className="px-4 py-3">Schedule</th><th className="px-4 py-3">Runs on</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ a, last, st }) => {
              const L = LEVEL[st.level]
              const Icon = L.icon
              return (
                <tr key={a.key} className="border-t border-[#F0F0F3] align-top">
                  <td className="px-4 py-3 max-w-[340px]">
                    <div className="text-[13.5px] font-semibold text-[#1D1D1F]">{a.name}</div>
                    <div className="text-[11px] text-[#6E6E73]">{a.area} · since {a.since}</div>
                    <div className="text-[12px] text-[#4A4A4F] mt-1">{a.what}</div>
                    <div className="text-[11px] text-[#8E8E93] mt-1"><b>Change it:</b> {a.howTo}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold ${L.chip}`}><Icon size={13} />{st.label}</span>
                    {st.detail && <div className="text-[11px] text-[#6E6E73] mt-1.5 max-w-[240px] break-words">{st.detail}</div>}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-[#1D1D1F] whitespace-nowrap">
                    {last ? <><div>{ist(last.at)}</div><div className="text-[11px] text-[#6E6E73]">{ago(last.at, now)}</div></> : <span className="text-[#AEAEB2]">—</span>}
                  </td>
                  <td className="px-4 py-3 text-[12px] text-[#4A4A4F]">{a.schedule}</td>
                  <td className="px-4 py-3 text-[12px] text-[#4A4A4F] whitespace-nowrap">{a.runsOn}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <h2 className="text-[15px] font-bold text-[#1D1D1F] mt-8 mb-3">Outreach health</h2>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          ['Emails sent, last 24 h', String(sent24.count ?? 0)],
          ['Last email sent (IST)', lastSent.data?.[0]?.sent_at ? ist(lastSent.data[0].sent_at) : '—'],
          ['Approved, waiting to send', String(approved.count ?? 0)],
          ['Drafts waiting for approval', String(pending.count ?? 0)],
          ['Last follow-up draft written', fupMade.data?.[0]?.created_at ? ist(fupMade.data[0].created_at) : '—'],
        ].map(([label, value]) => (
          <div key={label} className="bg-white border border-[#E5E5EA] rounded-xl px-4 py-3">
            <div className="text-[18px] font-bold text-[#1D1D1F] leading-tight">{value}</div>
            <div className="text-[11px] text-[#6E6E73] mt-1">{label}</div>
          </div>
        ))}
      </div>
      <p className="text-[12px] text-[#6E6E73] mt-2">
        Sending is {settings.data?.kill_switch ? <b className="text-red-600">STOPPED (kill switch is on)</b> : <b className="text-emerald-700">enabled</b>} · normal daily limit {settings.data?.daily_cap ?? '—'} (the slow-start limit may be lower).
      </p>

      <h2 className="text-[15px] font-bold text-[#1D1D1F] mt-8 mb-3">Recent logged runs</h2>
      <div className="bg-white border border-[#E5E5EA] rounded-2xl overflow-hidden">
        {recent.length === 0 ? (
          <p className="px-4 py-6 text-[12.5px] text-[#6E6E73] flex items-center gap-2"><Clock size={14} /> Nothing logged yet. Runs appear here after the next scheduled run of each report.</p>
        ) : recent.slice(0, 20).map((r, i) => {
          const name = AUTOMATIONS.find(a => a.key === r.job)?.name ?? r.job
          return (
            <div key={i} className="px-4 py-2.5 border-t first:border-t-0 border-[#F0F0F3] flex items-start gap-3 text-[12px]">
              <span className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 ${r.status === 'failed' ? 'bg-red-500' : r.status === 'skipped' ? 'bg-slate-400' : 'bg-emerald-500'}`} />
              <div className="w-44 flex-shrink-0 text-[#6E6E73]">{ist(r.ran_at)}</div>
              <div className="w-56 flex-shrink-0 font-semibold text-[#1D1D1F]">{name}</div>
              <div className="text-[#4A4A4F] break-words min-w-0">{r.message}</div>
            </div>
          )
        })}
      </div>

      <h2 className="text-[15px] font-bold text-[#1D1D1F] mt-8 mb-3">Track record: what has been automated</h2>
      <ol className="bg-white border border-[#E5E5EA] rounded-2xl divide-y divide-[#F0F0F3]">
        {[...AUTOMATIONS].sort((a, b) => b.since.localeCompare(a.since)).map(a => (
          <li key={a.key} className="px-4 py-3 flex gap-4 text-[12.5px]">
            <span className="w-24 flex-shrink-0 font-semibold text-[#1D1D1F]">{a.since}</span>
            <span><b>{a.name}</b> <span className="text-[#6E6E73]">({a.area})</span> — {a.what}</span>
          </li>
        ))}
      </ol>
      <p className="text-[11px] text-[#AEAEB2] mt-4">Not logged here yet: the daily sales-tracker sheet refresh. Status comes from GitHub Actions for workflows and from the run log for report emails.</p>
    </div>
  )
}
