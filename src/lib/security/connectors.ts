import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { recordSecurityAudit, requireScope } from './roe';
import type { ExecutionBadge, PermissionTier, ToolResult } from '../types';

const execFileAsync = promisify(execFile);

export interface SecurityConnectorDescriptor {
  name: string;
  lane: 'recon' | 'web-network' | 'forensics' | 'cracking';
  description: string;
  tier: PermissionTier;
  executionMode: 'REAL_IF_BINARY' | 'SIMULATED';
  targetRequired: boolean;
}

export const SECURITY_CONNECTORS: SecurityConnectorDescriptor[] = [
  { name: 'dig', lane: 'recon', description: 'DNS lookup (A, AAAA, MX, TXT, NS)', tier: 0, executionMode: 'REAL_IF_BINARY', targetRequired: true },
  { name: 'whois', lane: 'recon', description: 'WHOIS domain/IP registration lookup', tier: 0, executionMode: 'REAL_IF_BINARY', targetRequired: true },
  { name: 'theHarvester', lane: 'recon', description: 'OSINT email, subdomain & host harvesting', tier: 1, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'sherlock', lane: 'recon', description: 'Username OSINT across public platforms', tier: 1, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'nmap', lane: 'web-network', description: 'Port & service discovery scan', tier: 1, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'nikto', lane: 'web-network', description: 'Web server misconfiguration & header check', tier: 1, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'nuclei', lane: 'web-network', description: 'Template-based vulnerability check', tier: 1, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'sqlmap', lane: 'web-network', description: 'SQL injection probe (read-only detection)', tier: 2, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'volatility3', lane: 'forensics', description: 'Memory image process & artifact analysis', tier: 1, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'binwalk', lane: 'forensics', description: 'Firmware image signature & entropy scan', tier: 0, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'exiftool', lane: 'forensics', description: 'Media & document metadata extraction', tier: 0, executionMode: 'SIMULATED', targetRequired: true },
  { name: 'hashcat', lane: 'cracking', description: 'Password hash audit lane (GPU job spec)', tier: 2, executionMode: 'SIMULATED', targetRequired: true },
];

async function tryBinary(bin: string, args: string[]): Promise<{ ok: boolean; stdout: string }> {
  try {
    const { stdout } = await execFileAsync(bin, args, { timeout: 8000 });
    return { ok: true, stdout: stdout.trim() };
  } catch {
    return { ok: false, stdout: '' };
  }
}

export async function runSecurityConnector(
  connectorName: string,
  args: { target?: string; recordType?: string; flags?: string }
): Promise<ToolResult<{ connector: string; badge: ExecutionBadge; scopeRef: string; output: unknown }>> {
  const descriptor = SECURITY_CONNECTORS.find((c) => c.name === connectorName);
  if (!descriptor) {
    return { ok: false, error: `Unknown security connector: ${connectorName}` };
  }

  const target = (args.target || '').trim();
  let scopeRef = '';
  try {
    const scope = requireScope(target, `connector:${connectorName}`);
    scopeRef = scope.authorizationRef;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Refused by ROE gate.',
    };
  }

  // Real binary execution for dig & whois when present on host
  if (connectorName === 'dig') {
    const recordType = (args.recordType || 'A').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const cleanHost = target.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
    const res = await tryBinary('dig', ['+short', cleanHost, recordType]);
    if (res.ok) {
      const records = res.stdout ? res.stdout.split('\n').filter(Boolean) : [];
      recordSecurityAudit({
        action: 'connector:dig',
        target,
        inScope: true,
        reason: `Authorized under ${scopeRef}`,
        badge: 'REAL',
        resultSummary: `Returned ${records.length} ${recordType} record(s)`,
      });
      return {
        ok: true,
        badge: 'REAL',
        data: {
          connector: 'dig',
          badge: 'REAL',
          scopeRef,
          output: { host: cleanHost, recordType, records, raw: res.stdout || '(no records)' },
        },
      };
    }
  }

  if (connectorName === 'whois') {
    const cleanHost = target.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
    const res = await tryBinary('whois', [cleanHost]);
    if (res.ok && res.stdout) {
      const snippet = res.stdout.split('\n').slice(0, 24).join('\n');
      recordSecurityAudit({
        action: 'connector:whois',
        target,
        inScope: true,
        reason: `Authorized under ${scopeRef}`,
        badge: 'REAL',
        resultSummary: `WHOIS lookup succeeded (${res.stdout.length} bytes)`,
      });
      return {
        ok: true,
        badge: 'REAL',
        data: {
          connector: 'whois',
          badge: 'REAL',
          scopeRef,
          output: { host: cleanHost, snippet },
        },
      };
    }
  }

  // Deterministic, honestly-badged SIMULATED output for prototype lanes
  const simulatedPayloads: Record<string, unknown> = {
    dig: { host: target, recordType: args.recordType || 'A', records: ['93.184.216.34'], note: 'dig binary unavailable; simulated fallback' },
    whois: { host: target, registrar: 'Example Registrar LLC', status: 'clientTransferProhibited', note: 'whois fallback simulation' },
    theHarvester: { target, subdomains: [`api.${target}`, `mail.${target}`], emails: [`security@${target}`], note: 'Simulated prototype output — wire local theHarvester in production' },
    sherlock: { handle: target, matchedProfiles: ['github', 'gitlab'], note: 'Simulated prototype output' },
    nmap: {
      target,
      openPorts: [
        { port: 22, proto: 'tcp', service: 'ssh', version: 'OpenSSH 9.6' },
        { port: 443, proto: 'tcp', service: 'https', version: 'nginx 1.26' },
      ],
      note: 'Simulated deterministic scan — production runs container-isolated nmap inside ROE',
    },
    nikto: {
      target,
      findings: ['Missing Content-Security-Policy header', 'X-Frame-Options not set to DENY'],
      note: 'Simulated deterministic web check',
    },
    nuclei: {
      target,
      matchedTemplates: [{ id: 'http-missing-security-headers', severity: 'info' }],
      note: 'Simulated deterministic template check',
    },
    sqlmap: {
      target,
      injectableParams: [],
      testedVectors: 14,
      note: 'Simulated read-only probe — no injectable parameters flagged',
    },
    volatility3: {
      artifact: target,
      processes: [
        { pid: 4, name: 'System', ppid: 0 },
        { pid: 1024, name: 'svchost.exe', ppid: 512 },
      ],
      note: 'Simulated forensics lane — production runs volatility3 on analyst workstation',
    },
    binwalk: {
      artifact: target,
      signatures: [{ offset: '0x00001000', description: 'Squashfs filesystem, little endian' }],
      note: 'Simulated firmware lane',
    },
    exiftool: {
      artifact: target,
      metadata: { FileType: 'PNG', ColorType: 'RGB with Alpha', Software: 'Simulated' },
      note: 'Simulated metadata lane',
    },
    hashcat: {
      target,
      mode: '0 (MD5)',
      status: 'Queued for GPU lane (simulated in prototype)',
    },
  };

  recordSecurityAudit({
    action: `connector:${connectorName}`,
    target,
    inScope: true,
    reason: `Authorized under ${scopeRef}`,
    badge: 'SIMULATED',
    resultSummary: 'Deterministic prototype simulation completed',
  });

  return {
    ok: true,
    badge: 'SIMULATED',
    data: {
      connector: connectorName,
      badge: 'SIMULATED',
      scopeRef,
      output: simulatedPayloads[connectorName] ?? { target, note: 'Simulated output' },
    },
  };
}
