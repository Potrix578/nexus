export type NotificationTone = 'done' | 'approval' | 'error';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/** Synthesizes a minimal, low-volume desktop chime without requiring external audio assets. */
export function playNotificationSound(tone: NotificationTone): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes: Array<{ freq: number; start: number; dur: number; peak: number }> =
      tone === 'done'
        ? [
            { freq: 587.33, start: 0, dur: 0.13, peak: 0.045 },
            { freq: 880.0, start: 0.09, dur: 0.2, peak: 0.05 },
          ]
        : tone === 'approval'
          ? [
              { freq: 659.25, start: 0, dur: 0.11, peak: 0.05 },
              { freq: 659.25, start: 0.14, dur: 0.15, peak: 0.055 },
            ]
          : [
              { freq: 329.63, start: 0, dur: 0.16, peak: 0.055 },
              { freq: 246.94, start: 0.12, dur: 0.22, peak: 0.05 },
            ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(n.peak, now + n.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }
  } catch {
    // Ignore audio context autoplay restrictions cleanly
  }
}

/** Fires a desktop notification when the app is unfocused and the OS/WebView permits it. */
export function sendDesktopNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (typeof document !== 'undefined' && !document.hidden) return;
  try {
    if (Notification.permission === 'granted') {
      new Notification(title, { body });
    } else if (Notification.permission === 'default') {
      void Notification.requestPermission().then((perm) => {
        if (perm === 'granted') {
          new Notification(title, { body });
        }
      });
    }
  } catch {
    // Ignore unavailable notification environments
  }
}
