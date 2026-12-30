import { redirect } from 'next/navigation'
import Link from 'next/link'
import { History } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

type Kind = 'login' | 'logout' | 'visit' | 'create' | 'update' | 'complete' | 'delete'
interface Entry {
  id: number; at: string; user_id: string; user_name: string; kind: Kind; module: string
  item_type: string | null; item_id: string | null; label: string | null; context: string | null
  changes: Record<string, [string | null, string | null]> | null; path: string | null
}
interface Total { user_id: string; last_at: string; logins: number; visits: number; created: number; updated: number; completed: number; deleted: number }
type Params = { range?: string; user?: string; module?: string; show?: string; before?: string }

const PAGE = 300
const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days']] as const
const MODULES = ['Projects', 'Sales', 'Marketing', 'Account Pursuit', 'ABM Engagement', 'Warehouse', 'Advocacy', 'MS Social', 'Admin']
const SHOW: Record<string, { label: string; kinds: Kind[] | null }> = {
  work: { label: 'Work done', kinds: ['create', 'update', 'complete', 'delete'] },
  visits: { label: 'Pages opened', kinds: ['visit'] },
  signins: { label: 'Sign-ins', kinds: ['login', 'logout'] },
  all: { label: 'Everything', kinds: null },
}
const VERB: Record<Kind, { text: string; cls: string }> = {
  create: { text: 'Added', cls: 'bg-emerald-50 text-emerald-700' },
  update: { text: 'Changed', cls: 'bg-blue-50 text-blue-700' },
  complete: { text: 'Completed', cls: 'bg-emerald-100 text-emerald-800' },
  delete: { text: 'Deleted', cls: 'bg-red-50 text-red-700' },
  visit: { text: 'Opened', cls: 'bg-slate-100 text-slate-600' },
  login: { text: 'Signed in', cls: 'bg-violet-50 text-violet-700' },
  logout: { text: 'Signed out', cls: 'bg-slate-100 text-slate-600' },
}
const FIELD: Record<string, string> = {
  assignee_id: 'assignee', owner_id: 'owner', project_id: 'project', section_id: 'section', collaborator_ids: 'collaborators',
  is_archived: 'archived', is_active: 'account active', post_date: 'post date', image_url: 'image link', post_url: 'post link',
}

const IST = 'Asia/Kolkata'
const DAY = 86_400_000
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: true })
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' })
const stamp = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })

function rangeOf(key: string): [Date, Date] {
  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: IST })
  const start = new Date(`${todayIst}T00:00:00+05:30`).getTime()
  if (key === 'yesterday') return [new Date(start - DAY), new Date(start)]
  const back = key === '7d' ? 6 : key === '30d' ? 29 : 0
  return [new Date(start - back * DAY), new Date(start + DAY)]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-/i
const words = (s: string) => s.replace(/^has_/, 'access to ').replace(/_/g, ' ')

