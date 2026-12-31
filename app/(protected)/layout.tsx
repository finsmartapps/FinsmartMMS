import { redirect } from 'next/navigation'
import { hasAiVisibility } from '@/lib/ai-visibility/access'
import { can, isQueueOnly, MODULE_KEYS } from '@/lib/permissions'
import { createClient } from '@/lib/supabase/server'
import { ActivityBeacon } from '@/components/ActivityBeacon'
import { Sidebar } from '@/components/layout/Sidebar'

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (!profile || !profile.is_active) redirect('/login')

  // Outside warehouse partners get a clean full-screen queue without the menu
  const queueOnly = isQueueOnly(profile)
  if (queueOnly && !MODULE_KEYS.some(k => k !== 'has_warehouse' && profile[k])) {
    return <div className="min-h-screen bg-slate-50"><ActivityBeacon />{children}</div>
  }

  const aiVisibilityOnly = !profile.has_marketing && await hasAiVisibility(supabase, user.id)

  return (
    <div className="flex min-h-screen bg-[#F5F5F7]">
      <ActivityBeacon />
      <Sidebar
        userName={profile.name}
        salesRole={profile.role}
        canManageMissions={can(profile, 'advocacy.manage')}
        canReviewPosts={can(profile, 'ms_social.review')}
        canSeeEngagementActivity={can(profile, 'engagement.activity')}
        hasSales={profile.has_sales}
        hasMarketing={profile.has_marketing}
        hasAiVisibility={aiVisibilityOnly}
        hasWarehouse={profile.has_warehouse ?? false}
        hasAdvocacy={profile.has_advocacy ?? false}
        hasMsSocial={profile.has_ms_social ?? false}
        hasAccountPursuit={profile.has_account_pursuit ?? false}
        hasEngagement={profile.has_engagement ?? false}
        hasPms={profile.has_pms ?? false}
        warehouseQueueOnly={queueOnly}
      />
      <div className="flex-1 min-w-0 overflow-y-auto pt-14 md:pt-0">
        {children}
      </div>
    </div>
  )
}
