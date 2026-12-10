import type { TvVideo } from '../tv-youtube';

export const TV_DEFAULT: TvVideo = { id: 'eCkMQraVsUA', title: 'mumei - TKN / Nanashi Mumei (Piano Solo Arr. Harlos)', channel: 'Harlos Music | 哈洛斯音樂' };

type View = 'watch' | 'home' | 'search';
const KEYS = [...'abcdefghijklmnopqrstuvwxyz1234567890'];
const DIRECTIONS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const ICONS = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/></svg>',
};

const el = <K extends keyof HTMLElementTagNameMap>(name: K, className = '', text = '') => {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const thumb = (id: string, size = 'mqdefault') => `https://i.ytimg.com/vi/${id}/${size}.jpg`;

/**
 * The YouTube app as it looks on a smart TV: a side rail, a hero for the focused video, rows of thumbnails,
 * an on-screen keyboard and a full-screen player. Arrow keys move the focus like a remote.
 * Titles from YouTube only ever reach textContent.
 */
export function createTvApp(root: HTMLElement, base: URL, onPlay: () => void) {
  const abort = new AbortController();
  root.innerHTML = `
    <nav class="tv-rail" aria-label="TV menu">
      <button type="button" data-view="search" aria-label="Search">${ICONS.search}</button>
      <button type="button" data-view="home" aria-label="Home">${ICONS.home}</button>
    </nav>
    <section class="tv-view" aria-live="polite"></section>`;
  const view = root.querySelector<HTMLElement>('.tv-view')!;
  let mode: View = 'watch', current: TvVideo = TV_DEFAULT, feed: TvVideo[] = [], results: TvVideo[] | null = null;
  let query = '', note = '', history: TvVideo[] = [], lastCard = '';

  const card = (video: TvVideo, row: string) => {
    const button = el('button', 'tv-card');
    button.type = 'button';
    button.dataset.id = `${row}:${video.id}`;
    const image = el('img');
    image.src = thumb(video.id);
    image.alt = '';
    image.loading = 'lazy';
    button.append(image, el('span', '', video.title));
    button.addEventListener('click', () => play(video));
    button.addEventListener('focus', () => { lastCard = button.dataset.id!; hero(video); });
    button.addEventListener('pointerenter', () => button.focus({ preventScroll: true }));
    return button;
  };

  const row = (title: string, videos: TvVideo[], key: string) => {
    const section = el('section', 'tv-row');
    const strip = el('div', 'tv-strip');
    strip.append(...videos.map((video) => card(video, key)));
    section.append(el('h3', '', title), strip);
    return section;
  };

  function hero(video: TvVideo) {
    const box = view.querySelector<HTMLElement>('.tv-hero');
    if (!box) return;
    box.style.setProperty('--art', `url("${thumb(video.id, 'hqdefault')}")`);
    box.replaceChildren(el('h2', '', video.title), el('p', '', video.channel), ...(video.meta ? [el('p', 'tv-meta', video.meta)] : []));
  }

  function render(focus = false) {
    root.dataset.view = mode;
    root.querySelectorAll<HTMLElement>('.tv-rail button').forEach((button) => button.toggleAttribute('aria-current', button.dataset.view === mode));
    if (mode === 'watch') {
      if (view.querySelector<HTMLElement>('.tv-watch')?.dataset.id === current.id) return;
      const watch = el('div', 'tv-watch');
      watch.dataset.id = current.id;
      const frame = el('iframe');
      frame.title = current.title;
      frame.src = `https://www.youtube-nocookie.com/embed/${current.id}?autoplay=1&playsinline=1&rel=0`;
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      const back = el('button', 'tv-back', 'Back');
      back.type = 'button';
      back.addEventListener('click', () => { goBack(); });
      watch.append(frame, back);
      view.replaceChildren(watch);
      if (focus) back.focus({ preventScroll: true });
      return;
    }
    if (mode === 'home') {
      const rows = [
        ...(results?.length ? [row(`Results for “${query}”`, results, 'results')] : []),
        row(history.length ? 'Continue watching' : 'Featured', history.length ? history : [TV_DEFAULT], 'history'),
        feed.length ? row(feed[0].channel || 'From the channel', feed, 'feed') : el('p', 'tv-note', note || 'Loading videos…'),
      ];
      const shelves = el('div', 'tv-shelves');
      shelves.append(...rows);
      view.replaceChildren(el('div', 'tv-hero'), shelves);
      const first = view.querySelector<HTMLElement>(`[data-id="${CSS.escape(lastCard)}"]`) ?? view.querySelector<HTMLElement>('.tv-card');
      hero(results?.[0] ?? history[0] ?? TV_DEFAULT);
      if (focus) first?.focus({ preventScroll: true });
      return;
    }
    const panel = el('div', 'tv-search');
    const form = el('form', 'tv-keys');
    form.setAttribute('role', 'search');
    const input = el('input');
    input.type = 'search';
    input.value = query;
    input.placeholder = 'Search YouTube';
    input.setAttribute('aria-label', 'Search YouTube');
    input.autocomplete = 'off';
    input.maxLength = 120;
    input.enterKeyHint = 'search';
    input.addEventListener('input', () => { query = input.value; });
    const pad = el('div', 'tv-pad');
    const key = (label: string, action: () => void, className = '') => {
      const button = el('button', className, label);
      button.type = 'button';
      button.addEventListener('click', () => { action(); input.value = query; });
      pad.append(button);
    };
    for (const letter of KEYS) key(letter, () => { query = (query + letter).slice(0, 120); });
    key('Space', () => { query += ' '; }, 'tv-wide');
    key('⌫', () => { query = query.slice(0, -1); });
    key('Clear', () => { query = ''; });
    const submit = el('button', 'tv-go', 'Search');
    submit.type = 'submit';
    form.append(input, pad, submit);
    form.addEventListener('submit', (event) => { event.preventDefault(); search(); });
    const found = el('div', 'tv-results');
    if (note) found.append(el('p', 'tv-note', note));
    const grid = el('div', 'tv-grid');
    grid.append(...(results ?? []).map((video) => card(video, 'results')));
    found.append(grid);
    panel.append(form, found);
    view.replaceChildren(panel);
    if (focus) input.focus({ preventScroll: true });
  }

  function play(video: TvVideo) {
    current = video;
    history = [video, ...history.filter((seen) => seen.id !== video.id)].slice(0, 12);
    mode = 'watch';
    onPlay();
    render(true);
  }

  async function search() {
    const words = query.trim();
    if (!words) return;
    results = [];
    note = `Searching for “${words}”…`;
    render();
    try {
      const response = await fetch(new URL(`api/tv/search?q=${encodeURIComponent(words)}`, base), { signal: abort.signal });
      if (!response.ok) throw new Error(String(response.status));
      results = await response.json() as TvVideo[];
      note = results.length ? `Results for “${words}”` : `No videos found for “${words}”. Try other words.`;
    } catch {
      if (abort.signal.aborted) return;
      results = null;
      note = 'Search is unavailable right now. Try again, or go Home for videos.';
    }
    if (mode !== 'search') return;
    render();
    view.querySelector<HTMLElement>('.tv-grid .tv-card')?.focus({ preventScroll: true });
  }

  function open(next: View) {
    if (next === 'home' && note.startsWith('Search')) note = '';
    mode = next;
    render(true);
  }

  /** Steps back like a remote's Back button. Returns false once the TV is on its home screen. */
  function goBack() {
    if (mode === 'home') return false;
    open('home');
    return true;
  }

  // A remote's D-pad: the arrow keys move the focus to the nearest control in that direction.
  root.addEventListener('keydown', (event) => {
    const direction = DIRECTIONS[event.key];
    const from = event.target as HTMLElement;
    if (!direction || (from instanceof HTMLInputElement && direction[0] && from.value)) return;
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null, score = Infinity;
    for (const target of root.querySelectorAll<HTMLElement>('button, input')) {
      if (target === from || !target.offsetParent) continue;
      const b = target.getBoundingClientRect();
      const dx = b.x + b.width / 2 - (a.x + a.width / 2), dy = b.y + b.height / 2 - (a.y + a.height / 2);
      const along = dx * direction[0] + dy * direction[1];
      if (along <= 1) continue;
      const value = along + 2 * Math.abs(dx * direction[1] - dy * direction[0]);
      if (value < score) { score = value; best = target; }
    }
    if (!best) return;
    event.preventDefault();
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  root.querySelectorAll<HTMLElement>('.tv-rail button').forEach((button) => button.addEventListener('click', () => open(button.dataset.view as View)));

  fetch(new URL('api/tv/feed', base), { signal: abort.signal })
    .then((response) => response.ok ? response.json() as Promise<TvVideo[]> : [])
    .then((videos) => { feed = videos; note = videos.length ? '' : 'No channel videos right now. Search still works.'; refresh(); })
    .catch(() => { if (abort.signal.aborted) return; note = 'The video list did not load. Search still works.'; refresh(); });
  const refresh = () => { if (mode === 'home') render(root.contains(document.activeElement)); };
  history = [TV_DEFAULT];
  onPlay();
  render();

  return {
    back: goBack,
    dispose() {
      abort.abort();
      root.replaceChildren();
      delete root.dataset.view;
    },
  };
}
