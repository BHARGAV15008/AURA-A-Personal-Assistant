export type GraphNodeKind = 'system' | 'group' | 'software' | 'process' | 'activity';
export type GraphImpact = 'critical' | 'warn' | 'safe';
export type GraphLinkKind = 'hierarchy' | 'instance' | 'parent' | 'runtime';

export interface GraphNode {
  id: string;
  label: string;
  sublabel?: string;
  kind: GraphNodeKind;
  category: string;
  groupId?: string;
  parentId?: string;
  iconUrl?: string;
  color?: string;
  appKey?: string;
  pid?: number;
  ppid?: number;
  cpuPct?: number;
  memPct?: number;
  rssMb?: number;
  user?: string;
  state?: string;
  status?: 'running' | 'sleeping' | 'zombie' | 'unknown' | 'active' | 'completed' | 'failed';
  command?: string;
  instances?: number;
  totalCpuPct?: number;
  totalRssMb?: number;
  impact: GraphImpact;
  impactSummary?: string;
  needs: string[];
  pros: string[];
  cons: string[];
  meta?: Record<string, string | number | boolean | undefined>;
  createdAt?: string;
  isSelf?: boolean;
}

export interface GraphLink {
  id: string;
  source: string;
  target: string;
  kind: GraphLinkKind;
  impact: GraphImpact;
  label?: string;
  reason?: string;
}

export interface GraphGroupSummary {
  id: string;
  key: string;
  label: string;
  color: string;
  count: number;
  processCount: number;
  softwareCount: number;
  activityCount: number;
}

export interface SystemGraphPayload {
  generatedAt: string;
  scanMs: number;
  system: {
    hostname: string;
    platform: string;
    distro: string;
    cpuCount: number;
    loadAvg: number[];
    totalMemMb: number;
    usedMemMb: number;
    uptimeSec: number;
    processCount: number;
    visibleProcessCount: number;
  };
  groups: GraphGroupSummary[];
  nodes: GraphNode[];
  links: GraphLink[];
  stats: {
    software: number;
    processes: number;
    activities: number;
    groups: number;
    linksCritical: number;
    linksWarn: number;
    linksSafe: number;
  };
}
