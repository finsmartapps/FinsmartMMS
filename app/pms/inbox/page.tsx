'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AtSign, Bell, MessageSquare, UserPlus } from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import type { Notification } from '@/lib/pms/types'
import { usePms } from '@/components/pms/PmsContext'
import { Avatar, Empty } from '@/components/pms/Bits'

const ICON = { assigned: UserPlus, comment: MessageSquare, mention: AtSign, due_soon: Bell }

export default function InboxPage() {
  const { me, member, projects, openTask, setUnread } = usePms()
  const router = useRouter()
  const db = useMemo(() => createClient(), [])
  const [items, setItems] = useState<Notification[]>([])
  const [loaded, setLoaded] = useState(false)
  const [gone, setGone] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await db.from('pms_notifications').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(100)
    const list = (data ?? []) as Notification[]
    setItems(list)
    setUnread(list.filter(n => !n.is_read).length)
    setLoaded(true)
  }, [db, me.id, setUnread])

  useEffect(() => { load() }, [load])

  const markAll = async () => { await db.from('pms_notifications').update({ is_read: true }).eq('user_id', me.id).eq('is_read', false); load() }

  // Opens the task inside its project, or the social media calendar for a post
  const open = async (n: Notification) => {
    setGone(null)
    if (!n.is_read) { db.from('pms_notifications').update({ is_read: true }).eq('id', n.id).then(() => load()) }

    const channel = n.message.match(/ as a collaborator on the (.+) post for \d/)?.[1]
    if (!n.task_id && channel) {
      const p = projects.find(x => x.kind === 'social' && x.name === channel)
      if (p) router.push(`/pms/projects/${p.id}`); else setGone(n.id)
      return
    }
    let q = db.from('pms_tasks').select('id, project_id')
    if (n.task_id) q = q.eq('id', n.task_id)
    else {
      // older notifications were saved without their task: find it by the title in the message
      const title = n.message.match(/"([\s\S]*)"$/)?.[1]
      if (!title) { setGone(n.id); return }
      q = q.eq('title', title).lte('created_at', n.created_at).order('created_at', { ascending: false })
    }
    const { data } = await q.limit(1)
    const t = (data as { id: string; project_id: string | null }[] | null)?.[0]
    if (!t) setGone(n.id)
    else if (t.project_id) router.push(`/pms/projects/${t.project_id}?task=${t.id}`)
    else openTask(t.id)
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Inbox</h1>
        {items.some(n => !n.is_read) && <button onClick={markAll} className="text-sm font-semibold text-red-600 hover:underline">Mark all as read</button>}
      </div>
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loaded && items.length === 0 && <Empty title="Nothing here yet" hint="Assignments, comments and @mentions show up here." />}
        {items.map(n => {
          const Icon = ICON[n.type]
          return (
            <button
              key={n.id}
              onClick={() => open(n)}
              className={`flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-0 hover:bg-slate-50 ${n.is_read ? '' : 'bg-red-50/40'}`}
            >
              <Avatar m={member(n.actor_id)} size={30} />
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${n.is_read ? 'text-slate-600' : 'font-semibold text-slate-900'}`}>{n.message}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500"><Icon size={11} />{formatDistanceToNow(parseISO(n.created_at), { addSuffix: true })}</p>
                {gone === n.id && <p className="mt-1 text-xs font-semibold text-red-600">This was deleted or renamed, so it cannot be opened from here.</p>}
              </div>
              {!n.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
