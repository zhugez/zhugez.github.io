import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Exercise the runtime without a GPU or a browser clipboard permission prompt.
const source = (await readFile(new URL('../src/components/profile-runtime.ts', import.meta.url), 'utf8'))
  .replace("'./artworks'", JSON.stringify(new URL('../src/components/artworks.ts', import.meta.url).href))
  .replace("import { backdropFrames } from './backdrop-frames';", 'const backdropFrames = () => ({ wake() {}, dispose() {} });');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
const { ProfileRuntime, createProfileState } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
const state = createProfileState();
const runtime = new ProfileRuntime(state, () => ({ handle: '@test', statusText: 'Building quietly' }));
const nativeNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const nativeFetch = globalThis.fetch;
const nativeDocument = globalThis.document;
const nativeMutationObserver = globalThis.MutationObserver;
const metrics = Object.fromEntries(['repos', 'followers', 'stars'].map(key => [key, {
  textContent: '…', title: 'Waiting', setAttribute() {}, removeAttribute() { this.title = ''; }
}]));
runtime._page = { querySelector: selector => metrics[selector.match(/data-gh="(.+)"/)[1]] };
const settle = () => new Promise(resolve => setImmediate(resolve));
try {
  let copied;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async value => { copied = value; } } } });
  await runtime.onCopy();
  assert.equal(copied, '@test');
  assert.equal(state.copyStatus, 'Handle copied');
  navigator.clipboard.writeText = async () => { throw new Error('Permission denied'); };
  await runtime.onCopy();
  assert.match(state.copyStatus, /Could not copy.*manually/);
  delete navigator.clipboard;
  await runtime.onCopy();
  assert.match(state.copyStatus, /Could not copy/);
  clearTimeout(runtime._copyT);

  runtime._rm = true;
  runtime._startTyping();
  assert.equal(state.typed, 'Building quietly');
  assert.equal(runtime._typeT, undefined);
  let scroll;
  globalThis.document = { getElementById: () => ({ scrollIntoView: options => { scroll = options; } }) };
  runtime._commands().find(command => command.id === 'go-about').run();
  assert.equal(scroll.behavior, 'auto');
  runtime._rm = false;
  runtime._commands().find(command => command.id === 'go-about').run();
  assert.equal(scroll.behavior, 'smooth');

  assert.equal(state.studioZone, -1);
  runtime.selectStudioZone(1);
  assert.equal(state.studioZone, 1);
  globalThis.document = { getElementById: id => ({
    focus: () => assert.equal(id, 'make-title'),
    scrollIntoView: options => { scroll = options; }
  }) };
  runtime.goToTurntable();
  assert.equal(state.studioZone, 2);
  assert.equal(scroll.behavior, 'smooth');

  for (const saveData of [false, true]) {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { connection: { saveData } } });
    const studioState = createProfileState();
    const studio = new ProfileRuntime(studioState, () => ({}));
    const mount = {};
    studio.roomRef(mount);
    await settle();
    assert.equal(studioState.studioDeferred, saveData);
    assert.equal(studioState.studioStatus, 'waiting', 'attachment alone does not race the mount-time gate');
    let studioLoads = 0;
    studio._loadStudio = async () => { studioLoads++; };
    studio.loadStudio();
    studio.loadStudio();
    assert.equal(studioState.studioDeferred, false);
    assert.equal(studioLoads, 1);
    assert.equal(studioState.studioStatus, 'loading');
  }

  const boot = createProfileState();
  const startup = new ProfileRuntime(boot, () => ({}));
  startup._progress(74, 'Warming up Walk');
  startup._progress(52, 'Earlier work');
  assert.equal(boot.bootProgress, 74);
  startup._pageSettled();
  assert.notEqual(boot.bootProgress, 100, 'the page cannot announce readiness before the studio');
  startup.reveal();
  startup._progress(100, 'Ready');
  assert.equal(boot.boot, false);
  assert.equal(boot.bootProgress, 74, 'skip is not a false completion and late callbacks cannot reopen it');
  const sceneFirst = createProfileState();
  const second = new ProfileRuntime(sceneFirst, () => ({}));
  sceneFirst.studioStatus = 'ready';
  second._pageSettled();
  assert.deepEqual([sceneFirst.bootProgress, sceneFirst.bootStep], [100, 'Ready']);

  let observeControls, playVisible = false, playClicks = 0, prevented = false;
  globalThis.MutationObserver = class {
    constructor(fn) { observeControls = fn; }
    observe() {}
    disconnect() {}
  };
  runtime._studioHost = {
    querySelector(selector) {
      return selector.includes('.mainland-play') && playVisible ? { focus() {}, click() { playClicks++; } } : null;
    }
  };
  const navEvent = { preventDefault() { prevented = true; } };
  runtime.openStudio('play', { ...navEvent, ctrlKey: true });
  assert.equal(prevented, false, 'modified clicks keep native link behavior');
  runtime.openStudio('play', navEvent);
  assert.equal(prevented, true);
  assert.equal(state.studioEntry, 'play');
  assert.equal(state.studioEntryReady, false);
  state.studioStatus = 'ready';
  observeControls();
  assert.equal(state.studioEntryReady, false, 'the room alone is insufficient if the character controls are hidden');
  playVisible = true;
  observeControls();
  assert.equal(state.studioEntryReady, true);
  assert.equal(playClicks, 0, 'the studio never opens a previously requested route automatically');
  runtime.openStudio('play');
  assert.equal(playClicks, 1);
  assert.equal(state.studioEntry, null);

  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: {} } });

  globalThis.fetch = async url => ({ ok: true, json: async () => url.includes('/repos?') ? [{ stargazers_count: 2 }, { stargazers_count: 3 }] : { public_repos: 7, followers: 9 } });
  runtime._fetchGitHub();
  await settle();
  assert.deepEqual(Object.values(metrics).map(metric => metric.textContent), ['7', '9', '5']);
  assert.ok(Object.values(metrics).every(metric => metric.title === ''));
  globalThis.fetch = async () => ({ ok: false });
  runtime._fetchGitHub();
  await settle();
  assert.ok(Object.values(metrics).every(metric => metric.textContent === 'n/a' && /unavailable/.test(metric.title)));
  globalThis.fetch = async () => { throw new Error('Offline'); };
  runtime._fetchGitHub();
  await settle();
  assert.ok(Object.values(metrics).every(metric => metric.textContent === 'n/a'));

  let finishCopy;
  navigator.clipboard = { writeText: () => new Promise(resolve => { finishCopy = resolve; }) };
  const pendingCopy = runtime.onCopy();
  runtime._disposed = true;
  finishCopy();
  await pendingCopy;
  assert.equal(state.copyStatus, '');
  console.log('PASS profile state: clipboard success/denial/missing API/disposal, static reduced-motion status, palette scroll preferences, studio chapter selection and deferred loading, live GitHub counts and HTTP/network failure.');
} finally {
  clearTimeout(runtime._copyT);
  globalThis.fetch = nativeFetch;
  globalThis.document = nativeDocument;
  globalThis.MutationObserver = nativeMutationObserver;
  if (nativeNavigator) Object.defineProperty(globalThis, 'navigator', nativeNavigator);
  else delete globalThis.navigator;
}
