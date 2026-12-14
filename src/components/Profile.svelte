<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Boot from './Boot.svelte';
  import GameMenu from './GameMenu.svelte';
  import '../styles/game-edition.css';
  import type { GameEntry } from './game-entry';
  import '../styles/after-hours.css';
  import '../styles/studio-revue.css';
  import PlaybackIcon from './PlaybackIcon.svelte';
  import Modal from './Modal.svelte';
  import SelectedProjects from './SelectedProjects.svelte';
  import { ProfileRuntime, createProfileState, GEAR, STUDIO_STOPS, STEPS, type ProfileProps } from './profile-runtime';
  import { ARTWORKS } from './artworks';
  const chapters = [
    ['01', '#sec-music', 'The room', 'Walk through Studio 808'],
    ['02', '#sec-works', 'The archive', 'A wall of colour studies'],
    ['03', '#sec-projects', 'The projects', 'Experiences from the studio'],
    ['04', '#sec-about', 'The maker', 'About ZhugeZ and contact'],
  ] as const;
  const satellites = [
    ['Security & VR', 'sec.lyngocvu.tech'],
    ['Software & Dev', 'dev.lyngocvu.tech'],
    ['Editor', 'editor.lyngocvu.tech'],
    ['Research', 'research.lyngocvu.tech'],
  ] as const;
  let props: ProfileProps = $props();
  const state = $state(createProfileState());
  const runtime = new ProfileRuntime(state, () => props);
  let titleMenu: ReturnType<typeof GameMenu>;
  let gameLink: HTMLAnchorElement;
  function openGame(event?: MouseEvent) {
    if (event?.metaKey || event?.ctrlKey || event?.altKey || event?.shiftKey) return;
    event?.preventDefault();
    titleMenu?.open();
  }
  function launchGame(entry: GameEntry) {
    gameLink?.focus({ preventScroll: true });
    runtime.openStudio(entry);
  }
  function turnPage(delta: number) {
    if (state.modalIndex !== null) state.modalIndex = (state.modalIndex + delta + ARTWORKS.length) % ARTWORKS.length;
  }
  const modalWork = $derived(state.modalIndex == null ? undefined : ARTWORKS[state.modalIndex]);
  const musicOpen = $derived(state.musicOpen && !state.panelOpen);
  const cur = $derived(state.vinyl?.cur ?? 0);
  const dur = $derived(state.vinyl?.dur ?? 0);
  const curLabel = $derived(runtime.fmt(cur));
  const durLabel = $derived(runtime.fmt(dur));
  const live = $derived(!!state.vinyl?.playing);
  const playerAction = $derived(live ? 'Pause' : 'Play');
  const themeButton = (selected: boolean) => "font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:600;cursor:pointer;border-radius:10px;padding:8px 0;flex:1;transition:.15s;" +
    (selected ? 'border:1px solid var(--accent);background:var(--accent-soft);color:var(--t1)' : 'border:1px solid var(--bd);background:transparent;color:var(--t2)');
  $effect(() => runtime._applyTheme(runtime._page));
  onMount(() => {
    runtime.mount();
    const fromRoom = () => openGame();
    window.addEventListener('zhugezgametitle', fromRoom);
    return () => { window.removeEventListener('zhugezgametitle', fromRoom); runtime.dispose(); };
  });
</script>

<svelte:window onkeydown={(event) => {
  if (!modalWork || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    turnPage(event.key === 'ArrowLeft' ? -1 : 1);
  }
}} />

