// 効果音はすべて Web Audio で合成する
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.beatAt = 0; }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      this.out.connect(comp).connect(this.ctx.destination);
      const n = this.ctx.sampleRate * 2;
      this.buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.room();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }
  suspend() { this.ctx?.suspend().catch(() => {}); }
  resume() { this.ctx?.resume().catch(() => {}); }

  // しんとした部屋の空気
  room() {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.buf; s.loop = true;
    f.type = 'lowpass'; f.frequency.value = 170;
    g.gain.value = 0.028;
    s.connect(f).connect(g).connect(this.out); s.start();
  }

  env(at, peak, attack, decay, pan = 0) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      g.connect(p).connect(this.out);
    } else g.connect(this.out);
    return g;
  }
  hiss({ at = 0, type = 'bandpass', freq = 1000, to, q = 1, peak = 0.2, attack = 0.005, decay = 0.1, pan = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    s.buffer = this.buf; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    s.connect(f).connect(this.env(t, peak, attack, decay, pan));
    s.start(t, Math.random()); s.stop(t + attack + decay + 0.05);
  }
  tone({ at = 0, type = 'sine', freq = 440, to, peak = 0.2, attack = 0.005, decay = 0.2, pan = 0 }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    o.connect(this.env(t, peak, attack, decay, pan));
    o.start(t); o.stop(t + attack + decay + 0.05);
  }

  step(run) {
    this.tone({ freq: run ? 120 : 95, to: 50, peak: run ? 0.4 : 0.05, decay: 0.09 });
    this.hiss({ freq: run ? 900 : 600, peak: run ? 0.16 : 0.02, decay: 0.05 });
  }
  tiptoe() { this.hiss({ freq: 2400, peak: 0.006, decay: 0.05 }); }
  oniStep(d, pan, chase) {
    const v = Math.max(0, 1 - d / 430) ** 1.4;
    if (v <= 0) return;
    this.tone({ freq: chase ? 100 : 78, to: 42, peak: v * (chase ? 0.42 : 0.2), decay: 0.1, pan });
    this.hiss({ freq: 420, peak: v * 0.08, decay: 0.05, pan });
  }
  creak(v) {
    for (let i = 0; i < 7; i++)
      this.tone({ at: i * 0.035 + Math.random() * 0.01, type: 'sawtooth', freq: 330 + i * 38 + Math.random() * 60, to: 260 + i * 40, peak: 0.13 * v, decay: 0.035 });
  }
  crash(pan = 0, v = 1) {
    for (let i = 0; i < 9; i++) {
      const at = i * 0.055 + Math.random() * 0.05;
      this.tone({ at, freq: 170 + Math.random() * 90, to: 48, peak: 0.42 * v, decay: 0.13, pan });
      this.hiss({ at, freq: 700 + Math.random() * 1500, peak: 0.28 * v, decay: 0.08, pan });
    }
  }
  sneeze() {
    this.hiss({ freq: 1400, to: 3000, peak: 0.1, attack: 0.18, decay: 0.05 });
    this.hiss({ at: 0.24, freq: 3200, to: 900, q: 0.6, peak: 0.6, decay: 0.24 });
    this.tone({ at: 0.23, type: 'sawtooth', freq: 560, to: 210, peak: 0.25, decay: 0.2 });
  }
  inhale() { this.hiss({ freq: 900, to: 2600, q: 2, peak: 0.055, attack: 0.3, decay: 0.12 }); this.hiss({ at: 0.55, freq: 1000, to: 3000, q: 2, peak: 0.075, attack: 0.3, decay: 0.12 }); }
  phone() { for (let i = 0; i < 3; i++) this.tone({ at: i * 0.2, type: 'square', freq: 148, peak: 0.17, attack: 0.01, decay: 0.15 }); }
  shush(pan = 0) { this.hiss({ type: 'highpass', freq: 2600, peak: 0.34, attack: 0.07, decay: 0.75, pan }); }
  eraser(pan) { this.tone({ freq: 900, to: 500, peak: 0.16, decay: 0.05, pan }); this.tone({ at: 0.1, freq: 780, to: 460, peak: 0.08, decay: 0.05, pan }); }
  mark() { this.tone({ freq: 1175, peak: 0.05, decay: 0.12 }); this.tone({ at: 0.07, freq: 1568, peak: 0.05, decay: 0.22 }); }
  relief() { this.hiss({ freq: 1800, to: 500, q: 0.8, peak: 0.05, attack: 0.06, decay: 0.4 }); }
  spotted() { this.tone({ type: 'triangle', freq: 233, peak: 0.24, decay: 0.5 }); this.tone({ type: 'triangle', freq: 330, peak: 0.2, decay: 0.5 }); }
  scream() { this.tone({ type: 'sawtooth', freq: 620, to: 1250, peak: 0.3, attack: 0.03, decay: 0.38 }); this.tone({ type: 'triangle', freq: 625, to: 1260, peak: 0.35, attack: 0.03, decay: 0.42 }); }
  stamp() { this.tone({ freq: 150, to: 60, peak: 0.45, decay: 0.12 }); this.hiss({ freq: 500, peak: 0.16, decay: 0.06 }); }
  tick(hi) { this.hiss({ freq: hi ? 3600 : 2900, q: 9, peak: 0.06, attack: 0.001, decay: 0.022 }); }

  bell(dur) {
    for (let at = 0; at < dur - 0.6; at += 1.45)
      for (const [r, p, d] of [[1, 0.34, 2.2], [2.01, 0.18, 1.5], [2.74, 0.12, 1.1], [4.1, 0.05, 0.6]])
        this.tone({ at, freq: 146.8 * r, peak: p, attack: 0.008, decay: d });
  }
  thunder(dur) {
    this.hiss({ type: 'lowpass', freq: 900, to: 90, peak: 0.95, attack: 0.03, decay: dur * 0.95 });
    this.hiss({ at: 0.35, type: 'lowpass', freq: 260, to: 60, peak: 0.8, attack: 0.3, decay: dur * 0.7 });
  }
  train(dur) {
    this.hiss({ type: 'lowpass', freq: 340, peak: 0.34, attack: dur * 0.35, decay: dur * 0.6 });
    for (let at = 0.3; at < dur - 0.3; at += 0.62) {
      const v = Math.sin((at / dur) * Math.PI);
      for (const o of [0, 0.13]) this.tone({ at: at + o, freq: 110, to: 55, peak: 0.38 * v + 0.01, decay: 0.1 });
    }
  }
  // 閉館の合図、蛍の光
  closing() {
    const b = 0.52, n = (m) => 440 * 2 ** ((m - 69) / 12);
    let at = 0;
    for (const [m, l] of [[60, 1], [65, 1.5], [65, 0.5], [65, 1], [69, 1], [67, 1.5], [65, 0.5], [67, 1], [69, 1], [65, 1.5], [65, 0.5], [69, 1], [72, 1], [74, 3]]) {
      this.tone({ at, type: 'triangle', freq: n(m), peak: 0.055, attack: 0.03, decay: l * b * 1.1 });
      at += l * b;
    }
  }
  heart(danger, now) {
    if (danger <= 0 || now < this.beatAt) return false;
    this.beatAt = now + 1.05 - danger * 0.65;
    this.tone({ freq: 62, to: 38, peak: 0.12 + danger * 0.4, decay: 0.12 });
    this.tone({ at: 0.15, freq: 54, to: 36, peak: 0.08 + danger * 0.28, decay: 0.12 });
    return true;
  }
}

// 任意のマイクモード。音量だけを見て、録音も送信もしない
export class Mic {
  constructor() { this.on = false; this.floor = 0.012; this.level = 0; }
  async start(ctx) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    });
    this.node = ctx.createMediaStreamSource(this.stream);
    this.an = ctx.createAnalyser();
    this.an.fftSize = 1024;
    this.node.connect(this.an);
    this.data = new Float32Array(1024);
    this.on = true;
  }
  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.node?.disconnect();
    this.on = false;
  }
  // 0 なら静か。部屋の環境音には自動で慣れる
  read() {
    if (!this.on) return 0;
    this.an.getFloatTimeDomainData(this.data);
    let s = 0;
    for (const v of this.data) s += v * v;
    const rms = Math.sqrt(s / this.data.length);
    this.floor += (rms - this.floor) * (rms < this.floor ? 0.05 : 0.0015);
    const limit = Math.max(0.03, this.floor * 3.2);
    this.level = rms / limit;
    return rms > limit ? Math.min(1, (rms - limit) / 0.18) : 0;
  }
}
