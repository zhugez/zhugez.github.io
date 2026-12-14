import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { promisify } from 'node:util';
const exec = promisify(execFile);

const session = 'zhugez-loading-regression';
const target = new URL(process.argv[2] || 'http://127.0.0.1:4321/');
const screenshots = process.argv[3];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// The proxy below lives in this process, so the browser commands must not block it: exec, not execFileSync.
const run = async (...args) => {
  const { stdout } = await exec('agent-browser', ['--session', session, '--json', ...args], { encoding: 'utf8', timeout: 60000 });
  const response = JSON.parse(stdout);
  assert.equal(response.success, true, response.error || args.join(' '));
  return response.data;
};
const evaluate = async source => (await run('eval', source)).result;
const until = async (check, seconds, message) => {
  console.log(`[${Math.round(process.uptime())}s] ${message}`);
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    // The studio keeps the main thread busy, so a single CDP eval can time out. Try again.
    try { const value = await check(); if (value) return value; } catch {}
    await sleep(250);
  }
  assert.fail(message);
};

// The product has no test switch. The proxy holds or fails the largest model and can emulate SSR and Data Saver.
let studio = 'pass', release = () => {}, requests = [];
const proxy = http.createServer((request, response) => {
  requests.push(request.url);
  const bare = request.url.includes('noscript'), saver = request.url.includes('savedata');
  const alterHtml = bare || saver;
  const forward = () => {
    if (response.destroyed) return;
    const upstream = http.request({ host: target.hostname, port: target.port, path: request.url, method: request.method, headers: {
      ...request.headers, ...(alterHtml && { 'accept-encoding': 'identity' })
    } }, async answer => {
      if (!alterHtml) {
        const headers = { ...answer.headers, 'cache-control': 'no-store' };
        if (studio === 'unknown' && request.url.includes('/models/')) delete headers['content-length'];
        response.writeHead(answer.statusCode, headers); answer.pipe(response); return;
      }
      let html = '';
      for await (const chunk of answer.setEncoding('utf8')) html += chunk;
      if (bare) html = html.replace(/<script[\s\S]*?<\/script>/g, '');
      if (saver) html = html.replace('<head>', '<head><script>Object.defineProperty(navigator, "connection", { value: { saveData: true } });</script>');
      response.writeHead(answer.statusCode, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(html);
    });
    upstream.on('error', () => response.destroy());
    request.pipe(upstream);
  };
  if (!request.url.includes('models/studio-room.glb') || studio === 'pass' || studio === 'unknown') forward();
  else if (studio === 'fail') response.writeHead(503).end();
  else release = forward;
});
await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${proxy.address().port}${target.pathname}`;
const open = async (mode, address = url) => { studio = mode; requests = []; release = () => {}; await run('open', address); };
const shown = `(()=>{
  const hero=document.querySelector('.hero'), main=document.querySelector('main');
  const style=getComputedStyle(hero.querySelector('h1'));
  return !document.querySelector('.boot[open],[inert]') && !document.documentElement.matches('.studio-starting,.studio-preparing') && !hero.inert && !main.inert && style.visibility==='visible' && style.opacity==='1';
})()`;
const ready = `document.querySelector('.room').dataset.roomState==='ready' && !document.querySelector('.studio-placeholder')`;
const loading = `document.querySelector('.studio-placeholder')?.dataset.state==='loading'`;
const requested = fragment => requests.some(path => path.includes(fragment));
const waitForModel = () => until(() => requested('/models/studio-room.glb'), 40, 'the studio model was requested');

try {
  const html = await (await fetch(target)).text();
  assert.match(html, /<dialog class="boot[\s"]/, 'the loading screen ships closed for progressive enhancement');
  assert.match(html, /<h1 class="hero-word">Zhuge[\s\S]*?Play RPG[\s\S]*?Studio floor plan/, 'portfolio, entry links and plan are in the first response');
  assert.match(html, /fetchpriority="high"[^>]*alt="Studio 808 at dusk/, 'the actual responsive room photo is prioritized');
  assert.match(html, /href="#sec-works"[^>]*>Browse artworks/, 'gallery has its own route without entering 3D');
  assert.match(html, /data-studio-entry="walk"[^>]*>Enter 3D Studio/, 'primary entry is bound to Walk');
  assert.match(html, /<audio[^>]*preload="none"/, 'the greeting is fetched only when chosen');

  await run('open');
  await run('set', 'viewport', '1280', '800');
  await run('set', 'media', 'dark');

  await open('hold');
  await waitForModel();
  await until(() => evaluate("!!document.querySelector('dialog.boot[open] .boot-enter')"), 20, 'the loader offers an immediate way in');
  assert.ok(await evaluate("document.querySelector('.boot progress').value < 100"));
  assert.equal(await evaluate(shown), false, 'a slow model keeps the overlay up by default');
  assert.ok(!requested('/media/konichiwa.mp3'), 'the greeting does not preload or autoplay');
  if (screenshots) await run('screenshot', screenshots + '/verified-boot.png');
  await run('click', '.boot-enter');
  await until(() => evaluate(shown), 20, 'skip restores focus and scroll while the studio keeps loading');
  assert.ok(!requested('/media/konichiwa.mp3'), 'skip is not consent to play a greeting');
  await run('click', '.hero-intro');
  await until(() => requested('/media/konichiwa.mp3'), 30, 'choosing the intro starts a greeting audio request');

  // A route chosen before the room finishes remains available without auto-opening the fullscreen dialog.
  await run('click', '.hero-actions [data-studio-entry="play"]');
  await waitForModel();
  await until(() => evaluate(loading), 40, 'the delayed studio reports loading in place after skip');
  if (screenshots) await run('screenshot', screenshots + '/verified-slow-desktop.png');
  assert.match(await evaluate(`document.querySelector('.studio-entry').textContent`), /Getting the RPG ready/);
  assert.equal(await evaluate(`document.activeElement.id`), 'make-title');
  release();
  await until(() => evaluate(ready), 180, 'the room replaces the floor plan in place');
  await until(() => evaluate(`document.querySelector('.studio-entry .studio-load')?.textContent==='Start RPG'`), 180, 'the selected route is offered after the character loads');
  assert.equal(await evaluate(`document.querySelector('.room').dataset.roomMode==='play'`), false, 'loading never opens fullscreen later without another click');
  if (screenshots) await run('screenshot', screenshots + '/verified-ready-desktop.png');
  await run('click', '.studio-entry .studio-load');
  await until(() => evaluate(`document.querySelector('.room').dataset.roomMode==='play'`), 40, 'the selected Start button enters the real RPG');

  await open('unknown');
  await until(() => evaluate(ready), 180, 'unknown-length model responses still finish without a click');
  await until(() => evaluate(shown), 20, 'fully warmed studio releases the page');
  assert.ok(await evaluate("document.querySelector('.room').dataset.roomBuild==='complete' && !document.querySelector('.room-enter').hidden"));
  await run('click', '.hero-actions [data-studio-entry="walk"]');
  await until(() => evaluate("document.querySelector('.room').dataset.roomMode==='play'"), 30, 'Walk opens immediately without another opt-in');
  await open('fail');
  await until(() => evaluate(`document.querySelector('.studio-placeholder')?.dataset.state==='error'`), 60, 'failed studio replaces the loading status with an error');
  assert.equal(await evaluate(shown), true);
  assert.match(await evaluate(`document.querySelector('.studio-placeholder a').textContent`), /Browse artworks/);

  await run('set', 'viewport', '390', '844');
  await run('set', 'media', 'dark', 'reduced-motion');
  await open('hold');
  await waitForModel();
  await until(() => evaluate("!!document.querySelector('.boot[open]')"), 20, 'reduced-motion mobile shows a static gate');
  await run('press', 'Escape');
  await until(() => evaluate(shown), 20, 'Escape dismisses the gate');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.hero-word')).transform`), 'none');
  const bounds = await evaluate(`[...document.querySelectorAll('.hero-actions a')].map(a=>{const r=a.getBoundingClientRect();return [r.top,r.bottom,r.left,r.right,r.height,innerWidth,innerHeight]})`);
  assert.equal(bounds.length, 3);
  for (const [top, bottom, left, right, height, width, viewport] of bounds) {
    assert.ok(top >= 0 && bottom <= viewport && left >= 0 && right <= width && height >= 44, 'each mobile entry fits the initial viewport and has a 44px tap target');
  }
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`), true, 'mobile entry has no horizontal overflow');
  if (screenshots) await run('screenshot', screenshots + '/verified-reduced-mobile.png');
  await run('click', '.hero-actions [data-studio-entry="walk"]');
  await waitForModel();
  await until(() => evaluate(loading), 40, 'Walk starts the delayed studio');
  assert.match(await evaluate(`document.querySelector('.studio-entry').textContent`), /Getting walking mode ready/);
  await run('click', '.studio-entry-cancel');
  assert.equal(await evaluate(`!document.querySelector('.studio-entry')`), true, 'a pending route can be canceled');
  release();
  await until(() => evaluate(ready), 180, 'reduced-motion room finishes after skip');
  assert.equal(await evaluate(`document.querySelector('.room').dataset.roomBuild`), 'complete', 'reduced motion skips assembly animation');
  await run('set', 'media', 'dark');

  await open('hold', url + '?savedata');
  await until(() => evaluate(`document.querySelector('.studio-placeholder .studio-load') != null`), 30, 'Data Saver offers an opt-in');
  assert.ok(!requested('/models/studio-room.glb'), 'Data Saver does not fetch the room without opt-in');
  assert.ok(!requested('/media/studio-preview.webp'), 'Data Saver does not fetch the optional still without opt-in');
  assert.ok(!requested('/media/konichiwa.mp3'), 'Data Saver does not fetch the greeting without opt-in');
  await run('click', '.studio-placeholder .studio-load');
  await waitForModel();
  await until(() => evaluate(loading), 40, 'explicit Data Saver opt-in starts the inline load');
  release();
  await until(() => evaluate(ready), 180, 'the room finishes after Data Saver opt-in');

  await open('pass', url + '?noscript');
  assert.equal(await evaluate(`document.scripts.length`), 0);
  assert.equal(await evaluate(shown), true, 'SSR content is immediately visible without JavaScript');
  assert.equal(await evaluate(`document.querySelector('.studio-placeholder .studio-load')`), null, 'SSR never exposes a dead JavaScript-only button');
  assert.doesNotMatch(await evaluate(`document.querySelector('.studio-placeholder [role=status]').textContent`), /needs JavaScript/);
  assert.match(await evaluate(`document.querySelector('.studio-placeholder noscript').textContent`), /needs JavaScript/);
  assert.ok(!requested('/models/studio-room.glb'));

  console.log('PASS: SSR-safe loading gate, intentional greeting, delayed and failed 3D preview, pending RPG/Walk entry, reduced-motion mobile, Data Saver opt-in, and no-script navigation.');
} finally {
  try { await run('close'); } finally { proxy.close(); proxy.closeAllConnections(); }
}