{#snippet outwardArrow()}
  <svg class="outward-arrow" width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 13 13 3M4 3h9v9" />
  </svg>
{/snippet}

<div {@attach (element) => { untrack(() => runtime.pageRef(element)); }} class="page after-hours revue">
        {#if state.boot}<Boot {state} skip={runtime.reveal} />{/if}
        <GameMenu bind:this={titleMenu} launch={launchGame} ready={state.studioStatus === 'ready'} />
        <a class="skip-link" href="#content">Skip to content</a>
        <p class="copy-status" role="status">{state.copyStatus}</p>

        <audio {@attach (element) => { untrack(() => runtime.sfxRef(element)); }} src="media/konichiwa.mp3" preload="none"></audio>

        <div class="sky" aria-hidden="true"></div>
        <div class="aurora" aria-hidden="true"></div>
        <div class="scrim"></div>
        <div class="moon" aria-hidden="true"></div>
        <canvas {@attach (element) => { untrack(() => runtime.particleRef(element)); }} class="flies" aria-hidden="true"></canvas>
        <div {@attach (element) => { untrack(() => runtime.floatRef(element)); }} class="music-float" aria-hidden="true"></div>
        <div class="grain" aria-hidden="true"></div>

        <div id="dcCurRing" class="dc-cursor" {@attach (element) => { untrack(() => runtime.curRingRef(element)); }}></div>
        <div id="dcCurDot" class="dc-cursor" {@attach (element) => { untrack(() => runtime.curDotRef(element)); }}></div>

        <header class="hero" id="top">
          <nav class="hero-nav" aria-label="Main navigation">
            <a class="site-mark after-brand" href="#top" aria-label="ZhugeZ home"><span class="after-brand-star" aria-hidden="true"></span><span>STUDIO <b>808</b><small>BY ZHUGEZ</small></span></a>
            <div class="nav-links">
              <a href="#sec-music">Studio</a>
              <a href="#sec-works">Artworks</a>
              <a href="#sec-projects">Projects</a>
              <a href="#sec-about">About</a>
            </div>
            {#if state.mounted}<button type="button" class="after-theme" aria-label={state.theme === 'light' ? 'Switch to dusk theme' : 'Switch to day theme'} aria-pressed={state.theme === 'light'} onclick={() => state.theme = state.theme === 'light' ? 'dark' : 'light'}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20.5 15A9 9 0 1 1 9 3.5 7.5 7.5 0 0 0 20.5 15Z"/></svg>{state.theme === 'light' ? 'Day' : 'Dusk'}</button>{/if}
          </nav>
          <div class="hero-main revue-cover">
            <div class="hero-copy">
              <p class="after-kicker revue-cover-kicker"><span aria-hidden="true">✦</span> STUDIO NOTES / VOL. 01</p>
              <h1 class="hero-word">Zhuge<span class="word-z">Z</span></h1>
              <p class="hero-role">A portfolio you<br class="revue-title-break" /> can <em>walk into.</em></p>
              <p class="hero-note">Artwork, records and a playable world by {props.artistName ?? 'Ly Ngoc Vu'}.</p>
              <div class="hero-actions" role="group" aria-label="Explore Studio 808">
                <a class="hero-primary after-rpg-link" href="#sec-music" bind:this={gameLink} aria-haspopup="dialog" onclick={openGame}>Play Zhuge World {@render outwardArrow()}</a>
                <a class="hero-secondary revue-studio-entry" href="#sec-music" data-studio-entry="walk" onclick={(event) => runtime.openStudio('walk', event)}>Enter 3D Studio {@render outwardArrow()}</a>
              </div>
              {#if state.mounted}<button class="hero-intro" type="button" onclick={runtime.playIntro}><span aria-hidden="true">♪</span> Play intro</button>{/if}
            </div>
            <figure class="after-hero-figure">
              <div class="after-hero-photo">
                <img src="media/after-hours-room.webp" srcset="media/after-hours-room-560.webp 560w, media/after-hours-room-900.webp 900w, media/after-hours-room.webp 1400w" sizes="(max-width: 700px) calc(100vw - 32px), 76vw" width="1400" height="735" fetchpriority="high" alt="Studio 808 at dusk, with a wine-red sofa, a cobalt desk and a harbor window beside the record shelf." />
                <span class="after-photo-mark">FIG. 01 / 808</span>
                <span class="after-photo-badge">HARBOR AT DUSK</span>
              </div>
              <figcaption><span>ACTUAL FRAME / STUDIO 808</span><a href="media/after-hours-room.webp">View room photo {@render outwardArrow()}</a></figcaption>
            </figure>
          </div>
          <nav class="after-index revue-index" aria-label="Portfolio chapters">
            {#each chapters as [n, href, title, subtitle]}
              <a {href}><b>{n}</b><span><strong>{title}</strong><small>{subtitle}</small></span><svg aria-hidden="true" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 3l10 10M5 13h8V5"/></svg></a>
            {/each}
          </nav>
        </header>

        <main {@attach (element) => { untrack(() => runtime.rootRef(element)); }} class="wrap" id="content" tabindex="-1">

          <section id="sec-music" class="studio-tour" aria-labelledby="make-title">
            <p class="after-kicker revue-chapter"><b>01</b> THE LISTENING ROOM</p>
            <div class="studio-head">
              <h2 id="make-title" tabindex="-1">Inside <em>Studio 808.</em></h2>
              {#if state.studioStatus === 'ready'}
                <button type="button" class="studio-replay" onclick={runtime.replayEntrance} aria-label="Replay room assembly">↻ Replay</button>
              {/if}
            </div>
            <div class="after-studio-index">
            <div class="studio-frame">
              <div id="studio-preview" class="room" {@attach (element) => { untrack(() => runtime.roomRef(element)); }} role="group" aria-label="Interactive studio with a piano, computer, TV and record player"></div>
              {#if state.studioStatus !== 'ready'}
                <div class="studio-placeholder" class:has-still={state.studioStill} data-state={state.studioStatus}>
                  {#if state.mounted && !state.studioDeferred}
                    <img class="studio-still" src="media/studio-preview.webp" width="720" height="378" loading="lazy" decoding="async" alt="" onload={() => state.studioStill = true} onerror={() => state.studioStill = false} />
                  {/if}
                  <svg viewBox="0 0 190 100" fill="none" aria-hidden="true" focusable="false">
                    <g fill="currentColor" opacity=".07">
                      <rect x="13" y="14" width="164" height="72" rx="6" />
                      <rect x="28" y="28" width="59" height="22" rx="2" /><rect x="112" y="50" width="48" height="22" rx="2" />
                    </g>
                    <g stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">
                      <rect x="13" y="14" width="164" height="72" rx="6" opacity=".46" />
                      <path opacity=".46" d="M94 14v42h-6m24 25v5M172 31h5M13 62h5M112 14v15h48v-15" />
                      <path stroke-dasharray="2 6" opacity=".48" d="M36 69h52c12 0 14-12 14-20s10-11 19-11h16" />
                      <rect x="28" y="28" width="59" height="22" rx="2" /><path d="M30 36h55M42 36v12m11-12v12m11-12v12m11-12v12" />
                      <rect x="112" y="50" width="48" height="22" rx="2" /><circle cx="129" cy="61" r="7" /><circle cx="129" cy="61" r="1" /><path d="M149 56v8l-6 4" />
                      <path d="M138 33v10m-5-5h10" />
                    </g>
                  </svg>
                  <div class="studio-placeholder-label">{state.studioStill ? 'Studio 808 · still preview' : 'Studio floor plan'}</div>
                  <p role="status">{state.studioStatus === 'error' ? 'The 3D studio is unavailable.' : state.studioStatus === 'loading' ? 'Loading the 3D studio…' : state.studioDeferred ? 'Data Saver is on.' : 'Studio 808'}</p>
                  <noscript><p>The interactive studio needs JavaScript.</p></noscript>
                  {#if state.studioStatus === 'error'}
                    <a href="#sec-works">Browse artworks instead <span aria-hidden="true">↓</span></a>
                  {:else if state.mounted && state.studioStatus === 'waiting'}
                    <button type="button" class="studio-load" onclick={() => runtime.openStudio('explore')}>Load 3D studio</button>
                  {/if}
                </div>
              {/if}
            </div>
            <div class="after-studio-side">
            <p class="revue-console-kicker"><span aria-hidden="true">◉</span> CAMERA INDEX / LIVE 3D</p>
            <p class="after-studio-lede">Put on a record, sit at the keys, or watch the harbor from the sofa.</p>
            {#if state.studioEntry}
              <div class="studio-entry">
                {#if state.studioEntryReady}
                  <button type="button" class="studio-load" onclick={() => runtime.openStudio(state.studioEntry ?? 'explore')}>{state.studioEntry === 'play' ? 'Start RPG' : state.studioEntry === 'walk' ? 'Start walking' : 'Enter game'}</button>
                  <span class="sr-only" role="status">{state.studioEntry === 'walk' ? 'Walking mode is ready.' : 'The game is ready.'}</span>
                {:else}
                  <span role="status">{state.studioEntry === 'walk' ? 'Getting walking mode ready…' : 'Getting the game ready…'}</span>
                {/if}
                <button type="button" class="studio-entry-cancel" onclick={runtime.cancelStudioEntry}>Cancel</button>
              </div>
            {/if}
            <div class="studio-stops" role="group" aria-label="Studio camera views">
              {#each STUDIO_STOPS as [zone, label], i}
                <button type="button" aria-pressed={state.studioZone === zone} aria-controls="studio-preview" onclick={() => runtime.selectStudioZone(zone)}><span aria-hidden="true">0{i + 1}</span>{label}</button>
              {/each}
            </div>
            <p class="studio-caption" aria-live="polite">{STUDIO_STOPS.find(([zone]) => zone === state.studioZone)?.[2]}</p>
            <a class="after-studio-walk" href="#sec-music" data-studio-entry="walk" onclick={(event) => runtime.openStudio('walk', event)}>Walk around the studio {@render outwardArrow()}</a>
            </div>
            </div>
          </section>

          <section id="sec-works" class="works revue-prints" aria-labelledby="prints-title">
            <div class="works-head">
              <div>
                <p class="after-kicker revue-chapter"><b>02</b> THE PRINT ROOM</p>
                <h2 id="prints-title" class="works-title">After the <em>lights.</em></h2>
              </div>
              <p class="works-hint">Three studies in colour and character. <span class="spotlight-hint">Move your light to trace a detail.</span><span class="enlarge-hint">Select a print to see it full-size.</span></p>
            </div>
            <div class="works-row">
              {#each ARTWORKS as { src, label }, i (src)}
                <button type="button" class="work-cell" onclick={() => state.modalIndex = i} onpointerenter={runtime.onWorkPointer} onpointermove={runtime.onWorkPointer} onpointerleave={runtime.onWorkLeave} onpointercancel={runtime.onWorkLeave} aria-label={`Enlarge ${label}`}>
                  <img class="work-base" loading="lazy" decoding="async" src={src} alt="" />
                  <img class="work-color" loading="lazy" decoding="async" src={src} alt="" aria-hidden="true" />
                  <span class="work-label" data-index={String(i + 1).padStart(2, '0')}>{label}</span>
                </button>
              {/each}
            </div>
          </section>

          <SelectedProjects launch={openGame} />

          <section id="sec-about" class="revue-about" aria-labelledby="maker-title">
            <p class="after-kicker revue-chapter"><b>04</b> THE MAKER</p>
            <div class="revue-profile">
              <div class="revue-bio">
                <p class="revue-marginalia">DESIGN / CODE / SOUND</p>
                <h2 id="maker-title">I’m <em>{props.artistName ?? 'Ly Ngoc Vu'}.</em></h2>
                <p>{props.aboutText ?? 'I design and build for the web, with a soft spot for music, useful tools and the details that make an interface feel right.'}</p>
                <p>Studio 808 is where those interests meet: a room to put on a record, a wall to hang the work, and a world to walk into.</p>
                {#if props.statusText}<p class="revue-marginalia">{props.statusText}</p>{/if}
                <button type="button" class="handle-copy revue-inline" onclick={runtime.onCopy} title="Copy handle">{props.handle ?? '@zhugez'} <span aria-hidden="true">⧉</span></button>
              </div>
              <div class="revue-makers-card">
                <img class="revue-avatar" src="media/avatar.webp" alt="" width="64" height="64" loading="lazy" decoding="async" />
                <p>BUILT BY ZHUGEZ <span aria-hidden="true">✦</span></p>
                <div class="revue-maker-note">
                  <strong>STUDIO COMPANION</strong>
                  <small>Meet Encore. Tap to say hello.</small>
                </div>
                <button type="button" aria-label="Greet Encore" class={'mascot' + (live ? ' dance' : '')} onclick={runtime.onMascot}>
                  <span class="mascot-bob">
                    <span class={'mascot-pop' + (state.poke ? (state.poke % 2 ? ' pa' : ' pb') : '')}><span class="mascot-3d" {@attach (element) => { untrack(() => runtime.mascotRef(element)); }}></span><img src="media/mascot-3d.webp" alt="" width="192" height="192" loading="lazy" decoding="async" /></span>
                    <span class="say">{state.say}</span>
                  </span>
                </button>
              </div>
            </div>
            <div class="revue-process" aria-label="Studio process">
              {#each STEPS as st}
                <div><span>{st[0]}</span><h3>{st[1]}</h3><p>{st[2]}</p></div>
              {/each}
            </div>
          </section>

          <section class="revue-directory" aria-label="Elsewhere and links">
            <div id="sec-tech">
              <p class="revue-marginalia">WEB INDEX</p>
              <h2>Elsewhere.</h2>
              {#each satellites as [label, host]}
                <a class="revue-rowlink" href={'https://' + host} target="_blank" rel="noopener"><span><strong>{label}</strong><small>{host}</small></span>{@render outwardArrow()}</a>
              {/each}
            </div>
            <div id="sec-socials">
              <p class="revue-marginalia">FIND ME</p>
              <h2>Contact.</h2>
              <a class="revue-rowlink" href="https://discord.com/app" data-discord="zhugez" title="Discord: zhugez" aria-label="Discord: add zhugez on Discord"><span><strong>Discord</strong><small>zhugez</small></span>{@render outwardArrow()}</a>
              <a class="revue-rowlink" href="https://twitter.com/dezzhu1" target="_blank" rel="noopener"><span><strong>Twitter / X</strong><small>@dezzhu1</small></span>{@render outwardArrow()}</a>
              <a class="revue-rowlink" href="https://github.com/zhugez" target="_blank" rel="noopener"><span><strong>GitHub</strong><small>@zhugez</small></span>{@render outwardArrow()}</a>
              <a class="revue-rowlink" href="mailto:dezzhuge@gmail.com"><span><strong>Email</strong><small>dezzhuge@gmail.com</small></span>{@render outwardArrow()}</a>
            </div>
            <div id="sec-links">
              <p class="revue-marginalia">STUDIO FILES</p>
              <h2>Notes.</h2>
              <a class="revue-rowlink" href="mailto:dezzhuge@gmail.com?subject=Resume%20request"><strong>Request my résumé</strong>{@render outwardArrow()}</a>
              <button type="button" class="revue-rowlink" onclick={runtime.openGear}><strong>Tech stack &amp; setup</strong>{@render outwardArrow()}</button>
              <a class="revue-rowlink" href="https://github.com/zhugez?tab=repositories" target="_blank" rel="noopener"><strong>GitHub repositories</strong>{@render outwardArrow()}</a>
              <div class="revue-stats" aria-label="GitHub counts">
                <div><b data-gh="repos" title="Unavailable until GitHub responds">…</b><span>repos</span></div>
                <div><b data-gh="followers" title="Unavailable until GitHub responds">…</b><span>followers</span></div>
                <div><b data-gh="stars" title="Across up to 100 recently updated public repositories">…</b><span>recent stars</span></div>
              </div>
            </div>
          </section>

          <section class="revue-outro">
            <p class="revue-marginalia"><span aria-hidden="true">✦</span> THE LAST TRACK</p>
            <h2>Let’s make something<br /> <em>that sticks.</em></h2>
            <a class="outro-mail" href="mailto:dezzhuge@gmail.com">dezzhuge@gmail.com {@render outwardArrow()}</a>
          </section>
          <footer class="revue-footer">
            <span>© 2026 ZhugeZ · Studio 808</span>
            <span>Mascot: <a href="https://sketchfab.com/3d-models/encorenew1-1-wuthering-waves-7bfa0d20d0bd4422a35d56cef71e9de6" target="_blank" rel="noopener noreferrer">Encore · ilyakardailskiy</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · adapted</span>
            <a href="#top">Back to top ↑</a>
          </footer>

        </main>

        <button type="button" class="mag glass-strong command-trigger" onclick={runtime.openPalette} aria-label="Open command palette" style="position:fixed;left:18px;bottom:18px;z-index:55;display:flex;align-items:center;gap:8px;height:44px;padding:0 14px;border:1px solid var(--bd);border-radius:99px;color:var(--t2);cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.4);font-family:'JetBrains Mono',monospace;font-size:0.75rem;transition:transform .15s,border-color .15s,color .15s;" data-style-hover="transform:translateY(-2px);border-color:var(--accent);color:var(--t1);">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>
          <span style="display:flex;align-items:center;gap:3px;"><kbd style="font-family:inherit;background:var(--glass-chip);border:1px solid var(--bd2);border-radius:5px;padding:1px 5px;font-size:0.6875rem;color:var(--t3);">⌘</kbd><kbd style="font-family:inherit;background:var(--glass-chip);border:1px solid var(--bd2);border-radius:5px;padding:1px 5px;font-size:0.6875rem;color:var(--t3);">K</kbd></span>
        </button>

        <aside class={'music-badge' + (live ? ' is-playing' : '')} style="--track-progress:{dur ? Math.min(1, cur / dur) * 100 : 0}%" aria-label="Music controls" hidden={!state.vinyl || !!modalWork || state.gearOpen || state.paletteOpen}>
          <button type="button" class="music-record" onclick={runtime.toggleMusicBadge} aria-expanded={musicOpen} aria-controls="music-options" aria-label="Vinyl player" title={musicOpen ? 'Hide player' : 'Show player'}>
            <span class="music-disc" aria-hidden="true"></span>
          </button>
          <div class="music-options" id="music-options" hidden={!musicOpen}>
            <div class="music-track">
              <strong>{state.vinyl?.title ?? ''}</strong>
              <span class="music-where">{state.vinyl?.where}</span>
              <span class="music-status">{state.vinyl?.status}</span>
            </div>
            <div class="music-scrub">
              <span class="vinyl-time">{curLabel}</span>
              <input type="range" class="music-seek vinyl-range" aria-label="Seek" aria-valuetext={curLabel + ' of ' + durLabel} min={0} max={dur || 1} step="0.1" value={cur} disabled={!dur} oninput={runtime.onSeek} />
              <span class="vinyl-time">{durLabel}</span>
            </div>
            <div class="music-transport">
              <button type="button" class="vinyl-btn" onclick={runtime.onPrev} aria-label="Previous track" title="Previous track"><PlaybackIcon name="prev" /></button>
              <button type="button" class="vinyl-btn vinyl-play music-play" onclick={runtime.onPlayer} aria-label={playerAction} title={playerAction}><PlaybackIcon name={live ? 'pause' : 'play'} /></button>
              <button type="button" class="vinyl-btn" onclick={runtime.onNext} aria-label="Next track" title="Next track"><PlaybackIcon name="next" /></button>
              <button type="button" class="vinyl-btn music-flip" onclick={runtime.onFlip} aria-label="Flip the record" title="Flip the record"><PlaybackIcon name="flip" /></button>
              <button type="button" class="vinyl-btn music-mute" onclick={runtime.onMute} aria-label="Mute" title="Mute" aria-pressed={!!state.vinyl?.muted}><PlaybackIcon name={state.vinyl?.muted ? 'muted' : 'volume'} /></button>
            </div>
            <button type="button" class="music-studio" onclick={runtime.goToTurntable}>Open the studio</button>
          </div>
        </aside>

        <div class="theme-dock" style="position:fixed;right:18px;bottom:18px;z-index:55;display:flex;flex-direction:column;align-items:flex-end;gap:10px;">
          {#if state.panelOpen}<div id="theme-panel" class="glass-strong" role="group" aria-label="Theme and accent" style="border:1px solid var(--bd);border-radius:16px;padding:14px;box-shadow:0 16px 40px rgba(0,0,0,.4);width:206px;">
              <div style="font-family:'JetBrains Mono',monospace;font-size:0.6875rem;letter-spacing:.12em;color:var(--t3);text-transform:uppercase;margin-bottom:9px;">theme</div>
              <div style="display:flex;gap:8px;margin-bottom:15px;">
                <button type="button" onclick={runtime.setDark} aria-pressed={state.theme === 'dark'} style={themeButton(state.theme === 'dark')}>☾ Dark</button>
                <button type="button" onclick={runtime.setLight} aria-pressed={state.theme === 'light'} style={themeButton(state.theme === 'light')}>☀ Light</button>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;"><span style="font-family:'JetBrains Mono',monospace;font-size:0.6875rem;letter-spacing:.12em;color:var(--t3);text-transform:uppercase;">accent</span><span style="display:flex;align-items:center;gap:6px;"><span style="width:15px;height:15px;border-radius:50%;background:var(--accent);box-shadow:0 0 8px var(--accent);"></span><span style="font-family:'JetBrains Mono',monospace;font-size:0.6875rem;color:var(--t2);">{state.hue + '°'}</span></span></div>
              <input class="accent-hue" type="range" min="0" max="360" value={state.hue} oninput={runtime.onHue} aria-label="Accent hue" aria-valuetext={state.hue + '°'} />
            </div>{/if}
          <button type="button" class="mag glass-strong" onclick={runtime.togglePanel} aria-label="Theme settings" aria-controls="theme-panel" aria-expanded={state.panelOpen} style="width:50px;height:50px;border-radius:50%;border:1px solid var(--bd);cursor:pointer;color:var(--accent);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(0,0,0,.4);transition:transform .15s;" data-style-hover="transform:scale(1.08) rotate(8deg);"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg></button>
        </div>

        {#if modalWork}<Modal close={() => runtime.closeModal()} label="Work detail" style="position:fixed;inset:0;z-index:60;background:rgba(5,9,8,.94);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:64px clamp(16px,3vw,40px) 76px;cursor:zoom-out;overscroll-behavior:contain;">
            <img src={modalWork.src} alt={modalWork.alt} style="display:block;width:100%;height:100%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 20px 40px rgba(0,0,0,.65));" />
            <div class="work-browser">
              <button type="button" aria-label="Previous artwork" onclick={() => turnPage(-1)}>←</button>
              <span class="work-caption" aria-live="polite" aria-atomic="true">
                <strong>{modalWork.label}</strong>
                <span>{(state.modalIndex ?? 0) + 1} / {ARTWORKS.length}</span>
              </span>
              <button type="button" aria-label="Next artwork" onclick={() => turnPage(1)}>→</button>
            </div>
            <button type="button" onclick={runtime.closeModal} aria-label="Close artwork" style="position:absolute;top:12px;right:16px;width:44px;height:44px;display:grid;place-items:center;border:1px solid #ffffff50;border-radius:50%;background:#0e1426;color:#fff;cursor:pointer;">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
          </Modal>{/if}

        {#if state.gearOpen}<Modal close={() => runtime.closeGear()} label="Gear and setup" style="position:fixed;inset:0;z-index:62;background:rgba(5,9,8,.86);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:24px;">
            <div class="glass-strong" style="width:100%;max-width:min(94vw,920px);max-height:90vh;border:1px solid var(--bd);border-radius:16px;box-shadow:0 30px 90px rgba(0,0,0,.65),0 0 60px var(--accent-soft,color-mix(in srgb,var(--accent) 30%,transparent));">
              <div class="glass-strong" style="position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;padding:15px 18px;border-bottom:1px solid var(--bd);z-index:1;">
                <div style="display:flex;align-items:center;gap:8px;"><span style="width:4px;height:14px;border-radius:2px;background:linear-gradient(var(--accent),var(--accent2));"></span><span style="font-family:'JetBrains Mono',monospace;font-size:0.75rem;letter-spacing:.14em;color:var(--t2);text-transform:uppercase;">gear & setup</span></div>
                <button type="button" {@attach (element) => { untrack(() => runtime.gearCloseRef(element)); }} onclick={runtime.closeGear} aria-label="Close" style="width:44px;height:44px;border-radius:10px;border:1px solid var(--bd);background:var(--glass-chip);color:var(--t2);cursor:pointer;font-size:0.9375rem;line-height:1;display:flex;align-items:center;justify-content:center;">✕</button>
              </div>
              <div class="gear-grid" style="display:grid;grid-auto-flow:column;grid-template-rows:repeat(3,1fr);grid-auto-columns:192px;gap:12px;overflow-x:auto;overflow-y:hidden;padding:16px 18px 20px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;">
                {#each GEAR as g, i}<div style="scroll-snap-align:start;display:flex;flex-direction:column;gap:8px;background:var(--glass-chip);border:1px solid var(--bd2);border-radius:12px;padding:13px 14px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                      <div style="flex:none;width:40px;height:40px;border-radius:10px;background:color-mix(in srgb,var(--accent) 12%,transparent);display:flex;align-items:center;justify-content:center;font-size:1.25rem;">{g.ic}</div>
                      {#if g.url}<a href={g.url} aria-label={`Visit ${g.name}`} target="_blank" rel="noopener" onclick={runtime.stop} style="color:var(--accent2);text-decoration:none;font-size:0.8125rem;">{@render outwardArrow()}</a>{/if}
                    </div>
                    <div style="min-width:0;">
                      <div style="font-size:0.8125rem;color:var(--t1);font-weight:600;line-height:1.3;">{g.name}</div>
                      <div style="font-size:0.6875rem;color:var(--t3);margin-top:3px;line-height:1.4;">{g.desc}</div>
                      {#if g.variation}<div style="font-family:'JetBrains Mono',monospace;font-size:0.6875rem;color:var(--t4);margin-top:5px;">{g.variation}</div>{/if}
                    </div>
                  </div>{/each}
              </div>
            </div>
          </Modal>{/if}

        {#if state.paletteOpen}<Modal close={() => runtime.closePalette()} label="Command palette" style="position:fixed;inset:0;z-index:80;background:rgba(5,9,8,.7);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:flex-start;justify-content:center;padding:14vh 20px 20px;">
            <div class="glass-strong" style="width:100%;max-width:560px;border:1px solid var(--bd);border-radius:16px;box-shadow:0 30px 90px rgba(0,0,0,.65),0 0 60px var(--accent-soft,color-mix(in srgb,var(--accent) 30%,transparent));overflow:hidden;">
              <div style="display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--bd);">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>
                <input {@attach (element) => { untrack(() => runtime.paletteInputRef(element)); }} oninput={runtime.onPaletteInput} type="text" placeholder="Type a command or jump to…" aria-label="Command palette search" autocomplete="off" spellcheck={false} style="flex:1;background:none;border:none;outline:none;color:var(--t1);font-family:'Hanken Grotesk',sans-serif;font-size:1rem;min-width:0;" />
                <span style="font-family:'JetBrains Mono',monospace;font-size:0.6875rem;color:var(--t4);border:1px solid var(--bd);border-radius:6px;padding:2px 6px;">esc</span>
              </div>
              <div style="max-height:46vh;overflow:auto;padding:8px;">
                {#each runtime._filtered() as cmd, i}<button type="button" class="cmd-row" onclick={(event) => { event.stopPropagation(); cmd.run(); }} style="display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:11px;cursor:pointer;border:1px solid {i === state.paletteIdx ? 'var(--accent)' : 'transparent'};width:100%;background:transparent;text-align:left;font:inherit;">
                    <span style="flex:none;width:26px;height:26px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:0.875rem;background:var(--accent-soft,color-mix(in srgb,var(--accent) 16%,transparent));color:var(--accent2);">{cmd.icon}</span>
                    <span style="flex:1;min-width:0;font-size:0.875rem;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">{cmd.label}</span>
                    <span style="flex:none;font-family:'JetBrains Mono',monospace;font-size:0.6875rem;color:var(--t4);">{cmd.hint}</span>
                  </button>{:else}
                <div style="padding:18px 12px;text-align:center;font-family:'JetBrains Mono',monospace;font-size:0.75rem;color:var(--t4);">no matches</div>{/each}
              </div>
              <div style="display:flex;align-items:center;gap:14px;padding:9px 14px;border-top:1px solid var(--bd);font-family:'JetBrains Mono',monospace;font-size:0.625rem;color:var(--t4);">
                <span>↑↓ navigate</span><span>↵ select</span><span>esc close</span>
              </div>
            </div>
          </Modal>{/if}
      </div>


<style>
  .studio-replay { flex: none; min-height: 44px; margin-block: -10px; border: none; background: none; padding: 0; cursor: pointer; color: var(--t2); font: 600 .8125rem 'Hanken Grotesk', sans-serif; }
  :global(.studio-tour:has([data-room-quality=still])) .studio-replay { display: none; }
  .studio-replay:hover { color: var(--accent); }
  @media (prefers-reduced-motion: reduce) { .studio-replay { display: none; } }
</style>
