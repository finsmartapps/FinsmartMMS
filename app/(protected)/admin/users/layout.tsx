import { redirect } from 'next/navigation'
import { isBoss } from '@/lib/permissions'
import { createClient } from '@/lib/supabase/server'

export default async function UsersLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!isBoss(profile?.role)) redirect('/')
  return <>{children}</>
}
