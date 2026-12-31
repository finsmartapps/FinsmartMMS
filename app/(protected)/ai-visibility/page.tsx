import { redirect } from 'next/navigation'
import AiVisibilityView from '@/components/marketing/ai-visibility/view'
import { hasAiVisibility } from '@/lib/ai-visibility/access'
import { createClient } from '@/lib/supabase/server'

export const metadata = { title: 'AI Visibility' }

// The same tool as Marketing > AI Visibility, for people who have only this and not the rest of Marketing.
export default async function AiVisibilityOnlyPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!await hasAiVisibility(supabase, user.id)) redirect('/')
  return <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7"><AiVisibilityView /></div>
}
