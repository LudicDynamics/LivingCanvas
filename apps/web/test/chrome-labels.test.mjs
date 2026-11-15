// Fewer buttons: words over ✎ / the bag / the avatar for a player's first beats, and the bottom-right row
// with one button no longer reaching the bag.
// Run: node --test apps/web/test/chrome-labels.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from '../../../vendor/pi-rp/node_modules/jiti/lib/jiti.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');
const read = (p) => fs.readFileSync(path.join(webRoot, p), 'utf8');
const jiti = createJiti(import.meta.url, { moduleCache: false });
const m = await jiti.import('../src/lib/chrome-labels.ts');

const memory = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, map };
};

test('three beats, then the words are gone for good', () => {
  const store = memory();
  assert.equal(m.CHROME_LABEL_BEATS, 3);
  assert.equal(m.readLabelBeats(store), 0);
  assert.equal(m.labelsShown(0), true);
  assert.equal(m.noteLabelBeat(store), 1);
  assert.equal(m.noteLabelBeat(store), 2);
  assert.equal(m.labelsShown(2), true);
  assert.equal(m.noteLabelBeat(store), 3);
  assert.equal(m.labelsShown(3), false);
  assert.equal(m.noteLabelBeat(store), 3, 'stops counting');
  assert.equal(store.map.get(m.CHROME_LABELS_KEY), JSON.stringify({ beats: 3 }));
});

test('storage that throws or holds junk never breaks the page', () => {
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(m.readLabelBeats(broken), 0);
  assert.equal(m.noteLabelBeat(broken), 1);
  assert.equal(m.readLabelBeats(null), 0);
  assert.equal(m.parseLabelBeats('nope'), 0);
  assert.equal(m.parseLabelBeats('{"beats":-2}'), 0);
  assert.equal(m.parseLabelBeats('{"beats":2.7}'), 2);
});

test('App: the words sit on ✎, the bag and the avatar, counted by writer turns and character answers', () => {
  const app = read('src/App.tsx');
  assert.match(app, /const chromeLabels = companion && !nookChar && !launcherOpen && labelsShown\(labelBeats\);/);
  assert.match(app, /label=\{chromeLabels \? t\('Write something'\) : null\}/);
  assert.match(app, /\{chromeLabels && !bagOpen && <span className="chrome-label chrome-label--bag"[^>]*>\{t\('Items'\)\}<\/span>\}/);
  assert.match(app, /\{chromeLabels && !profileOpen && <span className="chrome-label chrome-label--orb"[^>]*>\{t\('Status'\)\}<\/span>\}/);
  assert.match(app, /if \(!turn\?\.turn \|\| writer\.error \|\| Date\.now\(\) - turn\.at < 1500\) return;\s*labelBeat\(\);/);
  assert.match(app, /onCharacterAnswered=\{\(\) => \{ markGuide\('speak'\); labelBeat\(\);/);
  const fab = read('src/components/chrome/WriterFab.tsx');
  assert.match(fab, /\{label && !open && <span className="chrome-label chrome-label--writer"/);
  const messages = JSON.parse(read('src/lib/messages.json'));
  for (const key of ['Write something', 'Items', 'Status', 'You can do now', 'All options · {count}', 'New suggestions',
    'Tell the writer what you do, or pick one below.', 'Tell the writer what you do next.',
    'Not sure what to do? Press ✎ — what you can do now is listed there.']) {
    for (const locale of ['zh-CN', 'ja', 'ko']) assert.ok(messages[key]?.[locale], `${key} → ${locale}`);
  }
  assert.equal(messages['Write something']['zh-CN'], '写点什么');
  assert.equal(messages['Items']['zh-CN'], '物品');
  assert.equal(messages['All options · {count}']['zh-CN'], '全部选项 · {count}');
  assert.equal(messages['New suggestions']['zh-CN'], '换一批');
});

test('the bag clears the lone ✎ at every width (the ✦ beside it is gone)', () => {
  const proto = read('src/prototype.css');
  const fabCss = read('src/components/chrome/writer-fab.css');
  const px = (re, src) => Number(src.match(re)?.[1]);
  // Wide: ✎ is 56px at right 24px; the bag starts 25 + 72 = 97px from the right.
  assert.equal(px(/\.writer-fab__button \{\s*width: (\d+)px;/, fabCss), 56);
  assert.equal(px(/\.writer-fab \{\s*position: absolute;\s*right: (\d+)px;/, fabCss), 24);
  assert.ok(25 + px(/\.prototype-belongings \{[^}]*margin-right: (\d+)px;/, proto) > 24 + 56);
  // Phone: ✎ at right 12px; the bag at max(16px, …) + its margin, at least 8px clear.
  assert.equal(px(/@media \(max-width: 1100px\) \{\s*\.writer-fab \{\s*right: (\d+)px;/, fabCss), 12);
  const phone = px(/@media \(max-width: 700px\) \{\s*\.prototype-belongings \{[^}]*margin-right: (\d+)px;/, proto);
  assert.ok(16 + phone >= 12 + 56 + 8, `phone margin ${phone}px`);
  // Nothing in the companion offset is sized for two buttons any more.
  assert.doesNotMatch(read('src/components/chrome/now-panel.css'), /--character-dock-fab-room/);
});
