import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { engagementServer } from '@/lib/engagement/connector'
import { connectorAccess } from '@/lib/engagement/connector-auth'

// Claude connector for ABM Engagement. Each person signs in with their own account (see app/oauth/consent).
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const origin = (req: Request) => process.env.NODE_ENV === 'production' ? 'https://finsmarthq.vercel.app' : new URL(req.url).origin

export async function POST(req: Request) {
  const access = await connectorAccess(req)
  if ('status' in access) {
    const headers: Record<string, string> = access.status === 401 ? { 'WWW-Authenticate': `Bearer resource_metadata="${origin(req)}/.well-known/oauth-protected-resource/api/engagement/mcp"` } : {}
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: access.message } }, { status: access.status, headers })
  }
  const server = engagementServer(access.db, access.me, origin(req))
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })   // no session kept between calls
  await server.connect(transport)
  return transport.handleRequest(req)
}

const notAllowed = () => new Response(null, { status: 405, headers: { Allow: 'POST' } })
export { notAllowed as GET, notAllowed as DELETE }
