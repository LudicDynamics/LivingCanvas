/**
 * 「现在能做什么」: the few things worth doing right now, picked from what the page
 * already has — the writer's slips and the lines a
 * present character can be told. No model call, no rule of its own: done / used options were dropped upstream.
 */
import type { WriterSlip } from './option-routing.js';

export const NOW_MAX = 3;

export type NowPick =
  | { kind: 'slip'; key: string; slip: WriterSlip }
  | { kind: 'line'; key: string; to: string; line: { key: string; say: string } };

export interface NowInput {
  /** The writer's tray, in its own order (hint slips first). */
  slips: readonly WriterSlip[];
  /** Lines per present character (the rail's bubbles), keyed by character id. */
  lines: Readonly<Record<string, readonly { key: string; say: string }[]>>;
  /** The slips this beat's hint handed over (`hintSlips` keys): they lead. */
  hinted?: ReadonlySet<string>;
  /** Who the hint speaks through (a character id, or 'writer'): their lines come first. */
  hintBy?: string | null;
  max?: number;
}

/**
 * At most `max` picks: the hint's own slips and lines first, then new writer moves, then other lines,
 * then moves already made that stay on offer (a door, a talk). Never the same key twice.
 */
export function nowPicks(input: NowInput): NowPick[] {
  const max = input.max ?? NOW_MAX;
  const hintedSlip = (s: WriterSlip) => Boolean(s.by) || (input.hinted?.has(s.key) ?? false);
  // A hint's line keys are `hint:<id>:<say>` (option-routing `linesFor`).
  const hintedLine = (key: string) => key.startsWith('hint:');
  const slip = (s: WriterSlip): NowPick => ({ kind: 'slip', key: `slip:${s.key}`, slip: s });
  const lineEntries = Object.entries(input.lines)
    // The hint's speaker first, the rest in the rail's order.
    .sort(([a], [b]) => Number(b === input.hintBy) - Number(a === input.hintBy));
  const lines = lineEntries.flatMap(([to, ls]) => ls.map((line): NowPick => ({ kind: 'line', key: `line:${line.key}`, to, line })));
  const fresh = input.slips.filter((s) => !s.used);
  const used = input.slips.filter((s) => s.used);
  const ordered: NowPick[] = [
    ...fresh.filter(hintedSlip).map(slip),
    ...lines.filter((p) => p.kind === 'line' && hintedLine(p.line.key)),
    ...fresh.filter((s) => !hintedSlip(s)).map(slip),
    ...lines.filter((p) => p.kind === 'line' && !hintedLine(p.line.key)),
    ...used.map(slip),
  ];
  const seen = new Set<string>();
  const out: NowPick[] = [];
  for (const pick of ordered) {
    if (seen.has(pick.key)) continue;
    seen.add(pick.key);
    out.push(pick);
    if (out.length >= max) break;
  }
  return out;
}

/** The ✦ ink count: picks that are new (not a move already made). */
export function nowFreshCount(picks: readonly NowPick[]): number {
  return picks.filter((p) => p.kind === 'line' || !p.slip.used).length;
}

export type AskWriterState = 'available' | 'writing' | 'no-world' | 'frozen';

export function askWriterState(facts: { worldReady: boolean; worldFrozen: boolean; writerLocked: boolean }): AskWriterState {
  if (!facts.worldReady) return 'no-world';
  if (facts.worldFrozen) return 'frozen';
  if (facts.writerLocked) return 'writing';
  return 'available';
}
