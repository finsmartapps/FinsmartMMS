const hits = new Map<string, number[]>()

/**
 * True when this visitor has called `name` more than `max` times in `windowMs`.
 * Kept in memory, so each server instance counts on its own: it slows abuse down but is not a hard limit.
 */
export function tooMany(req: Request, name: string, max: number, windowMs: number) {
  const now = Date.now()
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const key = `${name}:${ip}`
  if (hits.size > 5000) hits.clear()
  const recent = (hits.get(key) ?? []).filter(t => t > now - windowMs)
  if (recent.length >= max) return true
  hits.set(key, [...recent, now])
  return false
}
