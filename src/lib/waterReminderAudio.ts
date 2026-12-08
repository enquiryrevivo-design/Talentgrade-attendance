let audioCtx: AudioContext | null = null;
let unlockListenersBound = false;
let audioUnlocked = false;

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: AudioContextCtor };
  return window.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

function handleFirstInteractionUnlock() {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().then(() => {
      audioUnlocked = true;
      unbindUnlockListeners();
    }).catch(() => {
      // Ignore autoplay errors until a valid user gesture succeeds
    });
  } else {
    audioUnlocked = true;
    unbindUnlockListeners();
  }
}

function unbindUnlockListeners() {
  if (typeof window === 'undefined' || !unlockListenersBound) return;
  window.removeEventListener('pointerdown', handleFirstInteractionUnlock, true);
  window.removeEventListener('keydown', handleFirstInteractionUnlock, true);
  unlockListenersBound = false;
}

export function bindWaterReminderAudioUnlock(): () => void {
  if (typeof window === 'undefined' || audioUnlocked || unlockListenersBound) {
    return () => {};
  }
  window.addEventListener('pointerdown', handleFirstInteractionUnlock, true);
  window.addEventListener('keydown', handleFirstInteractionUnlock, true);
  unlockListenersBound = true;
  return unbindUnlockListeners;
}

/**
 * Plays a short, pleasant two-tone water-drop chime using the browser's built-in Web Audio API.
 * Respects mute state and browser autoplay policies with zero external audio dependencies.
 */
export async function playWaterReminderChime(soundEnabled: boolean): Promise<boolean> {
  if (!soundEnabled || typeof window === 'undefined') {
    return false;
  }

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    masterGain.connect(ctx.destination);

    // Gentle ascending water-drop chime (C6 -> F6)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(1046.5, now);
    osc1.frequency.exponentialRampToValueAtTime(1174.66, now + 0.11);
    osc1.connect(masterGain);
    osc1.start(now);
    osc1.stop(now + 0.16);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1396.91, now + 0.13);
    osc2.frequency.exponentialRampToValueAtTime(1567.98, now + 0.24);
    osc2.connect(masterGain);
    osc2.start(now + 0.13);
    osc2.stop(now + 0.5);

    osc2.onended = () => {
      try {
        osc1.disconnect();
        osc2.disconnect();
        masterGain.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    };

    return true;
  } catch {
    return false;
  }
}
