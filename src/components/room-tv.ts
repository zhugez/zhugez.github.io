import type { TvVideo } from '../tv-youtube';

export const TV_DEFAULT: TvVideo = { id: 'eCkMQraVsUA', title: 'mumei - TKN / Nanashi Mumei (Piano Solo Arr. Harlos)', channel: 'Harlos Music | 哈洛斯音樂' };

const el = <K extends keyof HTMLElementTagNameMap>(name: K, className = '', text = '') => {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

/** A YouTube-style app on the studio TV: watch page, home feed and search. Titles from YouTube only ever reach textContent. */
export function createTvApp(root: HTMLElement, base: URL, onPlay: () => void) {
  const abort = new AbortController();
  root.innerHTML = `
    <header class="tv-bar">
      <button type="button" class="tv-logo" data-home><span aria-hidden="true"></span>YouTube</button>
      <form class="tv-search" role="search">
        <input type="search" name="q" placeholder="Search" aria-label="Search YouTube" autocomplete="off" maxlength="120" enterkeyhint="search">
        <button type="submit" aria-label="Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></button>
      </form>
    </header>
    <main class="tv-main" aria-live="polite"></main>`;
  const main = root.querySelector<HTMLElement>('.tv-main')!;
  const form = root.querySelector<HTMLFormElement>('.tv-search')!;
  const input = form.querySelector('input')!;
  let feed: TvVideo[] = [], results: TvVideo[] | null = null, current: TvVideo | null = TV_DEFAULT, note = '';

  const card = (video: TvVideo, compact: boolean) => {
    const button = el('button', compact ? 'tv-card tv-card-row' : 'tv-card');
    button.type = 'button';
    const image = el('img');
    image.src = `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`;
    image.alt = '';
    image.loading = 'lazy';
    const text = el('span', 'tv-card-text');
    text.append(el('strong', '', video.title), el('small', '', video.channel), ...(video.meta ? [el('small', '', video.meta)] : []));
    button.append(image, text);
    button.addEventListener('click', () => play(video));
    return button;
  };

  function render() {
    const list = (results ?? feed).filter((video) => video.id !== current?.id);
    if (current) {
      const next = el('aside', 'tv-next');
      next.setAttribute('aria-label', results ? 'Search results' : 'Up next');
      next.append(el('h3', '', results ? 'Search results' : 'Up next'), ...list.map((video) => card(video, true)));
      // Keep a playing video playing when only the list beside it changes.
      const shown = main.querySelector<HTMLElement>('.tv-watch');
      if (shown?.dataset.id === current.id) { shown.querySelector('.tv-next')!.replaceWith(next); return; }
      const watch = el('div', 'tv-watch');
      watch.dataset.id = current.id;
      const player = el('div', 'tv-player');
      const frame = el('iframe');
      frame.title = current.title;
      frame.src = `https://www.youtube-nocookie.com/embed/${current.id}?autoplay=1&playsinline=1&rel=0`;
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      player.append(frame, el('h2', '', current.title), el('p', '', current.channel));
      watch.append(player, next);
      main.replaceChildren(watch);
      return;
    }
    const grid = el('div', 'tv-grid');
    grid.append(...list.map((video) => card(video, false)));
    main.replaceChildren(...(note ? [el('p', 'tv-note', note)] : []), grid);
  }

  function play(video: TvVideo) {
    current = video;
    onPlay();
    render();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    current = null;
    results = [];
    note = `Searching for “${query}”…`;
    render();
    try {
      const response = await fetch(new URL(`api/tv/search?q=${encodeURIComponent(query)}`, base), { signal: abort.signal });
      if (!response.ok) throw new Error(String(response.status));
      results = await response.json() as TvVideo[];
      note = results.length ? `Results for “${query}”` : `No videos found for “${query}”. Try other words.`;
    } catch {
      if (abort.signal.aborted) return;
      results = null;
      note = 'Search is unavailable right now. Try again, or pick a video below.';
    }
    render();
  });
  root.querySelector('[data-home]')!.addEventListener('click', () => {
    current = null;
    results = null;
    note = feed.length ? '' : 'Loading videos…';
    render();
  });

  fetch(new URL('api/tv/feed', base), { signal: abort.signal })
    .then((response) => response.ok ? response.json() as Promise<TvVideo[]> : [])
    .then((videos) => {
      feed = videos;
      if (note === 'Loading videos…') note = '';
      if (!results) render();
    })
    .catch(() => {
      if (note !== 'Loading videos…') return;
      note = 'The video list did not load. Search still works.';
      render();
    });
  onPlay();
  render();

  return {
    dispose() {
      abort.abort();
      root.replaceChildren();
    },
  };
}
