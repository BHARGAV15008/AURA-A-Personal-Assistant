import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { executeTool, getToolDescriptors, TOOL_DESCRIPTORS } from '../src/lib/tools';
import { evaluateExpression } from '../src/lib/safe-expr';

describe('Tool Registry Contract Suite', () => {
  it('registers all documented tools with valid schemas and tiers', () => {
    expect(TOOL_DESCRIPTORS.length).toBe(91);
    const names = TOOL_DESCRIPTORS.map((t) => t.name);
    for (const expected of [
      'get_time',
      'calculator',
      'web_search',
      'remember_fact',
      'recall_memory',
      'search_knowledge',
      'smart_home_control',
      'open_app',
      'cve_lookup',
      'check_scope',
      'set_reminder',
      'digitalise_document',
      'inspect_artifact',
      'network_diagnostics',
      'system_telemetry',
      'generate_report',
      'weather',
      'http_request',
      'fetch_url',
      'file_read',
      'file_write',
      'file_list',
      'shell_exec',
      'think',
      'morning_brief',
      'run_workflow',
      'send_telegram',
      'eval_list_suites',
      'eval_run_suite',
      'eval_compare_runs',
      'arxiv_search',
      'dataset_search',
      'repo_scan',
      'code_review',
      'secret_scan',
      'run_tests',
      'security_headers',
      'tls_inspect',
      'dns_recon',
      'ip_intel',
      'port_scan',
      'network_monitor',
      'ioc_extract',
      'log_analyze',
      'threat_model',
      'pentest_plan',
      'password_audit',
      'media_control',
      'brightness_control',
      'clipboard',
      'screen_look',
      'desktop_action',
      'list_running_processes',
      'list_running_windows',
      'list_running_windows_by_app',
      'fs_list_roots',
      'fs_scan_directory',
      'fs_open_file',
      'fs_create_folder',
      'fs_delete_item',
      'os_app_launcher',
      'ps_list',
      'ps_kill',
      'ps_pause',
      'ps_resume',
      'net_ifconfig',
      'net_routes',
      'net_connections',
      'net_ping',
      'net_traceroute',
      'net_port_check',
      'sys_info',
      'sys_services',
      'sys_disk',
      'sys_mounts',
      'sys_dmesg',
      'huggingface_search',
      'training_calculator',
      'code_review_advanced',
      'whois_lookup',
      'file_hash',
      'file_entropy',
      'strings_extract',
      'log_analyze_advanced',
      'password_strength',
      'hash_identify',
      'sys_cpu',
      'sys_mem',
      'sys_load',
      'sys_uptime',
      'net_bandwidth',
    ]) {
      expect(names).toContain(expected);
    }

    for (const t of TOOL_DESCRIPTORS) {
      expect([0, 1, 2]).toContain(t.tier);
      expect(t.description.length).toBeGreaterThan(5);
      expect(t.parameters.type).toBe('object');
    }
  });

  it('evaluates safe template expressions without eval', () => {
    expect(evaluateExpression('upper(text) + "!"', { text: 'aura' })).toBe('AURA!');
    expect(evaluateExpression('hash("abc", "sha256")')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(evaluateExpression('json_get(data, "user.name")', { data: { user: { name: 'Ada' } } })).toBe('Ada');
    expect(() => evaluateExpression('constructor("return process")()')).toThrow();
  });

  it('registers enabled custom tools in per-user descriptors', () => {
    const names = getToolDescriptors('test-user').map((t) => t.name);
    expect(names).toContain('text_upper');
    expect(names).toContain('hash_compute');
    expect(names.length).toBeGreaterThan(TOOL_DESCRIPTORS.length);
  });

  it('executes professional developer, research, and cybersecurity tools deterministically', async () => {
    const ioc = await executeTool('ioc_extract', {
      text: 'Beacon to 10.1.2.3 and evil.example.com, hash 44d88612fea8a8f36de82e1278abb02f, CVE-2026-12345.',
    });
    expect(ioc.ok).toBe(true);
    expect((ioc.data as { counts: { total: number } }).counts.total).toBeGreaterThan(0);

    const pw = await executeTool('password_audit', { password: 'password123' });
    expect(pw.ok).toBe(true);
    expect((pw.data as { verdict: string }).verdict).not.toBe('strong');

    const threat = await executeTool('threat_model', {
      description: 'Next.js web app with Postgres, OAuth login, and an LLM agent with tool access.',
    });
    expect(threat.ok).toBe(true);
    expect((threat.data as { categories: unknown[] }).categories.length).toBeGreaterThan(6);

    const plan = await executeTool('pentest_plan', { targetType: 'api', target: 'api.example.com' });
    expect(plan.ok).toBe(true);
    expect((plan.data as { roeRequired: boolean }).roeRequired).toBe(true);

    const review = await executeTool('code_review', {
      code: 'const x = eval(userInput);\nconst sql = "SELECT * FROM users WHERE id=" + id;',
    });
    expect(review.ok).toBe(true);
    expect((review.data as { counts: { high: number } }).counts.high).toBeGreaterThan(0);

    const workspace = path.join(process.cwd(), 'data', 'workspace');
    fs.mkdirSync(workspace, { recursive: true });
    const repoFixture = path.join(workspace, 'aura-tool-contract-fixture.ts');
    fs.writeFileSync(repoFixture, '// TODO: repo scan fixture\nexport const ok = true;\n');
    try {
      const repo = await executeTool('repo_scan', {});
      expect(repo.ok).toBe(true);
      expect((repo.data as { fileCount: number }).fileCount).toBeGreaterThan(0);
      expect((repo.data as { languageCounts: Record<string, number> }).languageCounts.TypeScript).toBeGreaterThan(0);
    } finally {
      fs.rmSync(repoFixture, { force: true });
    }

    const scoped = await executeTool('dns_recon', { target: 'unscoped.example.net' });
    expect(scoped.ok).toBe(false);
    expect(scoped.error).toMatch(/ROE_REFUSAL/);
  });

  it('executes tools returning structured ToolResult without throwing', async () => {
    const tRes = await executeTool('get_time', {});
    expect(tRes.ok).toBe(true);

    const cRes = await executeTool('calculator', { expression: '7 * 6' });
    expect(cRes.ok).toBe(true);
    expect((cRes.data as { value: number }).value).toBe(42);

    const dRes = await executeTool('smart_home_control', { deviceId: 'bedroom-fan', action: 'on' });
    expect(dRes.ok).toBe(true);

    const telRes = await executeTool('system_telemetry', {});
    expect(telRes.ok).toBe(true);

    const artRes = await executeTool('inspect_artifact', { input: 'https://example.com CVE-2026-0001' });
    expect(artRes.ok).toBe(true);

    const netRefusal = await executeTool('network_diagnostics', { target: 'unscoped.example.com' });
    expect(netRefusal.ok).toBe(false);
    expect(netRefusal.error).toMatch(/ROE_REFUSAL/);

    const unknownRes = await executeTool('non_existent_tool', {});
    expect(unknownRes.ok).toBe(false);
    expect(unknownRes.error).toBeDefined();
  });
});
