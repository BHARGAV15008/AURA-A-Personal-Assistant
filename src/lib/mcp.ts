import { executeTool, getAllToolDescriptors } from './tools';
import { runSecurityConnector, SECURITY_CONNECTORS } from './security/connectors';

export interface McpRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export function getMcpToolCatalog(userId = 'default') {
  const core = getAllToolDescriptors(userId).map((t) => ({
    name: t.name,
    description: `[${t.category} | T${t.tier}] ${t.description}`,
    inputSchema: t.parameters,
  }));

  const sec = SECURITY_CONNECTORS.map((c) => ({
    name: `sec_${c.name}`,
    description: `[security.${c.lane} | T${c.tier} | ROE-gated | ${c.executionMode}] ${c.description}`,
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'Authorized target inside active ROE scope' },
        recordType: { type: 'string' },
      },
      required: ['target'],
    },
  }));

  return [...core, ...sec];
}

export async function handleMcpRpc(body: McpRequest): Promise<{ status: number; payload: Record<string, unknown> }> {
  const id = body.id ?? null;
  const method = String(body.method ?? '').trim();

  if (method === 'initialize') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: { name: 'aura-mcp-bridge', version: '2.0.0' },
          capabilities: { tools: { listChanged: false } },
        },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: { tools: getMcpToolCatalog() },
      },
    };
  }

  if (method === 'tools/call') {
    const params = body.params ?? {};
    const name = String(params.name ?? '').trim();
    const args = (params.arguments as Record<string, unknown>) ?? {};

    if (!name) {
      return {
        status: 400,
        payload: { jsonrpc: '2.0', id, error: { code: -32602, message: 'Tool name is required.' } },
      };
    }

    const result = name.startsWith('sec_')
      ? await runSecurityConnector(name.slice(4), {
          target: typeof args.target === 'string' ? args.target : undefined,
          recordType: typeof args.recordType === 'string' ? args.recordType : undefined,
        })
      : await executeTool(name, args, 'mcp-bridge', 'default');

    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          isError: !result.ok,
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
        },
      },
    };
  }

  return {
    status: 400,
    payload: {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${method}` },
    },
  };
}
