import { redirect } from 'next/navigation'
import { hasAiVisibility } from '@/lib/ai-visibility/access'
import { isBoss } from '@/lib/permissions'
import { createClient } from '@/lib/supabase/server'

export default async function RootPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, has_sales, has_marketing, has_warehouse, has_advocacy, has_ms_social, has_account_pursuit, has_engagement, has_pms')
    .eq('id', user.id)
    .single()

  if (!profile) redirect('/login')

  if (profile.has_sales) {
    if (isBoss(profile.role)) redirect('/sales/manager')
    else redirect('/sales/telecaller')
  }
  if (profile.has_marketing) redirect('/marketing')
  if (profile.has_warehouse) redirect('/warehouse')
  if (profile.has_advocacy) redirect('/advocacy')
  if (profile.has_ms_social) redirect('/ms-social')
  if (profile.has_account_pursuit) redirect('/account-pursuit')
  if (profile.has_engagement) redirect('/engagement')
  if (await hasAiVisibility(supabase, user.id)) redirect('/ai-visibility')
  if (profile.has_pms) redirect('/pms')

  redirect('/login')
}
