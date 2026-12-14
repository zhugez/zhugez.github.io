import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const session = 'zhugez-works-regression';
const url = process.argv[2] || 'http://127.0.0.1:4321/';
const run = (...args) => {
  const response = JSON.parse(execFileSync('agent-browser', ['--session', session, '--json', ...args], { encoding: 'utf8', timeout: 65000 }));
  assert.equal(response.success, true, response.error || args.join(' '));
  return response.data;
};
const evaluate = (source) => run('eval', source).result;
const ready = () => {
  const started = Date.now(), deadline = started + 120000;
  let lastError;
  console.log('Waiting for three artworks and the loading screen to clear…');
  // Poll outside the renderer: eager WebGL compilation can stall a CDP timer callback.
  while (Date.now() < deadline) {
    try {
      if (evaluate("document.querySelectorAll('.work-color').length===3&&!document.querySelector('.boot')")) {
        console.log('Artworks ready after ' + Math.round((Date.now() - started) / 1000) + 's');
        return;
      }
    } catch (error) { lastError = error; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  }
  assert.fail('Works did not become ready within 120s' + (lastError ? ': ' + lastError.message : ''));
};

const checkHeroHome = () => {
  const home = evaluate("({actual:document.querySelector('.mascot').offsetTop,measured:parseFloat(getComputedStyle(document.querySelector('.page')).getPropertyValue('--mascot-home-y'))})");
  assert.ok(Math.abs(home.actual - home.measured) < 1, 'mascot intro follows its actual home: ' + JSON.stringify(home));
};

try {
  run('open', url);
  run('set', 'viewport', '1280', '800');
  ready();
  checkHeroHome();
  run('snapshot', '-i');
  const labels = ['Starlit Gaze', 'Red Scarf', 'Cosmic Glow'];
  assert.deepEqual(evaluate("[...document.querySelectorAll('.work-cell')].map(button=>button.textContent.trim())"), labels);
  assert.deepEqual(evaluate("[...document.querySelectorAll('.work-cell')].map(button=>button.getAttribute('aria-label'))"), labels.map(label => 'Enlarge ' + label));
  assert.deepEqual(evaluate(`[...document.querySelectorAll('#sec-projects article')].map(project => {
    const link = project.querySelector('a');
    return [project.querySelector('h3').textContent, link.getAttribute('href'), !!document.querySelector(link.getAttribute('href'))];
  })`), [['Studio 808', '#sec-music', true], ['Mainland RPG', '#sec-music', true]]);
  assert.equal(evaluate("document.querySelector('.page').style.getPropertyValue('--accent')"), 'hsl(226 72% 68%)');
  assert.equal(evaluate("getComputedStyle(document.querySelector('.page')).getPropertyValue('--bg')"), '#070a15');
  const forced = evaluate(`(()=>{
    const native=matchMedia('(hover:hover) and (pointer:fine)').matches;
    if(!native)for(const sheet of document.styleSheets){try{for(const rule of sheet.cssRules){
      if(rule instanceof CSSMediaRule&&/pointer\\s*:\\s*fine/.test(rule.conditionText)&&rule.cssText.includes('.work-color'))rule.media.mediaText='screen';
    }}catch{}}
    document.querySelector('#sec-works').scrollIntoView({block:'center'});
    return !native;
  })()`);
  const rect = evaluate("document.querySelectorAll('.work-cell')[1].getBoundingClientRect().toJSON()");
  const masks = [];
  for (const fraction of [0.25, 0.75]) {
    run('mouse', 'move', String(Math.round(rect.left + rect.width * fraction)), String(Math.round(rect.top + 100)));
    const state = evaluate(`(()=>{const cell=document.querySelectorAll('.work-cell')[1];return {
      x:parseFloat(cell.style.getPropertyValue('--spot-x')),
      mask:getComputedStyle(cell.querySelector('.work-color')).maskImage,
      filter:getComputedStyle(cell.querySelector('.work-base')).filter,
      rect:cell.getBoundingClientRect().toJSON()
    }})()`);
    assert.ok(state.filter.includes('grayscale(1)'));
    assert.ok(state.mask.includes('radial-gradient'));
    assert.ok(Math.abs(state.x - rect.width * fraction) < 2, JSON.stringify({ fraction, state, initial: rect }));
    masks.push(state.mask);
  }
  assert.notEqual(masks[0], masks[1]);
  run('mouse', 'move', '10', '10');
  assert.equal(evaluate("document.querySelectorAll('.work-cell')[1].style.getPropertyValue('--spot-x')"), '');
  evaluate("document.querySelectorAll('.work-cell')[1].focus()");
  assert.equal(evaluate("getComputedStyle(document.querySelectorAll('.work-base')[1]).filter"), 'none');
  run('press', 'Enter');
  run('snapshot', '-i');
  assert.equal(evaluate("!!document.querySelector('[aria-label=\"Work detail\"]')"), true);
  assert.equal(evaluate(`(()=>{const i=document.querySelector('[aria-label="Work detail"] img'),b=i.getBoundingClientRect(),r=i.naturalWidth/i.naturalHeight;return Math.min(b.width,b.height*r)>i.naturalWidth})()`), true, 'the lightbox enlarges the artwork beyond thumbnail size');
  assert.equal(evaluate("document.querySelector('.work-caption strong').textContent"), labels[1]);
  assert.match(evaluate("document.querySelector('[aria-label=\"Work detail\"] img').alt"), /White-haired figure in a red scarf/);
  run('press', 'ArrowRight');
  assert.equal(evaluate("document.querySelector('.work-caption strong').textContent"), labels[2]);
  assert.match(evaluate("document.querySelector('[aria-label=\"Work detail\"] img').alt"), /Dark-haired figure with amber eyes/);
  run('press', 'Escape');
  run('snapshot', '-i');
  assert.equal(evaluate("!!document.querySelector('[aria-label=\"Work detail\"]')"), false);
  assert.equal(evaluate("document.activeElement===document.querySelectorAll('.work-cell')[1]"), true, 'closing restores focus to the artwork opener');
  evaluate("document.querySelector('[aria-label=\"Theme settings\"]').click()");
  evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='☀ Light').click()");
  assert.equal(evaluate("getComputedStyle(document.querySelector('.page')).getPropertyValue('--bg')"), '#eceaf7');
  assert.equal(evaluate("document.querySelector('.page').style.getPropertyValue('--accent')"), 'hsl(226 62% 30%)');
  run('set', 'media', 'dark', 'reduced-motion');
  run('open', url);
  ready();
  assert.equal(evaluate("getComputedStyle(document.querySelector('.work-base')).filter"), 'none');
  assert.equal(evaluate("getComputedStyle(document.querySelector('.work-color')).display"), 'none');
  run('set', 'media', 'dark');
  run('set', 'device', 'iPhone 15');
  run('open', url);
  ready();
  checkHeroHome();
  assert.equal(evaluate("matchMedia('(hover:hover) and (pointer:fine)').matches"), false);
  assert.equal(evaluate("getComputedStyle(document.querySelector('.work-base')).filter"), 'none');
  assert.equal(evaluate("getComputedStyle(document.querySelector('.work-color')).display"), 'none');
  assert.equal(evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
  const mobileCards = evaluate("[...document.querySelectorAll('#sec-projects article')].map(card=>card.getBoundingClientRect().toJSON())");
  assert.ok(mobileCards[1].top >= mobileCards[0].bottom, 'project cards stack on small screens');
  console.log('PASS: labeled artworks, project links, spotlight movement/reset, keyboard modal, original indigo-violet palette dark/light, reduced motion, mobile viewport/no-hover fallback.');
  if (forced) console.log('Headless has no fine pointer: spotlight mechanics tested with a temporary page-only media override.');
} finally {
  run('set', 'media', 'dark');
  run('set', 'viewport', '1280', '800');
  run('close');
}
