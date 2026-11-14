// ✦ 「现在能做什么」: the picks model, the card's render, and its wiring in App.
// Run: node --test apps/web/test/now-panel.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createJiti } from '../../../vendor/pi-rp/node_modules/jiti/lib/jiti.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');
const repoRoot = path.resolve(webRoot, '../..');
const jiti = createJiti(import.meta.url, { moduleCache: false });
const m = await jiti.import('../src/lib/now-model.ts');
const read = (p) => fs.readFileSync(path.join(webRoot, p), 'utf8');

const slip = (key, extra = {}) => ({ key, label: key, glyph: '✎', ...extra });
const line = (key, say = key) => ({ key, say });

// ── the model ──

test('hint slips and hint lines lead; then new moves, other lines, moves already made', () => {
  const picks = m.nowPicks({
    slips: [slip('used-door', { used: true }), slip('take'), slip('hinted')],
    lines: { other: [line('opt:a')], pal: [line('hint:h1:look first')] },
    hinted: new Set(['hinted']),
    hintBy: 'pal',
    max: 10,
  });
  assert.deepEqual(picks.map((p) => p.key), ['slip:hinted', 'line:hint:h1:look first', 'slip:take', 'line:opt:a', 'slip:used-door']);
});

test('a slip handed over by a character counts as hinted', () => {
  const picks = m.nowPicks({ slips: [slip('a'), slip('b', { by: 'pal' })], lines: {} });
  assert.deepEqual(picks.map((p) => p.key), ['slip:b', 'slip:a']);
});

test('at most three by default, no duplicates', () => {
  const picks = m.nowPicks({ slips: [slip('a'), slip('a'), slip('b'), slip('c'), slip('d')], lines: {} });
  assert.equal(m.NOW_MAX, 3);
  assert.deepEqual(picks.map((p) => p.key), ['slip:a', 'slip:b', 'slip:c']);
});

test('nothing to pick → empty; the line pick keeps who it is said to', () => {
  assert.deepEqual(m.nowPicks({ slips: [], lines: {} }), []);
  const [p] = m.nowPicks({ slips: [], lines: { 'xia-cheng': [line('opt:who', 'Who is Su He?')] } });
  assert.equal(p.kind, 'line');
  assert.equal(p.to, 'xia-cheng');
  assert.equal(p.line.say, 'Who is Su He?');
});

test('fresh count skips moves already made', () => {
  const picks = m.nowPicks({ slips: [slip('a', { used: true }), slip('b')], lines: { x: [line('l')] }, max: 5 });
  assert.equal(m.nowFreshCount(picks), 2);
});

test('asking the writer: why it is greyed out', () => {
  const base = { worldReady: true, worldFrozen: false, writerLocked: false };
  assert.equal(m.askWriterState(base), 'available');
  assert.equal(m.askWriterState({ ...base, worldReady: false }), 'no-world');
  assert.equal(m.askWriterState({ ...base, worldFrozen: true, writerLocked: true }), 'frozen');
  assert.equal(m.askWriterState({ ...base, writerLocked: true }), 'writing');
});

// ── the card (server render, as card-skeleton-render does) ──

