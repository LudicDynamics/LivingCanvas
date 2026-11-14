/**
 * Narration on the Worldlines AI service: every NARRATIVE call that goes through the service asks for the
 * service's `narration` model (which models answer is the service's business, not this repository's):
 *   - the writer and the character agents (model-preferences.ts modelPreferenceArgs),
 *   - the writer's fast path (writer-fast-path.ts),
 *   - a Voice Live call's character brain (voice-fast-brain.ts).
 * A DeepSeek pick (the default, a saved pick, a world's hint) becomes `narration` there. The server's small state-like
 * jobs (suggestions, the tick, chat summaries, the workshop) keep deepseek-v4-flash.
 *
 * `narration` is for Worldlines' own sign-ins only: a personal access token (AIRP_AI_KEY) is refused it, so a host
 * on a PAT keeps deepseek-v4-flash. An own DeepSeek key (DEEPSEEK_API_KEY on this computer) keeps DeepSeek: the call
 * never touches the service. In the browser build 「使用本机密钥」 replaces the model with the player's own anyway
 * (apps/browser-runtime local-key.ts).
 */
import { readAiGateway } from '../ai-gateway.js';

export const NARRATION_MODEL = 'narration';

/** Does a narrative call go through the Worldlines AI service on a Worldlines sign-in (the browser build / a configured service without a PAT, or signed in / a trial guest without an own DeepSeek key)? */
export function narrationViaService(env: NodeJS.ProcessEnv = process.env): boolean {
  if ((env.AIRP_AI_BASE ?? '').trim()) return !(env.AIRP_AI_KEY ?? '').trim();
  if ((env.DEEPSEEK_API_KEY ?? '').trim()) return false;
  return Boolean(readAiGateway(env, { guest: true }));
}

/** The model a narrative role asks for: a DeepSeek pick on the service → `narration`; anything else unchanged. */
export function narrationModelFor(provider: string, model: string, env: NodeJS.ProcessEnv = process.env): string {
  return provider === 'deepseek' && narrationViaService(env) ? NARRATION_MODEL : model;
}
