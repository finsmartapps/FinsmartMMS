'use client'

import { useState } from 'react'
import * as XLSX from 'xlsx'
import { createClient } from '@/lib/supabase/client'
import { assignBatches, parseContacts, type ImportContact } from '@/lib/engagement/import'
import { ErrorNote, Field, inputCls, Modal, primary, secondary, Select } from './ui'

export function ImportDialog({ nextBatch, onClose, onSaved }: { nextBatch: number; onClose: () => void; onSaved: () => void }) {
  const [book, setBook] = useState<XLSX.WorkBook | null>(null)
  const [sheet, setSheet] = useState('')
  const [list, setList] = useState('')
  const [parsed, setParsed] = useState<{ contacts: ImportContact[]; skipped: string[] } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState('')

  function read(b: XLSX.WorkBook, name: string) {
    const r = parseContacts(XLSX.utils.sheet_to_json<unknown[]>(b.Sheets[name], { header: 1, blankrows: false, raw: false }))
    setSheet(name); setError(r.error ?? ''); setParsed(r.error ? null : r)
  }
  async function onFile(file?: File) {
    if (!file) return
    setResult(''); setParsed(null)
    try {
      const b = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' })
      setBook(b); setList(file.name.replace(/\.(xlsx?|csv)$/i, ''))
      read(b, b.SheetNames.find(n => /^(enriched )?contacts$|contacts$/i.test(n)) ?? b.SheetNames[0])
    } catch { setError('Could not read this file. Please choose an Excel or CSV file.') }
  }
  async function save() {
    if (!parsed) return
    setBusy(true); setError('')
    const db = createClient()
    const [f0, c0] = await Promise.all([db.from('eng_firms').select('id, name'), db.from('eng_contacts').select('email, name, firm_id')])
    if (f0.error || c0.error) { setError((f0.error ?? c0.error)!.message); setBusy(false); return }
    const firms = new Map(f0.data.map(f => [f.name.trim().toLowerCase(), f.id as string]))
    const emails = new Set(c0.data.map(c => c.email?.toLowerCase()).filter(Boolean)), names = new Set(c0.data.map(c => `${c.name.toLowerCase()}|${c.firm_id}`))
    const fresh = parsed.contacts.filter(c => !(c.email && emails.has(c.email)) && !names.has(`${c.name.toLowerCase()}|${firms.get(c.firm.toLowerCase())}`))
    const newFirms = [...new Map(fresh.filter(c => !firms.has(c.firm.toLowerCase())).map(c => [c.firm.toLowerCase(), { name: c.firm, state: c.state }])).values()]
    if (newFirms.length) {
      const { data, error: e } = await db.from('eng_firms').insert(newFirms).select('id, name')
      if (e) { setError(e.message); setBusy(false); return }
      data.forEach(f => firms.set(f.name.toLowerCase(), f.id))
    }
    if (fresh.length) {
      const { error: e } = await db.from('eng_contacts').insert(assignBatches(fresh, nextBatch).map(c => ({
        firm_id: firms.get(c.firm.toLowerCase()), name: c.name, title: c.title, role_group: c.role_group, linkedin_url: c.linkedin_url, email: c.email, phone: c.phone, location: c.location,
        source_list: list.trim() || null, batch: c.batch, priority: c.priority, status: c.hold ? 'on_hold' : 'active', status_note: c.hold,
      })))
      if (e) { setError(`${newFirms.length} firms were added, but the contacts were not: ${e.message}`); setBusy(false); return }
    }
    setBusy(false)
    setResult(`${fresh.length} contacts added, ${newFirms.length} new firms, ${parsed.contacts.length - fresh.length} already in the list.`)
    onSaved()
  }
  return (
    <Modal title="Import a contact list" onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      {result ? <><p role="status" className="text-[14px] text-[#1D1D1F] mb-4">{result}</p><div className="flex justify-end"><button className={primary} onClick={onClose}>Close</button></div></> : (
        <div className="space-y-4">
          <Field label="Excel or CSV file" hint="Needs a name column and a company column. Job title, email, LinkedIn, phone, city and ABM tier are read if they are there."><input type="file" accept=".xlsx,.xls,.csv" className={inputCls} onChange={e => void onFile(e.target.files?.[0])} /></Field>
          {book && <div className="grid sm:grid-cols-2 gap-3"><Field label="Sheet"><Select list={book.SheetNames.map(n => ({ value: n, label: n }))} value={sheet} onChange={n => read(book, n)} /></Field><Field label="Name of this list"><input className={inputCls} value={list} onChange={e => setList(e.target.value)} /></Field></div>}
          {parsed && <div className="rounded-xl bg-[#F9F9FB] border border-[#E5E5EA] p-3 text-[13px] text-[#1D1D1F]">
            <p><b>{parsed.contacts.length} contacts</b> at {new Set(parsed.contacts.map(c => c.firm.toLowerCase())).size} firms found. {parsed.contacts.filter(c => c.hold).length > 0 && `${parsed.contacts.filter(c => c.hold).length} are on hold. `}They go into batches of 20, starting with batch {nextBatch}.</p>
            {parsed.skipped.length > 0 && <p className="mt-1 text-amber-800">Skipped: {parsed.skipped.slice(0, 5).join('; ')}{parsed.skipped.length > 5 && ` and ${parsed.skipped.length - 5} more`}</p>}
          </div>}
          <div className="flex justify-end gap-2"><button className={secondary} onClick={onClose}>Cancel</button><button className={primary} disabled={!parsed?.contacts.length || busy} onClick={save}>{busy ? 'Adding…' : 'Add contacts'}</button></div>
        </div>
      )}
    </Modal>
  )
}
