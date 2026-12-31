import { NextRequest, NextResponse } from 'next/server'
import { PERMISSIONS } from '@/lib/permissions'
import { createClient, createAdminClient, createAuthAdminClient } from '@/lib/supabase/server'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { user: null, db: null, authAdmin: null, isAdmin: false }
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()
  if (profile?.role !== 'admin' && profile?.role !== 'manager') return { user: null, db: null, authAdmin: null, isAdmin: false }
  const db = await createAdminClient()
  const authAdmin = createAuthAdminClient()
  return { user, db, authAdmin, isAdmin: profile.role === 'admin' }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, db, isAdmin } = await requireAdmin()
  if (!user || !db) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID required.' }, { status: 400 })

  const body = await req.json()
  const updates: Record<string, unknown> = {}

  const VALID_ROLES = ['admin', 'manager', 'telecaller', 'warehouse_user', 'employee']

  if ('role' in body) {
    if (!VALID_ROLES.includes(body.role)) {
      return NextResponse.json({ error: 'Invalid role.' }, { status: 400 })
    }
    if (body.role === 'admin' && !isAdmin) {
      const { data: target } = await db.from('profiles').select('role').eq('id', id).maybeSingle()
      if (target?.role !== 'admin') return NextResponse.json({ error: 'Only an admin can make someone an admin.' }, { status: 403 })
    }
    updates.role = body.role
  }

  if ('is_active' in body) updates.is_active = Boolean(body.is_active)

  for (const col of ['has_sales','has_marketing','has_warehouse','has_advocacy','has_ms_social','has_account_pursuit','has_engagement','has_pms','has_ai_visibility']) {
    if (col in body) updates[col] = Boolean(body[col])
  }

  if (Array.isArray(body.permissions)) updates.permissions = PERMISSIONS.map(p => p.key).filter(k => body.permissions.includes(k))

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'No valid fields to update.' }, { status: 400 })
  }

  const { error } = await db
    .from('profiles')
    .update(updates)
    .eq('id', id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, authAdmin } = await requireAdmin()
  if (!user || !authAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID required.' }, { status: 400 })

  if (id === user.id) {
    return NextResponse.json({ error: 'You cannot delete your own account.' }, { status: 400 })
  }

  const supabase = await createClient()
  const { data: gone } = await supabase.from('profiles').select('name').eq('id', id).maybeSingle()
  const { error } = await authAdmin.auth.admin.deleteUser(id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await supabase.rpc('log_admin_action', { p_kind: 'delete', p_item: 'user', p_label: gone?.name ?? 'Unknown user' })

  return NextResponse.json({ success: true })
}
