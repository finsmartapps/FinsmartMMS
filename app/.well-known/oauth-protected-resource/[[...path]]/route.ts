// Tells Claude where to sign in for the ABM Engagement connector. Public information only.
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const origin = process.env.NODE_ENV === 'production' ? 'https://finsmarthq.vercel.app' : new URL(req.url).origin
  return Response.json({
    resource: `${origin}/api/engagement/mcp`, resource_name: 'Finsmart ABM Engagement',
    authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '')}/auth/v1`], bearer_methods_supported: ['header'],
  }, { headers: { 'Access-Control-Allow-Origin': '*' } })
}
