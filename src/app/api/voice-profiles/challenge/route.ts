import { resolveUserFromRequest } from '@/lib/auth';
import { listVoiceProfiles } from '@/lib/voiceprint';
import { issueChallenge } from '@/lib/voiceprint';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as { profileId?: string };
  const profileId = String(body.profileId ?? '').trim();
  if (!profileId) {
    return Response.json({ error: 'profileId is required.' }, { status: 400 });
  }

  // Verify profile belongs to user
  const profiles = listVoiceProfiles(authCtx.userId);
  const profile = profiles.find(p => p.id === profileId);
  if (!profile) {
    return Response.json({ error: 'Voice profile not found.' }, { status: 404 });
  }

  try {
    const challenge = issueChallenge(profileId);
    return Response.json(challenge);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Unable to issue challenge.' },
      { status: 404 }
    );
  }
}
