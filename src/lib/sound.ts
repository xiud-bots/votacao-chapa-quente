let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playKeyBeep() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1180, now);
  gain.gain.setValueAtTime(0.06, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.07);
}

export function playConfirmMelody() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = [
    { freq: 1318.5, start: 0.0, dur: 0.11 },
    { freq: 1567.98, start: 0.12, dur: 0.11 },
    { freq: 1975.5, start: 0.24, dur: 0.28 },
  ];
  const base = ctx.currentTime;
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(n.freq, base + n.start);
    gain.gain.setValueAtTime(0.09, base + n.start);
    gain.gain.exponentialRampToValueAtTime(0.001, base + n.start + n.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(base + n.start);
    osc.stop(base + n.start + n.dur + 0.02);
  }
}
