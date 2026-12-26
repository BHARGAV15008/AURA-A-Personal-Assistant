'use client';

import AuraOrb, { type AuraOrbState } from './AuraOrb';
import AuraHumanoid from './AuraHumanoid';

/**
 * Shared voice core: renders the neural orb (default) or the Sentinel
 * humanoid hologram when the user picks the OpenUltron "humanoid" look.
 */
export default function AuraCore({
  state = 'idle',
  look = 'orb',
  size,
  label,
  className = '',
  showHud = true,
}: {
  state?: AuraOrbState;
  look?: 'orb' | 'humanoid';
  size?: number;
  label?: string;
  className?: string;
  showHud?: boolean;
}) {
  if (look === 'humanoid') {
    return <AuraHumanoid state={state} size={size} label={label} className={className} showHud={showHud} />;
  }
  return <AuraOrb state={state} size={size} label={label} className={className} showHud={showHud} />;
}
