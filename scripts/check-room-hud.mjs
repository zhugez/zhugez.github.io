import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const [url = 'http://127.0.0.1:4344/', shots] = process.argv.slice(2);
const env = {
  AGENT_BROWSER_ARGS: '--disable-dev-shm-usage,--enable-unsafe-swiftshader',
  ...process.env,
  AGENT_BROWSER_DEFAULT_TIMEOUT: '250000',
};
const run = (...args) => {
  const result = JSON.parse(execFileSync('agent-browser', ['--session', 'zhugez-room-hud', '--json', ...args], { encoding: 'utf8', env, timeout: 300000 }));
  assert.equal(result.success, true, result.error || args.join(' '));
  return result.data;
};
const read = (js) => run('eval', js).result;
const wait = async (js, seconds = 120) => {
  const deadline = Date.now() + seconds * 1000;
  let transportError;
  while (Date.now() < deadline) {
    try {
      if (read(js)) return;
    } catch (error) {
      if (!/CDP command timed out: Runtime\.evaluate|"code":"outcome_unknown"/.test(String(error.stdout))) throw error;
      transportError = error.stdout;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.fail(`Browser condition did not become true: ${js}${transportError ? '\n' + transportError : ''}`);
};
const shot = (name) => { if (shots) run('screenshot', join(shots, name + '.png')); };
const room = 'document.querySelector("#studio-preview")';
const help = '.room-help summary';
const enter = async () => {
  run('focus', '.room-enter');
  run('press', 'Enter');
  await wait(room + '.dataset.roomMode === "play"');
};

try {
  run('open', 'about:blank');
  run('set', 'viewport', '480', '420');
  run('set', 'media', 'dark', 'reduced-motion');
  run('network', 'route', 'https://fonts.googleapis.com/**', '--abort');
  run('open', url);
  run('scrollintoview', '#make-title');
  await wait(`!!document.querySelector('.studio-placeholder .studio-load')`);
  run('click', '.studio-placeholder .studio-load');
  await wait(room + '?.dataset.roomState === "ready" && !document.querySelector(".boot")', 330);
  await enter();
  console.log('PASS WebGL room opens');

  if (shots) run('set', 'viewport', '1280', '800');
  shot('after-wide');
  assert.equal(read('document.querySelector(".room-help").open'), false);
  run('focus', help);
  run('press', 'Enter');
  assert.equal(read('document.querySelector(".room-help").open'), true);
  shot('controls');
  run('press', 'Escape');
  assert.equal(read('!document.querySelector(".room-help").open && document.activeElement.matches(".room-help summary") && ' + room + '.dataset.roomMode === "play"'), true);
  console.log('PASS controls disclosure, Escape and focus');

  read(`(() => {
    const stop = document.querySelector('[data-stop-route]');
    const observer = new MutationObserver(() => {
      if (stop.hidden) return;
      observer.disconnect();
      window.walkLabel = document.querySelector('.room-route [role=status]').textContent;
      stop.focus();
      stop.click();
    });
    observer.observe(stop, { attributeFilter: ['hidden'] });
  })()`);
  run('select', '.room-goto select', 'Sofa');
  await wait('window.walkLabel && document.querySelector("[data-stop-route]").hidden');
  assert.equal(read('window.walkLabel'), 'Walking to Sofa');
  assert.equal(read('document.activeElement.matches(".room-goto select")'), true);
  console.log('PASS current destination, Stop and restored picker focus');

  run('focus', '.room-stage');
  run('set', 'device', 'iPhone 15');
  assert.equal(read('matchMedia("(hover:none),(pointer:coarse)").matches && innerWidth < 440'), true);
  shot('after-phone');
  assert.equal(read(`[...document.querySelectorAll('.room-goto select,.room-help summary,.room-hud-actions button')].every((el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth;
  })`), true);
  assert.equal(read(`(() => {
    const [picker, help, actions] = ['.room-goto', '.room-help summary', '.room-hud-actions']
      .map((selector) => document.querySelector(selector).getBoundingClientRect());
    return picker.right < help.left && help.right < actions.left
      && Math.abs(picker.top - help.top) < 1 && Math.abs(help.top - actions.top) < 1;
  })()`), true, 'destination, help and zoom share the phone row without overlap');
  run('click', help);
  assert.equal(read('getComputedStyle(document.querySelector(".room-help-touch")).display'), 'block');
  run('click', help);
  run('select', '.room-goto select', 'Sofa');
  await wait(room + '.dataset.roomActivity === "tv"');
  assert.ok(read('document.querySelector(".room-seat").getBoundingClientRect().height') < 96, 'TV controls stay in a short dock on mobile');
  assert.equal(read(`getComputedStyle(document.querySelector('.room-seat')).backgroundColor
    === getComputedStyle(document.querySelector('.room-goto')).backgroundColor`), true, 'the dock and navigation use the same surface');
  shot('seated');
  run('click', '[data-act=tv-toggle]');
  assert.equal(read(room + '.dataset.roomTv'), 'off');
  assert.equal(read('document.querySelector("[data-act=tv-toggle]").getAttribute("aria-label")'), 'Turn on TV');
  run('click', '[data-act=tv-toggle]');
  assert.equal(read(room + '.dataset.roomTv'), 'on');
  run('click', '[data-act=back-to-seat]');
  assert.equal(read(room + '.dataset.roomActivity === "" && ' + room + '.dataset.roomSeat === "Sofa"'), true);
  run('select', '.room-goto select', 'LG 24GS60F-B');
  await wait(room + '.dataset.roomActivity === "computer"');
  assert.equal(read('document.querySelector(".room-seat strong").textContent'), 'Computer');
  shot('computer');
  run('focus', '[data-act=back-to-seat]');
  run('press', 'Escape');
  assert.equal(read(room + '.dataset.roomActivity === "" && document.activeElement.matches(".room-seat [data-act=piano]")'), true);
  assert.equal(read(`[...document.querySelectorAll('.room-seat button')].every((button) => {
    const r = button.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44
      && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === button;
  })`), true, 'the joystick must not cover seated touch controls');
  run('click', '.room-seat [data-act=piano]');
  await wait(room + '.dataset.roomActivity === "piano"');
  run('click', '.room-seat [data-act=sustain]');
  assert.equal(read(room + '.dataset.roomSustain'), 'on');
  assert.equal(read('document.querySelector(".room-seat small").textContent.endsWith("Sustain on")'), true);
  shot('piano');
  run('click', '[data-act=back-to-seat]');
  run('click', '.room-seat [data-act=stand]');
  run('click', '.room-hud-actions [data-exit]');
  assert.equal(read(room + '.dataset.roomMode === "embed" && document.activeElement.matches(".room-enter")'), true);
  console.log('PASS compact TV dock, power toggle, computer, piano sustain, Back to seat and exit focus');

  run('click', 'button[aria-label="Theme settings"]');
  run('click', '#theme-panel button:nth-of-type(2)');
  run('click', 'button[aria-label="Theme settings"]');
  await enter();
  assert.equal(read(`getComputedStyle(document.querySelector('.room-stage')).colorScheme === 'light'
    && matchMedia('(prefers-reduced-motion:reduce)').matches`), true);
  shot('light-phone');
  assert.deepEqual(run('errors').errors, []);
  console.log('PASS light theme, reduced motion and browser errors');

  const loseGraphics = () => read(`(() => {
    window.roomTestCanvas = document.querySelector('.room-stage > canvas');
    window.roomTestWebGL = window.roomTestCanvas.getContext('webgl2').getExtension('WEBGL_lose_context');
    if (!window.roomTestWebGL) throw new Error('WEBGL_lose_context is required to test studio recovery');
    window.roomTestWebGL.loseContext();
  })()`);
  loseGraphics();
  await wait('!!document.querySelector(".room-stage .room-recovery button")');
  read('window.roomTestWebGL.restoreContext()');
  await wait(`!document.querySelector('.room-recovery') && ${room}.dataset.roomQuality === 'still'`);
  assert.equal(read('document.querySelector(".room-stage > canvas") === window.roomTestCanvas'), true);
  await wait(`Number(${room}.dataset.roomDrawCalls) > 0`);
  console.log('PASS WebGL restores in the same studio');

  loseGraphics();
  await wait('!!document.querySelector(".room-stage .room-recovery button")');
  run('focus', '.room-recovery button');
  run('press', 'Enter');
  await wait(room + '.dataset.roomState === "ready" && !document.querySelector(".room-enter")?.hidden', 330);
  assert.equal(read(`!window.roomTestCanvas.isConnected && ${room}.dataset.roomMode === 'embed'
    && ${room}.dataset.roomQuality === 'still' && !document.querySelector('.room-recovery')`), true);
  await enter();
  await wait(`Number(${room}.dataset.roomDrawCalls) > 0`);
  run('select', '.room-goto select', 'Sofa');
  await wait(room + '.dataset.roomActivity === "tv"');
  console.log('PASS Restart studio replaces the lost canvas without refreshing the page');
} finally {
  run('close');
}
