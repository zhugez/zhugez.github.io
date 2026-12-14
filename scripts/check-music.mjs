import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const session = 'zhugez-music-regression';
const browserArgs = (process.env.AGENT_BROWSER_ARGS || '').split(/,|\n/).filter(arg => !arg.trim().startsWith('--autoplay-policy='));
process.env.AGENT_BROWSER_ARGS = [...browserArgs, '--autoplay-policy=user-gesture-required'].join(',');
const url = process.argv[2] || 'http://127.0.0.1:4321/';
const DECK = 'Audio-Technica AT-LPA2';
const fixture = '[ti:fixture]\n[00:00.20]Fixture line one\n[00:15.00]Fixture line two and now it keeps going well past a single phrase so the split can be proven\n[00:30.00]\n';
const run = (...args) => {
  const response = JSON.parse(execFileSync('agent-browser', ['--session', session, '--json', ...args], { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 }));
  assert.equal(response.success, true, response.error || args.join(' '));
  return response.data;
};
const evaluate = (source) => {
  // ponytail: a busy machine makes a single CDP eval time out; three tries is enough
  for (let i = 1; ; i++) {
    try { return run('eval', source).result; }
    catch (error) { if (i === 3) throw error; execFileSync('sleep', ['0.5']); }
  }
};
const room = key => evaluate(`document.querySelector('.room').dataset.${key}??''`);
const until = (check, seconds, message) => {
  console.log(`[${Math.round(process.uptime())}s] ${message}`);
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    // a busy machine can make a single CDP eval time out; retry instead of failing
    try { if (check()) return; } catch {}
    execFileSync('sleep', ['0.25']);
  }
  assert.fail(message);
};
const goto = text => evaluate(`(s=>{s.value=[...s.options].find(o=>o.text===${JSON.stringify(text)}).value;s.dispatchEvent(new Event('change',{bubbles:true}));return 1})(document.querySelector('.room-goto select'))`);
const floating = `[...document.querySelectorAll('.music-float .on')].map(e=>e.textContent)`;
const overlaps = `((a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)`;

