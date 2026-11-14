// A direct voice call's lines on the canvas /ws (engine/voice-canvas-brain.ts): the page relays
// voice-live's brain frames as `character_prompt` via voice, and the fast brain answers them back
// to that socket only — the browser edition's ticket-mode calls. AIRP_VOICE_BRAIN=agent leaves
// every frame to the agent. Fake sockets and a fake streaming model only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createJiti } from '../../../vendor/pi-rp/node_modules/jiti/lib/jiti.mjs';

const jiti = createJiti(import.meta.url, { moduleCache: false });
const { createCanvasVoiceSocket, VOICE_BRAIN_FRAME } = await jiti.import('../src/engine/voice-canvas-brain.ts');
const { createFastBrain, voiceModelEndpoint } = await jiti.import('../src/engine/voice-fast-brain.ts');

const SAVE = '/saves/a';
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (cond, ms = 2000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await tick(2);
  }
};

function fakeBrain() {
  const seen = [];
  let busy = false;
  return {
    seen,
    setBusy: (b) => { busy = b; },
    brain: {
      start: (c) => seen.push(['start', c]),
      prompt: (m) => { seen.push(['prompt', m]); busy = true; },
      abort: () => { seen.push(['abort']); busy = false; },
      close: async () => { seen.push(['close']); },
      busy: () => busy,
    },
  };
}

function socket({ mode = 'fast', current = () => true } = {}) {
  const sent = [];
  const made = [];
  const sock = createCanvasVoiceSocket({
    mode: () => mode,
    isCurrent: current,
    makeBrain: (characterId, savePath, up) => {
      const f = fakeBrain();
      made.push({ characterId, savePath, up, ...f });
      return f.brain;
    },
    recordWaitMs: 20,
  }, (frame) => sent.push(frame));
  return { sock, sent, made };
}

test('a line said over a direct call goes to the fast brain (with the scene); a dialogue line or a steer does not', () => {
  const { sock, made } = socket();
  sock.noteStart('vera', SAVE, 'the inn at night');
  assert.equal(sock.prompt({ characterId: 'vera', savePath: SAVE, message: 'typed in the dock' }), false);
  assert.equal(sock.prompt({ characterId: 'vera', savePath: SAVE, message: 'steer', via: 'voice', mode: 'steer' }), false);
  assert.equal(made.length, 0);
  assert.equal(sock.prompt({ characterId: 'vera', savePath: SAVE, message: '你好', via: 'voice' }), true);
  assert.equal(sock.prompt({ characterId: 'vera', savePath: SAVE, message: '还在吗', via: 'voice' }), true);
  assert.equal(made.length, 1, 'one brain per call character');
  assert.deepEqual(made[0].seen, [['start', 'the inn at night'], ['prompt', '你好'], ['prompt', '还在吗']]);
});

test('its frames go to this socket only, wrapped as voice_brain; a stale world sends nothing', () => {
  let current = true;
  const { sock, sent, made } = socket({ current: () => current });
  sock.prompt({ characterId: 'vera', savePath: SAVE, message: '你好', via: 'voice' });
  made[0].up({ type: 'character_delta', characterId: 'vera', savePath: SAVE, delta: '晚上好。', turnId: 'voice:1' });
  assert.deepEqual(sent, [{ type: VOICE_BRAIN_FRAME, characterId: 'vera', savePath: SAVE, frame: { type: 'character_delta', characterId: 'vera', savePath: SAVE, delta: '晚上好。', turnId: 'voice:1' } }]);
  current = false;
  made[0].up({ type: 'character_idle', characterId: 'vera', savePath: SAVE, turnId: 'voice:1' });
  assert.equal(sent.length, 1);
  assert.equal(sock.prompt({ characterId: 'vera', savePath: SAVE, message: 'again', via: 'voice' }), true);
  assert.equal(sent.at(-1).frame.type, 'error', 'a line for a world no longer open fails at once');
});

test('abort: a speaking call brain is barged in on (the agent untouched); otherwise the abort is the agent’s', () => {
  const { sock, made } = socket();
  assert.equal(sock.abort('vera', SAVE), false, 'no call brain: the agent’s abort');
  sock.prompt({ characterId: 'vera', savePath: SAVE, message: '你好', via: 'voice' });
  assert.equal(sock.abort('vera', SAVE), true);
  assert.deepEqual(made[0].seen.at(-1), ['abort']);
  assert.equal(sock.abort('vera', SAVE), false, 'not speaking any more: a dock abort reaches the agent');
});

