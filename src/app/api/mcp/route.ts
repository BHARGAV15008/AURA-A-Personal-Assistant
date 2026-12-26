import { getMcpToolCatalog, handleMcpRpc, type McpRequest } from '@/lib/mcp';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({
    bridge: 'aura-mcp-bridge',
    protocol: 'JSON-RPC 2.0 / MCP 2025-03-26',
    peers: ['TerraRoot3/OpenUltron', 'ultron-voice'],
    toolCount: getMcpToolCatalog().length,
    tools: getMcpToolCatalog(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as McpRequest;
  const { status, payload } = await handleMcpRpc(body);
  return Response.json(payload, { status });
}
