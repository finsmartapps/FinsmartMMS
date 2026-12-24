import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: meetings, error } = await supabase
    .from('meetings')
    .select('*')
    .eq('user_id', user.id)
    .order('meeting_date', { ascending: false })
    .order('meeting_time', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ meetings })
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { first_name, last_name, company_name, company_size, meeting_date, meeting_time, timezone, lead_source, notes } = body

  if (!first_name?.trim() || !last_name?.trim() || !company_name?.trim() || !meeting_date || !meeting_time || !timezone) {
    return NextResponse.json({ error: 'Required fields missing.' }, { status: 400 })
  }


  const { data, error } = await supabase
    .from('meetings')
    .insert({
      user_id: user.id,
      first_name: first_name.trim(),
      last_name: last_name.trim(),
      company_name: company_name.trim(),
      company_size: company_size || null,
      meeting_date,
      meeting_time,
      timezone,
      lead_source: lead_source || null,
      notes: notes?.trim() || null,
      outcome: null,
    })
    .select('*')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ meeting: data })
}

export async function PATCH(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { id, first_name, last_name, company_name, company_size, meeting_date, meeting_time, timezone, lead_source, notes, outcome, result } = body

  if (!id) return NextResponse.json({ error: 'ID required.' }, { status: 400 })

  // Allow outcome-only or result-only PATCH (no required fields needed)
  const isQuickPatch = (outcome !== undefined || result !== undefined) && !first_name && !last_name && !company_name && !meeting_date && !meeting_time && !timezone

  if (!isQuickPatch && (!first_name?.trim() || !last_name?.trim() || !company_name?.trim() || !meeting_date || !meeting_time || !timezone)) {
    return NextResponse.json({ error: 'Required fields missing.' }, { status: 400 })
  }

  const VALID_OUTCOMES = ['completed', 'cancelled', 'rescheduled', 'closed_won', null]
  if (outcome !== undefined && !VALID_OUTCOMES.includes(outcome)) {
    return NextResponse.json({ error: 'Invalid outcome value.' }, { status: 400 })
  }

  const VALID_RESULTS = ['converted_opportunity', 'future_followup', 'lost', null]
  if (result !== undefined && !VALID_RESULTS.includes(result)) {
    return NextResponse.json({ error: 'Invalid result value.' }, { status: 400 })
  }

  let updatePayload: Record<string, unknown>

  if (isQuickPatch) {
    updatePayload = {
      ...(outcome !== undefined ? { outcome: outcome ?? null } : {}),
      ...(result !== undefined ? { result: result ?? null } : {}),
    }
  } else {
    updatePayload = {
      first_name: first_name.trim(),
      last_name: last_name.trim(),
      company_name: company_name.trim(),
      company_size: company_size || null,
      meeting_date,
      meeting_time,
      timezone,
      lead_source: lead_source || null,
      notes: notes?.trim() || null,
      ...(outcome !== undefined ? { outcome: outcome ?? null } : {}),
    }
  }

  const { data, error } = await supabase
    .from('meetings')
    .update(updatePayload)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Meeting not found or access denied.' }, { status: 404 })
  return NextResponse.json({ meeting: data })
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'ID required.' }, { status: 400 })

  const { error } = await supabase
    .from('meetings')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
