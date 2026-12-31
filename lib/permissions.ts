// Two roles only. Managers can open and do everything. Employees get the modules and permissions switched on for them in
// Admin > Users & Access (profiles.has_* and profiles.permissions). The database applies the same rules: module_access() in supabase/permissions.sql.
export const ROLES = ['manager', 'employee'] as const
export const MODULE_KEYS = ['has_sales', 'has_marketing', 'has_warehouse', 'has_advocacy', 'has_ms_social', 'has_account_pursuit', 'has_engagement', 'has_pms'] as const

export const PERMISSIONS = [
  { key: 'warehouse.queue_only', module: 'has_warehouse', label: 'Shipment queue only (for outside partners)', short: 'Shipment queue only' },
  { key: 'advocacy.manage', module: 'has_advocacy', label: 'Create and edit missions', short: 'Manages missions' },
  { key: 'ms_social.review', module: 'has_ms_social', label: 'See and approve everyone’s posts', short: 'Approves posts' },
  { key: 'engagement.activity', module: 'has_engagement', label: 'See team activity', short: 'Sees team activity' },
] as const
type Key = typeof PERMISSIONS[number]['key']
export type Permission = Exclude<Key, 'warehouse.queue_only'>   // that one is a limit, see isQueueOnly

export const isBoss = (role?: string | null) => role === 'manager' || role === 'admin'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Person = Record<string, any> | null | undefined
/** The switch is on and so is the module it belongs to. */
export const hasSwitch = (p: Person, key: Key) => !!p && !!p[PERMISSIONS.find(x => x.key === key)!.module] && !!p.permissions?.includes(key)

export const can = (p: Person, key: Permission) => isBoss(p?.role) || hasSwitch(p, key)

/** Outside warehouse partners: they see the shipment queue and no other Warehouse page. */
export const isQueueOnly = (p: Person) => !isBoss(p?.role) && hasSwitch(p, 'warehouse.queue_only')

/** Known permissions only, and only for modules the person has. */
export const cleanPermissions = (list: unknown, person: Person): string[] =>
  Array.isArray(list) ? PERMISSIONS.filter(x => list.includes(x.key) && person?.[x.module]).map(x => x.key) : []

/** What is saved for a manager: every module on, no separate permissions needed. */
export const managerAccess = () => ({ ...Object.fromEntries(MODULE_KEYS.map(k => [k, true])), has_ai_visibility: false, permissions: [] as string[] })
