const DURATION = 0.9;

export function createEntrance() {
  let time = 0;
  let remaining = 1;
  return {
    get yaw() { return -0.17 * remaining; },
    get zoom() { return 1 - 0.13 * remaining; },
    get light() { return 1 - 0.08 * remaining; },
    update(dt: number) {
      time = Math.min(DURATION, time + dt);
      remaining = (1 - time / DURATION) ** 3;
      return time < DURATION;
    },
  };
}
