// Screen-free tests for the custom Godot loader and share bridge. No browser required.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {runInNewContext} = require('node:vm');

const folder = process.argv[2];
const template = resolve(__dirname, '../godot/shell.html');
const source = readFileSync(folder ? resolve(folder, 'index.html') : template, 'utf8');
const code = source.match(/<script>([\s\S]+?)<\/script>/)[1]
    .replace('$GODOT_CONFIG', '{"canvasResizePolicy":2}')
    .replace('$GODOT_THREADS_ENABLED', 'false');
const url = 'https://example.invalid/arcade/jump/';

if (folder) {
  const bytes = readFileSync(resolve(folder, 'index.wasm'));
  const wasm = new WebAssembly.Module(bytes);
  assert(WebAssembly.Module.exports(wasm).length > 0);
  for (const script of ['index.js', 'index.audio.worklet.js', 'index.audio.position.worklet.js']) {
    new Function(readFileSync(resolve(folder, script), 'utf8'));
  }
}

async function setup({missing = [], protocol = 'https:', reject = false} = {}) {
  const ids = {};
  let starts = 0;
  const calls = [];
  const window = {
    innerWidth: 600, innerHeight: 400, matchMedia: () => ({matches: true}),
    prompt: (...args) => calls.push(args)
  };
  const document = {
    hidden: false,
    querySelector: () => null,
    getElementById: id => ids[id] ??= {
      hidden: ['issue', 'retry'].includes(id),
      addEventListener(name, callback) { this[name] = callback; },
      focus() { this.focused = true; }
    }
  };
  class Engine {
    constructor(config) { assert.equal(config.canvasResizePolicy, 2); }
    static getMissingFeatures({threads}) {
      assert.equal(threads, false);
      return missing;
    }
    async startGame({onProgress}) {
      starts++;
      if (reject) throw Error('download failed');
      onProgress(100, 200);
    }
  }
  const navigator = {};
  runInNewContext(code, {document, window, navigator, Engine, location: {protocol, href:url+'index.html?run=1'},
    console: {error: () => {}}, URL, setTimeout: () => 1, clearTimeout: () => {},
    getComputedStyle: () => ({paddingLeft:'10px',paddingTop:'0px',paddingRight:'8px',paddingBottom:'2px'})});
  await new Promise(resolve => setImmediate(resolve));
  return {ids, bridge:window.hyperJump, navigator, calls, starts, document};
}

async function main() {
  const {ids, bridge, navigator, calls, starts, document:doc} = await setup();
  assert.equal(starts, 1);
  assert(ids.loader.hidden && ids.canvas.focused);
  assert.equal(ids.caption.textContent, 'LOADING 50%');
  assert(bridge.lowMotion() && !bridge.canExpand() && !bridge.hidden());
  doc.hidden = true;
  assert(bridge.hidden());
  assert.deepEqual([...bridge.safeArea(1200, 800)], [20, 0, 16, 4]);
  navigator.share = async value => calls.push(value);
  await bridge.shareScore(1234, true, true);
  assert.equal(calls[0].url, url);
  assert.match(calls[0].text, /1234.*Elite.*defeated/);
  doc.querySelector = () => ({href:'http://hyperjump.tlolabs.com/'});
  await bridge.shareScore(25, false, false);
  assert.equal(calls.pop().url, 'http://hyperjump.tlolabs.com/');
  doc.querySelector = () => null;
  navigator.share = async () => { throw Object.assign(new Error(), {name:'AbortError'}); };
  await bridge.shareScore(0, false, false);
  assert.equal(calls.length, 1, 'cancel is not permission to copy');
  delete navigator.share;
  navigator.clipboard = {writeText: async text => calls.push(text)};
  await bridge.shareScore(804, false, false);
  assert(calls[1].includes('804') && calls[1].endsWith(url));
  assert.equal(bridge.shareStatus(), 'COPIED!');
  delete navigator.clipboard;
  await bridge.shareScore(71, true, false);
  assert(calls[2][1].endsWith(url));
  ids.canvas.webglcontextlost();
  assert(!ids.loader.hidden && !ids.issue.hidden && !ids.retry.hidden);
  for (const config of [{missing:['WebGL 2']}, {protocol:'file:'}, {reject:true}]) {
    const failure = await setup(config);
    assert(!failure.ids.loader.hidden && !failure.ids.issue.hidden && !failure.ids.retry.hidden);
    assert.equal(failure.starts, config.reject ? 1 : 0);
  }
  console.log('Web shell checks passed' + (folder ? ', including release JS and WebAssembly compilation.' : '.'));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
