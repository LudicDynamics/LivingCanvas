import type { FastBrain, VoiceBrainMode } from './voice-fast-brain.js';

/**
 * The fast brain for a DIRECT voice-live call (ticket mode: page →
 * ai.worldlines.gg → voice-live — the browser edition's calls). There voice-live
 * sends its brain frames to the PAGE, and the page (apps/web
 * lib/voice-live-brain.ts) puts them on its canvas `/ws` as `character_prompt`
 * with `via: 'voice'`. This module answers those lines with the same fast brain
 * the `/ws/voice-live` proxy uses (voice-fast-brain.ts), not the full agent:
 * one streamed model call, first word in about a second.
 *
 *   - `character_prompt` via voice → the brain of (this socket, save, character);
 *     its frames go back to THIS socket only, wrapped as
 *     `{type: 'voice_brain', characterId, savePath, frame}` (speech-clean, with
 *     turnId) — the page relays `frame` up the call. The dialogue still sees the
 *     line on the fan-out (full text, marked `via: 'voice'`, which the page's
 *     relay leaves alone so nothing is said twice).
 *   - `character_abort` while that brain is speaking → that brain stops (a
 *     barge-in), the agent is left alone; otherwise the abort is the agent's.
 *   - `character_start` keeps its `recentContext` for the brain (the scene).
 *   - `character_talk_end` via voice → the brain's history records settle first,
 *     so the writer's summary reads the call's lines.
 *
 * `AIRP_VOICE_BRAIN=agent` → nothing is taken here: every frame goes to the
 * agent exactly as before.
 */

/** voice brain frames on the canvas socket: the page relays `frame` up the call. */
export const VOICE_BRAIN_FRAME = 'voice_brain';
/** How long a hang-up waits for the brain's history records. */
const RECORD_WAIT_MS = 5_000;

export interface CanvasVoiceDeps {
  mode(): VoiceBrainMode;
  /** The save is still the open world. */
  isCurrent(savePath: string): boolean;
  /** A fast brain for one call line's character (index.ts: the same deps as the proxy's). */
  makeBrain(characterId: string, savePath: string, up: (frame: Record<string, unknown>) => void): FastBrain;
  recordWaitMs?: number;
}

export interface CanvasVoicePrompt {
  characterId: string;
  savePath?: string;
  message: string;
  mode?: 'steer' | 'followUp';
  via?: 'dialogue' | 'voice';
}

export interface CanvasVoiceSocket {
  /** `character_start`: remember the scene for this character's call brain. */
  noteStart(characterId: string, savePath: string | undefined, recentContext?: string): void;
  /** True when the line was taken by the fast brain (the agent must not see it). */
  prompt(cmd: CanvasVoicePrompt): boolean;
  /** True when a speaking call brain was stopped (the agent is not aborted). */
  abort(characterId: string, savePath: string | undefined): boolean;
  /** The call hung up: its records settle (bounded), then the brain is gone. */
  endCall(characterId: string, savePath: string | undefined): Promise<void>;
  /** The socket closed. */
  close(): void;
}

const keyOf = (savePath: string, characterId: string) => `${savePath}\u0000${characterId}`;

export function createCanvasVoiceSocket(deps: CanvasVoiceDeps, send: (frame: Record<string, unknown>) => void): CanvasVoiceSocket {
  const brains = new Map<string, FastBrain>();
  const scenes = new Map<string, string>();
  let closed = false;

  const wrap = (characterId: string, savePath: string) => (frame: Record<string, unknown>) => {
    if (closed || !deps.isCurrent(savePath)) return;
    send({ type: VOICE_BRAIN_FRAME, characterId, savePath, frame });
  };

  const finish = async (key: string, wait: number) => {
    const brain = brains.get(key);
    if (!brain) return;
    brains.delete(key);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([brain.close(), new Promise<void>((r) => { timer = setTimeout(r, wait); })]);
    clearTimeout(timer);
  };

  return {
    noteStart(characterId, savePath, recentContext) {
      if (!savePath || typeof recentContext !== 'string') return;
      const key = keyOf(savePath, characterId);
      scenes.set(key, recentContext);
      brains.get(key)?.start(recentContext);
    },
    prompt(cmd) {
      if (closed || cmd.via !== 'voice' || cmd.mode !== undefined || deps.mode() !== 'fast' || !cmd.savePath) return false;
      const { characterId, savePath } = cmd;
      const key = keyOf(savePath, characterId);
      if (!deps.isCurrent(savePath)) {
        send({ type: VOICE_BRAIN_FRAME, characterId, savePath, frame: { type: 'error', characterId, savePath, message: 'The active world changed before the character could answer.' } });
        return true;
      }
      let brain = brains.get(key);
      if (!brain) {
        brain = deps.makeBrain(characterId, savePath, wrap(characterId, savePath));
        const scene = scenes.get(key);
        brain.start(scene);
        brains.set(key, brain);
      }
      brain.prompt(cmd.message);
      return true;
    },
    abort(characterId, savePath) {
      if (!savePath) return false;
      const brain = brains.get(keyOf(savePath, characterId));
      if (!brain?.busy()) return false;
      brain.abort();
      return true;
    },
    async endCall(characterId, savePath) {
      if (savePath) await finish(keyOf(savePath, characterId), deps.recordWaitMs ?? RECORD_WAIT_MS);
    },
    close() {
      if (closed) return;
      closed = true;
      for (const key of [...brains.keys()]) void finish(key, deps.recordWaitMs ?? RECORD_WAIT_MS);
    },
  };
}
