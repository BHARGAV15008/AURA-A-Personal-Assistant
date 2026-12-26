import { resolveUserFromRequest } from '@/lib/auth';
import { GlmAsrClient } from '@/lib/glm-asr';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  
  // Check for WebSocket upgrade
  const upgradeHeader = req.headers.get('upgrade');
  if (upgradeHeader !== 'websocket') {
    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  const apiKey = process.env.GLM_ASR_API_KEY || process.env.GLM_API_KEY;
  if (!apiKey) {
    return new Response('GLM-ASR not configured', { status: 503 });
  }

  // For Node.js, we need to handle WebSocket upgrade manually
  // This is a placeholder - in production, use a proper WebSocket server like ws or socket.io
  return new Response('WebSocket upgrade not implemented in this environment. Use a dedicated WebSocket server.', { status: 501 });
}