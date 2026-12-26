/**
 * Safe expression evaluator for declarative custom tools.
 *
 * The expression language is a strict allowlist: no `eval`, no `new Function`,
 * no member/attribute access. It supports literals, variables, arithmetic,
 * comparisons, ternary, array indexing, and a whitelist of pure functions.
 */

import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

type Token =
  | { type: 'num'; value: number }
  | { type: 'str'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'eof' };

const MULTI_OPS = ['==', '!=', '<=', '>=', '&&', '||'];
const SINGLE_OPS = ['+', '-', '*', '/', '%', '(', ')', ',', '[', ']', '?', ':', '<', '>', '!'];

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let value = '';
      i++;
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          const next = input[i + 1];
          value += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          i += 2;
        } else {
          value += input[i];
          i++;
        }
      }
      if (input[i] !== quote) throw new Error('Unterminated string literal');
      i++;
      tokens.push({ type: 'str', value });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] ?? ''))) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j])) j++;
      const raw = input.slice(i, j);
      if ((raw.match(/\./g) || []).length > 1) throw new Error(`Invalid number: ${raw}`);
      tokens.push({ type: 'num', value: Number(raw) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j])) j++;
      tokens.push({ type: 'ident', value: input.slice(i, j) });
      i = j;
      continue;
    }
    const two = input.slice(i, i + 2);
    if (MULTI_OPS.includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if (SINGLE_OPS.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" at position ${i}`);
  }
  tokens.push({ type: 'eof' });
  return tokens;
}

// ── Whitelisted built-in functions ─────────────────────────────────────────

function toText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  const n = Number(toText(v));
  if (Number.isNaN(n)) throw new Error(`Cannot convert "${toText(v)}" to number`);
  return n;
}

function requireText(v: unknown, name: string): string {
  if (typeof v !== 'string') throw new Error(`${name} must be a string`);
  return v;
}

function safeRegex(pattern: string, flags = ''): RegExp {
  // Reject obviously catastrophic constructs; callers also bound input sizes.
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) throw new Error('Nested quantifier pattern is not allowed');
  return new RegExp(pattern, flags);
}

function unitConvert(value: number, from: string, to: string): number {
  const f = from.toLowerCase().trim();
  const t = to.toLowerCase().trim();
  const length: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };
  const mass: Record<string, number> = { mg: 0.000001, g: 0.001, kg: 1, oz: 0.0283495, lb: 0.453592 };
  const volume: Record<string, number> = { ml: 0.001, l: 1, gal: 3.78541 };
  if (f === 'c' && t === 'f') return value * 1.8 + 32;
  if (f === 'f' && t === 'c') return (value - 32) / 1.8;
  if (f === 'c' && t === 'k') return value + 273.15;
  if (f === 'k' && t === 'c') return value - 273.15;
  if (length[f] && length[t]) return (value * length[f]) / length[t];
  if (mass[f] && mass[t]) return (value * mass[f]) / mass[t];
  if (volume[f] && volume[t]) return (value * volume[f]) / volume[t];
  throw new Error(`Unsupported unit conversion: ${from} -> ${to}`);
}

function jsonGet(data: unknown, path: string): unknown {
  if (!path) return data;
  const parts = path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean);
  let cur: unknown = data;
  for (const part of parts) {
    if (cur === null || cur === undefined) return null;
    if (Array.isArray(cur)) {
      cur = cur[Number(part)];
    } else if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return null;
    }
  }
  return cur ?? null;
}

