import type { ToolResult } from './types';

const ALLOWED_EXPR = /^[0-9+\-*/().%\s^]+$/;

export async function runCalculator(expression: string): Promise<ToolResult<{ expression: string; value: number }>> {
  const trimmed = expression.trim();
  if (!trimmed || !ALLOWED_EXPR.test(trimmed)) {
    return {
      ok: false,
      error: 'Invalid math expression; only digits, whitespace, and + - * / % ^ ( ) are permitted.',
    };
  }

  try {
    const jsExpr = trimmed.replace(/\^/g, '**');
    const fn = new Function(`"use strict"; return (${jsExpr});`);
    const result = fn();
    if (typeof result !== 'number' || !Number.isFinite(result)) {
      return { ok: false, error: 'Expression did not evaluate to a finite number.' };
    }
    return {
      ok: true,
      data: { expression: trimmed, value: Number(result.toFixed(10)) },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to evaluate expression.',
    };
  }
}
