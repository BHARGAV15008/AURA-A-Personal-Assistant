import { exec as execCb, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';

const execAsync = promisify(execCb);

/*=============================================================================
  RESULT HELPERS
=============================================================================*/

export interface ProToolResult {
  ok: boolean;
  badge: 'REAL' | 'SIMULATED';
  data?: Record<string, unknown>;
  error?: string;
}

const okResult = (data: Record<string, unknown>): ProToolResult =>
  ({ ok: true, badge: 'REAL', data });

const failResult = (error: string): ProToolResult =>
  ({ ok: false, badge: 'SIMULATED', error });

const runCmd = async (cmd: string, args: string[] = [], timeoutMs = 10000): Promise<{ ok: boolean; stdout: string; stderr: string }> => {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch {}
      resolve({ ok: false, stdout, stderr: 'Timed out.' });
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('error', (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, stdout, stderr: err.message });
    });
    child.on('close', (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout, stderr });
    });
  });
};

/*=============================================================================
  1. SYSTEM / PROCESS / NETWORK CONTROL
=============================================================================*/

export const proSystemTools: Record<string, (args: Record<string, unknown>) => Promise<ProToolResult>> = {
  ps_list: async (args) => {
    const res = await runCmd('ps', ['-eww', '-o', 'pid,ppid,user,stat,pcpu,pmem,rss,command', '--sort=-pcpu']);
    if (!res.ok) return failResult(res.stderr);
    const lines = res.stdout.split('\n').filter(Boolean);
    lines.shift();
    const procs = lines.map((line) => {
      const parts = line.split(/\s+/);
      return { pid: parts[0], ppid: parts[1], user: parts[2], stat: parts[3], cpu: parts[4], mem: parts[5], rss: parts[6], command: parts.slice(7).join(' ') };
    });
    return okResult({ procs, count: procs.length });
  },

  ps_kill: async (args) => {
    const pid = args.pid;
    const signal = args.signal || 'TERM';
    if (!pid) return failResult('pid required');
    try {
      const res = await runCmd('kill', ['-' + signal, String(pid)]);
      return res.ok ? okResult({ pid, signal, message: `Sent ${signal} to PID ${pid}` }) : failResult(res.stderr);
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'kill failed');
    }
  },

  ps_pause: async (args) => {
    const pid = args.pid;
    if (!pid) return failResult('pid required');
    try {
      await runCmd('kill', ['-STOP', String(pid)]);
      return okResult({ pid, action: 'paused', message: `PID ${pid} paused (SIGSTOP)` });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'pause failed');
    }
  },

  ps_resume: async (args) => {
    const pid = args.pid;
    if (!pid) return failResult('pid required');
    try {
      await runCmd('kill', ['-CONT', String(pid)]);
      return okResult({ pid, action: 'resumed', message: `PID ${pid} resumed (SIGCONT)` });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'resume failed');
    }
  },

  net_ifconfig: async () => {
    const res = await runCmd('ip', ['addr', 'show']);
    if (!res.ok) return failResult(res.stderr);
    return okResult({ ifconfig: res.stdout });
  },

  net_routes: async () => {
    const res = await runCmd('ip', ['route', 'show']);
    if (!res.ok) return failResult(res.stderr);
    return okResult({ routes: res.stdout });
  },

  net_connections: async () => {
    const res = await runCmd('ss', ['-tulnp']);
    if (!res.ok) return failResult(res.stderr);
    const lines = res.stdout.split('\n').filter(Boolean);
    const connections = lines.map((l) => l.split(/\s+/));
    return okResult({ connections, count: connections.length - 1 });
  },

  net_ping: async (args) => {
    const target = args.target as string;
    if (!target) return failResult('target required');
    const res = await runCmd('ping', ['-c', '4', target]);
    return res.ok ? okResult({ target, ping: res.stdout }) : failResult(res.stderr || 'ping failed');
  },

  net_traceroute: async (args) => {
    const target = args.target as string;
    if (!target) return failResult('target required');
    const res = await runCmd('traceroute', ['-m', '15', target]);
    if (!res.ok) {
      const res2 = await runCmd('tracepath', ['-n', '-m', '15', target]);
      return res2.ok ? okResult({ target, trace: res2.stdout }) : failResult(res2.stderr || 'traceroute failed');
    }
    return okResult({ target, trace: res.stdout });
  },

  net_port_check: async (args) => {
    const target = args.target as string;
    const port = Number(args.port);
    if (!target || !port) return failResult('target and port required');
    return new Promise((resolve) => {
      const socket = new net.Socket();
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          socket.destroy();
          resolve(failResult(`Connection to ${target}:${port} timed out`));
        }
      }, 5000);
      socket.connect(port, target, () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          socket.destroy();
          resolve(okResult({ target, port, reachable: true }));
        }
      });
      socket.on('error', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(failResult(`Connection to ${target}:${port} refused`));
        }
      });
    });
  },

  sys_info: async () => {
    return okResult({
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      release: os.release(),
      uptime: Math.round(os.uptime()),
      cpuCount: os.cpus().length,
      cpus: os.cpus().map((c) => ({ model: c.model, speed: c.speed })),
      totalMem: os.totalmem(),
      freeMem: os.freemem(),
      loadAvg: os.loadavg(),
      userInfo: os.userInfo(),
      networkInterfaces: os.networkInterfaces(),
    });
  },

  sys_services: async () => {
    const res = await runCmd('systemctl', ['list-units', '--type=service', '--state=running', '--no-pager']);
    if (!res.ok) return failResult(res.stderr);
    const lines = res.stdout.split('\n').filter(Boolean).slice(1);
    const services = lines.map((l) => {
      const parts = l.split(/\s+/);
      return { unit: parts[0], load: parts[1], active: parts[2], sub: parts[3], description: parts.slice(4).join(' ') };
    });
    return okResult({ services, count: services.length });
  },

  sys_disk: async () => {
    const res = await runCmd('df', ['-h']);
    if (!res.ok) return failResult(res.stderr);
    const lines = res.stdout.split('\n').filter(Boolean).slice(1);
    const disks = lines.map((l) => {
      const parts = l.split(/\s+/);
      return { filesystem: parts[0], size: parts[1], used: parts[2], avail: parts[3], use: parts[4], mount: parts[5] };
    });
    return okResult({ disks, count: disks.length });
  },

  sys_mounts: async () => {
    const res = await runCmd('mount');
    if (!res.ok) return failResult(res.stderr);
    return okResult({ mounts: res.stdout });
  },

  sys_dmesg: async (args) => {
    const lines = args.lines ? Number(args.lines) : 50;
    const res = await runCmd('dmesg', ['-T', '--ctime', '-n', '4']);
    if (!res.ok) return failResult(res.stderr);
    const logLines = res.stdout.split('\n').filter(Boolean).slice(-lines);
    return okResult({ dmesg: logLines.join('\n'), count: logLines.length });
  },
};