let NowPanel = null;
let React = null;
let renderToStaticMarkup = null;
try {
  const require = createRequire(pathToFileURL(path.join(webRoot, 'test/x.mjs')));
  const esbuild = require(path.join(repoRoot, 'node_modules/.pnpm/esbuild@0.25.12/node_modules/esbuild/lib/main.js'));
  React = await import('react');
  ({ renderToStaticMarkup } = await import('react-dom/server'));
  const out = await esbuild.build({
    entryPoints: [path.join(webRoot, 'src/components/chrome/NowPanel.tsx')],
    bundle: true,
    write: false,
    format: 'esm',
    jsx: 'automatic',
    loader: { '.css': 'empty' },
    external: ['react', 'react/jsx-runtime', 'react-dom'],
    platform: 'node',
    absWorkingDir: webRoot,
  });
  const cacheDir = path.join(webRoot, 'node_modules/.cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const dir = fs.mkdtempSync(path.join(cacheDir, 'airp-now-'));
  const file = path.join(dir, 'NowPanel.mjs');
  fs.writeFileSync(file, out.outputFiles.find((f) => f.path.endsWith('.js'))?.text ?? out.outputFiles[0].text, 'utf-8');
  ({ NowPanel } = await import(pathToFileURL(file).href));
  fs.rmSync(dir, { recursive: true, force: true });
} catch (err) {
  console.error('render bootstrap unavailable, skipping group:', err?.message ?? err);
}
const skip = NowPanel ? false : 'esbuild/react unavailable';
const noop = () => {};
const render = (props) => renderToStaticMarkup(React.createElement(NowPanel, {
  open: false, onOpenChange: noop, picks: [], freshCount: 0, onSlip: noop, onLine: noop, ask: 'available', onAsk: noop, ...props,
}));

test('closed: only the ✦ button, with the ink count when there is something new', { skip }, () => {
  const html = render({ freshCount: 2 });
  assert.match(html, /data-testid="now-button"/);
  assert.match(html, /data-testid="now-count">2</);
  assert.doesNotMatch(html, /now-card/);
  assert.doesNotMatch(render({ freshCount: 0 }), /now-count/);
});

test('open: note, picks (slip and line), the full list, ask the writer', { skip }, () => {
  const picks = m.nowPicks({ slips: [slip('roll', { by: 'pal', glyph: '🎲' })], lines: { pal: [line('opt:who', 'Who is Su He?')] } });
  const html = render({
    open: true,
    picks,
    note: { by: 'pal', text: 'Ask whoever saw her first.' },
    faces: { pal: { name: 'Xia Cheng' } },
    children: React.createElement('div', { 'data-testid': 'rail' }),
  });
  assert.match(html, /data-testid="now-card"/);
  assert.match(html, /data-testid="now-note"[^>]*>.*Xia Cheng.*Ask whoever saw her first\./);
  assert.match(html, /data-pick="slip:roll"/);
  assert.match(html, /data-pick="line:opt:who"[^>]*>.*Who is Su He\?/);
  assert.match(html, /data-testid="rail"/);
  assert.match(html, /data-testid="now-ask"/);
  assert.doesNotMatch(html, /data-testid="now-ask" disabled/);
  assert.doesNotMatch(html, /now-count/, 'no ink count while open');
});

test('open with nothing suggested: the empty line; asking greyed out with its reason', { skip }, () => {
  const html = render({ open: true, ask: 'writing' });
  assert.match(html, /data-testid="now-empty"/);
  assert.match(html, /data-testid="now-ask" disabled=""/);
  assert.match(html, /already working/i);
});

// ── the wiring (source checks: App is too big to render here) ──

test('App: ✦ rides beside the ✎, the list moved out of the drawer, the hint is sent directly', () => {
  const app = read('src/App.tsx');
  assert.match(app, /beside=\{streamOn \? \(\{ onSlip, closeSheet \}\) => \(\s*<NowPanel/);
  assert.match(app, /<NowPanel[\s\S]*?<ChoiceRail[\s\S]*?<\/NowPanel>/);
  assert.doesNotMatch(app, /optionCount=\{/, 'the drawer no longer carries the 「选项」 page');
  assert.match(app, /if \(tab === 'options'\) \{ setNowOpen\(true\); return; \}/, 'a guide step for 「选项」 opens ✦');
  assert.match(app, /submitWriterText\(t\(PLAY_HINT_REQUEST\), undefined, true, t\(/, 'sent at once, shown as a short request');
  const fab = read('src/components/chrome/WriterFab.tsx');
  assert.match(fab, /\{beside\?\.\(\{ onSlip:/);
  assert.match(read('src/components/chrome/WriterFab.tsx'), /className="writer-fab__buttons"/);
});
