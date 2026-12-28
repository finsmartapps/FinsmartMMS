'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Project } from '@/lib/pms/types'
import { usePms } from './PmsContext'

// Permanent delete. Tasks, sections, comments and posts go with the project (database cascade),
// so a project that has anything in it needs its name typed first.
export function DeleteProject({ project }: { project: Project }) {
  const { refreshProjects } = usePms()
  const db = useMemo(() => createClient(), [])
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<number | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const social = project.kind === 'social'
  const noun = social ? 'channel' : 'project'

  useEffect(() => {
    if (!open) return
    let live = true
    db.from(social ? 'pms_social_posts' : 'pms_tasks').select('id', { count: 'exact' }).eq('project_id', project.id).limit(1)
      .then(({ count, error }: { count: number | null; error: unknown }) => {
        if (!live) return
        if (error || count === null) setErr('Could not check what is inside. Close this and try again.')
        else setItems(count)
      })
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { live = false; window.removeEventListener('keydown', onKey) }
  }, [open, db, project.id, social])

  const ready = items === 0 || (items !== null && typed.trim().toLowerCase() === project.name.trim().toLowerCase())

  const remove = async () => {
    if (!ready || busy) return
    setBusy(true)
    setErr('')
    const { data, error } = await db.from('pms_projects').delete().eq('id', project.id).select('id')
    if (error || !data?.length) { setBusy(false); setErr('Could not delete it. Please try again.'); return }
    router.push('/pms')
    await refreshProjects()
  }

  return (
    <>
      <button onClick={() => { setItems(null); setTyped(''); setErr(''); setOpen(true) }} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600" title={`Delete ${noun}`} aria-label={`Delete ${noun}`}>
        <Trash2 size={16} />
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4" onClick={() => !busy && setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label={`Delete ${noun}`} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <h2 className="text-lg font-semibold text-slate-900">Delete “{project.name}”?</h2>
            {items === null && !err && <p className="mt-2 text-sm text-slate-500">Checking what is inside…</p>}
            {items === 0 && <p className="mt-2 text-sm text-slate-600">This {noun} is empty. It will be deleted for everyone and cannot be recovered.</p>}
            {!!items && (
              <>
                <p className="mt-2 text-sm text-slate-600">
                  <b className="text-red-600">{items} {social ? (items === 1 ? 'post' : 'posts') : (items === 1 ? 'task' : 'tasks')}</b> will be deleted with it{social ? '' : ', including comments and completed work'}. This is for everyone and cannot be undone. To keep the work, archive it instead.
                </p>
                <label className="mt-4 block text-xs font-semibold text-slate-600">Type <b className="text-slate-900">{project.name}</b> to confirm
                  <input autoFocus value={typed} onChange={e => setTyped(e.target.value)} onKeyDown={e => e.key === 'Enter' && remove()}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100" />
                </label>
              </>
            )}
            {err && <p className="mt-3 text-xs text-red-600">{err}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setOpen(false)} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={remove} disabled={!ready || busy} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40">{busy ? 'Deleting…' : 'Delete'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
