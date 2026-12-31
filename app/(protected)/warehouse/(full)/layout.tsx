import { redirect } from 'next/navigation'
import { isQueueOnly } from '@/lib/permissions'
import { createClient } from '@/lib/supabase/server'

/** Everything in Warehouse except the shipment queue. Outside partners with "Shipment queue only" are sent to the queue. */
export default async function FullWarehouseLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (isQueueOnly(profile)) redirect('/warehouse/queue')
  return <>{children}</>
}
