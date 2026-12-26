import crypto from 'node:crypto';
import { getDb } from './db';
import type { MemoryNode } from './types';

// Hard-coded blocklist (Developer Guide 4.2: never move into prompt)
const BLOCKLIST_PATTERNS: RegExp[] = [
  /\b(password|passwd|api[_-]?key|secret[_-]?key|bearer\s+[a-z0-9._-]+|sk-[a-z0-9]{10,}|token\s*[:=])/i,
  /\b(credit\s*card|cvv|cvc|iban|routing\s*number|upi\s*pin|card\s*number|\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4})\b/i,
  /\b(diagnosis|diagnosed\s+with|prescription|medical\s+record|hiv|diabetes|cancer|blood\s*pressure\s*reading)\b/i,
];

export function isBlockedMemoryContent(text: string): boolean {
  return BLOCKLIST_PATTERNS.some((re) => re.test(text));
}

export interface MemoryProposal {
  category: MemoryNode['category'];
  content: string;
  confidence: number;
}

export function proposeMemoriesFromTurn(userMessage: string): MemoryProposal[] {
  const trimmed = userMessage.trim();
  if (trimmed.length < 12) return [];

  const proposals: MemoryProposal[] = [];

  // Explicit remember requests
  const rememberMatch = trimmed.match(/(?:remember(?:\s+that)?|note\s+that|don't\s+forget(?:\s+that)?)\s+(.+)/i);
  if (rememberMatch?.[1]) {
    const fact = rememberMatch[1].replace(/[.!?]+$/, '').trim();
    if (fact.length >= 4 && !isBlockedMemoryContent(fact)) {
      const category: MemoryNode['category'] = /\b(prefer|like|love|hate|favourite|favorite)\b/i.test(fact)
        ? 'preference'
        : /\b(goal|want\s+to|plan\s+to|aim|target)\b/i.test(fact)
        ? 'goal'
        : /\b(every\s+day|morning|evening|routine|always)\b/i.test(fact)
        ? 'routine'
        : 'fact';
      proposals.push({ category, content: fact, confidence: 0.94 });
    }
  }

  // Implicit durable preference ("I prefer X over Y", "My favorite X is Y")
  const prefMatch = trimmed.match(/\b(i\s+(?:prefer|always\s+use|love|dislike)\s+[^.!?]{4,90})/i);
  if (prefMatch?.[1] && proposals.length === 0 && !isBlockedMemoryContent(prefMatch[1])) {
    proposals.push({
      category: 'preference',
      content: prefMatch[1].trim(),
      confidence: 0.85,
    });
  }

  // Implicit name/person ("My name is X", "Call me X")
  const nameMatch = trimmed.match(/\b(?:my\s+name\s+is|call\s+me)\s+([A-Za-z][A-Za-z\s]{1,40})/i);
  if (nameMatch?.[1] && !isBlockedMemoryContent(nameMatch[1])) {
    proposals.push({
      category: 'person',
      content: `User prefers to be called ${nameMatch[1].trim()}`,
      confidence: 0.92,
    });
  }

  return proposals;
}

export function saveMemoryNode(
  content: string,
  category: MemoryNode['category'],
  provenance: string,
  confidence = 0.9,
  profileId = 'default'
): MemoryNode | null {
  const clean = content.trim();
  if (!clean || isBlockedMemoryContent(clean)) return null;

  const db = getDb();
  const existing = db
    .prepare('SELECT id, profile_id, category, content, confidence, provenance, created_at FROM memories WHERE profile_id = ? AND LOWER(content) = LOWER(?)')
    .get(profileId, clean) as
    | {
        id: string;
        profile_id: string;
        category: MemoryNode['category'];
        content: string;
        confidence: number;
        provenance: string;
        created_at: string;
      }
    | undefined;

  if (existing) {
    return {
      id: existing.id,
      profileId: existing.profile_id,
      category: existing.category,
      content: existing.content,
      confidence: existing.confidence,
      provenance: existing.provenance,
      createdAt: existing.created_at,
    };
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO memories (id, profile_id, category, content, confidence, provenance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, profileId, category, clean, confidence, provenance, createdAt);

  return { id, profileId, category, content: clean, confidence, provenance, createdAt };
}

export function listMemories(profileId = 'default', includeGlobal = false): MemoryNode[] {
  const db = getDb();
  const rows = (
    includeGlobal && profileId !== 'global'
      ? db
          .prepare(
            'SELECT id, profile_id, category, content, confidence, provenance, created_at FROM memories WHERE profile_id IN (?, ?) ORDER BY created_at DESC'
          )
          .all(profileId, 'global')
      : db
          .prepare(
            'SELECT id, profile_id, category, content, confidence, provenance, created_at FROM memories WHERE profile_id = ? ORDER BY created_at DESC'
          )
          .all(profileId)
  ) as Array<{
    id: string;
    profile_id: string;
    category: MemoryNode['category'];
    content: string;
    confidence: number;
    provenance: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    category: r.category,
    content: r.content,
    confidence: r.confidence,
    provenance: r.provenance,
    createdAt: r.created_at,
  }));
}

export function searchMemoriesCombined(
  query: string,
  profileId = 'default'
): Array<MemoryNode & { scope: 'saved' | 'global'; score: number }> {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !/^(what|when|where|who|which|how|does|tell|about|the|and|for|with|this|that|from|into|your|have|are)$/i.test(t));

  if (tokens.length === 0) return [];

  const all = listMemories(profileId, true);
  const scored: Array<MemoryNode & { scope: 'saved' | 'global'; score: number }> = [];

  for (const node of all) {
    const lower = node.content.toLowerCase();
    let hits = 0;
    for (const tk of tokens) {
      if (lower.includes(tk)) hits++;
    }
    if (hits > 0) {
      const score = Number((hits / tokens.length).toFixed(3));
      if (score >= 0.34) {
        scored.push({
          ...node,
          scope: node.profileId === 'global' ? 'global' : 'saved',
          score,
        });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6);
}

export function deleteMemory(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM memories WHERE id = ?').run(id);
  return res.changes > 0;
}

export function extractAndStoreMemoriesAsync(userMessage: string, sessionId: string, profileId = 'default'): MemoryNode[] {
  const proposals = proposeMemoriesFromTurn(userMessage);
  const stored: MemoryNode[] = [];
  for (const p of proposals) {
    const node = saveMemoryNode(p.content, p.category, `turn:${sessionId}`, p.confidence, profileId);
    if (node) stored.push(node);
  }
  return stored;
}
