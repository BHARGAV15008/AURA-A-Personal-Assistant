import type { AuraSettings } from './types';

/**
 * Client/export-safe view of settings. The stored custom provider key must
 * never leave the server in plaintext (settings API, DPDP/privacy export, logs).
 */
export function sanitizeSettingsForClient(s: AuraSettings) {
  return {
    ...s,
    customAiApiKey: s.customAiApiKey ? '********' : '',
    hasCustomAiApiKey: Boolean(s.customAiApiKey),
  };
}
