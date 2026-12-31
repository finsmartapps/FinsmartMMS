'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { BarChart3, Bell, CheckCircle2, History, Home, LayoutGrid, LogOut, Menu, Plus, Search, Users, X, ArrowLeft, ChevronDown, ChevronRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { track } from '@/lib/activity-app'
import { createProject, createTask, nextPosition } from '@/lib/pms/data'
import { PROJECT_COLORS } from '@/lib/pms/types'
import type { Task } from '@/lib/pms/types'
import { PmsProvider, usePms } from './PmsContext'
import { TaskPanel } from './TaskPanel'
import { Avatar } from './Bits'
import { SortableNav } from './SortableNav'

export function PmsShell({ me, children }: { me: { id: string; name: string; isAdmin: boolean; canSeeActivity: boolean; hasMms: boolean }; children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <PmsProvider me={me}>
        <Frame>{children}</Frame>
      </PmsProvider>
    </Suspense>
  )
}

function Frame({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  useEffect(() => { setOpen(false) }, [pathname])
  return (
    <div className="flex min-h-screen bg-[#EEF0F4] text-slate-800 [&_h1]:font-[family-name:var(--font-nunito)]" style={{ fontFamily: "var(--font-nunito-sans), 'Segoe UI', sans-serif", letterSpacing: 0 }}>
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 transform bg-[#16161D] transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <Sidebar />
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-slate-900/30 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setOpen(true)} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <TaskPanel />
    </div>
  )
}

function NavLink({ href, icon, label, badge }: { href: string; icon: React.ReactNode; label: string; badge?: number }) {
  const pathname = usePathname()
  const active = href === '/pms' ? pathname === '/pms' : pathname.startsWith(href)
  return (
    <Link
      href={href}
      className={`flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
        active ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white shadow-md shadow-red-900/30' : 'text-slate-300 hover:bg-white/10 hover:text-white'
      }`}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {!!badge && <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{badge}</span>}
    </Link>
  )
}

function Sidebar() {
  const { projects, me, unread, refreshProjects } = usePms()
  const pathname = usePathname()
  const router = useRouter()
  const [creating, setCreating] = useState<null | 'project' | 'social'>(null)
  // each person's own sidebar order (saved in the database; falls back to this browser if the table is not set up)
  const [order, setOrder] = useState<Record<string, number>>({})
  const orderDb = useMemo(() => createClient(), [])
  useEffect(() => {
    let off = false
    ;(async () => {
      const { data, error } = await orderDb.from('pms_project_order').select('project_id, position').eq('user_id', me.id)
      let map: Record<string, number> = {}
      if (!error && data) for (const r of data as { project_id: string; position: number }[]) map[r.project_id] = r.position
      else { try { map = JSON.parse(localStorage.getItem('pms-nav-order') ?? '{}') } catch { /* ignore */ } }
      if (!off) setOrder(map)
    })()
    return () => { off = true }
  }, [orderDb, me.id])
  const byOrder = useCallback((list: typeof projects) => {
    const listed = list.filter(p => order[p.id] !== undefined).sort((a, b) => order[a.id] - order[b.id])
    return [...listed, ...list.filter(p => order[p.id] === undefined)]
  }, [order])
  const saveOrder = async (ids: string[]) => {
    const next = { ...order }
    ids.forEach((id, i) => { next[id] = i })
    setOrder(next)
    const { error } = await orderDb.from('pms_project_order').upsert(ids.map((id, i) => ({ user_id: me.id, project_id: id, position: i })), { onConflict: 'user_id,project_id' })
    if (error) { try { localStorage.setItem('pms-nav-order', JSON.stringify(next)) } catch { /* ignore */ } }
  }
  const live = byOrder(projects.filter(p => !p.is_archived && p.kind !== 'social'))
  const social = byOrder(projects.filter(p => !p.is_archived && p.kind === 'social'))
  const archived = projects.filter(p => p.is_archived).sort((a, b) => a.name.localeCompare(b.name))
  const [shut, setShut] = useState<{ projects?: boolean; social?: boolean; archived?: boolean }>({})
  useEffect(() => { try { setShut(JSON.parse(localStorage.getItem('pms-nav-shut') ?? '{}')) } catch { /* ignore */ } }, [])
  const toggleGroup = (k: 'projects' | 'social' | 'archived') => setShut(prev => { const n = { ...prev, [k]: !prev[k] }; try { localStorage.setItem('pms-nav-shut', JSON.stringify(n)) } catch { /* ignore */ } return n })

  return (
    <div className="flex h-full flex-col">
      <Link href="/pms" className="flex items-center gap-2.5 px-5 py-3.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/finsmart-mark.png" alt="Finsmart" className="h-9 w-auto" />
        <span className="leading-tight">
          <span className="block font-[family-name:var(--font-nunito)] text-[16px] font-semibold text-white">Finsmart</span>
          <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-orange-400">Projects</span>
        </span>
      </Link>

      <nav className="space-y-0.5 px-3">
        <NavLink href="/pms" icon={<Home size={17} />} label="Home" />
        <NavLink href="/pms/my-tasks" icon={<CheckCircle2 size={17} />} label="My tasks" />
        <NavLink href="/pms/inbox" icon={<Bell size={17} />} label="Inbox" badge={unread} />
        <NavLink href="/pms/dashboard" icon={<BarChart3 size={17} />} label="Dashboard" />
        <NavLink href="/pms/workload" icon={<Users size={17} />} label="Workload" />
        {me.canSeeActivity && <NavLink href="/pms/activity" icon={<History size={17} />} label="User activity" />}
      </nav>

      <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        <div className="flex items-center justify-between px-2">
          <button onClick={() => toggleGroup('projects')} className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white">
            {shut.projects ? <ChevronRight size={13} /> : <ChevronDown size={13} />}Projects <span className="font-semibold text-slate-500">{live.length}</span>
          </button>
          <button onClick={() => setCreating('project')} className="rounded-md bg-white/10 p-1 text-white hover:bg-red-600" title="New project"><Plus size={14} /></button>
        </div>
        <div className="mt-1 space-y-0.5">
        {!shut.projects && <SortableNav items={live} pathname={pathname} onReorder={saveOrder} />}
        {!shut.projects && live.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No projects yet.</p>}
        </div>

        <div className="mt-3 flex items-center justify-between px-2">
          <button onClick={() => toggleGroup('social')} className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white">
            {shut.social ? <ChevronRight size={13} /> : <ChevronDown size={13} />}Social Media <span className="font-semibold text-slate-500">{social.length}</span>
          </button>
          <button onClick={() => setCreating('social')} className="rounded-md bg-white/10 p-1 text-white hover:bg-red-600" title="New social media channel"><Plus size={14} /></button>
        </div>
        <div className="mt-1 space-y-0.5">
        {!shut.social && <SortableNav items={social} pathname={pathname} onReorder={saveOrder} />}
        {!shut.social && social.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No channels yet. Add LinkedIn, Instagram, Facebook.</p>}
        </div>

        <div className="mt-3 flex items-center px-2 py-0.5">
          <button onClick={() => toggleGroup('archived')} className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white">
            {shut.archived ? <ChevronRight size={13} /> : <ChevronDown size={13} />}Archived <span className="font-semibold text-slate-500">{archived.length}</span>
          </button>
        </div>
        <div className="mt-1 space-y-0.5">
        {!shut.archived && archived.map(p => {
          const active = pathname === `/pms/projects/${p.id}`
          return (
            <Link key={p.id} href={`/pms/projects/${p.id}`} className={`flex items-center gap-2.5 rounded-lg py-1 pl-5 pr-3 text-sm transition-colors ${active ? 'bg-white/15 font-semibold text-white' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-[4px] opacity-60" style={{ background: p.color }} />
              <span className="truncate">{p.name}</span>
            </Link>
          )
        })}
        {!shut.archived && archived.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">Nothing archived.</p>}
        </div>
      </div>

      <div className="space-y-0.5 border-t border-white/10 p-2">
        {me.hasMms && (
          <Link href="/" className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10">
            <ArrowLeft size={14} /> Back to FinsmartHQ
          </Link>
        )}
        <button
          onClick={async () => { await track('logout'); await createClient().auth.signOut({ scope: 'local' }); window.location.href = '/login' }}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <LogOut size={14} /> Log out
        </button>
        <div className="flex items-center gap-2.5 px-3 py-1.5">
          <Avatar m={{ id: me.id, name: me.name, email: '' }} size={26} />
          <span className="truncate text-xs font-semibold text-white">{me.name}</span>
        </div>
      </div>

      {creating && (
        <NewProject
          kind={creating}
          onClose={() => setCreating(null)}
          onCreated={async id => { await refreshProjects(); setCreating(null); router.push(`/pms/projects/${id}`) }}
        />
      )}
    </div>
  )
}

function NewProject({ kind, onClose, onCreated }: { kind: 'project' | 'social'; onClose: () => void; onCreated: (id: string) => void }) {
  const { me } = usePms()
  const db = useMemo(() => createClient(), [])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(PROJECT_COLORS[0])
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const save = async () => {
    if (!name.trim()) return
    setSaving(true)
    const p = await createProject(db, { name: name.trim(), description: description.trim() || null, color, kind }, me.id)
    setSaving(false)
    if (!p) { setErr('Could not create it. Has the PMS database migration been run?'); return }
    onCreated(p.id)
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/30 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{kind === 'social' ? 'New social media channel' : 'New project'}</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-700"><X size={18} /></button>
        </div>
        <label className="text-xs font-semibold text-slate-500">{kind === 'social' ? 'Channel name' : 'Project name'}</label>
        <input autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} placeholder={kind === 'social' ? 'e.g. Instagram' : 'e.g. Website relaunch'}
          className="mb-3 mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-red-300 focus:ring-2 focus:ring-red-100" />
        <label className="text-xs font-semibold text-slate-500">Description (optional)</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2}
          className="mb-3 mt-1 w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-red-300 focus:ring-2 focus:ring-red-100" />
        <label className="text-xs font-semibold text-slate-500">Colour</label>
        <div className="mb-5 mt-1.5 flex flex-wrap gap-2">
          {PROJECT_COLORS.map(c => (
            <button key={c} onClick={() => setColor(c)} className={`h-7 w-7 rounded-lg transition-transform ${color === c ? 'scale-110 ring-2 ring-offset-2 ring-slate-400' : ''}`} style={{ background: c }} />
          ))}
        </div>
        {err && <p className="mb-3 text-xs text-red-600">{err}</p>}
        <button onClick={save} disabled={!name.trim() || saving}
          className="w-full rounded-lg bg-gradient-to-br from-red-600 to-orange-500 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50">
          {saving ? 'Creating…' : kind === 'social' ? 'Create channel' : 'Create project'}
        </button>
      </div>
    </div>
  )
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const { openTask, projects } = usePms()
  const db = useMemo(() => createClient(), [])
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Task[]>([])
  const [focus, setFocus] = useState(false)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) { setHits([]); return }
    const t = setTimeout(async () => {
      const { data } = await db.from('pms_tasks').select('*').ilike('title', `%${term}%`).limit(8)
      setHits((data ?? []) as Task[])
    }, 200)
    return () => clearTimeout(t)
  }, [q, db])

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 shadow-sm md:px-6">
      <button onClick={onMenu} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden"><Menu size={18} /></button>
      <div className="relative w-full max-w-md">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          placeholder="Search tasks"
          className="w-full rounded-full border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none transition-all focus:border-red-300 focus:bg-white focus:ring-2 focus:ring-red-100"
        />
        {focus && hits.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            {hits.map(h => {
              const p = projects.find(x => x.id === h.project_id)
              return (
                <button key={h.id} onMouseDown={() => { openTask(h.id); setQ('') }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50">
                  <LayoutGrid size={14} className="text-slate-400" />
                  <span className="flex-1 truncate">{h.title}</span>
                  {p && <span className="rounded px-1.5 text-[10px] font-semibold text-white" style={{ background: p.color }}>{p.name}</span>}
                </button>
              )
            })}
          </div>
        )}
      </div>
      <button onClick={() => setAdding(true)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-red-600 to-orange-500 px-4 py-2 text-sm font-bold text-white shadow-md shadow-red-500/30 transition-transform hover:scale-[1.03]">
        <Plus size={16} strokeWidth={3} /> Add task
      </button>
      {adding && <QuickAdd onClose={() => setAdding(false)} />}
    </header>
  )
}

function QuickAdd({ onClose }: { onClose: () => void }) {
  const { me, team, projects, bump } = usePms()
  const pathname = usePathname()
  const db = useMemo(() => createClient(), [])
  const current = pathname.match(/\/pms\/projects\/([^/]+)/)?.[1] ?? ''
  const [title, setTitle] = useState('')
  const [projectId, setProjectId] = useState(current)
  const [assignee, setAssignee] = useState(me.id)
  const [due, setDue] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!title.trim() || !due) return
    setSaving(true)
    let position = 1
    if (projectId) {
      const { data } = await db.from('pms_tasks').select('position').eq('project_id', projectId).is('parent_id', null)
      position = nextPosition((data ?? []) as { position: number }[])
    }
    let section_id: string | null = null
    if (projectId) {
      const { data } = await db.from('pms_sections').select('id').eq('project_id', projectId).order('position').limit(1)
      section_id = data?.[0]?.id ?? null
    }
    const created = await createTask(db, { title: title.trim(), project_id: projectId || null, section_id, assignee_id: assignee || null, due_date: due, position }, me.id)
    if (assignee && assignee !== me.id) {
      await db.from('pms_notifications').insert({ user_id: assignee, actor_id: me.id, task_id: created?.id ?? null, type: 'assigned', message: `${me.name} assigned you "${title.trim()}"` })
    }
    setSaving(false)
    bump()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/40 p-4 pt-24" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">New task</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800"><X size={18} /></button>
        </div>
        <input autoFocus value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} placeholder="What needs to be done?"
          className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-[15px] outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100" />
        <div className="grid grid-cols-3 gap-3">
          <label className="text-xs font-semibold text-slate-600">Project
            <select value={projectId} onChange={e => setProjectId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal">
              <option value="">No project</option>
              {projects.filter(p => !p.is_archived && p.kind !== 'social').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Assignee
            <select value={assignee} onChange={e => setAssignee(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm font-normal">
              <option value="">Unassigned</option>
              {team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Due date <span className="text-red-600">*</span>
            <input type="date" required value={due} onChange={e => setDue(e.target.value)} className={`mt-1 w-full rounded-lg border px-2 py-2 text-sm font-normal ${due ? 'border-slate-300' : 'border-red-300'}`} />
          </label>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
          <button onClick={save} disabled={!title.trim() || !due || saving} title={!due ? 'Pick a due date first' : undefined} className="rounded-lg bg-gradient-to-br from-red-600 to-orange-500 px-5 py-2 text-sm font-bold text-white shadow-md disabled:opacity-50">{saving ? 'Adding…' : 'Add task'}</button>
        </div>
      </div>
    </div>
  )
}
