/** The fullscreen studio covers the profile; do not draw the profile behind it. */
export function backdropVisible() {
  return !document.hidden && !document.documentElement.classList.contains('room-locked');
}

export function watchBackdrop(change: (visible: boolean) => void) {
  let last: boolean | undefined;
  const sync = () => {
    const visible = backdropVisible();
    if (last === visible) return;
    last = visible;
    change(visible);
  };
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    observer.disconnect();
    document.removeEventListener('visibilitychange', sync);
  };
}

/** At most one queued frame. A callback that returns false sleeps until explicitly woken or the profile returns. */
export function backdropFrames(draw: (now: number) => boolean, resumed?: () => void) {
  let frame: number | null = null, visible = false, disposed = false;
  const cancel = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const wake = () => {
    if (!disposed && visible && backdropVisible() && frame === null) frame = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    frame = null;
    if (!disposed && visible && backdropVisible() && draw(now)) wake();
  };
  const unwatch = watchBackdrop((next) => {
    visible = next;
    if (!next) cancel();
    else { resumed?.(); wake(); }
  });
  return {
    wake,
    dispose() { disposed = true; cancel(); unwatch(); },
  };
}
