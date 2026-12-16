'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDays, format, parseISO, differenceInCalendarDays } from 'date-fns'
import { CalendarPlus, ExternalLink, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fetchSocialPosts } from '@/lib/pms/data'
import { SOCIAL_STATUS, SOCIAL_TYPES } from '@/lib/pms/types'
import type { Project, SocialPost, SocialStatus, SocialType } from '@/lib/pms/types'
import { toIso } from '@/lib/pms/ui'
import { usePms } from '../PmsContext'

type Filter = 'todo' | 'missed' | 'posted' | 'all'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todo', label: 'To post' }, { id: 'missed', label: 'Missed' }, { id: 'posted', label: 'Posted' }, { id: 'all', label: 'All' },
]
const cell = 'w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm text-slate-800 outline-none hover:border-slate-200 focus:border-red-300 focus:bg-white focus:ring-2 focus:ring-red-100'

export function SocialView({ project }: { project: Project }) {
  const { me, team } = usePms()
  const db = useMemo(() => createClient(), [])
  const [posts, setPosts] = useState<SocialPost[]>([])
  const [loaded, setLoaded] = useState(false)
  const [filter, setFilter] = useState<Filter>('todo')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const { error } = await db.from('pms_social_posts').select('id').limit(1)
    if (error) { setErr('The Social Media tables are not set up yet. Run supabase/pms_social_migration.sql in the Supabase SQL editor.'); setLoaded(true); return }
    setErr('')
    setPosts(await fetchSocialPosts(db, project.id))
    setLoaded(true)
  }, [db, project.id])
  useEffect(() => { load() }, [load])

  const today = toIso(new Date())
  const isMissed = (p: SocialPost) => p.status !== 'posted' && p.post_date < today
  const byDate = useMemo(() => {
    const m = new Map<string, SocialPost[]>()
    for (const p of posts) m.set(p.post_date, [...(m.get(p.post_date) ?? []), p])
    return m
  }, [posts])

  // tracker numbers
  const todayPosts = byDate.get(today) ?? []
  const todayState = todayPosts.some(p => p.status === 'posted') ? 'posted'
    : todayPosts.length === 0 ? 'none'
    : todayPosts.some(p => p.status === 'approved' || p.status === 'scheduled') ? 'ready' : 'notready'
  const missedCount = posts.filter(isMissed).length
  let streak = 0
  for (let d = addDays(new Date(), todayPosts.some(p => p.status === 'posted') ? 0 : -1); ; d = addDays(d, -1)) {
    if ((byDate.get(toIso(d)) ?? []).some(p => p.status === 'posted')) streak++; else break
    if (streak > 3650) break
  }
  const next7 = Array.from({ length: 7 }, (_, i) => toIso(addDays(new Date(), i)))
  const planned7 = next7.filter(d => (byDate.get(d) ?? []).length > 0).length
  const ready7 = next7.filter(d => (byDate.get(d) ?? []).some(p => ['approved', 'scheduled', 'posted'].includes(p.status))).length

  const shown = posts.filter(p => filter === 'all' ? true : filter === 'posted' ? p.status === 'posted' : filter === 'missed' ? isMissed(p) : p.status !== 'posted')

  const patch = async (id: string, change: Partial<SocialPost>) => {
    const next = { ...change } as Partial<SocialPost>
    if (change.status) next.posted_at = change.status === 'posted' ? new Date().toISOString() : null
    setPosts(ps => ps.map(p => p.id === id ? { ...p, ...next } : p))
    await db.from('pms_social_posts').update(next).eq('id', id)
  }

  const addPost = async (date?: string) => {
    const last = posts.length ? posts[posts.length - 1].post_date : today
    const d = date ?? (last < today ? today : toIso(addDays(parseISO(last), 1)))
    await db.from('pms_social_posts').insert({ project_id: project.id, post_date: d, created_by: me.id, owner_id: me.id })
    await load()
  }

  const planNext14 = async () => {
    const rows = Array.from({ length: 14 }, (_, i) => toIso(addDays(new Date(), i)))
      .filter(d => !(byDate.get(d) ?? []).length)
      .map(d => ({ project_id: project.id, post_date: d, created_by: me.id, owner_id: me.id }))
    if (rows.length) { await db.from('pms_social_posts').insert(rows); await load() }
  }

  const remove = async (p: SocialPost) => {
    if (!confirm(`Delete the post planned for ${format(parseISO(p.post_date), 'MMM d')}?`)) return
    setPosts(ps => ps.filter(x => x.id !== p.id))
    await db.from('pms_social_posts').delete().eq('id', p.id)
  }

  if (!loaded) return <p className="px-8 text-sm text-slate-500">Loading…</p>
  if (err) return <p className="mx-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 md:mx-8">{err}</p>

  const stateMeta = {
    posted: { text: 'Posted today', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    ready: { text: 'Ready to post', cls: 'text-blue-700 bg-blue-50 border-blue-200' },
    notready: { text: 'Planned, not approved', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
    none: { text: 'Nothing planned', cls: 'text-red-700 bg-red-50 border-red-200' },
  }[todayState]

  return (
    <div className="mx-4 md:mx-8">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className={`rounded-xl border p-3 ${stateMeta.cls}`}>
          <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">Today</p>
          <p className="mt-0.5 text-lg font-semibold">{stateMeta.text}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Posting streak</p>
          <p className="mt-0.5 text-lg font-semibold text-slate-900">{streak} {streak === 1 ? 'day' : 'days'}</p>
        </div>
        <div className={`rounded-xl border p-3 ${missedCount ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-white text-slate-900'}`}>
          <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">Missed days</p>
          <p className="mt-0.5 text-lg font-semibold">{missedCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Next 7 days</p>
          <p className="mt-0.5 text-lg font-semibold text-slate-900">{planned7}/7 planned <span className="text-sm font-medium text-slate-500">· {ready7} ready</span></p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {FILTERS.map(f => (
          <button key={f.id} onClick={() => setFilter(f.id)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${filter === f.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
            {f.label}{f.id === 'missed' && missedCount ? ` (${missedCount})` : ''}
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <button onClick={planNext14} className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" title="Add an empty row for every day in the next 14 days that has no post">
            <CalendarPlus size={15} /> Plan next 14 days
          </button>
          <button onClick={() => addPost()} className="flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-red-600 to-orange-500 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm">
            <Plus size={15} /> Add post
          </button>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[1100px] table-fixed text-left">
          <thead>
            <tr className="bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-600">
              <th className="w-[150px] px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">SM Caption</th>
              <th className="w-[230px] px-3 py-2.5">Image URL (Google Drive link)</th>
              <th className="w-[160px] px-3 py-2.5">Status</th>
              <th className="w-[110px] px-3 py-2.5">Type</th>
              <th className="w-[130px] px-3 py-2.5">Owner</th>
              <th className="w-[190px] px-3 py-2.5">Live post link</th>
              <th className="w-10 px-1 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {shown.map(p => {
              const missed = isMissed(p)
              const isToday = p.post_date === today
              const st = SOCIAL_STATUS[p.status]
              const diff = differenceInCalendarDays(parseISO(p.post_date), new Date())
              return (
                <tr key={p.id} className={`border-t border-slate-100 align-top ${missed ? 'bg-red-50/60' : isToday ? 'bg-amber-50/60' : ''}`}>
                  <td className="px-2 py-2">
                    <input type="date" defaultValue={p.post_date} onBlur={e => e.target.value && e.target.value !== p.post_date && patch(p.id, { post_date: e.target.value }).then(load)} className={cell} />
                    <p className={`px-2 text-[11px] font-semibold ${missed ? 'text-red-600' : isToday ? 'text-amber-700' : 'text-slate-400'}`}>
                      {format(parseISO(p.post_date), 'EEE')}{missed ? ' · missed' : isToday ? ' · today' : diff === 1 ? ' · tomorrow' : ''}
                    </p>
                  </td>
                  <td className="px-2 py-2">
                    <textarea defaultValue={p.caption} rows={3} placeholder="Write the caption…"
                      onBlur={e => e.target.value !== p.caption && patch(p.id, { caption: e.target.value })}
                      className={`${cell} resize-y leading-snug`} />
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1">
                      <input defaultValue={p.image_url ?? ''} placeholder="https://drive.google.com/…"
                        onBlur={e => (e.target.value.trim() || null) !== p.image_url && patch(p.id, { image_url: e.target.value.trim() || null })} className={cell} />
                      {p.image_url && <a href={p.image_url} target="_blank" rel="noreferrer" className="shrink-0 rounded p-1 text-slate-400 hover:text-red-600" title="Open image"><ExternalLink size={14} /></a>}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <select value={p.status} onChange={e => patch(p.id, { status: e.target.value as SocialStatus })}
                      className="w-full rounded-full border-0 px-2.5 py-1.5 text-xs font-semibold outline-none" style={{ color: st.color, background: st.bg }}>
                      {(Object.keys(SOCIAL_STATUS) as SocialStatus[]).map(s => <option key={s} value={s}>{SOCIAL_STATUS[s].label}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <select value={p.post_type ?? ''} onChange={e => patch(p.id, { post_type: (e.target.value || null) as SocialType | null })} className={cell}>
                      <option value="">–</option>
                      {SOCIAL_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <select value={p.owner_id ?? ''} onChange={e => patch(p.id, { owner_id: e.target.value || null })} className={cell}>
                      <option value="">Unassigned</option>
                      {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1">
                      <input defaultValue={p.post_url ?? ''} placeholder={p.status === 'posted' ? 'Paste the post link' : 'After posting'}
                        onBlur={e => (e.target.value.trim() || null) !== p.post_url && patch(p.id, { post_url: e.target.value.trim() || null })} className={cell} />
                      {p.post_url && <a href={p.post_url} target="_blank" rel="noreferrer" className="shrink-0 rounded p-1 text-slate-400 hover:text-red-600" title="Open post"><ExternalLink size={14} /></a>}
                    </div>
                  </td>
                  <td className="px-1 py-2 text-center">
                    <button onClick={() => remove(p)} className="rounded p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-600" title="Delete"><Trash2 size={14} /></button>
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                {posts.length === 0 ? 'No posts yet. Click "Plan next 14 days" to add a row for every day, then fill in the captions.' : 'Nothing in this view.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
