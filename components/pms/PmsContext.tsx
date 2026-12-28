'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { fetchProjects, fetchTeam } from '@/lib/pms/data'
import type { Member, Project } from '@/lib/pms/types'

interface Ctx {
  me: { id: string; name: string; isAdmin: boolean; canSeeActivity: boolean; hasMms: boolean }
  team: Member[]
  projects: Project[]
  refreshProjects: () => Promise<void>
  member: (id: string | null) => Member | undefined
  openTask: (id: string) => void
  closeTask: () => void
  taskId: string | null
  version: number
  bump: () => void
  unread: number
  setUnread: (n: number) => void
}

const PmsCtx = createContext<Ctx | null>(null)

export function usePms(): Ctx {
  const c = useContext(PmsCtx)
  if (!c) throw new Error('usePms outside provider')
  return c
}

export function PmsProvider({ me, children }: { me: Ctx['me']; children: React.ReactNode }) {
  const db = useMemo(() => createClient(), [])
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [team, setTeam] = useState<Member[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [version, setVersion] = useState(0)
  const [unread, setUnread] = useState(0)

  const refreshProjects = useCallback(async () => { setProjects(await fetchProjects(db)) }, [db])

  useEffect(() => {
    let live = true
    ;(async () => {
      const [t, p] = await Promise.all([fetchTeam(db), fetchProjects(db)])
      if (!live) return
      setTeam(t)
      setProjects(p)
      const { count } = await db.from('pms_notifications').select('id', { count: 'exact', head: true }).eq('user_id', me.id).eq('is_read', false)
      if (live) setUnread(count ?? 0)
    })()
    return () => { live = false }
  }, [db, me.id])

  const taskId = sp.get('task')

  const openTask = useCallback((id: string) => {
    const q = new URLSearchParams(sp.toString())
    q.set('task', id)
    router.push(`${pathname}?${q.toString()}`, { scroll: false })
  }, [router, pathname, sp])

  const closeTask = useCallback(() => {
    const q = new URLSearchParams(sp.toString())
    q.delete('task')
    const s = q.toString()
    router.push(s ? `${pathname}?${s}` : pathname, { scroll: false })
  }, [router, pathname, sp])

  const value: Ctx = {
    me, team, projects, refreshProjects,
    member: id => team.find(m => m.id === id),
    openTask, closeTask, taskId,
    version, bump: () => setVersion(v => v + 1),
    unread, setUnread,
  }
  return <PmsCtx.Provider value={value}>{children}</PmsCtx.Provider>
}
