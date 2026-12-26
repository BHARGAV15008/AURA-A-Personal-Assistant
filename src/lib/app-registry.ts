export type GraphGroupKey =
  | 'browser'
  | 'ai'
  | 'development'
  | 'runtime'
  | 'desktop'
  | 'network'
  | 'system'
  | 'other';

export interface GraphGroupDef {
  key: GraphGroupKey;
  label: string;
  color: string;
  description: string;
}

export interface AppSpec {
  key: string;
  label: string;
  group: GraphGroupKey;
  color: string;
  simpleIcon?: string;
  iconify?: string;
  localIcons?: string[];
}

interface AppDef extends AppSpec {
  test: RegExp;
}

export const GRAPH_GROUPS: GraphGroupDef[] = [
  { key: 'ai', label: 'AI & Assistants', color: '#f472b6', description: 'AI assistants, agent runtimes and IDE copilots.' },
  { key: 'browser', label: 'Browser & Web', color: '#38bdf8', description: 'Browsers, renderers and web content processes.' },
  { key: 'development', label: 'Development', color: '#34d399', description: 'IDEs, editors, toolchains and version control.' },
  { key: 'runtime', label: 'Runtime & Data', color: '#fbbf24', description: 'Language runtimes, package managers and databases.' },
  { key: 'desktop', label: 'Desktop & Session', color: '#a78bfa', description: 'Compositor, panels, portals, audio and desktop applets.' },
  { key: 'network', label: 'Network & Security', color: '#22d3ee', description: 'Connectivity daemons, DNS, VPN and remote access.' },
  { key: 'system', label: 'System Services', color: '#94a3b8', description: 'Init, D-Bus, shells, package and system maintenance services.' },
  { key: 'other', label: 'Other', color: '#64748b', description: 'Unclassified user processes and helpers.' },
];

const GROUP_MAP = new Map(GRAPH_GROUPS.map((g) => [g.key, g]));
const PALETTE = ['#f472b6', '#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#22d3ee', '#fb7185', '#4ade80', '#f97316', '#818cf8', '#2dd4bf', '#e879f9'];

