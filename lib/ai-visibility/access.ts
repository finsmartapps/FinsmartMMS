import type { SupabaseClient } from '@supabase/supabase-js'

/** AI Visibility on its own (profiles.has_ai_visibility), for people without the Marketing module. False until supabase/ai_visibility_access.sql has been run. */
export async function hasAiVisibility(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.from('profiles').select('has_ai_visibility').eq('id', userId).maybeSingle()
  return !!data?.has_ai_visibility
}
