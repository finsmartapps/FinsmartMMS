'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addDays, format, parseISO, differenceInCalendarDays } from 'date-fns'
import { Bookmark, Check, CalendarPlus, Globe, Heart, MessageCircle, MoreHorizontal, Repeat2, Send, Share2, ThumbsUp, ChevronLeft, ChevronRight, Eye, ExternalLink, Loader2, Plus, Trash2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fetchSocialPosts } from '@/lib/pms/data'
import { SOCIAL_STATUS, SOCIAL_TYPES } from '@/lib/pms/types'
import type { Project, SocialPost, SocialStatus, SocialType } from '@/lib/pms/types'
import { toIso } from '@/lib/pms/ui'
import { usePms } from '../PmsContext'
import { Avatar } from '../Bits'

type Filter = 'todo' | 'missed' | 'posted' | 'all'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todo', label: 'To post' }, { id: 'missed', label: 'Missed' }, { id: 'posted', label: 'Posted' }, { id: 'all', label: 'All' },
]
// Google Drive share link -> image address (works when the file is shared as "anyone with the link")
function imageSrc(url: string | null): string | null {
  if (!url) return null
  const m = url.match(/\/d\/([\w-]+)/) ?? url.match(/[?&]id=([\w-]+)/)
  if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1200`
  return /^https?:\/\//.test(url) ? url : null
}

function FacebookCard({ post, src, onBroken }: { post: SocialPost; src: string | null; onBroken: () => void }) {
  const [more, setMore] = useState(false)
  const long = post.caption.length > 260
  const text = long && !more ? post.caption.slice(0, 260).trimEnd() + '… ' : post.caption
  const stamp = post.status === 'posted' ? format(parseISO(post.post_date), 'd MMM yyyy') : format(parseISO(post.post_date), 'd MMM yyyy') + ' (planned)'
  return (
    <div className="overflow-hidden rounded-lg bg-white font-[Segoe_UI,Helvetica,Arial,sans-serif] shadow-sm ring-1 ring-black/5">
      <div className="flex items-start gap-2.5 px-4 pt-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/finsmart-mark.png" alt="" className="h-10 w-10 rounded-full bg-white p-1.5 ring-1 ring-slate-200" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-[15px] font-semibold text-[#050505]">Finsmart Accounting</p>
          <p className="flex items-center gap-1 text-[13px] text-[#65676B]">{stamp} · <Globe size={12} /></p>
        </div>
        <MoreHorizontal size={20} className="mt-1 text-[#65676B]" />
      </div>
      <p className="whitespace-pre-wrap px-4 pb-3 pt-2.5 text-[15px] leading-[1.35] text-[#050505]">
        {post.caption ? text : <span className="text-[#65676B]">No caption yet.</span>}
        {long && !more && <button onClick={() => setMore(true)} className="font-semibold text-[#65676B] hover:underline">See more</button>}
      </p>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="Post image" onError={onBroken} className="max-h-[420px] w-full bg-[#F0F2F5] object-contain" />
      ) : post.image_url ? (
        <div className="flex h-40 flex-col items-center justify-center gap-1 bg-[#F0F2F5] px-4 text-center text-xs text-[#65676B]">
          Image could not load. In Google Drive, set the file to "Anyone with the link can view".
          <a href={post.image_url} target="_blank" rel="noreferrer" className="font-semibold text-[#1877F2]">Open the link</a>
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center bg-[#F0F2F5] text-xs text-[#65676B]">No image link yet.</div>
      )}
      <div className="flex items-center justify-between px-4 py-2.5 text-[13px] text-[#65676B]">
        <span className="flex items-center gap-1.5"><span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#1877F2] text-white"><ThumbsUp size={10} fill="white" /></span>0</span>
        <span>0 comments · 0 shares</span>
      </div>
      <div className="mx-4 grid grid-cols-3 border-t border-[#CED0D4] py-1 text-[14px] font-semibold text-[#65676B]">
        <span className="flex items-center justify-center gap-2 rounded-md py-2 hover:bg-[#F0F2F5]"><ThumbsUp size={17} />Like</span>
        <span className="flex items-center justify-center gap-2 rounded-md py-2 hover:bg-[#F0F2F5]"><MessageCircle size={17} />Comment</span>
        <span className="flex items-center justify-center gap-2 rounded-md py-2 hover:bg-[#F0F2F5]"><Share2 size={17} />Share</span>
      </div>
    </div>
  )
}

function LinkedInCard({ post, src, onBroken }: { post: SocialPost; src: string | null; onBroken: () => void }) {
  const [more, setMore] = useState(false)
  const long = post.caption.length > 210
  const text = long && !more ? post.caption.slice(0, 210).trimEnd() + '… ' : post.caption
  const stamp = format(parseISO(post.post_date), 'd MMM yyyy') + (post.status === 'posted' ? '' : ' (planned)')
  return (
    <div className="overflow-hidden rounded-lg bg-white font-[system-ui,-apple-system,Segoe_UI,Roboto,sans-serif] shadow-sm ring-1 ring-black/10">
      <div className="flex items-start gap-2.5 px-4 pt-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/finsmart-mark.png" alt="" className="h-12 w-12 bg-white p-1 ring-1 ring-slate-200" />
        <div className="min-w-0 flex-1 leading-snug">
          <p className="text-[14px] font-semibold text-black/90">Finsmart Accounting</p>
          <p className="text-[12px] text-black/60">Outsource Accounting Partner</p>
          <p className="flex items-center gap-1 text-[12px] text-black/60">{stamp} · <Globe size={11} /></p>
        </div>
        <MoreHorizontal size={20} className="mt-1 text-black/60" />
      </div>
      <p className="whitespace-pre-wrap px-4 pb-3 pt-2 text-[14px] leading-[1.45] text-black/90">
        {post.caption ? text : <span className="text-black/50">No caption yet.</span>}
        {long && !more && <button onClick={() => setMore(true)} className="text-black/60 hover:text-[#0A66C2] hover:underline">see more</button>}
      </p>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="Post image" onError={onBroken} className="max-h-[420px] w-full bg-[#F4F2EE] object-contain" />
      ) : post.image_url ? (
        <div className="flex h-40 flex-col items-center justify-center gap-1 bg-[#F4F2EE] px-4 text-center text-xs text-black/60">
          Image could not load. In Google Drive, set the file to "Anyone with the link can view".
          <a href={post.image_url} target="_blank" rel="noreferrer" className="font-semibold text-[#0A66C2]">Open the link</a>
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center bg-[#F4F2EE] text-xs text-black/60">No image link yet.</div>
      )}
      <div className="flex items-center justify-between px-4 py-2 text-[12px] text-black/60">
        <span className="flex items-center gap-1.5"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#378FE9] text-white"><ThumbsUp size={9} fill="white" /></span>0</span>
        <span>0 comments · 0 reposts</span>
      </div>
      <div className="mx-3 grid grid-cols-4 border-t border-black/10 py-1 text-[13px] font-semibold text-black/60">
        <span className="flex items-center justify-center gap-1.5 rounded py-2.5 hover:bg-black/5"><ThumbsUp size={17} />Like</span>
        <span className="flex items-center justify-center gap-1.5 rounded py-2.5 hover:bg-black/5"><MessageCircle size={17} />Comment</span>
        <span className="flex items-center justify-center gap-1.5 rounded py-2.5 hover:bg-black/5"><Repeat2 size={17} />Repost</span>
        <span className="flex items-center justify-center gap-1.5 rounded py-2.5 hover:bg-black/5"><Send size={17} />Send</span>
      </div>
    </div>
  )
}

function InstagramCard({ post, src, onBroken }: { post: SocialPost; src: string | null; onBroken: () => void }) {
  const [more, setMore] = useState(false)
  const long = post.caption.length > 125
  const text = long && !more ? post.caption.slice(0, 125).trimEnd() + '… ' : post.caption
  return (
    <div className="overflow-hidden rounded-lg bg-white font-[system-ui,-apple-system,Segoe_UI,Roboto,sans-serif] shadow-sm ring-1 ring-black/10">
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="rounded-full bg-gradient-to-tr from-[#FEDA75] via-[#D62976] to-[#4F5BD5] p-[2px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/finsmart-mark.png" alt="" className="h-8 w-8 rounded-full bg-white p-1 ring-2 ring-white" />
        </span>
        <p className="flex-1 text-[14px] font-semibold text-[#262626]">finsmartaccounting</p>
        <MoreHorizontal size={20} className="text-[#262626]" />
      </div>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="Post image" onError={onBroken} className="aspect-square w-full bg-[#FAFAFA] object-cover" />
      ) : post.image_url ? (
        <div className="flex aspect-square flex-col items-center justify-center gap-1 bg-[#FAFAFA] px-6 text-center text-xs text-[#737373]">
          Image could not load. In Google Drive, set the file to "Anyone with the link can view".
          <a href={post.image_url} target="_blank" rel="noreferrer" className="font-semibold text-[#0095F6]">Open the link</a>
        </div>
      ) : (
        <div className="flex h-40 items-center justify-center bg-[#FAFAFA] text-xs text-[#737373]">No image link yet.</div>
      )}
      <div className="flex items-center gap-4 px-3 pt-3 text-[#262626]">
        <Heart size={24} /><MessageCircle size={24} /><Send size={24} />
        <Bookmark size={24} className="ml-auto" />
      </div>
      <p className="px-3 pt-2 text-[14px] font-semibold text-[#262626]">0 likes</p>
      <p className="whitespace-pre-wrap px-3 pt-1 text-[14px] leading-[1.35] text-[#262626]">
        <span className="font-semibold">finsmartaccounting</span>{' '}
        {post.caption ? text : <span className="text-[#737373]">No caption yet.</span>}
        {long && !more && <button onClick={() => setMore(true)} className="text-[#737373]">more</button>}
      </p>
      <p className="px-3 pb-3 pt-2 text-[10px] uppercase tracking-wide text-[#737373]">{format(parseISO(post.post_date), 'd MMMM yyyy')}{post.status === 'posted' ? '' : ' (planned)'}</p>
    </div>
  )
}

function PreviewModal({ posts, index, setIndex, project, onClose }: { posts: SocialPost[]; index: number; setIndex: (i: number) => void; project: Project; onClose: () => void }) {
  const p = posts[index]
  const { member } = usePms()
  const [broken, setBroken] = useState(false)
  useEffect(() => { setBroken(false) }, [p?.id, p?.image_url])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && index > 0) setIndex(index - 1)
      if (e.key === 'ArrowRight' && index < posts.length - 1) setIndex(index + 1)
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [index, posts.length, onClose, setIndex])
  if (!p) return null
  const src = imageSrc(p.image_url)
  const st = SOCIAL_STATUS[p.status]
  const platform = /facebook/i.test(project.name) ? 'facebook' : /linkedin/i.test(project.name) ? 'linkedin' : /instagram/i.test(project.name) ? 'instagram' : null
  const isFb = platform !== null
  const bg = platform === 'linkedin' ? 'bg-[#F4F2EE]' : platform === 'instagram' ? 'bg-[#FAFAFA]' : 'bg-[#F0F2F5]'
  const label = platform === 'facebook' ? 'Facebook' : platform === 'linkedin' ? 'LinkedIn' : 'Instagram'
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <div className="flex items-center gap-1">
            <button disabled={index === 0} onClick={() => setIndex(index - 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronLeft size={18} /></button>
            <span className="text-xs font-semibold text-slate-500">{format(parseISO(p.post_date), 'EEE, d MMM yyyy')} · {index + 1}/{posts.length}</span>
            <button disabled={index === posts.length - 1} onClick={() => setIndex(index + 1)} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={18} /></button>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold" style={{ color: st.color, background: st.bg }}>{st.label}</span>
            <button onClick={onClose} className="text-slate-500 hover:text-slate-800"><X size={18} /></button>
          </div>
        </div>
        {isFb ? (
          <div className={`overflow-y-auto p-3 ${bg}`}>
            {(() => {
              const Card = platform === 'linkedin' ? LinkedInCard : platform === 'instagram' ? InstagramCard : FacebookCard
              return <Card post={p} src={src && !broken ? src : null} onBroken={() => setBroken(true)} />
            })()}
            <p className="mt-2 text-center text-[11px] text-slate-500">{label}-style preview · {p.caption.length} characters</p>
          </div>
        ) : (
        <div className="overflow-y-auto">
          <div className="flex items-center gap-2.5 px-4 pt-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/finsmart-mark.png" alt="" className="h-9 w-9 rounded-full bg-slate-900 p-1.5" />
            <div className="leading-tight">
              <p className="text-sm font-semibold text-slate-900">Finsmart Accounting</p>
              <p className="text-[11px] text-slate-500">{project.name}{p.post_type ? ` · ${SOCIAL_TYPES.find(t => t.id === p.post_type)?.label}` : ''}{p.owner_id ? ` · Owner: ${member(p.owner_id)?.name ?? ''}` : ''}{(p.collaborator_ids ?? []).length ? ` · With: ${(p.collaborator_ids ?? []).map(u => member(u)?.name).filter(Boolean).join(', ')}` : ''}</p>
            </div>
          </div>
          <p className="whitespace-pre-wrap px-4 py-3 text-[14px] leading-relaxed text-slate-800">{p.caption || <span className="text-slate-400">No caption yet.</span>}</p>
          {src && !broken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="Post image" onError={() => setBroken(true)} className="w-full bg-slate-100 object-contain" />
          ) : (
            <div className="mx-4 mb-4 flex h-40 flex-col items-center justify-center gap-1 rounded-xl bg-slate-100 px-4 text-center text-xs text-slate-500">
              {!p.image_url ? 'No image link yet.' : <>Image could not load. In Google Drive, set the file to "Anyone with the link can view".
                <a href={p.image_url} target="_blank" rel="noreferrer" className="font-semibold text-red-600">Open the link</a></>}
            </div>
          )}
          <p className="px-4 pb-3 text-right text-[11px] text-slate-400">{p.caption.length} characters</p>
        </div>
        )}
      </div>
    </div>
  )
}

const ink = 'text-slate-800'
const link = 'font-medium text-blue-600 underline decoration-blue-300 underline-offset-2'
// no posting on Saturday and Sunday
const isWeekend = (iso: string) => { const d = parseISO(iso).getDay(); return d === 0 || d === 6 }
function nextWeekdays(n: number, from = new Date()): string[] {
  const out: string[] = []
  for (let d = from; out.length < n; d = addDays(d, 1)) { const iso = toIso(d); if (!isWeekend(iso)) out.push(iso) }
  return out
}

const cell = 'w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm outline-none hover:border-slate-200 focus:border-red-300 focus:bg-white focus:ring-2 focus:ring-red-100'

// Horizontal scroller with an always-visible bar and a "more columns" hint, so people notice hidden columns on the right.
function HScroll({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const [back, setBack] = useState(false)
  const check = useCallback(() => {
    const el = ref.current
    if (!el) return
    setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 8)
    setBack(el.scrollLeft > 8)
  }, [])
  useEffect(() => {
    check()
    window.addEventListener('resize', check)
    const t = setTimeout(check, 600)
    return () => { window.removeEventListener('resize', check); clearTimeout(t) }
  }, [check])
  const go = (d: number) => ref.current?.scrollBy({ left: d * 520, behavior: 'smooth' })
  return (
    <div className="relative mt-3">
      <div ref={ref} onScroll={check} className="pms-hscroll overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">{children}</div>
      {more && (
        <>
          <div className="pointer-events-none absolute right-0 top-0 h-full w-16 rounded-r-xl bg-gradient-to-l from-slate-400/30 to-transparent" />
          <button onClick={() => go(1)} className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-lg hover:bg-slate-700">More columns <ChevronRight size={14} /></button>
        </>
      )}
      {back && <button onClick={() => go(-1)} className="absolute left-2 top-2 z-10 flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-lg hover:bg-slate-700"><ChevronLeft size={14} /> Back</button>}
    </div>
  )
}

export function SocialView({ project }: { project: Project }) {
  const { me, team, member } = usePms()
  const db = useMemo(() => createClient(), [])
  const [posts, setPosts] = useState<SocialPost[]>([])
  const [loaded, setLoaded] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [planMsg, setPlanMsg] = useState('')
  const [filter, setFilter] = useState<Filter>('todo')
  const [err, setErr] = useState('')
  const [flash, setFlash] = useState<Record<string, 'saving' | 'saved' | 'error'>>({})
  const [previewIdx, setPreviewIdx] = useState<number | null>(null)

  const load = useCallback(async () => {
    const { error } = await db.from('pms_social_posts').select('id').limit(1)
    if (error) { setErr('The Social Media tables are not set up yet. Run supabase/pms_social_migration.sql in the Supabase SQL editor.'); setLoaded(true); return }
    setErr('')
    setPosts(await fetchSocialPosts(db, project.id))
    setLoaded(true)
  }, [db, project.id])
  useEffect(() => { load() }, [load])

  const today = toIso(new Date())
  const isMissed = (p: SocialPost) => p.status !== 'posted' && p.post_date < today && !isWeekend(p.post_date)
  const byDate = useMemo(() => {
    const m = new Map<string, SocialPost[]>()
    for (const p of posts) m.set(p.post_date, [...(m.get(p.post_date) ?? []), p])
    return m
  }, [posts])

  // tracker numbers
  const todayPosts = byDate.get(today) ?? []
  const todayState = todayPosts.some(p => p.status === 'posted') ? 'posted'
    : isWeekend(today) && todayPosts.length === 0 ? 'weekend'
    : todayPosts.length === 0 ? 'none'
    : todayPosts.some(p => p.status === 'approved' || p.status === 'scheduled') ? 'ready' : 'notready'
  const missedCount = posts.filter(isMissed).length
  let streak = 0
  for (let d = addDays(new Date(), todayPosts.some(p => p.status === 'posted') ? 0 : -1); ; d = addDays(d, -1)) {
    if (isWeekend(toIso(d)) && !(byDate.get(toIso(d)) ?? []).some(p => p.status === 'posted')) continue
    if ((byDate.get(toIso(d)) ?? []).some(p => p.status === 'posted')) streak++; else break
    if (streak > 3650) break
  }
  const next7 = nextWeekdays(5)
  const planned7 = next7.filter(d => (byDate.get(d) ?? []).length > 0).length
  const ready7 = next7.filter(d => (byDate.get(d) ?? []).some(p => ['approved', 'scheduled', 'posted'].includes(p.status))).length

  const shown = posts.filter(p => filter === 'all' ? true : filter === 'posted' ? p.status === 'posted' : filter === 'missed' ? isMissed(p) : p.status !== 'posted')

  const patch = async (id: string, change: Partial<SocialPost>) => {
    const next = { ...change } as Partial<SocialPost>
    if (change.status) next.posted_at = change.status === 'posted' ? new Date().toISOString() : null
    setPosts(ps => ps.map(p => p.id === id ? { ...p, ...next } : p))
    const keys = Object.keys(change).map(k => `${id}:${k}`)
    const mark = (v: 'saving' | 'saved' | 'error' | null) => setFlash(f => {
      const n = { ...f }
      for (const k of keys) { if (v) n[k] = v; else delete n[k] }
      return n
    })
    mark('saving')
    const t0 = Date.now()
    const { error } = await db.from('pms_social_posts').update(next).eq('id', id)
    const wait = Math.max(0, 500 - (Date.now() - t0))   // keep the spinner visible long enough to notice
    if (wait) await new Promise(r => setTimeout(r, wait))
    mark(error ? 'error' : 'saved')
    setTimeout(() => mark(null), error ? 4000 : 1800)
  }

  const ind = (id: string, field: string) => {
    const v = flash[`${id}:${field}`]
    if (!v) return null
    return v === 'saving'
      ? <span className="pointer-events-none absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 shadow-sm ring-1 ring-slate-200"><Loader2 size={11} className="animate-spin" />Saving…</span>
      : v === 'saved'
      ? <span className="pointer-events-none absolute right-3 top-3 flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 shadow-sm ring-1 ring-emerald-200"><Check size={11} strokeWidth={3} />Saved</span>
      : <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 ring-1 ring-red-200">Not saved, try again</span>
  }

  const addCollab = async (p: SocialPost, uid: string) => {
    const cur = p.collaborator_ids ?? []
    if (!uid || cur.includes(uid)) return
    await patch(p.id, { collaborator_ids: [...cur, uid] })
    if (uid !== me.id) await db.from('pms_notifications').insert({ user_id: uid, actor_id: me.id, type: 'assigned', message: `${me.name} added you as a collaborator on the ${project.name} post for ${format(parseISO(p.post_date), 'd MMM')}` })
  }
  const dropCollab = (p: SocialPost, uid: string) => patch(p.id, { collaborator_ids: (p.collaborator_ids ?? []).filter(x => x !== uid) })

  const addPost = async (date?: string) => {
    const last = posts.length ? posts[posts.length - 1].post_date : today
    const d = date ?? nextWeekdays(1, last < today ? new Date() : addDays(parseISO(last), 1))[0]
    await db.from('pms_social_posts').insert({ project_id: project.id, post_date: d, created_by: me.id, owner_id: me.id })
    await load()
  }

  // Fills the empty working days of the next 2 weeks; when they are all planned, carries on for 2 weeks after the last planned day
  const planNext14 = async () => {
    if (planning) return
    setPlanning(true); setPlanMsg('')
    const latest = await fetchSocialPosts(db, project.id)   // fresh copy, a teammate may have planned already
    const taken = new Set(latest.map(p => p.post_date))
    let days = nextWeekdays(10).filter(d => !taken.has(d))
    if (!days.length) {
      const last = [...taken].sort().pop()!
      days = nextWeekdays(10, addDays(parseISO(last), 1))
    }
    const { error } = await db.from('pms_social_posts').insert(days.map(d => ({ project_id: project.id, post_date: d, created_by: me.id, owner_id: me.id })))
    await load()
    setPlanning(false)
    setPlanMsg(error ? 'Could not add the days. Please try again.' : `Added ${days.length} ${days.length === 1 ? 'day' : 'days'}: ${format(parseISO(days[0]), 'd MMM')}${days.length > 1 ? ` to ${format(parseISO(days[days.length - 1]), 'd MMM')}` : ''}`)
    setTimeout(() => setPlanMsg(''), 8000)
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
    weekend: { text: 'Weekend, no post', cls: 'text-slate-600 bg-slate-50 border-slate-200' },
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
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Next 5 working days</p>
          <p className="mt-0.5 text-lg font-semibold text-slate-900">{planned7}/5 planned <span className="text-sm font-medium text-slate-500">· {ready7} ready</span></p>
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
          {planMsg && <span role="status" className={`text-sm font-semibold ${planMsg.startsWith('Could') ? 'text-red-600' : 'text-emerald-700'}`}>{planMsg}</span>}
          <button onClick={planNext14} disabled={planning} className="disabled:opacity-60 flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" title="Adds a row for each empty working day (Mon to Fri) in the next 2 weeks. If those are all planned, adds the 2 weeks after your last planned day.">
            {planning ? <Loader2 size={15} className="animate-spin" /> : <CalendarPlus size={15} />} Plan next 2 weeks
          </button>
          <button onClick={() => addPost()} className="flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-red-600 to-orange-500 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm">
            <Plus size={15} /> Add post
          </button>
        </div>
      </div>

      <HScroll>
        <table className="w-full min-w-[1450px] table-fixed text-left">
          <thead>
            <tr className="bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-600">
              <th className="w-[136px] px-3 py-2.5">Date</th>
              <th className="min-w-[400px] px-3 py-2.5">SM Caption</th>
              <th className="w-[190px] px-3 py-2.5">Image URL (Google Drive link)</th>
              <th className="w-[140px] px-3 py-2.5">Status</th>
              <th className="w-[96px] px-3 py-2.5">Type</th>
              <th className="w-[120px] px-3 py-2.5">Owner</th>
              <th className="w-[150px] px-3 py-2.5">Collaborators</th>
              <th className="w-[150px] px-3 py-2.5">Live post link</th>
              <th className="w-[72px] px-1 py-2.5" />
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
                  <td className="relative px-2 py-2">{ind(p.id, 'post_date')}
                    <input type="date" defaultValue={p.post_date} onBlur={e => e.target.value && e.target.value !== p.post_date && patch(p.id, { post_date: e.target.value }).then(load)} className={`${cell} ${ink}`} />
                    <p className={`px-2 text-[11px] font-semibold ${missed ? 'text-red-600' : isToday ? 'text-amber-700' : 'text-slate-400'}`}>
                      {format(parseISO(p.post_date), 'EEE')}{missed ? ' · missed' : isToday ? ' · today' : diff === 1 ? ' · tomorrow' : ''}
                    </p>
                  </td>
                  <td className="relative px-2 py-2">{ind(p.id, 'caption')}
                    <textarea defaultValue={p.caption} rows={4} placeholder="Write the caption…"
                      onBlur={e => e.target.value !== p.caption && patch(p.id, { caption: e.target.value })}
                      className={`${cell} ${ink} resize-y leading-snug`} />
                  </td>
                  <td className="relative px-2 py-2">{ind(p.id, 'image_url')}
                    <div className="flex items-center gap-1">
                      <input defaultValue={p.image_url ?? ''} placeholder="https://drive.google.com/…"
                        onBlur={e => (e.target.value.trim() || null) !== p.image_url && patch(p.id, { image_url: e.target.value.trim() || null })} className={`${cell} ${p.image_url ? link : ink}`} />
                      {p.image_url && <a href={p.image_url} target="_blank" rel="noreferrer" className="shrink-0 rounded p-1 text-blue-500 hover:text-blue-700" title="Open image"><ExternalLink size={14} /></a>}
                    </div>
                  </td>
                  <td className="relative px-2 py-2">{ind(p.id, 'status')}
                    <select value={p.status} onChange={e => patch(p.id, { status: e.target.value as SocialStatus })}
                      className="w-full rounded-full border-0 px-2.5 py-1.5 text-xs font-semibold outline-none" style={{ color: st.color, background: st.bg }}>
                      {(Object.keys(SOCIAL_STATUS) as SocialStatus[]).map(s => <option key={s} value={s}>{SOCIAL_STATUS[s].label}</option>)}
                    </select>
                  </td>
                  <td className="relative px-2 py-2">{ind(p.id, 'post_type')}
                    <select value={p.post_type ?? ''} onChange={e => patch(p.id, { post_type: (e.target.value || null) as SocialType | null })} className={`${cell} ${ink}`}>
                      <option value="">–</option>
                      {SOCIAL_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </td>
                  <td className="relative px-2 py-2">{ind(p.id, 'owner_id')}
                    <select value={p.owner_id ?? ''} onChange={e => patch(p.id, { owner_id: e.target.value || null })} className={`${cell} ${ink}`}>
                      <option value="">Unassigned</option>
                      {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </td>
                  <td className="relative px-2 py-2">{ind(p.id, 'collaborator_ids')}
                    <div className="flex flex-wrap items-center gap-1.5 px-1">
                      {(p.collaborator_ids ?? []).map(uid => {
                        const m = member(uid)
                        if (!m) return null
                        return (
                          <span key={uid} className="group relative" title={m.name}>
                            <Avatar m={m} size={26} />
                            <button onClick={() => dropCollab(p, uid)} className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-white group-hover:flex" aria-label={`Remove ${m.name}`}><X size={10} /></button>
                          </span>
                        )
                      })}
                      <select value="" onChange={e => addCollab(p, e.target.value)} className="h-7 w-[72px] rounded-full border border-dashed border-slate-300 bg-white px-2 text-xs font-semibold text-slate-600 outline-none hover:border-red-300">
                        <option value="">+ Add</option>
                        {team.filter(m => !(p.collaborator_ids ?? []).includes(m.id)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </div>
                  </td>
                  <td className="relative px-2 py-2">{ind(p.id, 'post_url')}
                    <div className="flex items-center gap-1">
                      <input defaultValue={p.post_url ?? ''} placeholder={p.status === 'posted' ? 'Paste the post link' : 'After posting'}
                        onBlur={e => (e.target.value.trim() || null) !== p.post_url && patch(p.id, { post_url: e.target.value.trim() || null })} className={`${cell} ${p.post_url ? link : ink}`} />
                      {p.post_url && <a href={p.post_url} target="_blank" rel="noreferrer" className="shrink-0 rounded p-1 text-blue-500 hover:text-blue-700" title="Open post"><ExternalLink size={14} /></a>}
                    </div>
                  </td>
                  <td className="px-1 py-2 text-center">
                    <button onClick={() => setPreviewIdx(shown.findIndex(x => x.id === p.id))} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600" title="Preview post"><Eye size={15} /></button>
                    <button onClick={() => remove(p)} className="rounded p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-600" title="Delete"><Trash2 size={14} /></button>
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                {posts.length === 0 ? 'No posts yet. Click "Plan next 2 weeks" to add a row for every working day, then fill in the captions.' : 'Nothing in this view.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </HScroll>
      {previewIdx !== null && <PreviewModal posts={shown} index={previewIdx} setIndex={setPreviewIdx} project={project} onClose={() => setPreviewIdx(null)} />}
    </div>
  )
}