test('hang-up settles the brain’s records before the summary; the next call gets a new brain; socket close closes all', async () => {
  const { sock, made } = socket();
  sock.prompt({ characterId: 'vera', savePath: SAVE, message: '你好', via: 'voice' });
  await sock.endCall('vera', SAVE);
  assert.deepEqual(made[0].seen.at(-1), ['close']);
  sock.prompt({ characterId: 'vera', savePath: SAVE, message: '又是我', via: 'voice' });
  assert.equal(made.length, 2);
  sock.close();
  await tick(5);
  assert.deepEqual(made[1].seen.at(-1), ['close']);
  assert.equal(sock.prompt({ characterId: 'vera', savePath: SAVE, message: 'late', via: 'voice' }), false);
});

test('AIRP_VOICE_BRAIN=agent: nothing is taken here, every frame goes to the agent as before', () => {
  const { sock, made } = socket({ mode: 'agent' });
  assert.equal(sock.prompt({ characterId: 'vera', savePath: SAVE, message: '你好', via: 'voice' }), false);
  assert.equal(sock.abort('vera', SAVE), false);
  assert.equal(made.length, 0);
});

test('browser edition: the in-tab server answers a call line through AIRP_AI_BASE with the account token, speech-clean, with turnIds', async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'airp-canvas-voice-repo-'));
  const world = fs.mkdtempSync(path.join(os.tmpdir(), 'airp-canvas-voice-world-'));
  // What browser-mode.ts serverEnv gives the tab's server: the AI service, no key of its own.
  const env = { AIRP_AI_BASE: 'https://ai.worldlines.example/v1' };
  const hooks = globalThis;
  const before = hooks.__airpAccountToken;
  hooks.__airpAccountToken = async () => 'account-token';
  const calls = [];
  const request = async (url, init) => {
    calls.push({ url: String(url), auth: new Headers(init.headers).get('authorization'), body: JSON.parse(init.body) });
    const enc = new TextEncoder();
    const chunks = ['晚上好，', '（放下茶杯）', '请坐。'];
    return new Response(new ReadableStream({
      start(c) {
        for (const d of chunks) c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: d } }] })}\n\n`));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  const sent = [];
  const fanned = [];
  const records = [];
  try {
    const sock = createCanvasVoiceSocket({
      mode: () => 'fast',
      isCurrent: () => true,
      makeBrain: (characterId, savePath, up) => createFastBrain({
        characterId,
        worldRoot: savePath,
        model: () => voiceModelEndpoint(repo, world, { env, request }),
        soul: () => ({ name: '千鹤', text: '旅店的女将。' }),
        language: () => 'zh-CN',
        readSession: () => null,
        record: async (player, reply) => { records.push({ player, reply }); },
        broadcast: (frame) => fanned.push(frame),
        log: () => {},
      }, up),
    }, (frame) => sent.push(frame));
    assert.equal(sock.prompt({ characterId: 'chizuru', savePath: SAVE, message: '你好', via: 'voice' }), true);
    await until(() => sent.some((f) => f.frame.type === 'character_idle'));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://ai.worldlines.example/v1/chat/completions');
    assert.equal(calls[0].auth, 'Bearer account-token');
    assert.equal(calls[0].body.stream, true);
    assert.ok(sent.every((f) => f.type === 'voice_brain' && f.characterId === 'chizuru' && f.savePath === SAVE && f.frame.turnId === 'voice:1'));
    assert.equal(sent.filter((f) => f.frame.type === 'character_delta').map((f) => f.frame.delta).join(''), '晚上好，请坐。', 'never the stage direction');
    assert.ok(fanned.length > 0 && fanned.every((f) => f.via === 'voice'), 'the dialogue’s copy is marked as the call’s');
    assert.equal(fanned.find((f) => f.type === 'character_message').text, '晚上好，（放下茶杯）请坐。');
    await sock.endCall('chizuru', SAVE);
    assert.deepEqual(records, [{ player: '你好', reply: '晚上好，（放下茶杯）请坐。' }]);
  } finally {
    hooks.__airpAccountToken = before;
  }
});

test('index.ts routes the canvas /ws call lines through the canvas voice socket', async () => {
  const src = await readFile(new URL('../src/index.ts', import.meta.url), 'utf8');
  assert.match(src, /if \(callBrains\.prompt\(data\)\) return;/);
  assert.match(src, /if \(callBrains\.abort\(characterId, worldPath\)\) return;/);
  assert.match(src, /callBrains\.noteStart\(characterId, worldPath, data\.recentContext\)/);
  assert.match(src, /if \(data\.via === 'voice'\) await callBrains\.endCall\(/);
  assert.match(src, /callBrains\.close\(\);/);
  assert.match(src, /mode: \(\) => voiceBrainModeFromEnv\(\)/);
  // The proxy and the canvas route build the same brain.
  assert.equal(src.match(/callFastBrain\(characterId, savePath/g)?.length, 2);
});
