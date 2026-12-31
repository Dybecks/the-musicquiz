let audio: AudioContext | null = null;

/** The sound of a party blower: a rough reed that rises while it rolls out and falls as it rolls in. */
export function toot(pitch = 1) {
  try {
    audio ??= new AudioContext();
    // Nobody has touched the page yet: no sound, and nothing saved up for later.
    if (audio.state !== 'running') {
      void audio.resume();
      if (!navigator.userActivation?.hasBeenActive) return;
    }
    const at = audio.currentTime + 0.02;
    const end = at + 0.85;
    const reed = audio.createOscillator();
    reed.type = 'sawtooth';
    reed.frequency.setValueAtTime(290 * pitch, at);
    reed.frequency.exponentialRampToValueAtTime(430 * pitch, at + 0.16);
    reed.frequency.setValueAtTime(430 * pitch, at + 0.6);
    reed.frequency.exponentialRampToValueAtTime(240 * pitch, end);
    // The flutter of the paper.
    const flutter = audio.createOscillator();
    flutter.type = 'square';
    flutter.frequency.value = 34;
    const depth = audio.createGain();
    depth.gain.value = 26;
    flutter.connect(depth).connect(reed.frequency);
    const nose = audio.createBiquadFilter();
    nose.type = 'bandpass';
    nose.frequency.value = 1250;
    nose.Q.value = 0.9;
    const volume = audio.createGain();
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.32, at + 0.05);
    volume.gain.setValueAtTime(0.32, at + 0.6);
    volume.gain.exponentialRampToValueAtTime(0.0001, end);
    reed.connect(nose).connect(volume).connect(audio.destination);
    for (const o of [reed, flutter]) {
      o.start(at);
      o.stop(end);
    }
  } catch {
    // Without sound the blower still rolls out.
  }
}
