/** Who may create and edit Advocacy missions: managers, admins and the Marketing team, but not sales reps who also have Marketing. Same rule as module_access() in the database. */
export const canManageMissions = (p: { role?: string | null; has_marketing?: boolean | null } | null | undefined) =>
  !!p && (p.role === 'manager' || p.role === 'admin' || (!!p.has_marketing && p.role !== 'telecaller'))
