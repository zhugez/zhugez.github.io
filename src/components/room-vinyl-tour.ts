/** Opt-in explorer guide. Navigation and record changes belong to the actual room. */
export type TourDeckState = 'empty' | 'occupied' | 'moving' | 'cued' | 'starting' | 'playing' | 'blocked' | 'error';
type Step = 'intro' | 'shelf' | 'deck' | 'listen' | 'done';
type Stop = 'shelf' | 'deck';
type View = { heading: string; note: string; action: string; progress: string; waiting?: boolean };
type Room = {
  walk(stop: Stop, arrive: () => void, cancel: () => void): boolean;
  stop(): void;
  deck(): TourDeckState;
  cue(): boolean;
  play(): boolean;
  mainland(): boolean;
};

export function vinylTour(room: Room) {
  let step: Step | null = null, walking: Stop | null = null, missed = false, attempt = 0;
  const close = () => {
    attempt++;
    step = walking = null;
    missed = false;
    room.stop();
  };
  function view(): View | null {
    if (!step) return null;
    const deck = step === 'shelf' || step === 'deck' || step === 'listen' ? room.deck() : 'empty';
    if (step === 'listen' && deck === 'playing') step = 'done';
    if (step === 'intro') return { progress: 'Encore · Studio 808', heading: 'Vinyl tour', note: 'Hi, I’m Encore. Let’s find an Adele LP and cue it up. The music waits until you press Play.', action: 'Go to the record shelf' };
    if (step === 'shelf') return {
      progress: 'Encore · 1 of 3', heading: 'Find the record shelf',
      note: walking ? 'Follow the walk to Adele’s 30 on the ledge.' : missed ? 'The walk stopped. Try the shelf again when you’re ready.' : 'Adele’s 30 is on the ledge.',
      action: walking ? 'Walking to the shelf…' : 'Go to the record shelf', waiting: !!walking,
    };
    if (step === 'deck') return {
      progress: 'Encore · 2 of 3', heading: 'Cue the record',
      note: deck === 'occupied' ? 'Another record is in use. Leave it as it is, or return it before continuing.'
        : walking ? 'We’re heading to the turntable to set LP 1 on the platter.'
        : missed ? 'The walk stopped. Try the turntable again when you’re ready.' : 'Here’s 30. Let’s put LP 1 on the turntable without starting it.',
      action: walking ? 'Walking to the turntable…' : 'Place LP 1 on the platter', waiting: !!walking || deck === 'occupied',
    };
    if (step === 'listen') {
      if (deck === 'empty' || deck === 'occupied') { step = 'deck'; return view(); }
      return {
        progress: 'Encore · 3 of 3', heading: 'Drop the needle',
        note: deck === 'moving' ? 'The record is settling on the platter.'
          : deck === 'starting' ? 'The turntable is starting.'
          : deck === 'blocked' ? 'Your browser paused the audio. Press Play again to allow it.'
          : deck === 'error' ? 'The audio didn’t load. Press Play to try again.'
          : 'LP 1 is ready. Press Play when you want to hear it.',
        action: deck === 'moving' ? 'Placing LP 1…' : deck === 'starting' ? 'Starting…' : 'Play LP 1',
        waiting: deck === 'moving' || deck === 'starting',
      };
    }
    return {
      progress: 'Encore · Tour complete', heading: 'The record is spinning',
      note: room.mainland() ? 'Keep listening, or choose Signpost · Mainland in Go to… to leave the island from the garden.' : 'Keep listening, or explore the rest of Studio 808.',
      action: 'Done',
    };
  }
  const walk = (stop: Stop) => {
    const id = ++attempt;
    walking = stop;
    missed = false;
    function cancel() { if (attempt === id && walking === stop) { walking = null; missed = true; } }
    if (!room.walk(stop, () => {
      if (attempt !== id || walking !== stop) return;
      walking = null;
      if (stop === 'shelf') step = 'deck';
      else if (room.cue()) step = 'listen';
      else missed = true;
    }, cancel)) cancel();
  };
  return {
    open() { step = 'intro'; },
    close,
    view,
    advance() {
      if (view()?.waiting) return;
      if (step === 'intro' || step === 'shelf') { step = 'shelf'; walk('shelf'); }
      else if (step === 'deck') walk('deck');
      else if (step === 'listen' && !room.play()) step = 'deck';
      else if (step === 'done') close();
    },
  };
}

export function createVinylTour(stage: HTMLElement, room: Room, onOpen: () => void) {
  const tour = vinylTour(room);
  const root = stage.ownerDocument.createElement('div');
  root.className = 'room-vinyl-tour';
  root.hidden = true;
  root.innerHTML = `
    <button type="button" data-vinyl-guide aria-expanded="false" aria-controls="vinyl-tour-panel">Vinyl tour</button>
    <section id="vinyl-tour-panel" aria-labelledby="vinyl-tour-heading" hidden>
      <header role="status" aria-atomic="true">
        <small></small>
        <h2 id="vinyl-tour-heading"></h2>
        <p id="vinyl-tour-note"></p>
      </header>
      <div>
        <button type="button" data-vinyl-next aria-describedby="vinyl-tour-note"></button>
        <button type="button" data-vinyl-dismiss>Close tour</button>
      </div>
    </section>`;
  stage.append(root);
  const toggle = root.querySelector<HTMLButtonElement>('[data-vinyl-guide]')!;
  const panel = root.querySelector('section')!;
  const title = panel.querySelector('h2')!;
  const note = panel.querySelector('p')!;
  const progress = panel.querySelector('small')!;
  const next = root.querySelector<HTMLButtonElement>('[data-vinyl-next]')!;
  const dismiss = root.querySelector<HTMLButtonElement>('[data-vinyl-dismiss]')!;
  const say = (el: HTMLElement, value: string) => { if (el.textContent !== value) el.textContent = value; };
  let isOpen = false, seen = false;
  function update(visible = !root.hidden) {
    if (root.hidden === visible) {
      const restoreFocus = !visible && root.contains(stage.ownerDocument.activeElement);
      root.hidden = !visible;
      if (restoreFocus) stage.focus({ preventScroll: true });
    }
    const view = visible && isOpen ? tour.view() : null;
    if (panel.hidden === !!view) {
      panel.hidden = !view;
      toggle.hidden = !!view;
      toggle.setAttribute('aria-expanded', String(!!view));
    }
    say(toggle, seen ? 'Replay vinyl tour' : 'Vinyl tour');
    if (!view) return;
    say(progress, view.progress);
    say(title, view.heading);
    say(note, view.note);
    say(next, view.action);
    const disabled = String(!!view.waiting);
    if (next.getAttribute('aria-disabled') !== disabled) next.setAttribute('aria-disabled', disabled);
  }
  function close(focus = true) {
    if (!isOpen) return false;
    isOpen = false;
    tour.close();
    update();
    if (focus && !root.hidden) toggle.focus({ preventScroll: true });
    return true;
  }
  toggle.addEventListener('click', () => {
    onOpen();
    tour.open();
    isOpen = seen = true;
    update();
    next.focus({ preventScroll: true });
  });
  next.addEventListener('click', () => {
    if (tour.view()?.action === 'Done') close();
    else if (isOpen) { tour.advance(); update(); }
  });
  dismiss.addEventListener('click', () => close());
  return { update, close, back: () => !root.hidden && close() };
}
