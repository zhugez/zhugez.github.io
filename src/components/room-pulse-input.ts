/** Kit identity shared between the studio rig and the lazy RPG module. */
export type Weapon = 'unarmed' | 'staff' | 'nunchaku';

/** A keyboard and a captured pointer can hold Pulse independently. */
export type PulseInput = { chaining?: boolean; pulseKey?: boolean; pulsePointer?: number };

function sync(input: PulseInput) {
  input.chaining = input.pulseKey === true || input.pulsePointer !== undefined;
}

export function setPulseKey(input: PulseInput, held: boolean) {
  input.pulseKey = held;
  sync(input);
}

export function pressPulsePointer(input: PulseInput, id: number) {
  if (input.pulsePointer !== undefined) return false;
  input.pulsePointer = id;
  sync(input);
  return true;
}

export function releasePulsePointer(input: PulseInput, id: number) {
  if (input.pulsePointer !== id) return;
  input.pulsePointer = undefined;
  sync(input);
}

export function clearPulse(input: PulseInput) {
  input.pulseKey = false;
  input.pulsePointer = undefined;
  sync(input);
}
