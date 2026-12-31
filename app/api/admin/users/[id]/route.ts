import { NextRequest, NextResponse } from 'next/server'
import { managerAccess, PERMISSIONS, ROLES } from '@/lib/permissions'
import { createClient, createAdminClient, createAuthAdminClient } from '@/lib/supabase/server'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { user: null, db: null, authAdmin: null }
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()
  if (profile?.role !== 'admin' && profile?.role !== 'manager') return { user: null, db: null, authAdmin: null }
  const db = await createAdminClient()
  const authAdmin = createAuthAdminClient()
  return { user, db, authAdmin }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, db } = await requireAdmin()
  if (!user || !db) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { id } = await params
  if (!id) return NextResponse.json({ error: 'ID required.' }, { status: 400 })

  const body = await req.json()
  const updates: Record<string, unknown> = {}

  if ('role' in body) {
    if (!ROLES.includes(body.role)) {
      return NextResponse.json({ error: 'Invalid role.' }, { status: 400 })
    }
    updates.role = body.role
  }

  if ('is_active' in body) updates.is_active = Boolean(body.is_active)

  for (const col of ['has_sales','has_marketing','has_warehouse','has_advocacy','has_ms_social','has_account_pursuit','has_engagement','has_pms','has_ai_visibility']) {
    if (col in body) updates[col] = Boolean(body[col])
  }

  if (Array.isArray(body.permissions)) updates.permissions = PERMISSIONS.map(p => p.key).filter(k => body.permissions.includes(k))

  // Nobody can lock themselves out by accident
  if (id === user.id && (updates.is_active === false || ('role' in updates && updates.role !== 'manager'))) {
    return NextResponse.json({ error: 'You cannot remove your own manager access. Ask the other manager to do it.' }, { status: 400 })
  }

  // Managers always have everything
  const { data: target } = await db.from('profiles').select('role').eq('id', id).maybeSingle()
  if ((updates.role ?? target?.role) === 'manager') Object.assign(updates, managerAccess())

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