function dateInfo(isoOrNow: unknown): Record<string, unknown> {
  const raw = toText(isoOrNow).trim();
  const d = raw ? new Date(raw) : new Date();
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${raw}`);
  return {
    iso: d.toISOString(),
    date: d.toISOString().slice(0, 10),
    time: d.toISOString().slice(11, 19),
    weekday: d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }),
    unix: Math.floor(d.getTime() / 1000),
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

export const SAFE_FUNCTIONS: Record<string, (...args: any[]) => unknown> = {
  str: (v) => toText(v),
  int: (v) => Math.trunc(toNumber(v)),
  float: (v) => toNumber(v),
  bool: (v) => {
    if (typeof v === 'string') return !['', 'false', '0', 'null', 'undefined'].includes(v.toLowerCase());
    return Boolean(v);
  },
  len: (v) => (Array.isArray(v) || typeof v === 'string' ? v.length : Object.keys(v ?? {}).length),
  abs: (v) => Math.abs(toNumber(v)),
  min: (...a) => Math.min(...a.flat().map(toNumber)),
  max: (...a) => Math.max(...a.flat().map(toNumber)),
  round: (v, digits) => {
    const n = toNumber(v);
    const d = digits === undefined || digits === null ? 0 : toNumber(digits);
    const f = 10 ** d;
    return Math.round(n * f) / f;
  },
  sorted: (v, dir) => {
    const arr = Array.isArray(v) ? [...v] : [...toText(v)];
    arr.sort();
    return String(dir ?? '').toLowerCase() === 'desc' ? arr.reverse() : arr;
  },
  list: (v) => (Array.isArray(v) ? v : [...toText(v)]),
  keys: (v) => Object.keys((v ?? {}) as Record<string, unknown>),
  values: (v) => Object.values((v ?? {}) as Record<string, unknown>),

  upper: (v) => toText(v).toUpperCase(),
  lower: (v) => toText(v).toLowerCase(),
  trim: (v) => toText(v).trim(),
  reverse: (v) => [...toText(v)].reverse().join(''),
  split: (v, sep) => toText(v).split(sep === undefined || sep === null ? /\s+/ : toText(sep)),
  join: (v, sep) => (Array.isArray(v) ? v : [v]).map(toText).join(sep === undefined || sep === null ? ',' : toText(sep)),
  replace: (v, from, to) => toText(v).split(toText(from)).join(toText(to)),
  contains: (v, sub) => toText(v).includes(toText(sub)),

  json_encode: (v, indent) => JSON.stringify(v, null, indent === undefined || indent === null ? 0 : toNumber(indent)),
  json_decode: (v) => JSON.parse(toText(v)),
  json_get: (v, path) => jsonGet(typeof v === 'string' ? JSON.parse(v) : v, toText(path)),

  b64encode: (v) => Buffer.from(toText(v), 'utf8').toString('base64'),
  b64decode: (v) => Buffer.from(toText(v), 'base64').toString('utf8'),
  hash: (v, alg) => {
    const algo = (toText(alg) || 'sha256').toLowerCase().replace(/-/g, '');
    if (!['sha256', 'sha1', 'sha512', 'md5'].includes(algo)) throw new Error(`Unsupported hash algorithm: ${algo}`);
    return crypto.createHash(algo).update(toText(v)).digest('hex');
  },
  sha256: (v) => crypto.createHash('sha256').update(toText(v)).digest('hex'),
  md5: (v) => crypto.createHash('md5').update(toText(v)).digest('hex'),

  now: () => new Date().toISOString(),
  date_info: (v) => dateInfo(v),
  date_part: (v, part) => {
    const info = dateInfo(v);
    return info[toText(part)] ?? null;
  },

  regex_extract: (text, pattern, group) => {
    const g = group === undefined || group === null ? 1 : toNumber(group);
    const m = safeRegex(requireText(pattern, 'pattern')).exec(toText(text));
    if (!m) return null;
    return m[g] ?? m[0] ?? null;
  },
  regex_replace: (text, pattern, replacement) =>
    toText(text).replace(safeRegex(requireText(pattern, 'pattern'), 'g'), toText(replacement)),
  regex_match: (text, pattern) => safeRegex(requireText(pattern, 'pattern')).test(toText(text)),

  unit_convert: (value, from, to) => unitConvert(toNumber(value), toText(from), toText(to)),
};

// ── Parser / evaluator ─────────────────────────────────────────────────────

class Parser {
  private pos = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly vars: Record<string, unknown>
  ) {}

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private matchOp(...ops: string[]): string | null {
    const t = this.peek();
    if (t.type === 'op' && ops.includes(t.value)) {
      this.pos++;
      return t.value;
    }
    return null;
  }

  private expectOp(op: string): void {
    const got = this.matchOp(op);
    if (!got) throw new Error(`Expected "${op}"`);
  }

  parse(): unknown {
    const value = this.parseTernary();
    if (this.peek().type !== 'eof') {
      throw new Error('Unexpected trailing input in expression');
    }
    return value;
  }

  private parseTernary(): unknown {
    const cond = this.parseOr();
    if (this.matchOp('?')) {
      const a = this.parseTernary();
      this.expectOp(':');
      const b = this.parseTernary();
      return cond ? a : b;
    }
    return cond;
  }

  private parseOr(): unknown {
    let left = this.parseAnd();
    while (this.matchOp('||')) {
      const right = this.parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  private parseAnd(): unknown {
    let left = this.parseEquality();
    while (this.matchOp('&&')) {
      const right = this.parseEquality();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  private parseEquality(): unknown {
    let left = this.parseComparison();
    for (;;) {
      const op = this.matchOp('==', '!=');
      if (!op) return left;
      const right = this.parseComparison();
      left = op === '==' ? left === right || toText(left) === toText(right) : !(left === right || toText(left) === toText(right));
    }
  }

  private parseComparison(): unknown {
    let left = this.parseAdditive();
    for (;;) {
      const op = this.matchOp('<', '<=', '>', '>=');
      if (!op) return left;
      const right = this.parseAdditive();
      const a = typeof left === 'string' || typeof right === 'string' ? toText(left) : toNumber(left);
      const b = typeof left === 'string' || typeof right === 'string' ? toText(right) : toNumber(right);
      if (op === '<') left = a < b;
      else if (op === '<=') left = a <= b;
      else if (op === '>') left = a > b;
      else left = a >= b;
    }
  }

  private parseAdditive(): unknown {
    let left = this.parseMultiplicative();
    for (;;) {
      const op = this.matchOp('+', '-');
      if (!op) return left;
      const right = this.parseMultiplicative();
      if (op === '+' && (typeof left === 'string' || typeof right === 'string')) {
        left = toText(left) + toText(right);
      } else if (op === '+') {
        left = toNumber(left) + toNumber(right);
      } else {
        left = toNumber(left) - toNumber(right);
      }
    }
  }

  private parseMultiplicative(): unknown {
    let left = this.parseUnary();
    for (;;) {
      const op = this.matchOp('*', '/', '%');
      if (!op) return left;
      const right = this.parseUnary();
      const a = toNumber(left);
      const b = toNumber(right);
      if (op === '*') left = a * b;
      else if (op === '/') {
        if (b === 0) throw new Error('Division by zero');
        left = a / b;
      } else {
        if (b === 0) throw new Error('Modulo by zero');
        left = a % b;
      }
    }
  }

  private parseUnary(): unknown {
    const op = this.matchOp('-', '+', '!');
    if (op === '-') return -toNumber(this.parseUnary());
    if (op === '+') return toNumber(this.parseUnary());
    if (op === '!') return !this.parseUnary();
    return this.parsePostfix();
  }

  private parsePostfix(): unknown {
    let value = this.parsePrimary();
    for (;;) {
      if (this.matchOp('[')) {
        const idx = this.parseTernary();
        this.expectOp(']');
        if (Array.isArray(value)) value = value[toNumber(idx)];
        else if (typeof value === 'string') value = value[toNumber(idx)] ?? '';
        else if (value && typeof value === 'object' && idx !== null && idx !== undefined) {
          const key = toText(idx);
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('Forbidden property');
          value = (value as Record<string, unknown>)[key];
        } else value = null;
      } else {
        return value;
      }
    }
  }

  private parsePrimary(): unknown {
    const t = this.consume();
    if (t.type === 'num') return t.value;
    if (t.type === 'str') return t.value;
    if (t.type === 'op' && t.value === '(') {
      const val = this.parseTernary();
      this.expectOp(')');
      return val;
    }
    if (t.type === 'op' && t.value === '[') {
      const arr: unknown[] = [];
      if (!this.matchOp(']')) {
        for (;;) {
          arr.push(this.parseTernary());
          if (this.matchOp(',')) continue;
          this.expectOp(']');
          break;
        }
      }
      return arr;
    }
    if (t.type === 'ident') {
      if (t.value === 'true') return true;
      if (t.value === 'false') return false;
      if (t.value === 'null') return null;
      if (this.matchOp('(')) {
        const fn = SAFE_FUNCTIONS[t.value];
        if (!fn) throw new Error(`Unknown function "${t.value}"`);
        const args: unknown[] = [];
        if (!this.matchOp(')')) {
          for (;;) {
            args.push(this.parseTernary());
            if (this.matchOp(',')) continue;
            this.expectOp(')');
            break;
          }
        }
        return fn(...args);
      }
      if (Object.prototype.hasOwnProperty.call(this.vars, t.value)) return this.vars[t.value];
      // Unknown identifiers resolve to null so optional parameters can be omitted.
      return null;
    }
    throw new Error('Unexpected end of expression');
  }
}

export function evaluateExpression(expression: string, vars: Record<string, unknown> = {}): unknown {
  if (!expression || !expression.trim()) throw new Error('Expression is required.');
  if (expression.length > 2000) throw new Error('Expression is too long (max 2000 chars).');
  const tokens = tokenize(expression);
  return new Parser(tokens, vars).parse();
}