export const APP_DEFS: AppDef[] = [
  { key: 'firedragon', label: 'FireDragon', group: 'browser', color: '#ff7a1a', localIcons: ['org.garudalinux.firedragon', 'firedragon'], iconify: 'logos:firefox', test: /firedragon/i },
  { key: 'firefox', label: 'Firefox', group: 'browser', color: '#ff7139', simpleIcon: 'firefox', iconify: 'logos:firefox', test: /\b(firefox|firefox-bin)\b/i },
  { key: 'brave', label: 'Brave', group: 'browser', color: '#fb542b', simpleIcon: 'brave', iconify: 'logos:brave', test: /brave-browser|brave\s/i },
  { key: 'chrome', label: 'Google Chrome', group: 'browser', color: '#4285f4', simpleIcon: 'googlechrome', iconify: 'logos:chrome', test: /google-chrome|chromium|\/chrome\s|opt\/google\/chrome/i },
  { key: 'edge', label: 'Microsoft Edge', group: 'browser', color: '#0ea5e9', iconify: 'logos:microsoft-edge', test: /microsoft-edge/i },
  { key: 'opencode', label: 'OpenCode', group: 'ai', color: '#8b5cf6', localIcons: ['ai.opencode.desktop', 'opencode'], simpleIcon: 'opencode', iconify: 'simple-icons:opencode', test: /opencode/i },
  { key: 'antigravity', label: 'Antigravity IDE', group: 'ai', color: '#22d3ee', localIcons: ['antigravity-ide', 'antigravity'], iconify: 'logos:google-gemini', test: /antigravity|\.gemini\/bin\/agy/i },
  { key: 'ollama', label: 'Ollama', group: 'ai', color: '#e2e8f0', simpleIcon: 'ollama', test: /\bollama\b/i },
  { key: 'vscode', label: 'VS Code', group: 'development', color: '#007acc', iconify: 'logos:visual-studio-code', localIcons: ['code', 'vscodium', 'codium'], test: /\/usr\/share\/code\/|\/usr\/lib\/code|vscodium|visual-studio-code/i },
  { key: 'git', label: 'Git', group: 'development', color: '#f05032', simpleIcon: 'git', test: /(^|\s|\/)git(\s|$)/i },
  // Desktop / session / network identities are matched before interpreters so applets written in Python or JS
  // (blueman, fcitx, xdg portals, etc.) stay grouped under the app users recognise.
  { key: 'blueman', label: 'Blueman', group: 'desktop', color: '#3b82f6', simpleIcon: 'bluetooth', test: /blueman/i },
  { key: 'fcitx', label: 'Fcitx5', group: 'desktop', color: '#22d3ee', test: /fcitx/i },
  { key: 'polkit', label: 'Polkit Agent', group: 'desktop', color: '#94a3b8', test: /polkit/i },
  { key: 'foot', label: 'Foot Terminal', group: 'desktop', color: '#34d399', simpleIcon: 'gnometerminal', test: /(^|\s|\/)foot(client)?(\s|$)/i },
  { key: 'xdg-portal', label: 'XDG Portal', group: 'desktop', color: '#818cf8', test: /xdg-desktop-portal/i },
  { key: 'pipewire', label: 'PipeWire', group: 'desktop', color: '#f472b6', iconify: 'simple-icons:pipewire', test: /pipewire/i },
  { key: 'wireplumber', label: 'WirePlumber', group: 'desktop', color: '#f9a8d4', test: /wireplumber/i },
  { key: 'xwayland', label: 'Xwayland', group: 'desktop', color: '#a1a1aa', test: /xwayland/i },
  { key: 'sway', label: 'Sway', group: 'desktop', color: '#a78bfa', iconify: 'simple-icons:sway', test: /(^|\s|\/)sway(\s|$)/i },
  { key: 'waybar', label: 'Waybar', group: 'desktop', color: '#c084fc', iconify: 'simple-icons:waybar', test: /waybar/i },
  { key: 'network', label: 'NetworkManager', group: 'network', color: '#22d3ee', test: /NetworkManager|nm-applet|wpa_supplicant|dhcpcd|\biwd\b/i },
  { key: 'avahi', label: 'Avahi', group: 'network', color: '#38bdf8', test: /avahi/i },
  { key: 'openssh', label: 'OpenSSH', group: 'network', color: '#38bdf8', iconify: 'logos:openssh', test: /\b(sshd|ssh-agent|ssh)\b/i },
  { key: 'tailscale', label: 'Tailscale', group: 'network', color: '#94a3b8', simpleIcon: 'tailscale', test: /tailscaled/i },
  { key: 'wireguard', label: 'WireGuard', group: 'network', color: '#88171a', iconify: 'simple-icons:wireguard', test: /wireguard|wg-quick/i },
  { key: 'pacman', label: 'Pacman', group: 'system', color: '#14b8a6', iconify: 'simple-icons:archlinux', test: /(^|\s|\/)pacman(\s|$)/i },
  { key: 'dbus', label: 'D-Bus', group: 'system', color: '#7c8cf8', iconify: 'simple-icons:dbus', test: /dbus/i },
  { key: 'systemd', label: 'systemd', group: 'system', color: '#94a3b8', iconify: 'simple-icons:systemd', test: /systemd/i },
  // Generic runtime / interpreter families come after specific applications.
  { key: 'electron', label: 'Electron', group: 'development', color: '#47848f', simpleIcon: 'electron', iconify: 'logos:electron', test: /(^|\s|\/)electron(\s|$)/i },
  { key: 'java', label: 'Java', group: 'runtime', color: '#f89820', iconify: 'logos:java', test: /(^|\s|\/)java(\s|$)/i },
  { key: 'python', label: 'Python', group: 'runtime', color: '#3776ab', simpleIcon: 'python', iconify: 'logos:python', test: /(^|\s|\/)python[\d.]*(\s|$)/i },
  { key: 'node', label: 'Node.js', group: 'runtime', color: '#68a063', simpleIcon: 'nodedotjs', iconify: 'logos:nodejs-icon', test: /(^|\s|\/)node(-mainthread)?(\s|$)/i },
  { key: 'npm', label: 'npm', group: 'runtime', color: '#cb3837', simpleIcon: 'npm', test: /(^|\s|\/)npm(\s|$)/i },
  { key: 'pnpm', label: 'pnpm', group: 'runtime', color: '#f69220', simpleIcon: 'pnpm', test: /(^|\s|\/)pnpm(\s|$)/i },
  { key: 'yarn', label: 'Yarn', group: 'runtime', color: '#2c8ebb', simpleIcon: 'yarn', test: /(^|\s|\/)yarn(\s|$)/i },
  { key: 'bun', label: 'Bun', group: 'runtime', color: '#f472b6', simpleIcon: 'bun', test: /(^|\s|\/)bun(\s|$)/i },
  { key: 'deno', label: 'Deno', group: 'runtime', color: '#e2e8f0', simpleIcon: 'deno', test: /(^|\s|\/)deno(\s|$)/i },
  { key: 'docker', label: 'Docker', group: 'runtime', color: '#2496ed', simpleIcon: 'docker', test: /\b(dockerd|docker|containerd|podman)\b/i },
  { key: 'postgres', label: 'PostgreSQL', group: 'runtime', color: '#4169e1', simpleIcon: 'postgresql', test: /postgres/i },
  { key: 'mysql', label: 'MySQL', group: 'runtime', color: '#00758f', simpleIcon: 'mysql', test: /\bmysqld?\b|mariadb/i },
  { key: 'mongodb', label: 'MongoDB', group: 'runtime', color: '#47a248', simpleIcon: 'mongodb', test: /mongod/i },
  { key: 'redis', label: 'Redis', group: 'runtime', color: '#dc382d', simpleIcon: 'redis', test: /redis-server/i },
  { key: 'bash', label: 'Shell', group: 'system', color: '#4eaa25', simpleIcon: 'gnubash', iconify: 'logos:bash-icon', test: /(^|\s|\/)(bash|zsh|fish|dash|sh)(\s|$)/i },
  { key: 'aura', label: 'AURA Assistant', group: 'ai', color: '#6366f1', iconify: 'lucide:brain-circuit', test: /$^/ },
];

