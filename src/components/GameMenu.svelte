<script lang="ts">
  import { tick } from 'svelte';
  import type { GameCheckpoint, GameEntry, GameMenuData, GamePreferences } from './game-entry';
  let { launch, ready }: { launch: (entry: GameEntry) => void; ready: boolean } = $props();
  let panel: HTMLDialogElement;
  let visible = $state(false), settings = $state(false);
  let checkpoint = $state<GameCheckpoint>({ title: 'Enter world', note: 'Begin at the Lantern Gate', action: 'start' });
  let preferences = $state<GamePreferences>({ graphics: 'auto', sound: true });
  let menuReady = $state(false), preferencesReady = $state(false);
  let storageModule: Promise<GameMenuData> | undefined;
  let storageApi: GameMenuData | undefined;
  let opening = 0;
  export function open() {
    if (!panel || panel.open) return;
    const visit = ++opening;
    settings = false;
    menuReady = false;
    visible = true;
    panel.showModal();
    storageModule ??= import('./rpg/entry-menu');
    void storageModule.then((module) => {
      if (visit !== opening || !panel.open) return;
      storageApi = module;
      checkpoint = module.gameCheckpoint(() => localStorage);
      preferences = module.loadPlayPreferences(() => localStorage);
      preferencesReady = true;
    }).catch(() => {
      if (visit !== opening || !panel.open) return;
      storageModule = undefined;
      preferencesReady = false;
      checkpoint = { title: 'Enter world', note: 'Open saved progress if available', action: 'continue' };
    }).finally(() => {
      if (visit !== opening || !panel.open) return;
      menuReady = true;
      void tick().then(() => {
        // Avoid taking focus away from a person who already picked a secondary destination.
        if (panel.open && (document.activeElement === panel || document.activeElement === panel.querySelector('.world-close'))) panel.querySelector<HTMLButtonElement>('.world-primary')?.focus();
      });
    });
  }
  function close() { if (panel.open) panel.close(); }
  function choose(entry: GameEntry) { close(); launch(entry); }
  function update(change: Partial<GamePreferences>) {
    preferences = { ...preferences, ...change };
    storageApi?.savePlayPreferences(() => localStorage, preferences);
  }
</script>

<dialog class="world-console" aria-labelledby="world-console-title" bind:this={panel} onclose={() => { visible = false; settings = false; }}>
  {#if visible}
    <div class="world-console-photo" aria-hidden="true">
      <picture>
        <source srcset="/media/game-valley-menu-640.webp" media="(max-width: 640px)" />
        <img src="/media/game-valley-menu.webp" alt="" width="1200" height="775" decoding="async" />
      </picture>
      <div class="world-caption"><span>✦</span> QUARTIER DES LANTERNES <i></i> 808 / 01</div>
    </div>
    <div class="world-console-body">
      <p class="world-eyebrow"><span aria-hidden="true">◈</span> STUDIO 808 PRESENTS</p>
      <h2 id="world-console-title">Zhuge <em>World</em></h2>
      <p class="world-line">One world, from the record room to the lantern quarter.</p>
      <button type="button" class="world-close" aria-label="Close game menu" onclick={close}>×</button>
      <div class="world-destinations" aria-label="Game destinations">
        <button type="button" class="world-entry world-primary" disabled={!menuReady} onclick={() => choose(checkpoint.action)}>
          <span class="world-num">01</span><span><b>{checkpoint.title}</b><small>{menuReady ? checkpoint.note : 'Checking local progress…'}</small></span><span aria-hidden="true">↗</span>
        </button>
        <button type="button" class="world-entry" onclick={() => choose('studio')}>
          <span class="world-num">02</span><span><b>Studio 808</b><small>Music room &amp; garden</small></span><span aria-hidden="true">↗</span>
        </button>
        <button type="button" class="world-entry" onclick={() => choose('training')}>
          <span class="world-num">03</span><span><b>Training yard</b><small>Practice with the guardian</small></span><span aria-hidden="true">↗</span>
        </button>
      </div>
      <details class="world-settings" bind:open={settings}>
        <summary>Game settings <span aria-hidden="true">+</span></summary>
        <div class="world-settings-inner">
          <label>Graphics
            <select aria-label="Game graphics" disabled={!preferencesReady} value={preferences.graphics} onchange={(e) => update({ graphics: e.currentTarget.value as GamePreferences['graphics'] })}>
              <option value="auto">Auto</option><option value="eco">Eco</option><option value="detail">Detail</option>
            </select>
          </label>
          <label>Combat sound <input type="checkbox" aria-label="Combat sound" disabled={!preferencesReady} checked={preferences.sound} onchange={(e) => update({ sound: e.currentTarget.checked })} /></label>
        </div>
      </details>
      <p class="world-footer"><span aria-hidden="true">✦</span> {ready ? 'Play in your browser · Progress saved on this device' : 'The room will finish loading before you enter'}</p>
    </div>
  {/if}
</dialog>
