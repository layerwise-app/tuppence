const KEY = 'tuppence:quiet';

export const soundOn = (): boolean => {
  try { return localStorage.getItem(KEY) !== '1'; } catch { return true; }
};
export const setSound = (on: boolean) => {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, '1');
  } catch { /* Storage is blocked. */ }
};

let context: AudioContext | undefined;

/** Starting the audio engine takes a moment, so do it before the strike. */
export function readyThump() {
  if (soundOn() && typeof AudioContext !== 'undefined') context ??= new AudioContext();
}

/** A hand stamp landing on a wooden desk, made from a sine and some noise. */
export function thump(delay = 0) {
  if (!soundOn() || typeof AudioContext === 'undefined') return;
  readyThump();
  if (!context) return;
  void context.resume();
  const at = context.currentTime + delay;
  const out = context.createGain();
  out.gain.value = 0.9;
  out.connect(context.destination);

  // The desk: a low note that drops fast.
  const body = context.createOscillator();
  const bodyGain = context.createGain();
  body.frequency.setValueAtTime(148, at);
  body.frequency.exponentialRampToValueAtTime(46, at + 0.11);
  bodyGain.gain.setValueAtTime(0.0001, at);
  bodyGain.gain.exponentialRampToValueAtTime(0.95, at + 0.004);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.26);
  body.connect(bodyGain).connect(out);
  body.start(at);
  body.stop(at + 0.3);

  // The rubber and paper: a short dull slap.
  const length = Math.floor(context.sampleRate * 0.07);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  const slap = context.createBufferSource();
  slap.buffer = buffer;
  const dull = context.createBiquadFilter();
  dull.type = 'lowpass';
  dull.frequency.value = 900;
  const slapGain = context.createGain();
  slapGain.gain.value = 0.55;
  slap.connect(dull).connect(slapGain).connect(out);
  slap.start(at);

  navigator.vibrate?.(18);
}
