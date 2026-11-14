// Narration on the Worldlines AI service.
// Run: node --test apps/server/test/narration-model.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from '../../../vendor/pi-rp/node_modules/jiti/lib/jiti.mjs';

const jiti = createJiti(import.meta.url, { moduleCache: false });
const { NARRATION_MODEL, narrationViaService, narrationModelFor } = await jiti.import('../src/engine/narration-model.ts');
const { modelPreferenceArgs } = await jiti.import('../src/engine/model-preferences.ts');
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const SERVICE = { AIRP_AI_BASE: 'https://ai.example/v1' };
const PAT = { AIRP_AI_BASE: 'https://ai.example/v1', AIRP_AI_KEY: 'wl_pat_x' };
const OWN = { DEEPSEEK_API_KEY: 'sk-own', AIRP_AI_ACCOUNT: '0' };

test('which way narration goes: the service (browser build / AIRP_AI_BASE) vs an own DeepSeek key vs nothing', () => {
  assert.equal(NARRATION_MODEL, 'narration');
  assert.equal(narrationViaService(SERVICE), true);
  assert.equal(narrationViaService({ ...SERVICE, DEEPSEEK_API_KEY: 'sk' }), true, 'the browser build routes every agent to its gateway (local keys swap the model there)');
  assert.equal(narrationViaService(OWN), false);
  assert.equal(narrationViaService({ AIRP_AI_ACCOUNT: '0' }), false, 'not signed in, no key: unchanged');
  assert.equal(narrationViaService(PAT), false, 'a personal access token is refused narration by the service: deepseek-v4-flash stays');
});

test('a DeepSeek pick becomes narration on the service; other providers and an own key are untouched', () => {
  assert.equal(narrationModelFor('deepseek', 'deepseek-v4-flash', SERVICE), 'narration');
  assert.equal(narrationModelFor('deepseek', 'deepseek-v4-pro', SERVICE), 'narration', 'a world hint for DeepSeek too');
  assert.equal(narrationModelFor('openai', 'gpt-6-luna', SERVICE), 'gpt-6-luna');
  assert.equal(narrationModelFor('deepseek', 'deepseek-v4-flash', OWN), 'deepseek-v4-flash');
  assert.equal(narrationModelFor('deepseek', 'deepseek-v4-flash', PAT), 'deepseek-v4-flash');
});

test('the writer and character agents: --model narration on the service, the saved / default DeepSeek pick otherwise', () => {
  const world = fs.mkdtempSync(path.join(os.tmpdir(), 'airp-narration-'));
  try {
    assert.deepEqual(modelPreferenceArgs(world, 'writer', null, SERVICE), ['--provider', 'deepseek', '--model', 'narration', '--thinking', 'low']);
    assert.deepEqual(modelPreferenceArgs(world, 'character', null, SERVICE), ['--provider', 'deepseek', '--model', 'narration', '--thinking', 'low']);
    assert.deepEqual(modelPreferenceArgs(world, 'writer', null, OWN), ['--provider', 'deepseek', '--model', 'deepseek-v4-flash', '--thinking', 'low']);
    assert.deepEqual(modelPreferenceArgs(world, 'writer', { provider: 'openai', model: 'gpt-6-luna', thinking: 'low' }, SERVICE), ['--provider', 'openai', '--model', 'gpt-6-luna', '--thinking', 'low']);
  } finally {
    fs.rmSync(world, { recursive: true, force: true });
  }
});

test('pi knows the model: narration is listed under the bundled provider (pi-rp exits on an unknown --model); no DeepSeek-only compat', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'config/deepseek-models.example.json'), 'utf8'));
  const m = cfg.providers.deepseek.models.find((x) => x.id === 'narration');
  assert.ok(m);
  assert.equal(m.compat.thinkingFormat, undefined, 'no DeepSeek thinking switch: the platform turns thinking off per vendor');
  assert.equal(m.compat.requiresReasoningContentOnAssistantMessages, undefined, 'no reasoning_content sent back in the history');
  assert.equal(m.contextWindow, 128000, 'compacts within the smallest window the service may answer with');
});

test('the writer fast path and the Voice Live brain ask for narration on the service', () => {
  const fast = fs.readFileSync(path.join(here, '../src/engine/writer-fast-path.ts'), 'utf8');
  assert.match(fast, /AIRP_WRITER_FAST_PATH_MODEL\?\.trim\(\) \|\| narrationModelFor\('deepseek', 'deepseek-v4-flash', this\.env\)/);
  const brain = fs.readFileSync(path.join(here, '../src/engine/voice-fast-brain.ts'), 'utf8');
  assert.match(brain, /preference\.provider === 'deepseek' \? \(g\.account \? NARRATION_MODEL : 'deepseek-v4-flash'\) : preference\.model/);
});