/*=============================================================================
  2. RESEARCHER / AI-ML / PROJECTS / CODING
=============================================================================*/

export const proResearchTools: Record<string, (args: Record<string, unknown>) => Promise<ProToolResult>> = {
  arxiv_search: async (args) => {
    const query = args.query as string;
    const maxResults = args.maxResults ? Number(args.maxResults) : 5;
    if (!query) return failResult('query required');
    try {
      const res = await fetch(`https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${maxResults}`, {
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return failResult(`arxiv HTTP ${res.status}`);
      const xml = await res.text();
      const entries: Array<{ title: string; authors: string[]; summary: string; published: string; id: string }> = [];
      const entryMatches = xml.match(/<entry>([\s\S]*?)<\/entry>/g) || [];
      for (const entry of entryMatches) {
        const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
        const authorMatches = entry.match(/<name>([\s\S]*?)<\/name>/g) || [];
        const summaryMatch = entry.match(/<summary>([\s\S]*?)<\/summary>/);
        const publishedMatch = entry.match(/<published>([\s\S]*?)<\/published>/);
        const idMatch = entry.match(/<id>([\s\S]*?)<\/id>/);
        entries.push({
          title: titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : 'Unknown',
          authors: authorMatches.map((a) => a.replace(/<name>|<\/name>/g, '').trim()),
          summary: summaryMatch ? summaryMatch[1].replace(/\s+/g, ' ').trim() : '',
          published: publishedMatch ? publishedMatch[1] : '',
          id: idMatch ? idMatch[1] : '',
        });
      }
      return okResult({ query, results: entries, count: entries.length });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'arxiv search failed');
    }
  },

  huggingface_search: async (args) => {
    const query = args.query as string;
    const limit = args.limit ? Number(args.limit) : 5;
    if (!query) return failResult('query required');
    try {
      const res = await fetch(`https://huggingface.co/api/models?search=${encodeURIComponent(query)}&limit=${limit}`, {
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return failResult(`HuggingFace HTTP ${res.status}`);
      const models = await res.json();
      return okResult({ query, models: models.map((m: any) => ({ id: m.modelId, downloads: m.downloads, likes: m.likes, tags: m.tags, pipeline_tag: m.pipeline_tag })), count: models.length });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'HuggingFace search failed');
    }
  },

  training_calculator: async (args) => {
    const params = (args.params || {}) as Record<string, unknown>;
    const modelSize = Number(params.modelSize || 7);
    const datasetSize = Number(params.datasetSize || 100);
    const gpus = Number(params.gpus || 8);
    const gpuType = String(params.gpuType || 'A100');
    const gpuTflops: Record<string, number> = { A100: 312, H100: 989, V100: 125, RTX3090: 142, RTX4090: 165 };
    const tflops = gpuTflops[gpuType] || 312;
    const flopsPerToken = 6 * modelSize * 1e9;
    const totalFlops = flopsPerToken * datasetSize * 1e9 * 3;
    const gpuTflopsTotal = tflops * 1e12 * gpus;
    const seconds = totalFlops / gpuTflopsTotal;
    const days = seconds / 86400;
    const costPerHour = gpus * 3.50;
    const cost = (seconds / 3600) * costPerHour;
    return okResult({
      modelSizeB: modelSize,
      datasetSizeB: datasetSize,
      gpus,
      gpuType,
      estimatedDays: days,
      estimatedHours: days * 24,
      estimatedCostUSD: cost,
      tflopsPerGpu: tflops,
      totalTflops: gpuTflopsTotal,
    });
  },

  code_review_advanced: async (args) => {
    const code = String(args.code ?? '');
    const language = String(args.language ?? 'auto');
    if (!code) return failResult('code required');
    const issues: Array<{ severity: string; message: string; line?: number }> = [];
    const lines = code.split('\n');
    lines.forEach((line, idx) => {
      const lineNum = idx + 1;
      if (/\beval\s*\(/.test(line)) issues.push({ severity: 'high', message: 'Potential code injection via eval()', line: lineNum });
      if (/(?:exec|execSync|spawn|spawnSync)\s*\(/.test(line)) issues.push({ severity: 'high', message: 'Shell execution risk', line: lineNum });
      if (/SELECT.*FROM.*WHERE.*=.*\+/.test(line) || /\.query\(.*\+/.test(line)) issues.push({ severity: 'high', message: 'Potential SQL injection', line: lineNum });
      if (/innerHTML\s*=/.test(line)) issues.push({ severity: 'medium', message: 'Direct innerHTML assignment - XSS risk', line: lineNum });
      if (/document\.write\s*\(/.test(line)) issues.push({ severity: 'medium', message: 'document.write() - XSS risk', line: lineNum });
      if (/(?:MD5|SHA-1)\s*\(/.test(line)) issues.push({ severity: 'medium', message: 'Weak cryptographic hash', line: lineNum });
      if (/console\.(log|debug|info)\s*\(/.test(line)) issues.push({ severity: 'low', message: 'Console statement in production code', line: lineNum });
      if (/TODO|FIXME|HACK|XXX/.test(line)) issues.push({ severity: 'info', message: 'Todo/Fixme marker', line: lineNum });
    });
    return okResult({
      language,
      lines: lines.length,
      issues,
      issueCount: issues.length,
      summary: `${issues.length} issue(s) found across ${lines.length} line(s)`,
    });
  },
};

/*=============================================================================
  3. CYBERSECURITY / PENETRATION TESTING / FORENSICS / ETHICAL HACKING
=============================================================================*/

export const proSecurityTools: Record<string, (args: Record<string, unknown>) => Promise<ProToolResult>> = {
  dns_recon: async (args) => {
    const target = args.target as string;
    if (!target) return failResult('target required');
    const records = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA'];
    const results: Record<string, string[]> = {};
    for (const type of records) {
      try {
        const answers = await dns.resolve(target, type as any);
        results[type] = Array.isArray(answers)
          ? (answers as unknown[]).map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
          : [JSON.stringify(answers)];
      } catch {
        results[type] = [];
      }
    }
    return okResult({ target, records: results });
  },

  whois_lookup: async (args) => {
    const target = args.target as string;
    if (!target) return failResult('target required');
    try {
      const res = await runCmd('whois', [target]);
      return res.ok ? okResult({ target, whois: res.stdout }) : failResult(res.stderr || 'whois failed');
    } catch {
      try {
        const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(target)}`, { signal: AbortSignal.timeout(10000) });
        if (!res.ok) return failResult(`RDAP HTTP ${res.status}`);
        const data = await res.json();
        return okResult({ target, rdap: data });
      } catch (err) {
        return failResult(err instanceof Error ? err.message : 'whois/rdap failed');
      }
    }
  },

  port_scan: async (args) => {
    const target = args.target as string;
    if (!target) return failResult('target required');
    const portsArg = args.ports ? String(args.ports) : '21,22,23,25,53,80,110,143,443,993,995,8080,8443';
    const ports = portsArg.split(',').map((p) => p.trim());
    const openPorts: Array<{ port: number; service: string }> = [];
    const serviceMap: Record<string, string> = {
      '21': 'FTP', '22': 'SSH', '23': 'Telnet', '25': 'SMTP', '53': 'DNS',
      '80': 'HTTP', '110': 'POP3', '143': 'IMAP', '443': 'HTTPS', '993': 'IMAPS',
      '995': 'POP3S', '8080': 'HTTP-Alt', '8443': 'HTTPS-Alt', '3306': 'MySQL',
      '3389': 'RDP', '5432': 'PostgreSQL', '6379': 'Redis', '27017': 'MongoDB',
    };
    for (const p of ports) {
      const portNum = Number(p);
      if (isNaN(portNum)) continue;
      try {
        await new Promise((resolve, reject) => {
          const socket = new net.Socket();
          socket.setTimeout(2000);
          socket.connect(portNum, target, () => {
            socket.destroy();
            resolve(true);
          });
          socket.on('error', () => { socket.destroy(); resolve(false); });
          socket.on('timeout', () => { socket.destroy(); resolve(false); });
        });
        openPorts.push({ port: portNum, service: serviceMap[String(portNum)] || 'unknown' });
      } catch {
        // port closed
      }
    }
    return okResult({ target, openPorts, count: openPorts.length });
  },

  cve_lookup: async (args) => {
    const cveId = args.cveId as string;
    if (!cveId) return failResult('cveId required');
    if (!/^CVE-\d{4}-\d{4,}$/i.test(cveId)) return failResult('Invalid CVE ID format');
    try {
      const res = await fetch(`https://cveawg.mitre.org/api/cve/${cveId}`, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) return failResult(`CVE lookup HTTP ${res.status}`);
      const data = await res.json();
      const desc = data.containers?.cna?.descriptions?.[0]?.value || 'No description';
      return okResult({
        cveId,
        state: data.cveMetadata?.state || 'PUBLISHED',
        published: data.cveMetadata?.datePublished || null,
        description: desc.slice(0, 1000),
        source: `https://www.cve.org/CVERecord?id=${cveId}`,
      });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'CVE lookup failed');
    }
  },

  security_headers: async (args) => {
    const target = args.target as string;
    if (!target) return failResult('target required');
    const url = target.startsWith('http') ? target : `https://${target}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), method: 'HEAD' });
      const headers: Record<string, string> = {};
      res.headers.forEach((val, key) => { headers[key] = val; });
      const securityHeaders: Record<string, { present: boolean; value?: string; recommendation?: string }> = {
        'strict-transport-security': { present: !!headers['strict-transport-security'], value: headers['strict-transport-security'], recommendation: 'HSTS should be enabled with max-age >= 31536000' },
        'content-security-policy': { present: !!headers['content-security-policy'], value: headers['content-security-policy'], recommendation: 'CSP should restrict script sources' },
        'x-frame-options': { present: !!headers['x-frame-options'], value: headers['x-frame-options'], recommendation: 'Should be DENY or SAMEORIGIN' },
        'x-content-type-options': { present: !!headers['x-content-type-options'], value: headers['x-content-type-options'], recommendation: 'Should be nosniff' },
        'referrer-policy': { present: !!headers['referrer-policy'], value: headers['referrer-policy'], recommendation: 'Should be strict-origin or stricter' },
        'permissions-policy': { present: !!headers['permissions-policy'], value: headers['permissions-policy'], recommendation: 'Should restrict browser features' },
      };
      let score = 0;
      for (const h of Object.values(securityHeaders)) if (h.present) score += 1;
      const grade = score >= 6 ? 'A+' : score >= 5 ? 'A' : score >= 4 ? 'B' : score >= 3 ? 'C' : score >= 2 ? 'D' : 'F';
      return okResult({ target, url, status: res.status, headers, securityHeaders, score, grade, total: Object.keys(securityHeaders).length });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'security headers scan failed');
    }
  },

  tls_inspect: async (args) => {
    const target = args.target as string;
    const port = args.port ? Number(args.port) : 443;
    if (!target) return failResult('target required');
    return new Promise((resolve) => {
      const socket = tls.connect({
        host: target,
        port,
        rejectUnauthorized: false,
        minVersion: 'TLSv1.2',
      }, () => {
        const cert = socket.getPeerCertificate();
        const cipher = socket.getCipher();
        const result: Record<string, unknown> = {
          target,
          port,
          protocol: socket.getProtocol ? socket.getProtocol() : 'unknown',
          cipher: cipher?.name || 'unknown',
          cipherVersion: cipher?.version || 'unknown',
          cipherBits: cipher?.standardName || 'unknown',
          issuedTo: cert.subject?.CN || 'unknown',
          issuedBy: cert.issuer?.CN || 'unknown',
          validFrom: cert.valid_from || 'unknown',
          validTo: cert.valid_to || 'unknown',
          serialNumber: cert.serialNumber || 'unknown',
          fingerprint: cert.fingerprint || 'unknown',
          keySize: (cert.pubkey as any)?.size || 'unknown',
          keyAlgorithm: (cert.pubkey as any)?.type || 'unknown',
          isSelfSigned: cert.subject?.CN === cert.issuer?.CN,
        };
        socket.destroy();
        resolve(okResult(result));
      });
      socket.on('error', (err) => {
        resolve(failResult(`TLS inspect failed: ${err.message}`));
      });
      socket.setTimeout(10000, () => {
        socket.destroy();
        resolve(failResult('TLS inspect timed out'));
      });
    });
  },

  file_hash: async (args) => {
    const filePath = args.path as string;
    const algo = (args.algo as string) || 'sha256';
    if (!filePath) return failResult('path required');
    try {
      const data = fs.readFileSync(filePath);
      const hash = crypto.createHash(algo).update(data).digest('hex');
      return okResult({ path: filePath, algo, hash, size: data.length });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'file hash failed');
    }
  },

  file_entropy: async (args) => {
    const filePath = args.path as string;
    if (!filePath) return failResult('path required');
    try {
      const data = fs.readFileSync(filePath);
      const freq: Record<number, number> = {};
      for (const b of data) freq[b] = (freq[b] || 0) + 1;
      let entropy = 0;
      const len = data.length;
      for (const f of Object.values(freq)) {
        const p = f / len;
        entropy -= p * Math.log2(p);
      }
      return okResult({ path: filePath, entropy, size: len, maxEntropy: 8, normalized: entropy / 8 });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'entropy calculation failed');
    }
  },

  strings_extract: async (args) => {
    const filePath = args.path as string;
    const minLength = args.minLength ? Number(args.minLength) : 4;
    if (!filePath) return failResult('path required');
    try {
      const data = fs.readFileSync(filePath);
      const strings: string[] = [];
      let current = '';
      for (const b of data) {
        if (b >= 32 && b < 127) {
          current += String.fromCharCode(b);
        } else {
          if (current.length >= minLength) strings.push(current);
          current = '';
        }
      }
      if (current.length >= minLength) strings.push(current);
      return okResult({ path: filePath, strings, count: strings.length });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'strings extraction failed');
    }
  },

  log_analyze_advanced: async (args) => {
    const filePath = args.path as string;
    const pattern = args.pattern as string;
    const lines = args.lines ? Number(args.lines) : 100;
    if (!filePath) return failResult('path required');
    try {
      const data = fs.readFileSync(filePath, 'utf8');
      const allLines = data.split('\n');
      const filtered = pattern
        ? allLines.filter((l) => new RegExp(pattern, 'i').test(l))
        : allLines;
      const recent = filtered.slice(-lines);
      const errorCount = filtered.filter((l) => /error/i.test(l)).length;
      const warningCount = filtered.filter((l) => /warn/i.test(l)).length;
      const criticalCount = filtered.filter((l) => /critical|fatal|emerg/i.test(l)).length;
      return okResult({
        path: filePath,
        totalLines: allLines.length,
        filteredLines: filtered.length,
        recentLines: recent,
        errorCount,
        warningCount,
        criticalCount,
        pattern,
      });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'log analysis failed');
    }
  },

  password_strength: async (args) => {
    const password = args.password as string;
    if (!password) return failResult('password required');
    let score = 0;
    const feedback: string[] = [];
    if (password.length >= 8) { score += 1; } else { feedback.push('Password is too short (min 8 chars)'); }
    if (password.length >= 12) { score += 1; }
    if (/[a-z]/.test(password)) { score += 1; } else { feedback.push('Add lowercase letters'); }
    if (/[A-Z]/.test(password)) { score += 1; } else { feedback.push('Add uppercase letters'); }
    if (/[0-9]/.test(password)) { score += 1; } else { feedback.push('Add numbers'); }
    if (/[^a-zA-Z0-9]/.test(password)) { score += 1; } else { feedback.push('Add special characters'); }
    if (/(.)\1{2,}/.test(password)) { score -= 1; feedback.push('Avoid repeated characters'); }
    if (/(?:123|qwerty|password|admin)/i.test(password)) { score -= 1; feedback.push('Avoid common patterns'); }
    const entropy = password.length * Math.log2(
      (/(?=.*[a-z])/.test(password) ? 26 : 0) +
      (/(?=.*[A-Z])/.test(password) ? 26 : 0) +
      (/(?=.*[0-9])/.test(password) ? 10 : 0) +
      (/(?=.*[^a-zA-Z0-9])/.test(password) ? 32 : 0)
    );
    let verdict: string;
    if (score <= 2) verdict = 'Weak';
    else if (score <= 4) verdict = 'Moderate';
    else if (score <= 6) verdict = 'Strong';
    else verdict = 'Very Strong';
    return okResult({
      password,
      length: password.length,
      score: Math.max(0, Math.min(7, score)),
      verdict,
      entropy: Math.round(entropy * 100) / 100,
      feedback,
      crackTimeEstimate: entropy < 28 ? 'Instant' : entropy < 36 ? 'Minutes' : entropy < 60 ? 'Days' : 'Years',
    });
  },

  hash_identify: async (args) => {
    const hash = args.hash as string;
    if (!hash) return failResult('hash required');
    const len = hash.length;
    const isHex = /^[0-9a-fA-F]+$/.test(hash);
    const isB64 = /^[A-Za-z0-9+\/=]+$/.test(hash);
    const likely: string[] = [];
    if (len === 32 && isHex) likely.push('MD5', 'MD4', 'NTLM');
    if (len === 40 && isHex) likely.push('SHA-1');
    if (len === 64 && isHex) likely.push('SHA-256');
    if (len === 128 && isHex) likely.push('SHA-512');
    if (len === 22 && isB64) likely.push('bcrypt');
    if (len === 34 && isB64) likely.push('bcrypt');
    if (len === 13 && isB64) likely.push('crypt (DES)');
    if (len === 19 && isB64) likely.push('crypt (MD5)');
    if (likely.length === 0) likely.push('Unknown');
    return okResult({ hash, length: len, likely, isHex, isBase64: isB64 });
  },
};

/*=============================================================================
  4. MONITORING / OBSERVABILITY
=============================================================================*/

export const proMonitoringTools: Record<string, (args: Record<string, unknown>) => Promise<ProToolResult>> = {
  sys_cpu: async () => {
    const cpus = os.cpus();
    const total = cpus.reduce((a, c) => a + c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq, 0);
    const idle = cpus.reduce((a, c) => a + c.times.idle, 0);
    const usage = 1 - idle / total;
    return okResult({
      cpuUsage: Math.round(usage * 100),
      cpuCount: cpus.length,
      perCpu: cpus.map((c, i) => {
        const t = c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
        return { cpu: i, usage: Math.round((1 - c.times.idle / t) * 100), model: c.model, speed: c.speed };
      }),
      loadAvg: os.loadavg(),
      timestamp: new Date().toISOString(),
    });
  },

  sys_mem: async () => {
    return okResult({
      total: os.totalmem(),
      free: os.freemem(),
      used: os.totalmem() - os.freemem(),
      usagePct: Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100),
      timestamp: new Date().toISOString(),
    });
  },

  sys_load: async () => {
    const load = os.loadavg();
    const cpuCount = os.cpus().length;
    return okResult({
      load1: load[0],
      load5: load[1],
      load15: load[2],
      cpuCount,
      load1Pct: Math.round((load[0] / cpuCount) * 100),
      load5Pct: Math.round((load[1] / cpuCount) * 100),
      load15Pct: Math.round((load[2] / cpuCount) * 100),
      timestamp: new Date().toISOString(),
    });
  },

  sys_uptime: async () => {
    return okResult({
      uptimeSeconds: Math.round(os.uptime()),
      uptimeDays: Math.round(os.uptime() / 86400),
      timestamp: new Date().toISOString(),
    });
  },

  net_bandwidth: async (args) => {
    const interfaceName = (args.interface as string) || 'eth0';
    try {
      const res1 = await runCmd('cat', ['/proc/net/dev']);
      let bytesIn1 = 0, bytesOut1 = 0;
      for (const line of res1.stdout.split('\n')) {
        if (line.includes(interfaceName)) {
          const parts = line.split(/\s+/);
          bytesIn1 = Number(parts[1]);
          bytesOut1 = Number(parts[9]);
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 1000));
      const res2 = await runCmd('cat', ['/proc/net/dev']);
      let bytesIn2 = 0, bytesOut2 = 0;
      for (const line of res2.stdout.split('\n')) {
        if (line.includes(interfaceName)) {
          const parts = line.split(/\s+/);
          bytesIn2 = Number(parts[1]);
          bytesOut2 = Number(parts[9]);
          break;
        }
      }
      return okResult({
        interface: interfaceName,
        bytesInPerSec: bytesIn2 - bytesIn1,
        bytesOutPerSec: bytesOut2 - bytesOut1,
        bitsInPerSec: (bytesIn2 - bytesIn1) * 8,
        bitsOutPerSec: (bytesOut2 - bytesOut1) * 8,
      });
    } catch (err) {
      return failResult(err instanceof Error ? err.message : 'bandwidth monitoring failed');
    }
  },
};

/*=============================================================================
  EXPORT ALL
=============================================================================*/

export const proTools: Record<string, (args: Record<string, unknown>) => Promise<ProToolResult>> = {
  ...proSystemTools,
  ...proResearchTools,
  ...proSecurityTools,
  ...proMonitoringTools,
};

export const proToolCount = Object.keys(proTools).length;
