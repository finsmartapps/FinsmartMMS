import { createClient } from '@/lib/supabase/server'
import { applyEventStatusRule } from '@/lib/leads'
import CplView from '@/components/marketing/cpl/view'
import type { CplLead } from '@/lib/cpl/calc'

export const metadata = { title: 'CPL Calculation' }

export default async function CplPage() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('leads')
    .select('lead_date,lead_source,lead_status,lead_stage,successful_meetings,meeting_outcome,closed_date,closed_hours,mrr_value,one_time_revenue,data_source,email,name,company_name,seat_type,assigned_to')
    .limit(5000)
  const leads = ((data ?? []) as CplLead[]).map(applyEventStatusRule)
  return <CplView leads={leads} />
}
