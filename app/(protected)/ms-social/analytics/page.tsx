import { redirect } from 'next/navigation'
import { can } from '@/lib/permissions'
import { createAuthAdminClient, createClient } from '@/lib/supabase/server'
import { MsSocialAnalyticsClient } from '@/components/ms-social/MsSocialAnalyticsClient'

export const revalidate = 0

export default async function MsSocialAnalyticsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (!can(profile, 'ms_social.review')) {
    redirect('/ms-social')
  }

  // Access is checked above. The server key is needed for author names, which only managers can read.
  const { data: postsRaw } = await createAuthAdminClient()
    .from('ms_social_posts')
    .select('*, creator:profiles!created_by(name)')
    .order('created_at', { ascending: false })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const posts = (postsRaw ?? []).map((p: any) => ({
    ...p,
    creator_name: p.creator?.name ?? null,
    creator: undefined,
  }))

  return <MsSocialAnalyticsClient posts={posts} />
}
