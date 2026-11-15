// 「现在可以做」: the picks model, the parts' render,
// and their wiring in WriterFab / App.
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

// ── the parts (server render, as card-skeleton-render does) ──

let NowPicks = null;
let NowMore = null;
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
  ({ NowPicks, NowMore } = await import(pathToFileURL(file).href));
  fs.rmSync(dir, { recursive: true, force: true });
} catch (err) {
  console.error('render bootstrap unavailable, skipping group:', err?.message ?? err);
}
const skip = NowPicks ? false : 'esbuild/react unavailable';
const noop = () => {};
const renderPicks = (props) => renderToStaticMarkup(React.createElement(NowPicks, { picks: [], onSlip: noop, onLine: noop, ...props }));
const renderMore = (props) => renderToStaticMarkup(React.createElement(NowMore, {
  open: false, onOpenChange: noop, count: 0, ask: 'available', onAsk: noop, ...props,
}));

test('above the input: the hint line, then up to three picks (slip and line)', { skip }, () => {
  const picks = m.nowPicks({ slips: [slip('roll', { by: 'pal', glyph: '🎲' })], lines: { pal: [line('opt:who', 'Who is Su He?')] } });
  const html = renderPicks({ picks, note: { by: 'pal', text: 'Ask whoever saw her first.' }, faces: { pal: { name: 'Xia Cheng' } } });
  assert.match(html, /data-testid="now-note"[^>]*>.*Xia Cheng.*Ask whoever saw her first\./);
  assert.ok(html.indexOf('data-testid="now-note"') < html.indexOf('data-testid="now-picks"'), 'the hint line first');
  assert.match(html, /data-pick="slip:roll"/);
  assert.match(html, /data-pick="line:opt:who"[^>]*>.*Who is Su He\?/);
  assert.match(html, /class="now-card__picks writer-now__picks"/, 'the forced tutorial points at this list');
});

test('no hint written: one plain line; nothing to pick → no list at all', { skip }, () => {
  const empty = renderPicks({});
  assert.match(empty, /data-testid="now-hint"/);
  assert.doesNotMatch(empty, /data-testid="now-picks"/);
  assert.match(renderPicks({ picks: m.nowPicks({ slips: [slip('a')], lines: {} }) }), /data-testid="now-hint"[^>]*>Tell the writer what you do, or pick one below\./);
});

test('under the input: 「全部选项 · N」 folds the full list; 「↻ 换一批」 asks the writer, greyed out with its reason', { skip }, () => {
  const rail = React.createElement('div', { 'data-testid': 'rail' });
  const closed = renderMore({ count: 7, children: rail });
  assert.match(closed, /data-testid="now-all"[^>]*aria-expanded="false"[^>]*>All options · 7/);
  assert.doesNotMatch(closed, /data-testid="rail"/, 'folded until asked');
  assert.match(closed, /data-testid="now-ask"/);
  assert.doesNotMatch(closed, /data-testid="now-ask"[^>]*disabled/);
  assert.match(closed, /↻ <\/span>New suggestions/);
  const open = renderMore({ open: true, count: 7, children: rail });
  assert.match(open, /data-testid="now-list"[\s\S]*data-testid="rail"/);
  const busy = renderMore({ ask: 'writing' });
  assert.match(busy, /data-testid="now-ask" disabled=""/);
  assert.match(busy, /already working/i);
  assert.doesNotMatch(busy, /now-all/, 'no list, no link');
});

// ── the wiring (source checks: App is too big to render here) ──

test('WriterFab: the ✦ button and the hover tray are gone; the sheet carries the picks, the list and 换一批', () => {
  const fab = read('src/components/chrome/WriterFab.tsx');
  assert.doesNotMatch(fab, /beside\??[:(]|now-fab|writer-tray/);
  assert.match(fab, /<NowPicks picks=\{now\.picks\} note=\{now\.note\} faces=\{faces\} onSlip=\{takeSlip\} onLine=\{sayLine\} \/>/);
  assert.match(fab, /<NowMore open=\{now\.listOpen\} onOpenChange=\{now\.onListOpenChange\} count=\{now\.listCount \+ restSlips\.length\} ask=\{now\.ask\} onAsk=\{now\.onAsk\}>/);
  // The slips the three picks leave out stay reachable, under 「全部选项」, before the layer's list.
  assert.match(fab, /const restSlips = now \? slips\.filter\(\(slip\) => !picked\.has\(slip\.key\)\) : \[\];/);
  // `?` opens the sheet, as it opened ✦.
  assert.match(fab, /if \(event\.key !== '\?' \|\| event\.metaKey/);
  assert.match(fab, /className="writer-fab__buttons"/);
  const css = read('src/components/chrome/now-panel.css');
  assert.doesNotMatch(css, /now-fab|--character-dock-fab-room/, 'nothing sized for two buttons is left');
});

test('App: the list lives in the ✎ sheet, a 「选项」 request opens it unfolded, the hint is sent directly', () => {
  const app = read('src/App.tsx');
  assert.doesNotMatch(app, /<NowPanel|beside=/);
  assert.match(app, /now=\{streamOn \? \{[\s\S]*?list: \(\s*<ChoiceRail[\s\S]*?\} : undefined\}/);
  assert.doesNotMatch(app, /optionCount=\{/, 'the drawer no longer carries the 「选项」 page');
  assert.match(app, /if \(tab === 'options'\) \{ setNowListOpen\(true\); if \(!writerSheetOpenRef\.current\) onWriterOpenChangeRef\.current\(true\); return; \}/, 'a guide step for 「选项」 opens the ✎ sheet');
  assert.match(app, /onAsk: askWriterForHint,/);
  assert.match(app, /submitWriterText\(t\(PLAY_HINT_REQUEST\), undefined, true, t\(/, 'sent at once, shown as a short request');
  const layout = read('src/lib/drawer-layout.ts');
  assert.doesNotMatch(layout, /'\.now-card'/);
});
