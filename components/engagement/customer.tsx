'use client'

import { useEffect, useState } from 'react'
import { BadgeCheck } from 'lucide-react'

export interface Customers { firms: Set<string>; failed: boolean }
let shared: { at: number; load: Promise<Customers> } | null = null

function fetchCustomers(): Promise<Customers> {
  if (shared && Date.now() - shared.at < 600_000) return shared.load
  const load = fetch('/api/engagement/customers')
    .then(async r => { if (!r.ok) throw new Error(); return { firms: new Set<string>((await r.json()).firms), failed: false } })
    .catch(() => { shared = null; return { firms: new Set<string>(), failed: true } })
  shared = { at: Date.now(), load }
  return load
}

/** Firms that HubSpot marks as existing customers. Checked once and shared by every badge on the screen. */
export function useCustomers(): Customers {
  const [c, setC] = useState<Customers>({ firms: new Set(), failed: false })
  useEffect(() => { let live = true; void fetchCustomers().then(r => { if (live) setC(r) }); return () => { live = false } }, [])
  return c
}

export function CustomerBadge({ firmId }: { firmId: string | null | undefined }) {
  const { firms } = useCustomers()
  if (!firmId || !firms.has(firmId)) return null
  return <span className="ml-1.5 inline-flex items-center gap-1 whitespace-nowrap align-middle rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white"><BadgeCheck size={12} />Existing customer</span>
}

export function CustomerNotice({ firmId, firmName }: { firmId: string; firmName: string }) {
  const { firms, failed } = useCustomers()
  if (failed) return <p className="mb-4 text-[13px] text-amber-800">Could not check in HubSpot whether {firmName} is an existing customer.</p>
  if (!firms.has(firmId)) return null
  return <p className="mb-4 flex items-start gap-2 rounded-xl border-2 border-orange-500 bg-orange-50 px-3 py-2.5 text-[13.5px] text-orange-950"><BadgeCheck size={18} className="mt-0.5 flex-shrink-0 text-orange-600" /><span><b>{firmName} is an existing customer.</b> Do not approach them as a new prospect. Write as you would to a client.</span></p>
}

export function CustomerCheckFailed() {
  return useCustomers().failed ? <p className="mb-3 text-[13px] text-amber-800">Existing customers are not marked right now, because HubSpot could not be read. Refresh the page to try again.</p> : null
}
