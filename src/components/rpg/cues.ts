const clips = ['strike', 'burst', 'sweep', 'charge', 'step', 'grass', 'guard', 'bloom'] as const;
type Cue = typeof clips[number];

export function createCues(base: URL) {
  let audio: AudioContext | undefined, active = true;
  let mix: DynamicsCompressorNode, echo: DelayNode;
  const sounds = new Map<Cue, AudioBuffer>();
  const playing = new Set<AudioBufferSourceNode>();
  function prepare() {
    if (typeof AudioContext === 'undefined' || !active) return;
    if (!audio) {
      const ctx = audio = new AudioContext();
      mix = ctx.createDynamicsCompressor();
      mix.threshold.value = -12;
      mix.ratio.value = 5;
      mix.attack.value = .003;
      mix.release.value = .18;
      mix.connect(ctx.destination);
      echo = ctx.createDelay(.2);
      echo.delayTime.value = .093;
      const wall = ctx.createBiquadFilter(), tail = ctx.createGain();
      wall.frequency.value = 2300;
      tail.gain.value = .17;
      echo.connect(wall).connect(tail).connect(mix);
      for (const name of clips) {
        fetch(new URL('media/rpg/' + name + '.mp3', base))
          .then((response) => response.arrayBuffer())
          .then((bytes) => ctx.decodeAudioData(bytes))
          .then((buffer) => { if (ctx === audio) sounds.set(name, buffer); })
          .catch((error) => console.warn('Combat audio:', name, error));
      }
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }
  function stop() {
    for (const voice of playing) voice.stop();
    playing.clear();
  }
  return {
    prepare, stop,
    play(name: Cue, rate = 1, level = .65, pan = 0) {
      const buffer = sounds.get(name);
      if (!audio || !buffer || !active || audio.state !== 'running') return;
      const voice = audio.createBufferSource(), gain = audio.createGain();
      voice.buffer = buffer;
      voice.playbackRate.value = rate;
      gain.gain.value = level;
      const stereo = audio.createStereoPanner();
      stereo.pan.value = Math.max(-.84, Math.min(.84, pan));
      voice.connect(gain).connect(stereo).connect(mix);
      if (name !== 'grass' && name !== 'step') stereo.connect(echo);
      voice.onended = () => playing.delete(voice);
      playing.add(voice);
      voice.start();
    },
    enable(on: boolean) {
      active = on;
      if (active) prepare();
      else stop();
    },
    dispose() {
      stop();
      audio?.close();
      audio = undefined;
      sounds.clear();
    },
  };
}
