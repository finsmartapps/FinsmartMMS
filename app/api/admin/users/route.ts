import { NextRequest, NextResponse } from 'next/server'
import { cleanPermissions } from '@/lib/permissions'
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
  const db = await createAdminClient()         // service role — bypasses RLS for DB queries
  const authAdmin = createAuthAdminClient()    // standard client — exposes auth.admin.*
  return { user, db, authAdmin, isAdmin: profile.role === 'admin' }
}

export async function GET() {
  const { user, db, isAdmin } = await requireAdmin()
  if (!user || !db) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { data: users, error } = await db
    .from('profiles')
    .select('*')
    .order('name')

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ users, isAdmin })
}

export async function POST(req: NextRequest) {
  const { user, db, authAdmin, isAdmin } = await requireAdmin()
  if (!user || !db || !authAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { name, email, password, role, has_sales, has_marketing, has_warehouse, has_advocacy, has_ms_social, has_account_pursuit, has_engagement, has_pms, has_ai_visibility, permissions: wanted } = await req.json()
  const permissions = cleanPermissions(wanted, { has_advocacy, has_ms_social, has_engagement })

  if (!name?.trim() || !email?.trim() || !password?.trim()) {
    return NextResponse.json({ error: 'Name, email and password are required.' }, { status: 400 })
  }
  if (password.length < 6) {
    return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 })
  }
  if (!['admin', 'manager', 'telecaller', 'warehouse_user', 'employee'].includes(role)) {
    return NextResponse.json({ error: 'Invalid role.' }, { status: 400 })
  }
  if (role === 'admin' && !isAdmin) return NextResponse.json({ error: 'Only an admin can add another admin.' }, { status: 403 })

  const { data: authData, error: authError } = await authAdmin.auth.admin.createUser({
    email: email.trim(),
    password,
    email_confirm: true,
    user_metadata: { name: name.trim(), role },
  })

  if (authError) return NextResponse.json({ error: authError.message }, { status: 400 })

  const { error: profileError } = await db
    .from('profiles')
    .insert({
      id: authData.user.id,
      name: name.trim(),
      email: email.trim(),
      role,
      has_sales: Boolean(has_sales),
      has_marketing: Boolean(has_marketing),
      has_warehouse: Boolean(has_warehouse),
      has_advocacy: Boolean(has_advocacy),
      has_ms_social: Boolean(has_ms_social),
      has_account_pursuit: Boolean(has_account_pursuit),
      has_engagement: Boolean(has_engagement),
      has_pms: Boolean(has_pms),
      has_ai_visibility: Boolean(has_ai_visibility),
      ...(permissions.length ? { permissions } : {}),
    })

  if (profileError) {
    await authAdmin.auth.admin.deleteUser(authData.user.id)
    return NextResponse.json({ error: profileError.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
