import { AGENT_CATALOG, AGENT_GROUPS, catalogCounts } from '@/lib/agent-catalog';
import { ARSENAL_TOOL_COUNT } from '@/lib/arsenal-data';
import { arsenalBridgePath } from '@/lib/arsenal';
import fs from 'node:fs';

export const runtime = 'nodejs';

/**
 * Read-only catalog of the 50 grouped specialist agents (30 Cyber & Ethical
 * Hacking + 17 AI/ML + 3 Core) across 11 domain groups, plus the count of
 * Python-backed Cyber/AI-ML arsenal tools.
 */
export async function GET() {
  const groupCounts = AGENT_GROUPS.map((g) => ({
    ...g,
    agentCount: AGENT_CATALOG.filter((a) => a.group === g.label).length,
  }));
  return Response.json({
    agents: AGENT_CATALOG.map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      category: a.category,
      group: a.group,
      accent: a.accent,
      topology: a.topology,
      preferredModel: a.preferredModel,
      tools: a.tools,
    })),
    groups: groupCounts,
    counts: {
      ...catalogCounts(),
      arsenalTools: ARSENAL_TOOL_COUNT,
      arsenalBridgeAvailable: fs.existsSync(arsenalBridgePath()),
    },
  });
}
