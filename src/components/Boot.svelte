<script lang="ts">
  import { onMount } from 'svelte';
  import type { ProfileState } from './profile-runtime';

  let { state: profile, skip }: { state: ProfileState; skip: () => void } = $props();
  let panel: HTMLDialogElement;
  let leaving = $state(false);

  // The early marker in app.html is deliberately short-lived. Never cover an
  // already usable SSR page when hydration arrives after its watchdog.
  onMount(() => {
    const root = document.documentElement;
    if (!root.classList.contains('studio-starting') || !panel.showModal) {
      skip();
      return;
    }
    panel.showModal();
    root.classList.replace('studio-starting', 'studio-preparing');
    return () => {
      root.classList.remove('studio-preparing');
      panel?.close();
    };
  });

  $effect(() => {
    if (profile.bootProgress !== 100 || !panel.open) return;
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { skip(); return; }
    // Fly the signature home from the actual layout, not guessed offsets.
    if (scrollY < 80) {
      for (const [from, to] of [['.boot-mark', '.hero-word'], ['.boot-encore', '.mascot']]) {
        const art = panel.querySelector<HTMLElement>(from), home = document.querySelector<HTMLElement>(to);
        if (!art || !home) continue;
        const box = art.getBoundingClientRect(), dest = home.getBoundingClientRect();
        if (!box.width || !dest.width || dest.top >= innerHeight) continue;
        art.animate([{ transform: 'none' }, {
          transform: `translate(${dest.x - box.x}px,${dest.y - box.y}px) scale(${dest.width / box.width})`
        }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
      }
    }
    leaving = true;
    const finish = setTimeout(skip, 520);
    return () => clearTimeout(finish);
  });
</script>

<dialog bind:this={panel} class="boot" class:out={leaving} aria-label="Preparing Studio 808" oncancel={skip}>
  <div class="boot-ui">
    <div class="boot-encore" aria-hidden="true">
      <img src="media/mascot-3d.webp" alt="" width="138" height="138" />
      <span>konichiwa~ ✦</span>
    </div>
    <div class="boot-mark" aria-hidden="true">Zhuge<span class="word-z">Z</span></div>
    <progress max="100" value={profile.bootProgress} aria-label="Preparing the portfolio and studio"></progress>
    <div class="boot-bar" style:--p={profile.bootProgress / 100} aria-hidden="true">
      <span class="boot-fill"></span><span class="boot-tip"><span class="wob">✦</span></span>
    </div>
    <p class="boot-row">
      <span class="boot-step" role="status">{profile.bootStep}</span>
      <span class="boot-pct" aria-hidden="true">{profile.bootProgress}%</span>
    </p>
    <button type="button" class="boot-enter" onclick={skip}>Enter now · keep loading in the background</button>
  </div>
</dialog>

<style>
  :global(html:is(.studio-starting, .studio-preparing)) { overflow: hidden; }
  .boot {
    display: none;
    position: fixed;
    inset: 0;
    z-index: 125;
    margin: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    border: 0;
    padding: 16px;
    color: var(--t1);
    background: radial-gradient(ellipse 60% 48% at 50% 44%, var(--accent-soft), transparent 75%), var(--bg);
    place-items: center;
    transition: opacity .5s ease;
  }
  :global(html.studio-starting) .boot, .boot[open] { display: grid; }
  .boot::backdrop { background: transparent; }
  .boot.out { opacity: 0; }
  .boot-ui { width: min(306px, 100%); margin: auto; }
  .boot-encore, .boot-mark { transform-origin: top left; margin-inline: auto; }
  .boot-encore { position: relative; width: clamp(72px, 19svh, 138px); }
  .boot-encore img { display: block; width: 100%; height: auto; animation: pf-bob 4s ease-in-out infinite; }
  .boot-encore span { position: absolute; left: 64%; top: 1%; padding: 6px 11px; white-space: nowrap; border-radius: 12px 12px 12px 2px; background: var(--card); border: 1px solid var(--bd); font: 600 .813rem 'Hanken Grotesk', sans-serif; }
  .boot-mark { width: max-content; margin-block: 12px clamp(24px, 5svh, 40px); font: 900 clamp(2.25rem, 13vw, 3.875rem)/.92 'Zen Kaku Gothic New', sans-serif; letter-spacing: -.04em; }
  progress { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  .boot-bar { position: relative; height: 2px; background: color-mix(in srgb, var(--t1) 16%, transparent); }
  .boot-fill, .boot-tip { position: absolute; inset: 0; transition: transform .35s cubic-bezier(.16,1,.3,1); }
  .boot-fill { transform-origin: left; background: var(--accent); transform: scaleX(var(--p)); }
  .boot-tip { transform: translateX(calc(var(--p)*100%)); }
  .boot-tip .wob { position: absolute; left: -.5em; top: calc(1px - .5em); width: 1em; text-align: center; font: 1.25rem/1 'Hanken Grotesk', sans-serif; color: var(--accent); }
  .boot-row { display: flex; justify-content: space-between; gap: 10px; color: var(--t2); margin: 14px 0 0; text-transform: uppercase; font: 500 .75rem/1.4 'JetBrains Mono', monospace; letter-spacing: .04em; }
  .boot-pct { color: var(--t1); font-variant-numeric: tabular-nums; }
  .boot-enter { width: 100%; min-height: 44px; margin-top: 24px; padding: 4px 12px; border: 1px solid var(--bd); border-radius: 10px; color: var(--t2); background: none; cursor: pointer; font: 600 .8125rem 'Hanken Grotesk', sans-serif; }
  .boot-enter:hover { background: var(--accent-soft); color: var(--t1); }
  @media (prefers-reduced-motion: reduce) {
    .boot, .boot-fill, .boot-tip { transition: none; }
    .boot-encore img { animation: none; }
  }
  @media (max-height: 380px) { .boot-encore { width: 64px; } .boot-mark { font-size: 2rem; } .boot-enter { margin-top: 10px; } }
</style>
