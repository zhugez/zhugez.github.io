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

// The product has no test switch. This proxy stands between the browser and the page: it can hold or fail the largest model,
// and it can serve the document with no script.
let studio = 'pass', release = () => {};
const proxy = http.createServer((request, response) => {
  const bare = request.url.includes('noscript');
  const forward = () => {
    const upstream = http.request({ host: target.hostname, port: target.port, path: request.url, method: request.method, headers: { ...request.headers, ...(bare && { 'accept-encoding': 'identity' }) } }, async answer => {
      if (!bare) {
        const headers = { ...answer.headers };
        if (studio === 'unknown' && request.url.includes('/models/')) delete headers['content-length'];
        response.writeHead(answer.statusCode, headers); answer.pipe(response); return;
      }
      let html = '';
      for await (const chunk of answer.setEncoding('utf8')) html += chunk;
      response.writeHead(200, { 'content-type': 'text/html' }).end(html.replace(/<script[\s\S]*?<\/script>/g, ''));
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
const open = async (mode, address = url) => { studio = mode; await run('open', address); };
const shown = `(()=>{const hero=document.querySelector('.hero');return !document.querySelector('.boot')&&!hero.inert&&!hero.querySelector('.intro')})()`;

try {
  // 1. The loading screen is in the first response: it needs no script to appear.
  const html = await (await fetch(target)).text();
  assert.match(html, /<div class="boot">[\s\S]*<progress[^>]*aria-label="[^"]+"[\s\S]*role="status"/, 'the first response holds the loading screen, a named progress element and a status text');

  await run('open');
  await run('set', 'viewport', '1280', '800');
  await run('set', 'media', 'dark');

  // 2. A slow studio: the screen stays, the progress only grows, and the screen goes when the studio is ready.
  await open('hold');
  await evaluate(`(()=>{
    const boot=document.querySelector('.boot'),bar=boot.querySelector('progress'),enter=boot.querySelector('.boot-enter');
    const now=()=>({at:Math.round(performance.now()),value:bar.value,max:bar.max,out:boot.classList.contains('out'),up:boot.isConnected,enter:!enter.hidden,room:document.querySelector('.room').dataset.roomState??''});
    window.loadLog=[now()];
    new MutationObserver(()=>window.loadLog.push(now())).observe(boot,{attributes:true,subtree:true,attributeFilter:['value','class']});
    setTimeout(()=>{window.at7=now()},7000-performance.now());
    return 1})()`);
  await until(() => evaluate(`document.querySelector('.hero').inert&&document.querySelector('main').inert&&!document.querySelector('.boot').inert`), 30, 'the app starts, and the page behind the loading screen is inert');
  const at7 = await until(() => evaluate('window.at7'), 30, 'the loading screen is still up after 7 seconds');
  assert.ok(at7.at >= 7000 && at7.up && !at7.out, 'a delayed studio keeps the loading screen up after 7 seconds');
  assert.ok(at7.value < at7.max, 'the progress is below its maximum while the studio loads');
  assert.equal(at7.enter, false, 'the enter button waits for 8 seconds');
  assert.equal(await evaluate(`document.querySelector('.boot').getAnimations().length`), 0, 'the script cancels the CSS failsafe');
  if (screenshots) await run('screenshot', screenshots + '/verified-slow-desktop.png');
  release();
  await until(() => evaluate(shown), 180, 'the loading screen goes when the studio is ready');
  const log = await evaluate('window.loadLog');
  if (screenshots) await run('screenshot', screenshots + '/verified-ready-desktop.png');
  assert.ok(log.length > 3, 'the progress moves in steps');
  log.forEach((entry, index) => assert.ok(!index || entry.value >= log[index - 1].value, `the progress never decreases (${log.map(e => e.value).join(' ')})`));
  const full = log.findIndex(entry => entry.value >= entry.max), out = log.find(entry => entry.out);
  assert.ok(full > 0 && log.at(-1).value === log.at(-1).max, 'the progress reaches its maximum');
  assert.equal(log[full].room, 'ready', 'the maximum comes when the studio is ready');
  assert.ok(out && out.at - log[full].at < 100, 'the maximum shows only together with the reveal');

  // 3. The way in: a button after 8 seconds, for the keyboard, while the studio still loads.
  await open('hold');
  const enterAt = await until(() => evaluate(`!document.querySelector('.boot-enter').hidden&&performance.now()`), 60, 'the enter button appears');
  assert.ok(enterAt >= 8000, 'the enter button appears after 8 seconds');
  assert.match(await evaluate(`document.querySelector('.boot-enter').textContent`), /studio keeps loading/, 'the button says that the studio keeps loading');
  await run('press', 'Tab');
  assert.equal(await evaluate(`document.activeElement.className`), 'boot-enter', 'Tab moves the focus to the enter button');
  await run('press', 'Enter');
  await until(() => evaluate(shown), 20, 'the enter button clears the loading screen');
  assert.equal(await evaluate(`document.querySelector('.room').dataset.roomState+'|'+!!document.querySelector('.room .room-load')`), 'loading|true', 'the studio still loads, with its own status in place');
  release();
  await until(() => evaluate(`document.querySelector('.room').dataset.roomState==='ready'`), 180, 'the studio then finishes in place');

  // Unknown Content-Length must not invent a byte percentage or stall readiness.
  await open('unknown');
  await evaluate(`(()=>{const boot=document.querySelector('.boot'),bar=boot.querySelector('progress');window.unknownLog=[];new MutationObserver(()=>window.unknownLog.push({value:bar.value,room:document.querySelector('.room').dataset.roomState})).observe(boot,{subtree:true,attributes:true,attributeFilter:['value','class']})})()`);
  await until(() => evaluate(shown), 180, 'unknown model sizes still finish');
  const unknown = await evaluate('window.unknownLog');
  assert.ok(unknown.length > 0, 'unknown-size progress was observed');
  unknown.forEach((entry, index) => {
    assert.ok(Number.isFinite(entry.value) && entry.value <= 100 && (!index || entry.value >= unknown[index - 1].value), 'unknown-size progress stays finite, bounded and monotonic');
    assert.ok(entry.value < 100 || entry.room === 'ready', 'unknown-size progress is full only when ready');
  });

  // 4. A failed studio: the screen clears and the page shows the error state of the studio.
  await open('fail');
  await until(() => evaluate(shown), 60, 'a failed studio clears the loading screen');
  assert.equal(await evaluate(`document.querySelector('.room').dataset.roomState`), 'error');

  // 5. Reduced motion: the wordmark stays at home while readiness still gates the reveal.
  await run('set', 'viewport', '390', '844');
  await run('set', 'media', 'dark', 'reduced-motion');
  await open('hold');
  await until(() => evaluate(`document.querySelector('.hero').inert&&!document.querySelector('.boot-enter').hidden`), 30, 'reduced motion still waits for readiness and offers entry');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.hero-word')).transform`), 'none', 'reduced motion keeps the wordmark at home');
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`), true, 'mobile loading has no horizontal overflow');
  if (screenshots) await run('screenshot', screenshots + '/verified-reduced-mobile.png');
  release();
  await until(() => evaluate(shown), 180, 'reduced motion reveals when ready');
  await run('set', 'media', 'dark');

  // 6. No script: the CSS failsafe clears the screen at 4 seconds.
  await open('pass', url + '?noscript');
  assert.equal(await evaluate(`document.scripts.length+document.querySelector('.boot').getAnimations().map(a=>a.animationName+a.effect.getTiming().delay).join()`), '0pf-bail4000', 'with no script the CSS failsafe is set for 4 seconds');
  const fallback = await until(() => evaluate(`(()=>{const visibility=getComputedStyle(document.querySelector('.boot')).visibility,transform=getComputedStyle(document.querySelector('.hero-word')).transform;return visibility==='hidden'&&(transform==='none'||new DOMMatrixReadOnly(transform).isIdentity)&&{visibility,transform}})()`), 20, 'with no script the CSS failsafe clears the loading screen');
  console.log('No-script final state:', fallback);

  console.log('PASS: loading in the first response; monotonic progress full only at reveal; slow studio; keyboard entry after 8 s; unknown model sizes; failed studio; reduced-motion mobile; no-script failsafe.');
} finally {
  try { await run('close'); } finally { proxy.close(); proxy.closeAllConnections(); }
}
