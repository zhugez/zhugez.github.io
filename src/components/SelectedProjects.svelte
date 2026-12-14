<section id="sec-projects" class="projects" aria-labelledby="projects-title">
  <p class="after-kicker"><b>03</b> THE PROJECTS</p>
  <h2 id="projects-title">Selected projects<span aria-hidden="true">✦</span></h2>
  <div class="project-grid">
    <article class="project glass" aria-labelledby="studio-project">
      <header>
        <p class="project-type">01 / Interactive 3D</p>
        <h3 id="studio-project">Studio 808</h3>
        <svg viewBox="0 0 52 52" aria-hidden="true" class="project-mark" fill="none" stroke="currentColor">
          <circle cx="26" cy="26" r="24" />
          <circle cx="26" cy="26" r="11" />
          <circle cx="26" cy="26" r="2" fill="currentColor" />
          <path d="M26 8A18 18 0 0 0 8 26M26 44a18 18 0 0 0 18-18" />
        </svg>
      </header>
      <p>A music room on a floating island. A Three.js scene you can walk through, with a playable piano, a vinyl deck and a harbor view that changes from day to dusk.</p>
      <footer>
        <a href="#sec-music">Explore the 3D studio <span aria-hidden="true">↑</span></a>
        <p>Choose <strong>Walk around</strong> to explore at floor level.</p>
      </footer>
    </article>

    <article class="project glass" aria-labelledby="mainland-project">
      <header>
        <p class="project-type">02 / Browser game</p>
        <h3 id="mainland-project">Mainland RPG</h3>
        <svg viewBox="0 0 52 52" aria-hidden="true" class="project-mark" fill="none" stroke="currentColor" stroke-linejoin="round">
          <path d="M4 42 19 19l7 10 9-14 13 27ZM13 28l5 1 2-4m12-4 5 3 3-1M8 48h36M12 7v9M7.5 11.5h9" />
          <circle cx="40" cy="7" r="2" />
        </svg>
      </header>
      <p>A playable trail beyond the studio island. Practice a three-hit Pulse combo and timed dodges, then take on quests that unlock records for the studio.</p>
      <footer>
        <a href="#sec-music">Find the RPG entrance <span aria-hidden="true">↑</span></a>
        <p>Choose <strong>Play RPG</strong> in the studio preview.</p>
      </footer>
    </article>
  </div>
</section>

<style>
  .projects {
    border-top: 1px solid var(--bd);
    padding: clamp(32px, 5vw, 64px) 0 clamp(42px, 7vw, 80px);
    scroll-margin-top: 30px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 0 clamp(22px, 3vw, 32px);
    font-size: clamp(1.625rem, 3vw, 2.5rem);
    font-weight: 700;
    line-height: 1.1;
    letter-spacing: -.035em;
    color: var(--t1);
  }
  h2 span { font-size: .65em; color: var(--accent); }
  .project-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(12px, 2vw, 22px);
  }
  .project {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    padding: clamp(18px, 3.3vw, 34px);
    border: 1px solid var(--bd);
    border-radius: 18px;
    color: var(--t2);
  }
  header { position: relative; padding-inline-end: 52px; }
  .project-type {
    margin: 0 0 8px;
    font: 500 .6875rem/1.4 'JetBrains Mono', monospace;
    color: var(--t3);
    text-transform: uppercase;
    letter-spacing: .1em;
  }
  h3 {
    margin: 0;
    color: var(--t1);
    font: 900 clamp(1.75rem, 3.5vw, 2.75rem)/1.05 'Zen Kaku Gothic New', sans-serif;
  }
  .project-mark {
    position: absolute;
    width: clamp(36px, 4.5vw, 50px);
    height: auto;
    right: 0;
    top: 0;
    color: var(--accent);
    stroke-width: 1.5;
  }
  .project > p { margin: 0; max-width: 46ch; line-height: 1.55; text-wrap: pretty; }
  footer { margin-top: auto; padding-top: 2px; }
  footer a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    color: var(--t1);
    font-weight: 700;
    text-underline-offset: .3em;
  }
  footer a span { color: var(--accent); }
  footer a:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }
  footer p { margin: 0; color: var(--t3); font-size: .8125rem; line-height: 1.5; }
  @media (max-width: 640px) {
    .project-grid { grid-template-columns: 1fr; }
  }
</style>
