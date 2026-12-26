import { resolveUserFromRequest } from '@/lib/auth';
import {
  describeCapabilities,
  getDesktopCapabilities,
  listDesktopApps,
  quickSystemStatus,
} from '@/lib/desktop';
import { visionStatus } from '@/lib/vision';

export const runtime = 'nodejs';

/** Desktop bridge capability report (OpenUltron-style status for Pilot / instant commands / vision). */
export async function GET(req: Request) {
  resolveUserFromRequest(req);
  const capabilities = getDesktopCapabilities(true);
  return Response.json({
    summary: describeCapabilities(capabilities),
    capabilities,
    vision: visionStatus(),
    system: quickSystemStatus(),
    desktopApps: listDesktopApps(40),
  });
}