const APP_MAP = new Map<string, AppDef>(APP_DEFS.map((d) => [d.key, d]));

const GROUP_RULES: Array<[GraphGroupKey, RegExp]> = [
  ['ai', /(ollama|llama|lmstudio|claude|gemini|codex|aider|continue|jan)/i],
  ['browser', /(chrome|chromium|firefox|brave|zen|vivaldi|opera|epiphany|midori)/i],
  ['development', /(vscode|codium|sublime|neovim|emacs|jetbrains|idea|pycharm|webstorm|goland|android-studio|postman|insomnia|dbeaver)/i],
  ['network', /(network|wpa_|nm-applet|avahi|iwd|dhcp|tailscale|wireguard|openvpn|sshd|ssh$|tor$|cloudflared|httpd|nginx|caddy|haproxy|dnsmasq|systemd-resolved)/i],
  ['desktop', /(sway|waybar|xwayland|hypr|gnome-shell|plasmashell|nwg-|foot|kitty|alacritty|wezterm|xdg-desktop|pipewire|wireplumber|blueman|fcitx|polkit|upower|udisks|greetd|swayidle|swaybg|wl-paste|mako|dunst|gammastep|electron|kde|xfce|lxqt|mako|wtype|wofi|rofi|fuzzel|thunar|nautilus|dolphin)/i],
  ['runtime', /(python|node|npm|pnpm|yarn|bun|deno|java|ruby|php|perl|dotnet|rustc|cargo|go$|docker|podman|postgres|mysql|mariadb|mongo|redis|sqlite|valkey)/i],
  ['system', /(systemd|dbus|journal|cron|rsyslog|cups|logind|garuda|pacman|watchdog|login|agetty|elogind|accounts-daemon|snapd|udisks|upowerd|rtkit|thermald|irqbalance|smartd|anacron|atd|crond|acpid|wpa)/i],
];

function hashColor(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function sanitizeToken(raw: string): string {
  const base = raw.trim().replace(/^\[|\]$/g, '').split(/[\s/]+/)[0] || 'unknown';
  const token = base.toLowerCase().replace(/\.exe$/, '').replace(/[^a-z0-9._-]+/g, '');
  return token.slice(0, 32) || 'unknown';
}

function prettyToken(token: string): string {
  return token
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ') || 'Process';
}

export function groupForToken(token: string): GraphGroupKey {
  for (const [key, rule] of GROUP_RULES) {
    if (rule.test(token)) return key;
  }
  return 'other';
}

export function getGroupDef(key: string): GraphGroupDef {
  return GROUP_MAP.get(key as GraphGroupKey) ?? GROUP_MAP.get('other')!;
}

export function resolveAppSpec(appKey: string): AppSpec {
  const known = APP_MAP.get(appKey);
  if (known) return known;
  if (appKey.startsWith('dyn:')) {
    const token = sanitizeToken(appKey.slice(4));
    return {
      key: appKey,
      label: prettyToken(token),
      group: groupForToken(token),
      color: hashColor(token),
      // Unknown apps: the icon route searches Simple Icons / Iconify and caches a downloaded pack.
      simpleIcon: token.replace(/[^a-z0-9]/g, ''),
    };
  }
  return { key: appKey, label: appKey, group: 'other', color: '#64748b' };
}

export function appIconUrl(appKey: string): string {
  return `/api/system/icon?app=${encodeURIComponent(appKey)}&v=2`;
}

export function detectAppKey(comm: string, args: string, cwd = process.cwd()): string {
  const combined = `${comm} ${args}`.toLowerCase();
  const cwdLower = cwd.toLowerCase();
  if (/next-server|next dev/.test(combined)) return 'aura';
  if (/node|next|npm|vitest|tsx|ts-node/.test(combined) && combined.includes(cwdLower)) return 'aura';
  for (const def of APP_DEFS) {
    if (def.key !== 'aura' && def.test.test(combined)) return def.key;
  }
  // Strip leading slash & path noise from the comm field first for stable grouping.
  const commToken = sanitizeToken(comm.replace(/\s*\(v[\d.]+\)\s*$/i, ''));
  if (commToken && !/^\d+$/.test(commToken)) return `dyn:${commToken}`;
  const firstArg = args.trim().split(/\s+/)[0] || '';
  return `dyn:${sanitizeToken(firstArg.split('/').pop() || firstArg)}`;
}

export function iconSlugCandidates(spec: AppSpec): string[] {
  const out = new Set<string>();
  if (spec.simpleIcon) {
    out.add(spec.simpleIcon.toLowerCase());
    const stripped = spec.simpleIcon.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (stripped) out.add(stripped);
  }
  const fromKey = spec.key.replace(/^dyn:/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fromKey) out.add(fromKey);
  return [...out];
}