export default async function UserActivityPage({ searchParams }: { searchParams: Promise<Params> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role, is_active').eq('id', user.id).single()
  if (!me?.is_active || !['manager', 'admin'].includes(me.role ?? '')) redirect('/pms')

  const sp = await searchParams
  const range = RANGES.some(([k]) => k === sp.range) ? sp.range! : 'today'
  const show = sp.show && SHOW[sp.show] ? sp.show : 'work'
  const mod = sp.module && MODULES.includes(sp.module) ? sp.module : ''
  const who = sp.user && UUID.test(sp.user) ? sp.user : ''
  const before = /^\d+$/.test(sp.before ?? '') ? Number(sp.before) : null
  const [from, to] = rangeOf(range)

  let q = supabase.from('activity_log').select('*').gte('at', from.toISOString()).lt('at', to.toISOString()).order('id', { ascending: false }).limit(PAGE)
  if (who) q = q.eq('user_id', who)
  if (mod) q = q.eq('module', mod)
  if (SHOW[show].kinds) q = q.in('kind', SHOW[show].kinds!)
  if (before) q = q.lt('id', before)

  const [feed, totals, people, projects, sections] = await Promise.all([
    q,
    supabase.rpc('activity_summary', { p_from: from.toISOString(), p_to: to.toISOString() }),
    supabase.from('profiles').select('id, name, is_active').order('name'),
    supabase.from('pms_projects').select('id, name'),
    supabase.from('pms_sections').select('id, name'),
  ])
  const rows = (feed.data ?? []) as Entry[]
  const byUser = new Map(((totals.data ?? []) as Total[]).map(t => [t.user_id, t]))
  const names = new Map<string, string>()
  for (const x of [...(people.data ?? []), ...(projects.data ?? []), ...(sections.data ?? [])] as { id: string; name: string }[]) names.set(x.id, x.name)

  const link = (patch: Partial<Params>) => {
    const next: Params = { range, user: who, module: mod, show, ...patch }
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v)
    return `/pms/activity?${p}`
  }

  const value = (v: string | null) => {
    if (v === null || v === '' || v === '[]') return 'empty'
    if (v === 'true') return 'yes'
    if (v === 'false') return 'no'
    if (UUID.test(v)) return names.get(v) ?? 'unknown'
    if (v.startsWith('["')) return v.replace(/[[\]"]/g, '').split(',').map(x => names.get(x.trim()) ?? x.trim()).join(', ')
    return v.length > 60 ? v.slice(0, 60) + '…' : v
  }
  const pageName = (path: string | null) => {
    const m = path?.match(/^\/pms\/projects\/([0-9a-f-]+)/)
    if (m) return `Project: ${names.get(m[1]) ?? 'deleted project'}`
    const parts = (path ?? '').split('/').filter(x => x && !UUID.test(x))
    const s = parts.slice(1).join(' ').replace(/-/g, ' ') || 'home'
    return s.charAt(0).toUpperCase() + s.slice(1)
  }

  // the same person doing the same thing to the same kind of item within 10 minutes is one line (an import of 200 leads, ten approvals)
  const lines: { first: Entry; items: Entry[] }[] = []
  for (const r of rows) {
    const prev = lines[lines.length - 1]
    const tail = prev?.items[prev.items.length - 1]
    if (tail && r.kind !== 'login' && r.kind !== 'logout' && tail.user_id === r.user_id && tail.kind === r.kind && tail.module === r.module && tail.item_type === r.item_type
      && day(tail.at) === day(r.at) && new Date(tail.at).getTime() - new Date(r.at).getTime() < 600_000) prev.items.push(r)
    else lines.push({ first: r, items: [r] })
  }

  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-[12px] font-semibold transition ${on ? 'border-[#DC2626] bg-red-50 text-[#DC2626]' : 'border-[#E5E5EA] bg-white text-[#6E6E73] hover:text-[#1D1D1F]'}`
  const team = ((people.data ?? []) as { id: string; name: string; is_active: boolean }[]).filter(p => p.is_active || byUser.has(p.id))
    .sort((a, b) => (byUser.get(b.id)?.last_at ?? '').localeCompare(byUser.get(a.id)?.last_at ?? '') || a.name.localeCompare(b.name))

  const detail = (r: Entry) => (
    <>
      <span className="text-[#1D1D1F]">
        {r.kind === 'visit' ? pageName(r.path) : r.kind === 'login' || r.kind === 'logout' ? '' : <>{r.item_type} <b className="font-semibold">{r.label || 'untitled'}</b></>}
      </span>
      {r.context && <span className="text-[#6E6E73]"> · {r.context}</span>}
      {r.kind === 'update' && r.changes && (
        <div className="mt-1 space-y-0.5 text-[12px] text-[#6E6E73]">
          {Object.entries(r.changes).slice(0, 6).map(([k, [a, b]]) => (
            <div key={k} className="break-words">{FIELD[k] ?? words(k)}: {value(a)} <span aria-label="changed to">›</span> <span className="text-[#1D1D1F]">{value(b)}</span></div>
          ))}
          {Object.keys(r.changes).length > 6 && <div>and {Object.keys(r.changes).length - 6} more fields</div>}
        </div>
      )}
    </>
  )

  let lastDay = ''
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
      <h1 className="flex items-center gap-2 text-[22px] font-bold text-[#1D1D1F]"><History size={20} /> User Activity</h1>
      <p className="mt-1 text-[13px] text-[#6E6E73]">What each person did in FinsmartHQ. Times are IST. Only managers and admins see this page.</p>

      {feed.error ? (
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          Activity could not be loaded. If this page is new, run <code>supabase/activity_log_migration.sql</code> once in the Supabase SQL editor; recording starts from that moment.
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap gap-2">
            {RANGES.map(([k, l]) => <Link key={k} href={link({ range: k })} className={chip(range === k)}>{l}</Link>)}
          </div>

          <div className="mt-4 overflow-x-auto rounded-2xl border border-[#E5E5EA] bg-white">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="bg-[#F5F5F7] text-[11px] font-bold uppercase tracking-wide text-[#6E6E73]">
                  <th className="px-4 py-2.5">Person</th><th className="px-4 py-2.5">Last active</th>
                  {['Added', 'Changed', 'Completed', 'Deleted', 'Pages opened', 'Sign-ins'].map(h => <th key={h} className="px-3 py-2.5 text-right">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {team.map(p => {
                  const t = byUser.get(p.id)
                  return (
                    <tr key={p.id} className={`border-t border-[#F0F0F3] ${who === p.id ? 'bg-red-50' : 'hover:bg-[#FAFAFA]'}`}>
                      <td className="px-4 py-2"><Link href={link({ user: who === p.id ? '' : p.id })} className="font-semibold text-[#1D1D1F] hover:text-[#DC2626]">{p.name}</Link></td>
                      <td className="whitespace-nowrap px-4 py-2 text-[#6E6E73]">{t ? stamp(t.last_at) : 'No activity'}</td>
                      {[t?.created, t?.updated, t?.completed, t?.deleted, t?.visits, t?.logins].map((n, i) => (
                        <td key={i} className={`px-3 py-2 text-right tabular-nums ${n ? 'text-[#1D1D1F]' : 'text-[#C7C7CC]'}`}>{n ?? 0}</td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {Object.entries(SHOW).map(([k, v]) => <Link key={k} href={link({ show: k })} className={chip(show === k)}>{v.label}</Link>)}
            <span className="mx-1 h-5 w-px bg-[#E5E5EA]" />
            <Link href={link({ module: '' })} className={chip(!mod)}>All modules</Link>
            {MODULES.map(m => <Link key={m} href={link({ module: m })} className={chip(mod === m)}>{m}</Link>)}
          </div>
          {who && <p className="mt-3 text-[13px] text-[#6E6E73]">Showing only <b className="text-[#1D1D1F]">{names.get(who) ?? 'this person'}</b>. <Link href={link({ user: '' })} className="font-semibold text-[#DC2626]">Show everyone</Link></p>}

          <div className="mt-3 rounded-2xl border border-[#E5E5EA] bg-white">
            {lines.length === 0 && <p className="px-4 py-10 text-center text-[13px] text-[#6E6E73]">Nothing recorded for this selection.</p>}
            {lines.map(({ first, items }) => {
              const d = day(first.at)
              const head = d !== lastDay
              lastDay = d
              const v = VERB[first.kind]
              return (
                <div key={first.id}>
                  {head && <div className="border-b border-[#F0F0F3] bg-[#F5F5F7] px-4 py-2 text-[12px] font-bold text-[#6E6E73] first:rounded-t-2xl">{d}</div>}
                  <div className="flex gap-3 border-b border-[#F0F0F3] px-4 py-2.5 text-[13px]">
                    <span className="w-[70px] shrink-0 pt-0.5 text-[12px] text-[#6E6E73]">{time(first.at)}</span>
                    <span className="w-[130px] shrink-0 truncate font-semibold text-[#1D1D1F]">{names.get(first.user_id) ?? first.user_name}</span>
                    <span className={`h-fit w-[84px] shrink-0 rounded-full py-0.5 text-center text-[11px] font-semibold ${v.cls}`}>{v.text}</span>
                    <div className="min-w-0 flex-1">
                      {items.length === 1 ? detail(first) : (
                        <details>
                          <summary className="cursor-pointer text-[#1D1D1F]"><b className="font-semibold">{items.length}</b> {first.kind === 'visit' ? 'pages' : `${first.item_type} entries`}</summary>
                          <div className="mt-1.5 space-y-1.5 border-l-2 border-[#E5E5EA] pl-3">
                            {items.map(r => <div key={r.id}><span className="mr-2 text-[11px] text-[#6E6E73]">{time(r.at)}</span>{detail(r)}</div>)}
                          </div>
                        </details>
                      )}
                    </div>
                    <span className="hidden shrink-0 text-[12px] text-[#6E6E73] md:block">{first.module}</span>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="mt-3 flex gap-3 text-[13px] font-semibold text-[#DC2626]">
            {before && <Link href={link({})}>Back to latest</Link>}
            {rows.length === PAGE && <Link href={link({ before: String(rows[rows.length - 1].id) })}>Show older</Link>}
          </div>
        </>
      )}
    </div>
  )
}