try {
  run('open');
  run('network', 'route', '**/media/vinyl/lyrics/A1.lrc', '--body', fixture);
  run('set', 'viewport', '1440', '960');
  run('set', 'media', 'dark');
  run('open', url);
  until(() => evaluate(`!document.querySelector('.boot')`), 30, 'page boots');
  evaluate(`(()=>{const audio=new Audio('/media/vinyl/adele-30-a.m4a');window.__nativeAutoplay='pending';audio.play().then(()=>{audio.pause();return 'played'},error=>error.name).then(result=>window.__nativeAutoplay=result)})()`);
  until(() => evaluate(`window.__nativeAutoplay`) !== 'pending', 10, 'native autoplay probe resolves');
  assert.equal(evaluate(`window.__nativeAutoplay`), 'NotAllowedError', 'the browser applies its native autoplay restriction before any visitor gesture');
  run('wait', '.studio-placeholder .studio-load');
  run('click', '.studio-placeholder .studio-load');
  until(() => room('roomState') === 'ready', 120, 'room loads after opt-in');
  evaluate(`(()=>{const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){return play.call(this).catch(error=>{window.__lastPlayError=error.name;throw error})}})()`);
  evaluate(`localStorage.removeItem('zhugez.music.open');document.querySelector('.room').scrollIntoView({block:'center'})`);
  assert.equal(evaluate(`document.querySelectorAll('audio[src*="soft-static"]').length`), 0, 'Soft Static audio is gone');
  assert.equal(evaluate(`!!document.querySelector('.room-play')`), false, 'Soft Static play button is gone');
  assert.equal(evaluate(`document.querySelector('.music-badge').hidden`), true, 'badge stays hidden until a record is on the deck');
  run('click', '.room-enter');
  until(() => room('roomMode') === 'play', 20, 'explore mode opens');

  goto(DECK);
  until(() => room('roomNear') === DECK, 90, 'walks to the empty deck');
  run('press', 'e');
  until(() => /No record on the platter/.test(evaluate(`document.querySelector('.room-card').textContent`)), 10, 'empty deck says there is no record');
  assert.equal(room('roomVinyl'), '');

  evaluate(`(() => {
    const studio = document.querySelector('.room');
    const [startX, startZ] = studio.dataset.roomPlayer.split(',').map(Number);
    window.lpWalk = 0;
    window.lpObserver = new MutationObserver(() => {
      const [x, z] = studio.dataset.roomPlayer.split(',').map(Number);
      window.lpWalk = Math.max(window.lpWalk, Math.hypot(x - startX, z - startZ));
    });
    window.lpObserver.observe(studio, { attributeFilter: ['data-room-player'] });
  })()`);
  goto('Adele · 30 · LP 1');
  until(() => room('roomVinyl') === 'A playing' || evaluate(`document.querySelector('.deck-hud-status')?.textContent`) === 'Tap Play to allow audio', 150, 'LP 1 reaches playback or an explicit autoplay prompt');
  const lpWalk = evaluate('window.lpObserver.disconnect(); window.lpWalk');
  assert.ok(Number.isFinite(lpWalk) && lpWalk < 1, `LP 1 pickup must stay within 1 m of the deck position, got ${lpWalk} m`);
  if (room('roomVinyl') !== 'A playing') {
    assert.equal(evaluate(`window.__lastPlayError`), 'NotAllowedError', 'only native autoplay denial permits an explicit retry in setup');
    run('click', '.deck-hud [data-deck="play"]');
    until(() => room('roomVinyl') === 'A playing', 20, 'a real Play click starts the carried LP');
  }

  until(() => room('roomLyric') === 'Fixture line one', 30, 'first lyric line shows in the room');
  until(() => evaluate(`[...document.querySelectorAll('.music-float span.lyric')].map(e=>e.textContent)`).some(t=>t.startsWith('Fixture line one')), 10, 'first lyric line floats on the page');
  assert.equal(evaluate(`[...document.querySelectorAll('.music-float .lyric')].filter(e=>e.textContent.startsWith('Fixture line one')).length`), 1, 'a short line stays on one floating phrase');
  until(() => evaluate(`[...document.querySelectorAll('.music-float span.lyric.on b.sung')].length`) > 0, 15, 'sung word highlights on the page');
  until(() => room('roomLyric') === 'Fixture line two and now it keeps going well past a single phrase so the split can be proven', 40, 'second lyric line follows the timestamps');
  const split = evaluate(`[...document.querySelectorAll('.music-float .lyric[data-lyric-key="A1:15"]')].sort((a,b)=>Number(a.dataset.lyricChunk)-Number(b.dataset.lyricChunk)).map(e=>e.textContent)`);
  assert.equal(split.length, 3, 'a long lyric splits into exactly three chunks: ' + JSON.stringify(split));
  assert.ok(split.every(t => t.split(' ').length <= 7), 'no floating chunk runs long: ' + JSON.stringify(split));
  assert.equal(split.join(' ').replace(/\s+/g, ' ').trim(), 'Fixture line two and now it keeps going well past a single phrase so the split can be proven', 'the chunks keep every word in order');
  until(() => room('roomLyric') === '', 40, 'blank lrc line clears the lyric');
  assert.equal(evaluate(`[...document.querySelectorAll('.music-float .lyric')].filter(e=>e.textContent.startsWith('Fixture line one')&&e.getAnimations({subtree:true}).length).length`), 0, 'a finished phrase leaves no running animations behind');

  evaluate(`document.querySelector('[data-deck="track-1"]').click()`);
  until(() => /Side A · Track 2 of 3/.test(evaluate(`document.querySelector('.music-where').textContent`)) && room('roomVinyl') === 'A playing', 60, 'the track list of the HUD switches to A2');
  for (let i = 0; i < 8; i++) { assert.ok(!room('roomLyric').startsWith('Fixture line'), 'the A1 fixture lyric does not leak into A2'); execFileSync('sleep', ['0.25']); }
  evaluate(`document.querySelector('[data-deck="track-0"]').click()`);
  until(() => room('roomLyric') === 'Fixture line one', 60, 'jumping back to A1 brings its lyrics back');

  // One deck state machine: one use is one sequence and one arm motion, and the HUD is built one time.
  const deck = () => { const [phase, runs, took] = room('roomDeck').split(' '); return { phase, runs: Number(runs), took: Number(took) }; };
  const reaches = () => Number(room('roomReach') || 0);
  const useDeck = `window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyE',key:'e',bubbles:true}))`;
  const hudKept = (label) => evaluate(`(h=>!!h&&!h.hidden&&h.dataset.probe==='1'&&document.activeElement===h.querySelector('[data-deck="play"]')&&document.activeElement.dataset.probe==='1'&&document.activeElement.getAttribute('aria-label')===${JSON.stringify(label)})(document.querySelector('.deck-hud'))`);
  run('press', 'e');
  until(() => deck().phase === 'idle' && room('roomVinyl') === 'A stopped', 20, 'stops before testing a denied play');
  evaluate(`(()=>{const p=HTMLMediaElement.prototype;window.__originalMediaPlay=p.play;window.__mediaPlayCalls=0;window.__rejectNextPlay=true;p.play=function(){if(this.currentSrc.includes('/adele-30-')){window.__deckAudio=this;window.__mediaPlayCalls++;if(window.__rejectNextPlay){window.__rejectNextPlay=false;return Promise.reject(new DOMException('Blocked by test','NotAllowedError'))}}return window.__originalMediaPlay.call(this)}})()`);
  run('press', 'e');
  until(() => evaluate(`document.querySelector('.deck-hud-status').textContent`) === 'Tap Play to allow audio', 15, 'a rejected play is shown as blocked, not playing');
  assert.equal(room('roomVinyl'), 'A stopped', 'the badge does not claim silent audio is playing');
  assert.equal(evaluate(`document.querySelector('.deck-hud [data-deck="play"]').getAttribute('aria-label')`), 'Play', 'blocked audio offers an explicit retry');
  execFileSync('sleep', ['1.5']);
  assert.equal(evaluate(`window.__mediaPlayCalls`), 1, 'a rejected play is not retried every frame');
  evaluate(`window.__rejectNextPlay=false`);
  run('click', '.deck-hud [data-deck="play"]');
  until(() => room('roomVinyl') === 'A playing', 20, 'an explicit play action retries and recovers');
  assert.equal(evaluate(`window.__mediaPlayCalls`), 2, 'the explicit action makes exactly one retry');
  evaluate(`HTMLMediaElement.prototype.play=window.__originalMediaPlay`);
  // A buffered request belongs to its old selection. Reject it after a new selection starts.
  evaluate(`(()=>{const audio=window.__deckAudio,original=HTMLMediaElement.prototype.play;window.__bufferPending=false;HTMLMediaElement.prototype.play=function(){if(this===audio){window.__bufferPending=true;return new Promise((resolve,reject)=>{window.__abortBuffered=()=>reject(new DOMException("Selection changed","AbortError"))})}return original.call(this)};audio.pause()})()`);
  until(() => evaluate(`window.__bufferPending`), 15, "a buffered play request is pending");
  evaluate(`document.querySelector('[data-deck="track-0"]').click();HTMLMediaElement.prototype.play=window.__originalMediaPlay;window.__abortBuffered()`);
  until(() => room("roomVinyl") === "A playing", 30, "a new selection recovers after the old buffered request aborts");
  assert.notEqual(evaluate(`document.querySelector(".deck-hud-status").textContent`), "Tap Play to allow audio", "an old AbortError cannot block the new selection");
  assert.equal(evaluate(`[...document.querySelectorAll('.deck-hud button')].every(b=>(b.getAttribute('aria-label')||b.textContent).trim()&&(!b.querySelector('svg')||b.querySelector('svg').getAttribute('aria-hidden')==='true'))`), true, 'each HUD button has an accessible name and a drawn icon');
  const moreButton = 'button[data-deck="more"]';
  const controlsOpen = open => evaluate(`document.querySelector('.deck-hud-more').hidden === ${!open} && document.querySelector('${moreButton}').getAttribute('aria-expanded') === '${open}'`);
  assert.ok(controlsOpen(true), 'the player opens with all deck controls visible');
  run('click', moreButton);
  until(() => controlsOpen(false), 5, 'the More button collapses the deck controls');
  run('click', moreButton);
  until(() => controlsOpen(true), 5, 'the More button restores the deck controls');
  evaluate(`(h=>{h.dataset.probe='1';const b=h.querySelector('[data-deck="play"]');b.dataset.probe='1';b.focus();return 1})(document.querySelector('.deck-hud'))`);
  assert.equal(hudKept('Pause'), true, 'the play control of the HUD takes focus');
  let was = { runs: deck().runs, reaches: reaches() };
  run('press', 'e');
  until(() => deck().phase === 'idle' && room('roomVinyl') === 'A stopped', 20, 'E at the deck lifts the needle');
  assert.deepEqual([deck().runs - was.runs, reaches() - was.reaches], [1, 1], 'one use of the deck is one sequence and starts the arm motion of the character one time');
  assert.equal(hudKept('Play'), true, 'the HUD and its focused control are the same DOM nodes after a state change');

  evaluate(`document.querySelector('.deck-hud [data-deck="power"]').click()`);
  until(() => deck().phase === 'idle' && evaluate(`document.querySelector('.deck-hud [data-deck="power"]').getAttribute('aria-pressed')`) === 'false', 30, 'power off parks the arm and stops the platter');
  execFileSync('sleep', ['1']);
  was = { runs: deck().runs, reaches: reaches() };
  evaluate(`(${useDeck},setTimeout(()=>${useDeck},350),1)`);
  until(() => deck().runs === was.runs + 1 && deck().phase === 'idle', 30, 'a second use during the start turns the sequence around');
  execFileSync('sleep', ['3']);
  assert.deepEqual([deck().phase, deck().runs - was.runs, reaches() - was.reaches, room('roomVinyl')], ['idle', 1, 1, 'A stopped'], 'a second use during a sequence starts no second sequence and no second arm motion');

  was = { runs: deck().runs, reaches: reaches() };
  evaluate(useDeck);
  until(() => room('roomVinyl') === 'A playing', 60, 'one use at a cold deck plays');
  assert.deepEqual([deck().runs - was.runs, reaches() - was.reaches], [1, 1], 'a cold start is one sequence and one arm motion');
  assert.ok(deck().took <= 2.5, `a cold deck has the needle down within 2.5 s: ${deck().took}`);
  evaluate(useDeck);
  until(() => deck().phase === 'idle' && room('roomVinyl') === 'A stopped', 20, 'the needle lifts again');
  evaluate(useDeck);
  until(() => room('roomVinyl') === 'A playing', 60, 'the lifted arm lands again');
  assert.ok(deck().took <= 1.2, `a lifted arm has the needle down within 1.2 s: ${deck().took}`);
  assert.equal(hudKept('Pause'), true, 'the HUD is still the same node after four sequences');

  run('click', '[data-exit]');
  until(() => room('roomMode') === 'embed', 15, 'leaves explore mode with the record still playing');
  assert.equal(room('roomVinyl'), 'A playing');
  assert.equal(evaluate(`document.querySelector('.music-badge').hidden`), false);
  assert.equal(evaluate(`document.querySelector('.music-badge').classList.contains('is-playing')`), true);
  assert.equal(evaluate(`document.querySelector('.music-record').getAttribute('aria-label')`), 'Vinyl player');
  assert.equal(evaluate(`document.querySelector('.music-where').textContent`), 'Adele · 30 · Side A · Track 1 of 3');
  run('click', '.music-record');
  assert.equal(evaluate(`document.querySelector('.music-options').hidden`), false);
  assert.equal(evaluate(`localStorage.getItem('zhugez.music.open')`), '1');
  assert.equal(evaluate(`document.querySelector('.music-track strong').textContent`), 'Strangers By Nature');
  const seek = (to) => evaluate(`(s=>{s.value='${to}';s.dispatchEvent(new Event('input',{bubbles:true}));return 1})(document.querySelector('.music-seek'))`);
  // Seek before another room frame can refresh its cached track position.
  evaluate(`(()=>{window.__badgeSeekTimes=[];window.__recordBadgeSeek=()=>window.__badgeSeekTimes.push(window.__deckAudio.currentTime);window.__deckAudio.addEventListener("seeked",window.__recordBadgeSeek);window.__deckAudio.currentTime=200;document.querySelector(".hero").scrollIntoView();const s=document.querySelector(".music-seek");s.value="10";s.dispatchEvent(new Event("input",{bubbles:true}));})()`);
  until(() => evaluate(`window.__badgeSeekTimes.some(time=>Math.abs(time-196.936)<0.5)`), 30, "badge seek lands at A2 + 10 seconds, not the unchanged 200 seconds");
  evaluate(`window.__deckAudio.removeEventListener("seeked",window.__recordBadgeSeek)`);
  evaluate(`document.querySelector(".room").scrollIntoView({block:"center"});window.__deckAudio.currentTime=3`);
  until(() => room("roomLyric") === "Fixture line one", 30, "the visible room resumes lyric rendering before the next seek");
  seek(20);
  until(() => room('roomLyric').startsWith('Fixture line two'), 60, 'badge seek forward lands on the second line');
  seek(0.5);
  until(() => room('roomLyric') === 'Fixture line one', 60, 'badge seek backward brings the first line back');

  run('click', '.music-play');
  until(() => room('roomVinyl') === 'A stopped', 15, 'badge pauses the vinyl');
  until(() => room('roomLyric') === '', 10, 'pausing clears the lyric');
  until(() => !evaluate(floating).length, 15, 'floating lyrics clear after pause');
  assert.equal(evaluate(`[...document.querySelectorAll('.music-float .lyric')].reduce((n,e)=>n+e.getAnimations({subtree:true}).length,0)`), 0, 'pause cancels every lyric animation');
  assert.equal(evaluate(`document.querySelector('.music-badge').classList.contains('is-playing')`), false);

  run('click', '.music-mute');
  until(() => evaluate(`document.querySelector('.music-mute').getAttribute('aria-pressed')`) === 'true', 5, 'mute reaches the C7 speakers');
  run('click', '.music-mute');
  assert.deepEqual(evaluate(`[...document.querySelectorAll('.music-transport button')].map(b=>b.getAttribute('aria-label'))`), ['Previous track', 'Play', 'Next track', 'Flip the record', 'Mute'], 'the badge has the controls of the HUD in the same order with the same names');

  run('press', 'Control+k');
  assert.equal(evaluate(`document.querySelector('.music-badge').hidden`), true);
  assert.match(evaluate(`document.body.textContent`), /Play music/);
  run('press', 'Escape');

  run('set', 'viewport', '375', '760');
  assert.equal(evaluate(`document.documentElement.scrollWidth<=innerWidth`), true);
  assert.equal(evaluate(`getComputedStyle(document.querySelector('.music-badge')).position`), 'fixed');
  assert.equal(evaluate(`Math.max(0,...[...document.querySelectorAll('.music-float span.lyric.on')].map(e=>e.getBoundingClientRect().right-innerWidth))`), 0, 'floating lyrics stay within mobile viewport');
  for (const part of ['.music-options', '.music-record']) for (const selector of ['.theme-dock', '[aria-label="Open command palette"]']) {
    assert.equal(evaluate(`${overlaps}(document.querySelector(${JSON.stringify(part)}).getBoundingClientRect(),document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`), false, part + ' overlaps ' + selector);
  }
  run('click', '[aria-label="Theme settings"]');
  assert.equal(evaluate(`document.querySelector('.music-options').hidden`), true);
  run('click', '.music-record');
  assert.equal(evaluate(`!!document.querySelector('[aria-label="Accent hue"]')`), false);
  assert.equal(evaluate(`document.querySelector('.music-options').hidden`), false);

  run('set', 'media', 'dark', 'reduced-motion');
  assert.equal(evaluate(`getComputedStyle(document.querySelector('.music-disc')).animationName`), 'none');
  assert.match(evaluate(`(()=>{const f=document.querySelector('.music-float'),s=document.createElement('span');s.className='lyric still on';s.innerHTML='<b>still</b> <b class="sung">word</b>';f.appendChild(s);const cs=getComputedStyle(s),w=getComputedStyle(s.querySelector('b')),u=getComputedStyle(s.querySelector('b.sung'));const out=[cs.animationName,cs.transform,cs.opacity,cs.filter,w.animationName,w.transform,u.animationName,u.transform,/12px/.test(u.textShadow)].join('|');s.remove();return out;})()`), /^none\|none\|0\.96\|none\|none\|none\|none\|none\|true$/, 'reduced motion keeps a still, readable lyric with the sung word lit');
  console.log('PASS: Soft Static removed, empty deck hint, LP carry and play, lrc lyrics in room and page, blank line, track switch, track jump back, one sequence and one arm motion per use, reversal without a second sequence, HUD node and focus kept, start times, badge seek both ways, pause clears lyrics and animations, mute, palette, mobile badge layout, reduced motion.');
} catch (error) {
  try { console.error('STATE', evaluate(`({room:{...document.querySelector('.room').dataset},deck:document.querySelector('.deck-hud-status')?.textContent,badge:document.querySelector('.music-track')?.textContent,lyrics:[...document.querySelectorAll('.music-float .lyric')].map(e=>({key:e.dataset.lyricKey,text:e.textContent,on:e.classList.contains('on')}))})`)); } catch {}
  throw error;
} finally {
  try { run('set', 'media', 'dark'); run('close'); } catch {}
}
