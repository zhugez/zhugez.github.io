<script lang="ts">
  let { launch }: { launch: (event: MouseEvent) => void } = $props();
</script>
<section id="sec-projects" class="projects revue-projects" aria-labelledby="projects-title">
  <div class="revue-section-head">
    <div>
      <p class="after-kicker revue-chapter"><b>03</b> IN THE WORKSHOP</p>
      <h2 id="projects-title">Things I’ve <em>built.</em></h2>
    </div>
    <p class="works-hint">From a room with a turntable to a playable world beyond its garden.</p>
  </div>
  <div class="revue-workbench">
    <article class="project revue-project-world" aria-labelledby="world-project">
      <div class="revue-project-visual" aria-hidden="true">
        <img src="media/game-valley-menu-640.webp" class="revue-world-still" alt="" width="640" height="414" loading="lazy" decoding="async" />
        <span>FIELD NOTE / LANTERN QUARTER</span>
      </div>
      <div class="revue-project-copy">
        <p class="revue-marginalia">01 / BROWSER GAME</p>
        <h3 id="world-project">Zhuge World</h3>
        <p>Leave the Studio garden for the Lantern Quarter. Follow errands to unlock records, or try a branching Taekwondo combo at the training guardian.</p>
        <a class="revue-inline" href="#sec-music" aria-haspopup="dialog" onclick={launch}>Open the game menu <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 13 13 3M5 3h8v8" /></svg></a>
      </div>
    </article>
    <article class="project revue-project-studio" aria-labelledby="studio-project">
      <div class="revue-project-visual" aria-hidden="true">
        <img src="media/after-hours-room-560.webp" alt="" width="560" height="294" loading="lazy" decoding="async" />
        <span>STUDIO INDEX / ROOM 808</span>
      </div>
      <div class="revue-project-copy">
        <p class="revue-marginalia">02 / INTERACTIVE 3D</p>
        <h3 id="studio-project">Studio 808</h3>
        <p>A room on a floating island with a playable piano, a vinyl deck and a harbor window that changes from day to dusk.</p>
        <a class="revue-inline" href="#sec-music">Explore the studio <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 13 13 3M5 3h8v8" /></svg></a>
      </div>
    </article>
    <a class="revue-project-link" href="https://shadowforge.vercel.app" target="_blank" rel="noopener">
      <span>03 / INDEPENDENT PROJECT</span><strong>ShadowForge</strong><span>Visit the project <svg aria-hidden="true" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 13 13 3M5 3h8v8" /></svg></span>
    </a>
  </div>
</section>
