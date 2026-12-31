// Permissions inside a module, switched on per person in Admin > Users & Access (profiles.permissions).
// Managers and admins always have all of them. The database applies the same rules: module_access() in supabase/permissions.sql.
export const PERMISSIONS = [
  { key: 'advocacy.manage', module: 'has_advocacy', moduleLabel: 'Advocacy', label: 'Create and edit missions', short: 'Manages missions' },
  { key: 'ms_social.review', module: 'has_ms_social', moduleLabel: 'MS Social', label: 'See and approve everyone’s posts', short: 'Approves posts' },
  { key: 'engagement.activity', module: 'has_engagement', moduleLabel: 'ABM Engagement', label: 'See team activity', short: 'Sees team activity' },
] as const
export type Permission = typeof PERMISSIONS[number]['key']

export const isBoss = (role?: string | null) => role === 'manager' || role === 'admin'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Person = Record<string, any> | null | undefined
export function can(p: Person, key: Permission): boolean {
  if (!p) return false
  if (isBoss(p.role)) return true
  // Before supabase/permissions.sql has been run there is no permissions column: Marketing people who are not sales reps manage missions.
  if (!p.permissions) return key === 'advocacy.manage' && !!p.has_marketing && p.role !== 'telecaller'
  return !!p[PERMISSIONS.find(x => x.key === key)!.module] && p.permissions.includes(key)
}

/** Known permissions only, and only for modules the person has. */
export const cleanPermissions = (list: unknown, person: Person): string[] =>
  Array.isArray(list) ? PERMISSIONS.filter(x => list.includes(x.key) && person?.[x.module]).map(x => x.key) : []
