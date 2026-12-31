'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Loader2, X, Copy, Check, ExternalLink, AlertTriangle } from 'lucide-react'
import { can } from '@/lib/permissions'
import { createClient } from '@/lib/supabase/client'
import { addWorkingDays, safeUrl, todayIST, type Option, type Team } from '@/lib/engagement/core'

export const inputCls = 'w-full border border-[#D1D1D6] rounded-xl px-3 py-2 text-[13px] text-[#1D1D1F] bg-white placeholder-[#8E8E93] focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/15 transition'
export const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed'
export const primary = `${btn} bg-violet-600 text-white hover:bg-violet-700`
export const secondary = `${btn} border border-[#D1D1D6] bg-white text-[#1D1D1F] hover:border-violet-400 hover:text-violet-700`

export interface Me { id: string; name: string; isManager: boolean; canSeeActivity: boolean }
export interface Person { id: string; name: string }
export interface Ctx { me: Me; team: Team; people: Person[] }

/** Who is signed in, who does what, and who can be given a reminder. */
export function useCtx() {
  const [ctx, setCtx] = useState<Ctx | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    void (async () => {
      const db = createClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) { if (live) setError('Please sign in again.'); return }
      const [p, s, t] = await Promise.all([
        db.from('profiles').select('*').eq('id', user.id).single(),
        db.from('eng_settings').select('approver_id, engager_id, researcher_id').eq('id', 1).single(),
        db.rpc('eng_team'),
      ])
      if (!live) return
      const e = p.error ?? s.error ?? t.error
      if (e) { setError(e.message); return }
      setCtx({ me: { id: user.id, name: p.data!.name, isManager: ['manager', 'admin'].includes(p.data!.role ?? ''), canSeeActivity: can(p.data, 'engagement.activity') }, team: s.data as Team, people: (t.data ?? []) as Person[] })
    })()
    return () => { live = false }
  }, [])
  return { ctx, error }
}

export function Page({ title, sub, actions, children, wide }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <main className={`${wide ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 sm:px-6 py-7`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold text-[#1D1D1F] leading-tight">{title}</h1>
          {sub && <div className="text-[13px] text-[#6E6E73] mt-1">{sub}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </main>
  )
}
export const Card = ({ title, hint, right, children, className = '' }: { title?: string; hint?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`bg-white border border-[#E5E5EA] rounded-2xl p-4 sm:p-5 ${className}`}>
    {(title || right) && (
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>{title && <h2 className="text-[14px] font-bold text-[#1D1D1F]">{title}</h2>}{hint && <p className="text-[12px] text-[#6E6E73] mt-0.5">{hint}</p>}</div>
        {right}
      </div>
    )}
    {children}
  </section>
)
export const Loading = () => <div role="status" aria-label="Loading" className="flex justify-center py-20"><Loader2 size={22} className="animate-spin text-violet-600" /></div>
export const Empty = ({ children }: { children: ReactNode }) => <p className="text-center text-[13px] text-[#6E6E73] py-8">{children}</p>
export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] text-rose-800"><AlertTriangle size={15} className="mt-0.5 flex-shrink-0" /><span>{children}</span></p>
}
export function Tag({ list, value }: { list: Option[]; value: string | null }) {
  const o = list.find(x => x.value === value)
  return o ? <span className={`inline-flex whitespace-nowrap items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${o.cls ?? 'bg-slate-100 text-slate-700'}`}>{o.label}</span> : null
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="block text-[12px] font-semibold text-[#48484A] mb-1">{label}</span>{children}{hint && <span className="block text-[11.5px] text-[#6E6E73] mt-1">{hint}</span>}</label>
}
export function Select({ list, value, onChange, blank, label, className = '', disabled }: { list: Option[]; value: string; onChange: (v: string) => void; blank?: string; label?: string; className?: string; disabled?: boolean }) {
  return (
    <select aria-label={label} disabled={disabled} value={value} onChange={e => onChange(e.target.value)} className={`${inputCls} ${className}`}>
      {blank !== undefined && <option value="">{blank}</option>}
      {list.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}
export function OutLink({ href, children }: { href: string | null | undefined; children: ReactNode }) {
  const url = safeUrl(href)
  return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-violet-700 font-medium hover:underline">{children}<ExternalLink size={12} /></a> : null
}
export function CopyButton({ text, label = 'Copy text' }: { text: string; label?: string }) {
  const [state, setState] = useState<'' | 'ok' | 'fail'>('')
  return (
    <button type="button" className={secondary} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setState('ok') } catch { setState('fail') }
      setTimeout(() => setState(''), 2500)
    }}>{state === 'ok' ? <Check size={14} /> : <Copy size={14} />}{state === 'ok' ? 'Copied' : state === 'fail' ? 'Could not copy' : label}</button>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); onClose() }}
      className="m-auto w-[min(560px,calc(100vw-24px))] max-h-[88vh] overflow-y-auto rounded-2xl p-0 shadow-2xl backdrop:bg-black/40">
      <div className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[16px] font-bold text-[#1D1D1F]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-[#6E6E73] hover:bg-[#F5F5F7]"><X size={17} /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export interface NextStep { action: string; date: string; owner: string }
export function NextStepFields({ value, onChange, people }: { value: NextStep; onChange: (v: NextStep) => void; people: Person[] }) {
  const today = todayIST()
  return (
    <div className="space-y-3">
      <Field label="Next action"><input className={inputCls} value={value.action} placeholder="For example: check if they accepted" onChange={e => onChange({ ...value, action: e.target.value })} /></Field>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Date">
          <input type="date" className={inputCls} value={value.date} onChange={e => onChange({ ...value, date: e.target.value })} />
          <span className="flex flex-wrap gap-1.5 mt-1.5">
            {([['Today', 0], ['+1 day', 1], ['+3 days', 3], ['+1 week', 5]] as const).map(([l, n]) => (
              <button key={l} type="button" onClick={() => onChange({ ...value, date: addWorkingDays(today, n) })} className="text-[11.5px] font-medium px-2 py-1 rounded-lg border border-[#D1D1D6] text-[#48484A] hover:border-violet-400 hover:text-violet-700">{l}</button>
            ))}
          </span>
        </Field>
        <Field label="Who gets the reminder"><Select list={people.map(p => ({ value: p.id, label: p.name }))} value={value.owner} onChange={owner => onChange({ ...value, owner })} blank="Choose a person" /></Field>
      </div>
    </div>
  )
}
