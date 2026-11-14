// A guest of the trial may call. Signed out, the ticket
// route asks ai with the guest session's token (sync/guest-session.ts `__airpGuestToken`, null outside a trial
// world); with neither an account nor a guest it is still 401 signed_out. ai's refusal for a guest out of minutes
// (429 guest_voice_exhausted) reaches the page as is, so the call card offers sign-in.
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { createLiveRouter } from '../dist/routes/live.js';
import { setGatewayWorldSource } from '../dist/gateway-world.js';

const SAVE = '/saves/trial';

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

async function harness(t, ai) {
  const seen = [];
  const worlds = [];
  const aiServer = http.createServer((req, res) => {
    seen.push(req.headers.authorization);
    worlds.push(req.headers['x-worldlines-world'] ?? null);
    req.resume();
    const [status, body] = ai();
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  const aiPort = await listen(aiServer);
  const store = {
    worldRoot: SAVE,
    async readFile() { throw new Error('no README'); },
    async getManifest() { throw new Error('no manifest'); },
  };
  const registry = { isWorldRootCurrent: () => true, captureWorldEpoch: () => 0, isWorldIdentityCurrent: () => true };
  const app = express();
  app.use(express.json());
  app.use('/api', createLiveRouter(() => store, registry));
  const server = http.createServer(app);
  const port = await listen(server);
  const saved = { tickets: process.env.VOICE_LIVE_TICKETS_URL, remote: process.env.AIRP_REMOTE_CONFIG, hook: globalThis.__airpGuestToken };
  process.env.VOICE_LIVE_TICKETS_URL = `http://127.0.0.1:${aiPort}/v1/voice/live/ticket`;
  // nobody signed in on this computer
  process.env.AIRP_REMOTE_CONFIG = path.join(os.tmpdir(), `airp-no-remote-${process.pid}.json`);
  t.after(async () => {
    for (const [k, v] of [['VOICE_LIVE_TICKETS_URL', saved.tickets], ['AIRP_REMOTE_CONFIG', saved.remote]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    globalThis.__airpGuestToken = saved.hook;
    await new Promise((r) => server.close(r));
    await new Promise((r) => aiServer.close(r));
  });
  const post = async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/live/voice-live/ticket`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ characterId: 'vera', savePath: SAVE }),
    });
    return { status: res.status, body: await res.json() };
  };
  return { seen, worlds, post };
}

test('signed out with a guest session: the ticket is asked with the guest token', async (t) => {
  const h = await harness(t, () => [201, { ticket: 'wlvt_abcdefghijklmnopqrstuvwxyz', url: 'wss://ai.example.test/v1/voice/live', remaining_seconds: 600 }]);
  globalThis.__airpGuestToken = async () => 'guest-token';
  // ai admits a guest's ticket only with the trial world named (X-Worldlines-World), like chat
  setGatewayWorldSource(() => 'last-train');
  t.after(() => setGatewayWorldSource(() => null));
  const out = await h.post();
  assert.equal(out.status, 200);
  assert.deepEqual(h.worlds, ['last-train']);
  assert.equal(out.body.mode, 'direct');
  assert.equal(out.body.remainingSeconds, 600);
  assert.deepEqual(h.seen, ['Bearer guest-token']);
});

test('a guest out of free minutes: 429 guest_voice_exhausted reaches the page', async (t) => {
  const h = await harness(t, () => [429, { error: { code: 'guest_voice_exhausted', message: 'Sign in or subscribe to keep calling.' } }]);
  globalThis.__airpGuestToken = async () => 'guest-token';
  const out = await h.post();
  assert.equal(out.status, 429);
  assert.equal(out.body.code, 'guest_voice_exhausted');
});

test('no account and no guest session (not a trial world): 401 signed_out, ai is not asked', async (t) => {
  const h = await harness(t, () => [500, {}]);
  globalThis.__airpGuestToken = async () => null;
  const out = await h.post();
  assert.equal(out.status, 401);
  assert.equal(out.body.code, 'signed_out');
  assert.deepEqual(h.seen, []);
});
