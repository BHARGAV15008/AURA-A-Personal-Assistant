import { createHash } from 'node:crypto';
import { getDb } from './db';

interface CacheEntry {
  key: string;
  value: string;
  hits: number;
  createdAt: number;
  expiresAt: number;
}

// In-memory cache (replace with Redis in production)
const cache = new Map<string, CacheEntry>();
const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes

// Stats
let totalRequests = 0;
let cacheHits = 0;
let cacheMisses = 0;

export interface PromptCacheConfig {
  ttl?: number;
  maxEntries?: number;
}

export function getPromptCacheStats() {
  return {
    totalRequests,
    cacheHits,
    cacheMisses,
    hitRate: totalRequests > 0 ? (cacheHits / totalRequests).toFixed(4) : '0',
    entries: cache.size,
  };
}

export function clearPromptCache(): void {
  cache.clear();
  totalRequests = 0;
  cacheHits = 0;
  cacheMisses = 0;
}

function generateCacheKey(prefix: string): string {
  return createHash('sha256').update(prefix).digest('hex').slice(0, 32);
}

/**
 * Get cached prompt prefix or compute and store it
 * Prefix includes: system prompt + saved memory + global memory + KB hits (serialized)
 */
export async function getOrComputePromptPrefix(
  userId: string,
  settings: { mode: string; tone: string; language: string; companionMode?: string; customPersona?: string },
  computeFn: () => Promise<string>
): Promise<{ prefix: string; cached: boolean }> {
  totalRequests++;

  // Build cache key from user-specific context
  const db = getDb();

  // Get saved memory (top 20)
  const savedMemories = db.prepare(
    'SELECT category, content FROM memories WHERE user_id = ? AND profile_id != ? ORDER BY created_at DESC LIMIT 20'
  ).all(userId, 'global') as Array<{ category: string; content: string }>;

  // Get global memory (top 20)
  const globalMemories = db.prepare(
    'SELECT category, content FROM memories WHERE user_id = ? AND profile_id = ? ORDER BY created_at DESC LIMIT 20'
  ).all(userId, 'global') as Array<{ category: string; content: string }>;

  // Get recent KB hits (simplified - in real use would be query-specific)
  const kbDocs = db.prepare(
    'SELECT filename FROM kb_documents WHERE user_id = ? ORDER BY created_at DESC LIMIT 10'
  ).all(userId) as Array<{ filename: string }>;

  // Create deterministic prefix
  const prefixParts = [
    `mode:${settings.mode}`,
    `tone:${settings.tone}`,
    `lang:${settings.language}`,
    `companion:${settings.companionMode ?? 'none'}`,
    `persona:${settings.customPersona ?? ''}`,
    `saved:${savedMemories.map(m => `${m.category}:${m.content}`).join('|')}`,
    `global:${globalMemories.map(m => `${m.category}:${m.content}`).join('|')}`,
    `kb:${kbDocs.map(d => d.filename).join(',')}`,
  ];
  const prefix = prefixParts.join('\n');
  const key = `prompt:${userId}:${generateCacheKey(prefix)}`;

  // Check cache
  const entry = cache.get(key);
  const now = Date.now();

  if (entry && entry.expiresAt > now) {
    entry.hits++;
    cacheHits++;
    return { prefix: entry.value, cached: true };
  }

  // Cache miss - compute
  cacheMisses++;
  const computed = await computeFn();

  // Store in cache
  if (cache.size >= 10000) {
    // Simple LRU: delete oldest entry
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }

  cache.set(key, {
    key,
    value: computed,
    hits: 1,
    createdAt: now,
    expiresAt: now + DEFAULT_TTL,
  });

  return { prefix: computed, cached: false };
}

/**
 * Invalidate user's prompt cache on memory/KB/settings change
 */
export function invalidateUserPromptCache(userId: string): number {
  let invalidated = 0;
  for (const [key] of cache) {
    if (key.startsWith(`prompt:${userId}:`)) {
      cache.delete(key);
      invalidated++;
    }
  }
  return invalidated;
}

/**
 * Invalidate all prompt cache (e.g., on model change)
 */
export function invalidateAllPromptCache(): number {
  const count = cache.size;
  cache.clear();
  return count;
}

/**
 * Warm cache for a user (pre-compute)
 */
export async function warmPromptCache(
  userId: string,
  settings: { mode: string; tone: string; language: string },
  computeFn: () => Promise<string>
): Promise<void> {
  await getOrComputePromptPrefix(userId, settings, computeFn);
}