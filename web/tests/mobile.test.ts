import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { shareMetadata } from '../hosting.ts';
import { Drag } from '../src/drag.ts';
import { shareScore } from '../src/share.ts';

const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const url = 'https://example.org/games/jump/';

test('portable preview uses an HTTPS image and leaves the hosted page URL alone', () => {
  const html = shareMetadata(template);
  assert.equal(html.match(/content="https:\/\/[^"]+\/archive\/v1\/packaging\/web\/share-card.png"/g)?.length, 2);
  assert.doesNotMatch(html, /rel="canonical"|property="og:url"/);
  for (const file of ['favicon.ico', 'favicon-32.png', 'apple-touch-icon.png', 'site.webmanifest']) {
    assert.ok(html.includes(`href="/${file}"`));
  }
});

test('host-specific metadata points to the bundled card under the chosen subdirectory', () => {
  for (const address of [url, url.slice(0, -1)]) {
    const html = shareMetadata(template, address);
    assert.ok(html.includes(`property="og:url" content="${url}"`));
    assert.ok(html.includes(`rel="canonical" href="${url}"`));
    for (const key of ['og:image', 'twitter:image']) {
      assert.ok(html.includes(`"${key}" content="${url}share-card.png"`));
    }
  }
  const escaped = shareMetadata(template, url + 'A&B/$&');
  assert.ok(escaped.includes('A&amp;B/$&amp;/share-card.png'));
  for (const invalid of ['file:///tmp', '/local', 'https:///bad', 'https://user:x@host/', url + '#',
    url + '?', url + 'bad path', 'https://example.org:0', 'https://example.org:/', 'https://example.org:99999', url + '\\bad']) {
    assert.throws(() => shareMetadata(template, invalid));
  }
});

test('the aiming finger keeps control during a second touch, capture loss and pause', () => {
  const drag = new Drag();
  const point = (pointerId: number, clientX: number, clientY: number) => ({ pointerId, clientX, clientY });
  const motion: number[][] = [];
  const look = (x: number, y: number) => motion.push([x, y]);
  assert.ok(drag.start(point(2, 10, 20)));
  assert.equal(drag.start(point(3, 80, 40)), false);
  drag.move(point(3, 1, 1), look);
  assert.equal(drag.finish(3, 'pointerup'), false);
  drag.move(point(2, 15, 14), look);
  assert.deepEqual(motion, [[5, -6]]);
  assert.equal(drag.finish(2, 'pointerup'), false);
  for (const type of ['lostpointercapture', 'pointercancel', 'pointerup']) {
    assert.ok(drag.start(point(1, 40, 12)));
    drag.move(point(1, 41, 12), look);
    assert.equal(drag.finish(1, type), type === 'pointerup');
    assert.equal(drag.finish(1, 'pointerup'), false, 'at most one shot per tap');
  }
  drag.start(point(4, 0, 0));
  drag.cancel();
  assert.equal(drag.finish(4, 'pointerup'), false);
});

test('native sharing omits private query data and cancellation does not copy', async () => {
  const calls: ShareData[] = [];
  const copied: string[] = [];
  const clipboard = { writeText: async (text: string) => { copied.push(text); } };
  const share = async (data?: ShareData) => { calls.push(data!); };
  assert.equal(await shareScore({ share, clipboard }, 54, true, url + 'index.html?q=1#score'), '');
  assert.equal(calls[0].url, url);
  assert.match(calls[0].text!, /54.*defeated/);
  const cancel = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  assert.equal(await shareScore({ share: cancel, clipboard }, 11, false, url), '');
  assert.deepEqual(copied, []);
});

test('blocked sharing falls back to clipboard and then selectable text', async () => {
  const reject = async () => { throw new Error('Blocked'); };
  const copied: string[] = [];
  const clipboard = { writeText: async (text: string) => { copied.push(text); } };
  assert.match(await shareScore({ share: reject, clipboard }, 6, false, url), /copied/);
  assert.deepEqual(copied, [`I scored 6 in Hyper Jump! ${url}`]);
  assert.equal(await shareScore({ clipboard: { writeText: reject } }, 6, false, url), copied[0]);
  assert.equal(await shareScore({}, 6, false, url), copied[0]);
});
