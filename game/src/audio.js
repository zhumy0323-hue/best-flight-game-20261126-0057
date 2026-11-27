// All sound is synthesised with WebAudio: an engine hum, wind, a chime for
// each ring, a thud for a crash and a little fanfare for landing. No audio
// files, nothing fetched. The context is created on the first user gesture,
// so a silent page load stays silent.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      // Engine: a low sawtooth through a low-pass, its pitch following the throttle.
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      // Wind: looped noise through a band-pass, louder the faster the plane.
      const length = context.sampleRate * 2;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windFilter.Q.value = 0.6;
      windGain = context.createGain();
      windGain.gain.value = 0;
      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      noise.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function note(frequency, when, duration, type, volume) {
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  return {
    /** Call from a user gesture (start, click) to unlock sound. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume();
    },
    /** Continuous engine and wind, following throttle 0..1 and speed in m/s. */
    setFlight(throttle, speed, flying) {
      if (!started || muted || !context) return;
      const now = context.currentTime;
      engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.06 : 0, now, 0.1);
      engineOsc.frequency.setTargetAtTime(52 + throttle * 68 + speed * 0.25, now, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.12, speed * 0.0011), now, 0.15);
      windFilter.frequency.setTargetAtTime(500 + speed * 9, now, 0.15);
    },
    ring() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      note(880, now, 0.35, 'sine', 0.22);
      note(1318, now + 0.09, 0.4, 'sine', 0.18);
    },
    crash() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      note(70, now, 0.5, 'sine', 0.5);
      note(48, now + 0.05, 0.7, 'triangle', 0.4);
    },
    land() {
      if (!ensure() || muted) return;
      const now = context.currentTime;
      note(523, now, 0.25, 'sine', 0.2);
      note(659, now + 0.12, 0.25, 'sine', 0.2);
      note(784, now + 0.24, 0.5, 'sine', 0.22);
    },
    toggleMute() {
      muted = !muted;
      if (context) {
        if (muted) {
          engineGain.gain.value = 0;
          windGain.gain.value = 0;
        }
      }
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
