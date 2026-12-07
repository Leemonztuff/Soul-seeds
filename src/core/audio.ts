// Web Audio API Retro Sound & Music Synthesizer for Monster Seed: Reborn
let audioCtx: AudioContext | null = null;
let soundEnabled = true;

export type MusicMode = 'none' | 'title' | 'overworld' | 'incubator' | 'combat';

let currentMusicMode: MusicMode = 'none';
let musicTimer: number | null = null;
let musicStep = 0;

function getAudioContext(createIfMissing = true): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!soundEnabled) return null;
  if (!audioCtx && createIfMissing) {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

const MUSIC_PATTERNS: Record<Exclude<MusicMode, 'none'>, { intervalMs: number; notes: number[]; wave: OscillatorType; gain: number }> = {
  title: {
    intervalMs: 480,
    notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 392.0],
    wave: 'sine',
    gain: 0.022,
  },
  overworld: {
    intervalMs: 420,
    notes: [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66],
    wave: 'triangle',
    gain: 0.018,
  },
  incubator: {
    intervalMs: 520,
    notes: [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 329.63, 392.0],
    wave: 'sine',
    gain: 0.02,
  },
  combat: {
    intervalMs: 250,
    notes: [220.0, 261.63, 329.63, 293.66, 220.0, 246.94, 329.63, 392.0],
    wave: 'triangle',
    gain: 0.024,
  },
};

function scheduleNextMusicNote(): void {
  if (musicTimer !== null) {
    window.clearTimeout(musicTimer);
    musicTimer = null;
  }
  if (!soundEnabled || currentMusicMode === 'none' || typeof window === 'undefined') return;

  const pat = MUSIC_PATTERNS[currentMusicMode];
  const ctx = audioCtx;
  if (ctx && ctx.state === 'running') {
    try {
      const now = ctx.currentTime;
      const freq = pat.notes[musicStep % pat.notes.length];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = pat.wave;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(pat.gain, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.36, pat.intervalMs / 1000));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + Math.min(0.38, pat.intervalMs / 1000));
    } catch {
      // ignore WebAudio scheduling errors
    }
  }
  musicStep = (musicStep + 1) % 64;
  musicTimer = window.setTimeout(scheduleNextMusicNote, pat.intervalMs);
}

export function setMusicMode(mode: MusicMode): void {
  if (currentMusicMode === mode) return;
  currentMusicMode = mode;
  musicStep = 0;
  if (mode === 'none' || !soundEnabled) {
    if (musicTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(musicTimer);
      musicTimer = null;
    }
    return;
  }
  scheduleNextMusicNote();
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  if (!enabled) {
    if (musicTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(musicTimer);
      musicTimer = null;
    }
  } else if (currentMusicMode !== 'none') {
    getAudioContext(true);
    scheduleNextMusicNote();
  }
}

export function disposeAudio(): void {
  currentMusicMode = 'none';
  if (musicTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(musicTimer);
    musicTimer = null;
  }
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}

export type SfxType = 'click' | 'gather' | 'craft' | 'hit' | 'levelup' | 'heal' | 'badge';

export function playSfx(type: SfxType): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'click') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === 'gather') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.06); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.12); // G5
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (type === 'craft') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.setValueAtTime(330, now + 0.08);
      osc.frequency.setValueAtTime(440, now + 0.16);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'hit') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.12);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (type === 'levelup' || type === 'badge') {
      osc.type = 'sine';
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.08;
        osc.frequency.setValueAtTime(freq, t);
      });
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (type === 'heal') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.2);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  } catch {
    // Audio context policy errors ignored
  }
}

export function playCreatureVocalization(element: string, action: 'summon' | 'attack' | 'hurt' | 'faint'): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const baseFreq = element === 'ignis' ? 320 : element === 'aqua' ? 240 : element === 'sylva' ? 380 : 300;
    if (action === 'summon') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq * 0.75, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.3);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.35);
    } else if (action === 'attack') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(baseFreq * 1.25, now);
      osc.frequency.setValueAtTime(baseFreq * 0.85, now + 0.1);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (action === 'hurt') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq * 0.9, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.5, now + 0.15);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq * 0.6, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.4);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.linearRampToValueAtTime(0.01, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.45);
    }
  } catch {
    // ignore
  }
}

