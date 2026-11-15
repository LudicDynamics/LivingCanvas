/**
 * chrome-labels.ts — short words over the round controls for a player's first beats
 * ✎ says 「写点什么」, the bag 「物品」, the avatar 「状态」; after three beats they go, for good.
 *
 * A beat is a writer turn that ran or a character's answer that landed — what App already counts for the guide.
 * Remembered like the guide (lib/onboarding.ts `airp.guide`): `localStorage`, per person, not per save; storage that
 * throws (private mode) just means the words show again next time.
 */

export const CHROME_LABEL_BEATS = 3;
export const CHROME_LABELS_KEY = 'airp.chrome-labels';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function safeLocal(): Store | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Pure: the beat count a stored value means (anything unreadable is 0). */
export function parseLabelBeats(raw: string | null): number {
  if (raw === null) return 0;
  try {
    const value = (JSON.parse(raw) as { beats?: unknown } | null)?.beats;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

export function readLabelBeats(storage: Store | null = safeLocal()): number {
  try { return parseLabelBeats(storage?.getItem(CHROME_LABELS_KEY) ?? null); } catch { return 0; }
}

/** One more beat; returns the new count. Stops counting once the labels are gone. */
export function noteLabelBeat(storage: Store | null = safeLocal()): number {
  const next = Math.min(CHROME_LABEL_BEATS, readLabelBeats(storage) + 1);
  try { storage?.setItem(CHROME_LABELS_KEY, JSON.stringify({ beats: next })); } catch { /* storage blocked */ }
  return next;
}

export const labelsShown = (beats: number): boolean => beats < CHROME_LABEL_BEATS;
