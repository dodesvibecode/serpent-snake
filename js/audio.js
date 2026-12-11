/* ============================================================================
 * SERPENT — Procedural Stereo Web Audio Synthesizer & Adaptive Groove Engine
 * 100% Procedural Web Audio API (zero external audio assets):
 * - StereoPannerNode spatialization with graceful fallback
 * - Soft low-pass feedback delay bus for warm sparkling bloom
 * - Adaptive reactive soundtrack (pentatonic bass, syncopated arp, filtered
 *   hi-hats, Apex Fever octave shimmer, Frost underwater low-pass sweep)
 * - Rich tactile SFX suite with clean DynamicsCompressor mastering
 * ========================================================================== */
(function (global) {
  'use strict';

  // C-Major Pentatonic frequencies spanning C5 to C7 for musical combo chains
  const PENTATONIC = [
    523.25, // C5
    587.33, // D5
    659.25, // E5
    783.99, // G5
    880.00, // A5
    1046.50, // C6
    1174.66, // D6
    1318.51, // E6
    1567.98, // G6
    1760.00, // A6
    2093.00  // C7
  ];

  // 4-bar Cmaj9 / Am7 / Fmaj9 / G6 progression — harmonically locked to C Pentatonic
  const GROOVE_BARS = [
    { bass: 65.41, bassAlt: 130.81, arp: [261.63, 329.63, 392.00, 523.25, 587.33, 659.25] }, // C
    { bass: 55.00, bassAlt: 110.00, arp: [220.00, 261.63, 329.63, 392.00, 523.25, 659.25] }, // Am7
    { bass: 87.31, bassAlt: 174.61, arp: [261.63, 329.63, 349.23, 440.00, 523.25, 659.25] }, // Fmaj9
    { bass: 98.00, bassAlt: 196.00, arp: [293.66, 392.00, 440.00, 587.33, 659.25, 783.99] }  // G6
  ];

  // Step patterns within a 16-step (4/4 sixteenth-note) bar
  const BASS_STEPS_CALM = [0, 6, 8, 14];
  const BASS_STEPS_HOT = [0, 3, 6, 8, 11, 14];
  const ARP_STEPS_SYNC = [0, 2, 5, 7, 10, 12, 14];
  const ARP_NOTE_ORDER = [0, 2, 4, 1, 3, 5, 2, 4];
  const HAT_STEPS_MAIN = [2, 6, 10, 14];
  const HAT_STEPS_GHOST = [3, 7, 11, 15];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.comp = null;
      this.master = null;

      // SFX stereo delay bus
      this.delayInput = null;
      this.delayNode = null;
      this.delayFilter = null;
      this.delayFeedback = null;
      this.delayWet = null;

      // Adaptive music bus
      this.musicFilter = null;
      this.musicGain = null;
      this.musicDelayInput = null;
      this.musicDelayNode = null;
      this.musicDelayLP = null;
      this.musicDelayFeedback = null;
      this.musicDelayWet = null;

      // Shared white-noise buffer for hi-hats, graze sparks, impacts
      this.noiseBuffer = null;
      this.hasStereoPanner = false;

      // Volume & mute controls (preserve backwards-compatible muted / volume)
      this.muted = false;
      this.musicMuted = false;
      this.volume = 0.42;
      this.musicVolume = 0.16;

      // Throttle timestamps (in AudioContext seconds)
      this.lastTurnTime = 0;
      this.lastGrazeTime = 0;
      this.lastHazardWarnTime = 0;

      // Adaptive groove engine state
      this._musicState = {
        playing: false,
        paused: false,
        combo: 1,
        fever: false,
        frost: false,
        intensity: 0
      };
      this._schedulerId = null;
      this._nextStepTime = 0;
      this._stepIndex = 0;
      this._lastFilterCutoff = 2600;
      this._lastFilterQ = 0.85;
      this._musicAudible = false;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(() => {
            this._syncMusicPlayback();
          }).catch(() => {});
        }
        return true;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        this.ctx = new AudioCtx();
        const now = this.ctx.currentTime;
        this.hasStereoPanner = typeof this.ctx.createStereoPanner === 'function';

        // Master DynamicsCompressor prevents clipping across layered SFX + groove
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.threshold.setValueAtTime(-14, now);
        comp.knee.value = 18;
        comp.knee.setValueAtTime(18, now);
        comp.ratio.value = 6;
        comp.ratio.setValueAtTime(6, now);
        comp.attack.value = 0.004;
        comp.attack.setValueAtTime(0.004, now);
        comp.release.value = 0.12;
        comp.release.setValueAtTime(0.12, now);
        comp.connect(this.ctx.destination);
        this.comp = comp;

        // SFX master bus
        this.master = this.ctx.createGain();
        const initMasterVol = this.muted ? 0 : this.volume;
        this.master.gain.value = initMasterVol;
        this.master.gain.setValueAtTime(initMasterVol, now);
        this.master.connect(comp);

        // Soft low-pass feedback delay bus for sparkling chimes & fanfares
        this.delayInput = this.ctx.createGain();
        this.delayInput.gain.value = 1;
        this.delayInput.gain.setValueAtTime(1, now);

        this.delayNode = this.ctx.createDelay(0.5);
        this.delayNode.delayTime.value = 0.14;
        this.delayNode.delayTime.setValueAtTime(0.14, now);

        this.delayFilter = this.ctx.createBiquadFilter();
        this.delayFilter.type = 'lowpass';
        this.delayFilter.frequency.value = 2600;
        this.delayFilter.frequency.setValueAtTime(2600, now);
        this.delayFilter.Q.value = 0.7;
        this.delayFilter.Q.setValueAtTime(0.7, now);

        this.delayFeedback = this.ctx.createGain();
        this.delayFeedback.gain.value = 0.32;
        this.delayFeedback.gain.setValueAtTime(0.32, now);

        this.delayWet = this.ctx.createGain();
        this.delayWet.gain.value = 0.16;
        this.delayWet.gain.setValueAtTime(0.16, now);

        this.delayInput.connect(this.delayNode);
        this.delayNode.connect(this.delayFilter);
        this.delayFilter.connect(this.delayFeedback);
        this.delayFeedback.connect(this.delayNode);
        this.delayFilter.connect(this.delayWet);
        this.delayWet.connect(this.master);

        // Adaptive procedural music bus (isolated before compressor so musicMuted is instant & clean)
        this.musicFilter = this.ctx.createBiquadFilter();
        this.musicFilter.type = 'lowpass';
        this.musicFilter.frequency.value = 2600;
        this.musicFilter.frequency.setValueAtTime(2600, now);
        this.musicFilter.Q.value = 0.85;
        this.musicFilter.Q.setValueAtTime(0.85, now);

        this.musicGain = this.ctx.createGain();
        const initMusicVol = this._shouldRunMusic() ? this.musicVolume : 0;
        this.musicGain.gain.value = initMusicVol;
        this.musicGain.gain.setValueAtTime(initMusicVol, now);
        this._musicAudible = initMusicVol > 0;

        this.musicFilter.connect(this.musicGain);
        this.musicGain.connect(comp);

        // Subtle shimmer delay inside the music bus (feeds into musicFilter so frost filters the echo too)
        this.musicDelayInput = this.ctx.createGain();
        this.musicDelayInput.gain.value = 1;
        this.musicDelayInput.gain.setValueAtTime(1, now);

        this.musicDelayNode = this.ctx.createDelay(0.5);
        this.musicDelayNode.delayTime.value = 0.18;
        this.musicDelayNode.delayTime.setValueAtTime(0.18, now);

        this.musicDelayLP = this.ctx.createBiquadFilter();
        this.musicDelayLP.type = 'lowpass';
        this.musicDelayLP.frequency.value = 2200;
        this.musicDelayLP.frequency.setValueAtTime(2200, now);
        this.musicDelayLP.Q.value = 0.6;
        this.musicDelayLP.Q.setValueAtTime(0.6, now);

        this.musicDelayFeedback = this.ctx.createGain();
        this.musicDelayFeedback.gain.value = 0.24;
        this.musicDelayFeedback.gain.setValueAtTime(0.24, now);

        this.musicDelayWet = this.ctx.createGain();
        this.musicDelayWet.gain.value = 0.22;
        this.musicDelayWet.gain.setValueAtTime(0.22, now);

        this.musicDelayInput.connect(this.musicDelayNode);
        this.musicDelayNode.connect(this.musicDelayLP);
        this.musicDelayLP.connect(this.musicDelayFeedback);
        this.musicDelayFeedback.connect(this.musicDelayNode);
        this.musicDelayLP.connect(this.musicDelayWet);
        this.musicDelayWet.connect(this.musicFilter);

        // Reusable 1-second white noise buffer
        this.noiseBuffer = this._createNoiseBuffer();

        // If state was already updated before init, sync music playback once running
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().then(() => {
            this._syncMusicPlayback();
          }).catch(() => {});
        } else {
          this._syncMusicPlayback();
        }

        return true;
      } catch (_) {
        return false;
      }
    }

    _createNoiseBuffer() {
      if (!this.ctx) return null;
      try {
        const sr = this.ctx.sampleRate || 44100;
        const length = Math.max(1024, Math.floor(sr * 1.0));
        const buffer = this.ctx.createBuffer(1, length, sr);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        return buffer;
      } catch (_) {
        return null;
      }
    }

    _clampPan(panX) {
      if (typeof panX !== 'number' || !Number.isFinite(panX)) return 0;
      const scaled = panX * 0.65;
      if (scaled > 0.65) return 0.65;
      if (scaled < -0.65) return -0.65;
      return scaled;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(
          this.muted ? 0 : this.volume,
          this.ctx.currentTime,
          0.015
        );
      }
      this._syncMusicPlayback();
    }

    toggleMute() {
      this.setMuted(!this.muted);
      if (!this.muted) this.playClick();
      return this.muted;
    }

    setMusicMuted(muted) {
      this.musicMuted = Boolean(muted);
      this._syncMusicPlayback();
    }

    toggleMusic() {
      this.setMusicMuted(!this.musicMuted);
      if (!this.musicMuted && !this.muted) {
        this.init();
        this.playClick();
      }
      return this.musicMuted;
    }

    _ready() {
      if (this.muted) return false;
      return this.init() && this.ctx && this.ctx.state === 'running';
    }

    _shouldRunMusic() {
      const s = this._musicState;
      return Boolean(s.playing && !s.paused && !this.musicMuted && !this.muted);
    }

    _syncMusicPlayback() {
      const shouldRun = this._shouldRunMusic();
      if (!shouldRun) {
        this._stopMusicScheduler();
        if (this.ctx && this.musicGain && this._musicAudible) {
          this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.045);
          this._musicAudible = false;
        }
        return;
      }

      if (!this.ctx || this.ctx.state !== 'running') {
        this._stopMusicScheduler();
        return;
      }

      if (this.musicGain && !this._musicAudible) {
        this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.06);
        this._musicAudible = true;
      }
      this._startMusicScheduler();
    }

    _startMusicScheduler() {
      if (this._schedulerId !== null || !this.ctx) return;
      this._nextStepTime = this.ctx.currentTime + 0.04;
      this._schedulerId = global.setInterval(() => {
        this._scheduleMusic();
      }, 50);
    }

    _stopMusicScheduler() {
      if (this._schedulerId !== null) {
        global.clearInterval(this._schedulerId);
        this._schedulerId = null;
      }
    }

    updateMusicState(state) {
      const st = state || {};
      const playing = Boolean(st.playing);
      const paused = Boolean(st.paused);
      const comboRaw = Number(st.combo);
      const combo = Number.isFinite(comboRaw) ? Math.max(1, comboRaw) : 1;
      const fever = Boolean(st.fever);
      const frost = Boolean(st.frost);
      const intRaw = Number(st.intensity);
      const intensity = Number.isFinite(intRaw) ? Math.max(0, Math.min(1, intRaw)) : 0;

      const wasPlaying = this._musicState.playing;
      this._musicState.playing = playing;
      this._musicState.paused = paused;
      this._musicState.combo = combo;
      this._musicState.fever = fever;
      this._musicState.frost = frost;
      this._musicState.intensity = intensity;

      // Reset phrase neatly when starting a fresh run
      if (playing && !wasPlaying) {
        this._stepIndex = 0;
      }

      // Smoothly modulate music low-pass filter for frost / fever / intensity
      if (this.ctx && this.musicFilter && this.ctx.state === 'running') {
        let targetCutoff;
        let targetQ;
        if (frost) {
          targetCutoff = 480;
          targetQ = 1.45;
        } else if (fever) {
          targetCutoff = 5200;
          targetQ = 0.75;
        } else {
          const energy = Math.min(1, (combo - 1) / 6 + intensity * 0.4);
          targetCutoff = 2200 + energy * 1850;
          targetQ = 0.85;
        }
        const now = this.ctx.currentTime;
        if (Math.abs(targetCutoff - this._lastFilterCutoff) > 15) {
          this.musicFilter.frequency.setTargetAtTime(targetCutoff, now, frost ? 0.12 : 0.18);
          this._lastFilterCutoff = targetCutoff;
        }
        if (Math.abs(targetQ - this._lastFilterQ) > 0.05) {
          this.musicFilter.Q.setTargetAtTime(targetQ, now, 0.15);
          this._lastFilterQ = targetQ;
        }
      }

      this._syncMusicPlayback();
    }

    _getCurrentBpm() {
      const s = this._musicState;
      let bpm;
      if (s.fever) {
        bpm = 128;
      } else if (s.combo >= 3) {
        bpm = 115 + Math.min(7, (s.combo - 2) * 1.4) + s.intensity * 2;
      } else {
        bpm = 112 + s.intensity * 3;
      }
      if (s.frost) {
        bpm *= 0.86;
      }
      return bpm;
    }

    _scheduleMusic() {
      if (!this._shouldRunMusic() || !this.ctx || this.ctx.state !== 'running') {
        this._syncMusicPlayback();
        return;
      }

      const now = this.ctx.currentTime;
      // Guard against tab-switch stalls so we never burst-schedule old notes
      if (this._nextStepTime < now - 0.15) {
        this._nextStepTime = now + 0.03;
      }

      const horizon = now + 0.12;
      let safety = 0;
      while (this._nextStepTime < horizon && safety < 8) {
        this._triggerGrooveStep(this._stepIndex, this._nextStepTime);
        const bpm = this._getCurrentBpm();
        const sixteenthSec = 60 / bpm / 4;
        this._nextStepTime += sixteenthSec;
        this._stepIndex = (this._stepIndex + 1) % 64;
        safety++;
      }
    }

    _triggerGrooveStep(step, time) {
      const s = this._musicState;
      const barIdx = (step >> 4) & 3;
      const stepInBar = step & 15;
      const bar = GROOVE_BARS[barIdx];

      // 1. Subtle warm heartbeat kick (beats 0 & 8 normally; 4-on-the-floor in Fever)
      if (stepInBar === 0 || stepInBar === 8 || (s.fever && (stepInBar === 4 || stepInBar === 12))) {
        const kickGain = s.fever ? 0.36 : 0.24;
        this._musicTone(104, time, 0.11, 'sine', kickGain, 42, 0, 0);
      }

      // 2. Calm warm pentatonic bass pulse (expanded slightly as combo heats up)
      const bassPattern = s.combo >= 2 || s.fever ? BASS_STEPS_HOT : BASS_STEPS_CALM;
      if (bassPattern.indexOf(stepInBar) !== -1) {
        const octaveLift = stepInBar === 14 || (s.fever && stepInBar === 6);
        const freq = octaveLift ? bar.bassAlt : bar.bass;
        const bassDur = s.fever ? 0.17 : 0.23;
        const bassGain = stepInBar === 0 ? 0.34 : 0.26;
        // Fundamental sine + gentle triangle warmth
        this._musicTone(freq, time, bassDur, 'sine', bassGain, freq, 0, 0);
        this._musicTone(freq * 2, time, bassDur * 0.78, 'triangle', bassGain * 0.34, freq * 2, 0, 0.08);
      }

      // 3. Combo >= 3 (or Fever): Soft syncopated arpeggio + crisp filtered noise hi-hats
      if (s.combo >= 3 || s.fever) {
        const arpSlot = ARP_STEPS_SYNC.indexOf(stepInBar);
        if (arpSlot !== -1) {
          const noteIdx = ARP_NOTE_ORDER[(arpSlot + barIdx) % ARP_NOTE_ORDER.length] % bar.arp.length;
          const arpFreq = bar.arp[noteIdx];
          const pan = (stepInBar % 4 < 2 ? -0.35 : 0.35);
          const arpGain = s.fever ? 0.20 : 0.17;
          this._musicTone(arpFreq, time, 0.18, 'triangle', arpGain, arpFreq * 1.003, pan, 0.45);
          this._musicTone(arpFreq * 2, time + 0.005, 0.11, 'sine', arpGain * 0.32, arpFreq * 2, pan * 0.8, 0.35);
        }

        // Crisp filtered noise hi-hat ticks
        const isMainHat = HAT_STEPS_MAIN.indexOf(stepInBar) !== -1;
        const isGhostHat = (s.combo >= 5 || s.fever) && HAT_STEPS_GHOST.indexOf(stepInBar) !== -1;
        if (isMainHat || isGhostHat) {
          const hatGain = isMainHat ? (s.fever ? 0.14 : 0.105) : 0.055;
          const hatDur = isMainHat ? 0.036 : 0.022;
          const hatPan = (stepInBar & 2) ? 0.22 : -0.22;
          this._musicNoiseTick(time, hatDur, 7800, hatGain, hatPan);
        }
      }

      // 4. Apex Fever: Uplifting octave-up shimmering synth arp + radiant bar pad swell
      if (s.fever) {
        const shimmerIdx = (stepInBar + barIdx * 2) % bar.arp.length;
        const shimmerFreq = bar.arp[shimmerIdx] * 2;
        const pan = Math.sin(step * 0.7) * 0.55;
        this._musicTone(shimmerFreq, time, 0.14, 'triangle', 0.15, shimmerFreq * 1.004, pan, 0.6);
        if (stepInBar % 2 === 0) {
          this._musicTone(shimmerFreq * 1.5, time + 0.006, 0.09, 'sine', 0.065, shimmerFreq * 1.5, -pan * 0.7, 0.5);
        }

        // Radiant fifth pad bloom on beat 0 of every bar
        if (stepInBar === 0) {
          const padRoot = bar.arp[0] * 2;
          const padFifth = padRoot * 1.498;
          this._musicTone(padRoot, time, 0.75, 'sine', 0.11, padRoot, -0.35, 0.4, 0.08);
          this._musicTone(padFifth, time, 0.75, 'sine', 0.095, padFifth, 0.35, 0.4, 0.08);
        }
      }
    }

    _connectRouted(gainNode, panX, wetAmount, targetBus, delayTarget, when) {
      const pan = this._clampPan(panX);
      let outNode = gainNode;
      if (pan !== 0 && this.hasStereoPanner) {
        try {
          const panner = this.ctx.createStereoPanner();
          panner.pan.setValueAtTime(pan, Math.max(this.ctx.currentTime, when || 0));
          gainNode.connect(panner);
          outNode = panner;
        } catch (_) {
          outNode = gainNode;
        }
      }
      outNode.connect(targetBus);
      if (wetAmount > 0 && delayTarget) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(wetAmount, Math.max(this.ctx.currentTime, when || 0));
        outNode.connect(send);
        send.connect(delayTarget);
      }
    }

    _musicTone(freq, startTime, duration, type, peakGain, endFreq, panX, wet, attack) {
      if (!this.ctx || !this.musicFilter) return;
      const dur = Math.max(0.02, duration);
      const atk = Math.min(dur * 0.45, attack || 0.009);
      const t0 = Math.max(this.ctx.currentTime, startTime);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      }

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), t0 + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      this._connectRouted(gain, panX || 0, wet || 0, this.musicFilter, this.musicDelayInput, t0);

      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    _musicNoiseTick(startTime, duration, hpFreq, peakGain, panX) {
      if (!this.ctx || !this.musicFilter || !this.noiseBuffer) return;
      const t0 = Math.max(this.ctx.currentTime, startTime);
      const dur = Math.max(0.015, duration);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(hpFreq || 7500, t0);
      hp.Q.setValueAtTime(1.1, t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), t0 + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(hp);
      hp.connect(gain);
      this._connectRouted(gain, panX || 0, 0, this.musicFilter, null, t0);

      const offset = Math.random() * Math.max(0.01, this.noiseBuffer.duration - dur - 0.05);
      src.start(t0, offset, dur + 0.01);
    }

    _tone(freq, startOffset, duration, type, peakGain, endFreq, opts) {
      if (!this.ctx || !this.master) return;
      const o = opts || {};
      const now = (typeof o.startTime === 'number' ? o.startTime : this.ctx.currentTime) + (startOffset || 0);
      const dur = Math.max(0.015, duration || 0.1);
      const atk = Math.min(dur * 0.5, o.attack || 0.008);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, freq), now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), now + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      this._connectRouted(
        gain,
        o.pan || 0,
        o.wet || 0,
        o.targetBus || this.master,
        o.delayTarget || this.delayInput,
        now
      );

      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    _noise(startOffset, duration, filterType, startFreq, endFreq, q, peakGain, opts) {
      if (!this.ctx || !this.master || !this.noiseBuffer) return;
      const o = opts || {};
      const now = this.ctx.currentTime + (startOffset || 0);
      const dur = Math.max(0.015, duration || 0.06);
      const atk = Math.min(dur * 0.4, o.attack || 0.003);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType || 'highpass';
      filter.frequency.setValueAtTime(Math.max(40, startFreq || 2400), now);
      if (endFreq && endFreq !== startFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      }
      filter.Q.setValueAtTime(q || 1.2, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), now + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      this._connectRouted(gain, o.pan || 0, o.wet || 0, this.master, this.delayInput, now);

      const offset = Math.random() * Math.max(0.01, this.noiseBuffer.duration - dur - 0.05);
      src.start(now, offset, dur + 0.015);
    }

    // ------------------------------------------------------------------------
    // Core SFX Voices (100% backwards-compatible + Stereo Panning & Echo Bloom)
    // ------------------------------------------------------------------------

    playTurn() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      if (t - this.lastTurnTime < 0.035) return;
      this.lastTurnTime = t;
      this._tone(210, 0, 0.028, 'triangle', 0.065, 130);
    }

    playEat(comboStep, panX) {
      if (!this._ready()) return;
      const step = Number.isFinite(Number(comboStep)) ? Number(comboStep) : 1;
      const idx = Math.min(PENTATONIC.length - 1, Math.max(0, Math.floor(step) - 1));
      const root = PENTATONIC[idx];
      const pan = typeof panX === 'number' ? panX : 0;
      const echoWet = Math.min(0.6, 0.28 + Math.max(0, step - 1) * 0.045);

      // Warm marimba fundamental + shimmering bell overtone + clean centered sub pop
      this._tone(root, 0, 0.19, 'triangle', 0.24, root * 1.008, { pan, wet: echoWet });
      this._tone(root * 2, 0.01, 0.15, 'sine', 0.10, root * 2.01, { pan, wet: echoWet * 1.15 });
      this._tone(112, 0, 0.075, 'sine', 0.14, 62, { pan: pan * 0.25, wet: 0 });

      if (step >= 4) {
        // Sparkle fifth harmony for hot streaks
        this._tone(root * 1.5, 0.042, 0.21, 'sine', 0.095, root * 1.5, { pan: -pan * 0.5, wet: echoWet * 1.2 });
      }
      if (step >= 7) {
        // Radiant upper octave shimmer for high streaks
        this._tone(Math.min(4186, root * 2.5), 0.07, 0.2, 'sine', 0.055, Math.min(4186, root * 2.51), {
          pan,
          wet: 0.65
        });
      }
    }

    playSpecial(kind, panX) {
      if (!this._ready()) return;
      const pan = typeof panX === 'number' ? panX : 0;

      if (kind === 'golden') {
        const notes = [783.99, 987.77, 1174.66, 1567.98];
        notes.forEach((f, i) => {
          const spread = pan * 0.6 + (i - 1.5) * 0.22;
          this._tone(f, i * 0.042, 0.26, 'triangle', 0.18, f * 1.01, { pan: spread, wet: 0.55 });
          this._tone(f * 2, i * 0.042 + 0.01, 0.18, 'sine', 0.065, f * 2.01, { pan: spread, wet: 0.65 });
        });
      } else if (kind === 'frost') {
        const notes = [1318.51, 1046.5, 783.99, 659.25];
        notes.forEach((f, i) => {
          const spread = pan * 0.6 + (1.5 - i) * 0.2;
          this._tone(f, i * 0.048, 0.28, 'sine', 0.14, f * 0.96, { pan: spread, wet: 0.6 });
        });
        this._noise(0, 0.22, 'bandpass', 5200, 1800, 3.0, 0.05, { pan, wet: 0.4 });
      } else if (kind === 'volt') {
        this._tone(440, 0, 0.14, 'sawtooth', 0.09, 880, { pan, wet: 0.35 });
        this._tone(659.25, 0.04, 0.18, 'triangle', 0.16, 1318.5, { pan, wet: 0.5 });
        this._tone(1760, 0.08, 0.18, 'sine', 0.095, 2093, { pan: -pan * 0.4, wet: 0.6 });
      } else if (kind === 'trim') {
        this._tone(960, 0, 0.055, 'square', 0.075, 1440, { pan, wet: 0.25 });
        this._tone(1280, 0.05, 0.095, 'triangle', 0.16, 1920, { pan, wet: 0.45 });
        this._tone(1567.98, 0.09, 0.2, 'sine', 0.11, 1567.98, { pan, wet: 0.55 });
      } else if (kind === 'phase') {
        this._tone(330, 0, 0.28, 'sine', 0.16, 660, { pan: pan - 0.25, wet: 0.5 });
        this._tone(495, 0.03, 0.26, 'triangle', 0.13, 990, { pan, wet: 0.55 });
        this._tone(740, 0.07, 0.24, 'sine', 0.095, 1480, { pan: pan + 0.25, wet: 0.65 });
      } else {
        // Fallback shimmering pickup chime for any additional bonus orb
        this._tone(880, 0, 0.18, 'triangle', 0.15, 1174.66, { pan, wet: 0.45 });
        this._tone(1318.51, 0.04, 0.22, 'sine', 0.11, 1760, { pan, wet: 0.55 });
      }
    }

    playPortal(panX) {
      if (!this._ready()) return;
      const pan = typeof panX === 'number' ? panX : 0;
      this._tone(240, 0, 0.17, 'sine', 0.17, 780, { pan: pan - 0.2, wet: 0.45 });
      this._tone(520, 0.03, 0.16, 'triangle', 0.11, 290, { pan: pan + 0.2, wet: 0.5 });
    }

    playCloseCall(panX) {
      if (!this._ready()) return;
      const pan = typeof panX === 'number' ? panX : 0;
      this._tone(1174.66, 0, 0.085, 'triangle', 0.13, 1200, { pan, wet: 0.38 });
      this._tone(1567.98, 0.05, 0.15, 'sine', 0.14, 1590, { pan, wet: 0.48 });
    }

    playNewRecord() {
      if (!this._ready()) return;
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      chord.forEach((f, i) => {
        const spread = (i - 2) * 0.25;
        this._tone(f, i * 0.055, 0.36, 'triangle', 0.15, f * 1.005, { pan: spread, wet: 0.62 });
        this._tone(f * 2, i * 0.055 + 0.015, 0.24, 'sine', 0.05, f * 2, { pan: -spread * 0.6, wet: 0.7 });
      });
    }

    playCrash() {
      if (!this._ready()) return;
      // Low tactile thump + gentle descending synth + crisp impact noise
      this._tone(140, 0, 0.26, 'sawtooth', 0.18, 42);
      this._tone(92, 0, 0.32, 'sine', 0.26, 34);
      this._tone(240, 0.02, 0.22, 'triangle', 0.12, 95, { wet: 0.18 });
      this._noise(0, 0.11, 'lowpass', 1400, 260, 0.9, 0.11);
    }

    playClick() {
      if (!this._ready()) return;
      this._tone(680, 0, 0.032, 'sine', 0.07, 880);
    }

    // ------------------------------------------------------------------------
    // New 10x Tactile SFX Voices
    // ------------------------------------------------------------------------

    playFeverStart() {
      if (!this._ready()) return;
      // Deep warm bass bloom (dry so sub stays tight & clean)
      this._tone(65.41, 0, 0.72, 'sine', 0.26, 65.41, { attack: 0.025, wet: 0 });
      this._tone(130.81, 0.01, 0.56, 'triangle', 0.15, 130.81, { attack: 0.025, wet: 0.12 });

      // Euphoric rising 5-note Cmaj9 power chord shimmer spread across stereo
      const notes = [523.25, 659.25, 783.99, 1174.66, 1567.98];
      notes.forEach((f, i) => {
        const offset = i * 0.048;
        const spread = (i - 2) * 0.35;
        this._tone(f, offset, 0.44, 'triangle', 0.16, f * 1.006, { pan: spread, wet: 0.68, attack: 0.01 });
        this._tone(f * 2, offset + 0.012, 0.34, 'sine', 0.07, f * 2.012, { pan: -spread * 0.7, wet: 0.78, attack: 0.012 });
      });

      // Radiant upward air shimmer
      this._noise(0.02, 0.28, 'bandpass', 1400, 6200, 2.2, 0.065, { wet: 0.45, attack: 0.04 });
    }

    playGraze(panX) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      if (t - this.lastGrazeTime < 0.07) return;
      this.lastGrazeTime = t;

      const pan = typeof panX === 'number' ? panX : 0;
      const jitter = 0.94 + Math.random() * 0.12;

      // Crisp high-passed electric spark zip + delicate metallic harmonic snap
      this._noise(0, 0.046, 'highpass', 3800 * jitter, 6400 * jitter, 2.2, 0.095, { pan, wet: 0.14, attack: 0.002 });
      this._tone(1820 * jitter, 0, 0.042, 'triangle', 0.065, 3380 * jitter, { pan, wet: 0.18, attack: 0.002 });
      this._tone(2740 * jitter, 0.005, 0.036, 'sine', 0.042, 4120 * jitter, { pan, wet: 0.2, attack: 0.002 });
    }

    playRivalTakedown(panX) {
      if (!this._ready()) return;
      const pan = typeof panX === 'number' ? panX : 0;

      // Punchy sub impact + tight transient punch
      this._tone(138, 0, 0.24, 'sine', 0.28, 38, { pan: pan * 0.2, wet: 0, attack: 0.003 });
      this._tone(190, 0, 0.14, 'sawtooth', 0.11, 58, { pan: pan * 0.3, wet: 0, attack: 0.003 });
      this._noise(0, 0.075, 'bandpass', 720, 240, 1.4, 0.13, { pan: pan * 0.3, wet: 0.1, attack: 0.002 });

      // Triumphant descending-then-rising synth victory stab
      this._tone(783.99, 0.03, 0.09, 'sawtooth', 0.085, 659.25, { pan: -0.25, wet: 0.3 });
      this._tone(659.25, 0.085, 0.085, 'triangle', 0.13, 620, { pan: 0.25, wet: 0.35 });

      const victoryRise = [880.0, 1046.5, 1318.51];
      victoryRise.forEach((f, i) => {
        const offset = 0.14 + i * 0.052;
        const spread = (i - 1) * 0.45;
        this._tone(f, offset, 0.3, 'triangle', 0.17, f * 1.008, { pan: spread, wet: 0.6 });
        this._tone(f * 1.5, offset + 0.01, 0.22, 'sine', 0.065, f * 1.505, { pan: -spread * 0.5, wet: 0.65 });
      });
    }

    playWaveShift() {
      if (!this._ready()) return;
      const now = this.ctx.currentTime;
      const dur = 0.62;

      // Resonant sci-fi sus2 chord swell routed through a sweeping resonant low-pass filter
      const sweepFilter = this.ctx.createBiquadFilter();
      sweepFilter.type = 'lowpass';
      sweepFilter.frequency.setValueAtTime(280, now);
      sweepFilter.frequency.exponentialRampToValueAtTime(2700, now + 0.26);
      sweepFilter.frequency.exponentialRampToValueAtTime(820, now + dur);
      sweepFilter.Q.setValueAtTime(4.0, now);

      const swellBus = this.ctx.createGain();
      swellBus.gain.setValueAtTime(1, now);
      swellBus.connect(sweepFilter);
      sweepFilter.connect(this.master);

      const delaySend = this.ctx.createGain();
      delaySend.gain.setValueAtTime(0.45, now);
      sweepFilter.connect(delaySend);
      delaySend.connect(this.delayInput);

      const voices = [
        { f: 146.83, type: 'sawtooth', gain: 0.085, pan: -0.4 },
        { f: 220.00, type: 'triangle', gain: 0.12, pan: 0.35 },
        { f: 329.63, type: 'sawtooth', gain: 0.07, pan: -0.2 },
        { f: 440.00, type: 'triangle', gain: 0.095, pan: 0.45 }
      ];
      voices.forEach((v) => {
        this._tone(v.f, 0, dur, v.type, v.gain, v.f * 1.015, {
          pan: v.pan,
          wet: 0,
          attack: 0.11,
          targetBus: swellBus,
          delayTarget: null
        });
      });

      // Crystalline signal chime at the swell crest
      this._tone(880.0, 0.17, 0.28, 'sine', 0.09, 885, { pan: -0.3, wet: 0.58 });
      this._tone(1318.51, 0.22, 0.32, 'sine', 0.08, 1324, { pan: 0.3, wet: 0.65 });
    }

    playHazardWarn(panX) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime;
      if (t - this.lastHazardWarnTime < 0.08) return;
      this.lastHazardWarnTime = t;

      const pan = typeof panX === 'number' ? panX : 0;
      // Subtle tense double sonar ping (A5 -> B5)
      this._tone(880.0, 0, 0.13, 'sine', 0.095, 872, { pan, wet: 0.35, attack: 0.004 });
      this._tone(1760.0, 0.004, 0.08, 'sine', 0.028, 1750, { pan, wet: 0.38, attack: 0.004 });

      this._tone(987.77, 0.115, 0.17, 'sine', 0.11, 978, { pan, wet: 0.42, attack: 0.004 });
      this._tone(1975.53, 0.119, 0.1, 'sine', 0.032, 1965, { pan, wet: 0.45, attack: 0.004 });
    }

    playSkinSelect() {
      if (!this._ready()) return;
      // Crisp glassy harmonic pluck
      this._tone(987.77, 0, 0.12, 'triangle', 0.13, 994, { pan: -0.15, wet: 0.28, attack: 0.003 });
      this._tone(1479.98, 0.012, 0.11, 'sine', 0.058, 1488, { pan: 0.2, wet: 0.34, attack: 0.003 });
      this._tone(1975.53, 0, 0.085, 'sine', 0.072, 1986, { pan: 0.05, wet: 0.36, attack: 0.002 });
    }
  }

  global.SerpentAudio = SoundEngine;
})(window);
