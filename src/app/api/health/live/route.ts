import os from 'node:os';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({
    status: 'live',
    service: 'aura-assistant',
    uptimeSec: Math.round(process.uptime()),
    hostUptimeSec: Math.round(os.uptime()),
    timestamp: new Date().toISOString(),
  });
}
