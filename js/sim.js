// ゲームのルールだけを持つ層。描画も音も知らないので、Node でもそのまま動く。
export const TILE = 48;
export const SPEED = { quiet: 68, walk: 122, run: 208 };
const R = 13;
const CATCH = 25;
const SOLID = new Set(['#', 'S', 'T', 'C', 'B', 'N']);
const OPAQUE = new Set(['#', 'S']);

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(map) {
    this.map = map;
    this.h = map.length;
    this.w = map[0].length;
    this.pw = this.w * TILE;
    this.ph = this.h * TILE;
  }
  at(tx, ty) { return this.map[ty]?.[tx] ?? '#'; }
  atPx(x, y) { return this.at(Math.floor(x / TILE), Math.floor(y / TILE)); }
  solid(tx, ty) { return SOLID.has(this.at(tx, ty)); }
  center(tx, ty) { return { x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE }; }
  find(ch) {
    const out = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++)
      if (this.at(x, y) === ch) out.push({ tx: x, ty: y, ...this.center(x, y) });
    return out;
  }
  // 同じ文字のタイルを大きな長方形にまとめる
  rects(ch) {
    const used = new Set(), out = [];
    const ok = (x, y) => this.at(x, y) === ch && !used.has(y * this.w + x);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!ok(x, y)) continue;
      let w = 1, h = 1;
      while (x + w < this.w && ok(x + w, y)) w++;
      const rowOk = (yy) => { for (let i = 0; i < w; i++) if (!ok(x + i, yy)) return false; return true; };
      while (y + h < this.h && rowOk(y + h)) h++;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used.add((y + j) * this.w + x + i);
      out.push({ x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE });
    }
    return out;
  }
  sees(a, b) {
    const d = dist(a, b), n = Math.ceil(d / 7);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (OPAQUE.has(this.atPx(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t))) return false;
    }
    return true;
  }
  walkable(a, b) {
    const d = dist(a, b);
    if (d < 1) return true;
    const nx = (-(b.y - a.y) / d) * (R + 1), ny = ((b.x - a.x) / d) * (R + 1);
    const n = Math.ceil(d / 9);
    for (let i = 0; i <= n; i++) {
      const x = a.x + ((b.x - a.x) * i) / n, y = a.y + ((b.y - a.y) * i) / n;
      if (SOLID.has(this.atPx(x + nx, y + ny)) || SOLID.has(this.atPx(x - nx, y - ny))) return false;
    }
    return true;
  }
  push(e, r = R) {
    const tx = Math.floor(e.x / TILE), ty = Math.floor(e.y / TILE);
    for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
      if (!this.solid(x, y)) continue;
      const cx = clamp(e.x, x * TILE, (x + 1) * TILE), cy = clamp(e.y, y * TILE, (y + 1) * TILE);
      const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
      if (d > 0 && d < r) { e.x = cx + (dx / d) * r; e.y = cy + (dy / d) * r; }
    }
  }
  // 幅優先の距離表。avoid は通りたくないタイル
  field(goal, avoid) {
    const f = new Int32Array(this.w * this.h).fill(-1);
    const gx = Math.floor(goal.x / TILE), gy = Math.floor(goal.y / TILE);
    const q = [gy * this.w + gx];
    f[q[0]] = 0;
    for (let i = 0; i < q.length; i++) {
      const c = q[i], x = c % this.w, y = (c / this.w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (y + dy) * this.w + x + dx;
        if (this.solid(x + dx, y + dy) || f[n] >= 0 || avoid?.has(n)) continue;
        f[n] = f[c] + 1;
        q.push(n);
      }
    }
    return f;
  }
  // goal へ向かうために、いま目指すべき点
  next(from, goal, avoid) {
    if (!avoid?.size && this.walkable(from, goal)) return goal;
    let f = this.field(goal, avoid);
    let x = Math.floor(from.x / TILE), y = Math.floor(from.y / TILE);
    if (f[y * this.w + x] < 0) f = this.field(goal);
    if (f[y * this.w + x] <= 0) return goal;
    let target = null;
    for (let i = 0; i < 6; i++) {
      let best = null, bv = f[y * this.w + x];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const v = f[(y + dy) * this.w + x + dx];
        if (v >= 0 && v < bv) { bv = v; best = [x + dx, y + dy]; }
      }
      if (!best) break;
      [x, y] = best;
      const c = this.center(x, y);
      if (!target || this.walkable(from, c)) target = c; else break;
    }
    return target ?? goal;
  }
}

export class Game {
  constructor(stage, seed = 1, demo = false) {
    this.stage = stage;
    this.demo = demo;
    this.rand = rng(seed);
    this.world = new World(stage.map);
    this.t = 0;
    this.over = null;            // 'clear' | 'caught' | 'ejected'
    this.anger = 0;
    this.peakAnger = 0;
    this.lastNoise = -9;
    this.marks = 0;
    this.erasers = 3;
    this.events = [];
    const p = this.world.find('P')[0];
    this.player = { x: p.x, y: p.y, dir: 0, mode: 'still', stride: 0, tile: '', phase: 0 };
    this.piles = this.world.find('p').map((q) => ({ x: q.x, y: q.y, tx: q.tx, ty: q.ty, fallen: false }));
    this.readers = this.world.find('N').map((q) => ({ x: q.x, y: q.y, stare: 0 }));
    this.onis = [];
    const spots = this.world.find('O');
    for (let i = 0; i < stage.onis; i++) this.addOni(spots[i % spots.length]);
    const l = this.world.find('L')[0];
    this.lib = { x: l.x, y: l.y, home: { x: l.x, y: l.y }, dir: Math.PI / 2, state: 'seat', wait: 0, goal: null, phase: 0, shush: 0 };
    this.mask = { active: false, warn: false, at: stage.mask.first, until: 0 };
    this.sneeze = null;          // {t, hold}
    this.phone = null;           // {t, ring, rings, hold}
    this.sneezeIn = stage.sneezeEvery * (0.7 + this.rand() * 0.3);
    this.phoneIn = stage.phoneEvery ? stage.phoneEvery * (0.5 + this.rand() * 0.3) : Infinity;
    this.fly = [];
    this.nextOni = stage.addOniEvery ?? Infinity;
    this.mark = null;
    this.micAt = -9;
    this.scoldAt = -9;
    this.placeMark();
  }

  get left() { return Math.max(0, this.stage.time - this.t); }

  say(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  addOni(at) {
    this.onis.push({
      x: at.x, y: at.y, dir: Math.PI / 2, state: 'patrol', goal: null, target: null, think: 0,
      notice: 0, lost: 0, wait: 0, stride: 0, phase: 0, moving: false, tame: false,
      seen: { x: at.x, y: at.y }, id: this.onis.length,
    });
  }

  freeTile(ok) {
    const w = this.world;
    for (let i = 0; i < 300; i++) {
      const tx = 1 + Math.floor(this.rand() * (w.w - 2)), ty = 1 + Math.floor(this.rand() * (w.h - 2));
      if (w.solid(tx, ty) || w.at(tx, ty) === 'p') continue;
      const c = w.center(tx, ty);
      if (!ok || ok(c)) return c;
    }
    return w.center(1, 1);
  }

  placeMark() {
    this.mark = this.freeTile((c) => {
      const d = dist(c, this.player);
      return d > 260 && d < 700 && !this.piles.some((p) => dist(p, c) < 40);
    });
  }

  // 音を出す。cost はうるささ、radius は鬼に届く距離
  noise(x, y, radius, cost, word, src) {
    const pos = { x, y };
    if (this.mask.active) {
      this.say('noise', { x, y, radius, cost, word, src, masked: true });
      return 0;
    }
    let near = dist(pos, this.lib) / 620;
    for (const r of this.readers) near = Math.min(near, 0.15 + dist(pos, r) / 620);
    const gain = cost * (0.35 + 0.65 * (1 - clamp(near, 0, 1)));
    if (!this.demo) {
      const before = this.anger;
      this.anger = Math.min(100, this.anger + gain);
      this.peakAnger = Math.max(this.peakAnger, this.anger);
      if (cost > 1) this.lastNoise = this.t;
      if (before < 50 && this.anger >= 50) this.shush();
      else if (before < 80 && this.anger >= 80) this.shush();
    }
    if (cost >= 6) {
      for (const r of this.readers) if (dist(r, pos) < radius) r.stare = 1.8;
      this.callLibrarian(pos);
    }
    for (const o of this.onis) {
      if (o.state === 'scolded' || o.state === 'chase' || dist(o, pos) > radius) continue;
      if (o.state !== 'hear') this.say('oniHear', { x: o.x, y: o.y });
      o.state = 'hear';
      o.goal = this.reach(pos);
      o.think = 0;
    }
    this.say('noise', { x, y, radius, cost, gain, word, src, masked: false });
    return gain;
  }

  reach(pos) {
    if (!SOLID.has(this.world.atPx(pos.x, pos.y))) return { x: pos.x, y: pos.y };
    let best = null, bd = Infinity;
    const tx = Math.floor(pos.x / TILE), ty = Math.floor(pos.y / TILE);
    for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) {
      if (this.world.solid(x, y)) continue;
      const c = this.world.center(x, y), d = dist(c, pos);
      if (d < bd) { bd = d; best = c; }
    }
    return best ?? { ...this.lib.home };
  }

  shush() {
    this.lib.shush = 1.6;
    this.say('shush', { x: this.lib.x, y: this.lib.y });
  }

  callLibrarian(pos) {
    this.lib.state = 'go';
    this.lib.goal = this.reach(pos);
  }

  micNoise(level) {
    if (this.over || this.t - this.micAt < 0.7) return;
    this.micAt = this.t;
    const p = this.player;
    this.noise(p.x, p.y, 220 + 520 * level, 5 + 18 * level, level > 0.5 ? '現実の声！' : '現実の音…', 'mic');
  }

  throwEraser(at) {
    if (this.erasers <= 0 || this.over) return;
    this.erasers--;
    const p = this.player;
    const a = at ? Math.atan2(at.y - p.y, at.x - p.x) : p.dir;
    const max = at ? clamp(dist(at, p), 50, 290) : 240;
    let d = 0;
    // 机や棚に当たったらその手前に落ちる
    while (d < max && !SOLID.has(this.world.atPx(p.x + Math.cos(a) * (d + 8), p.y + Math.sin(a) * (d + 8)))) d += 6;
    this.fly.push({ x0: p.x, y0: p.y, x1: p.x + Math.cos(a) * d, y1: p.y + Math.sin(a) * d, t: 0, dur: 0.25 + d / 700, landed: false });
    this.say('throw');
  }

  update(dt, input) {
    if (this.over) return;
    this.t += dt;
    this.updateMask();
    if (!this.demo) {
      this.updatePlayer(dt, input);
      this.updateBody(dt, input);
    }
    for (const f of this.fly) {
      f.t += dt;
      if (!f.landed && f.t >= f.dur) {
        f.landed = true;
        this.noise(f.x1, f.y1, 330, 4, 'コトン', 'eraser');
      }
    }
    this.fly = this.fly.filter((f) => f.t < f.dur + 6);
    this.updateLibrarian(dt);
    for (const o of this.onis) this.updateOni(o, dt);
    for (const r of this.readers) r.stare = Math.max(0, r.stare - dt);
    if (this.demo) return;

    if (this.t - this.lastNoise > 1.2) this.anger = Math.max(0, this.anger - 2.6 * dt);
    if (this.t >= this.nextOni && this.onis.length < this.stage.maxOnis) {
      this.nextOni += this.stage.addOniEvery;
      const spots = this.world.find('O').sort((a, b) => dist(b, this.player) - dist(a, this.player));
      this.addOni(spots[0]);
      this.say('newOni');
    }
    if (!this.over && this.anger >= 100) this.end('ejected');
    if (!this.over && this.left <= 0) this.end('clear');
  }

  end(how) { this.over = how; this.say('over', { how }); }

  updateMask() {
    const m = this.mask, c = this.stage.mask;
    if (m.active) {
      if (this.t >= m.until) {
        m.active = false;
        m.at = m.start + c.every + (c.jitter ? this.rand() * c.jitter : 0);
        this.say('maskEnd', { kind: c.kind });
      }
    } else if (this.t >= m.at) {
      m.active = true; m.warn = false; m.start = this.t; m.until = this.t + c.dur;
      this.say('maskStart', { kind: c.kind, dur: c.dur });
    } else if (!m.warn && this.t >= m.at - c.warn) {
      m.warn = true;
      this.say('maskWarn', { kind: c.kind, warn: c.warn });
    }
  }

  updatePlayer(dt, input) {
    const p = this.player, w = this.world;
    const len = Math.hypot(input.mx, input.my);
    const moving = len > 0.15;
    p.mode = !moving ? (input.quiet ? 'hush' : 'still') : input.quiet ? 'quiet' : input.run ? 'run' : 'walk';
    if (moving) {
      p.dir = Math.atan2(input.my, input.mx);
      const v = SPEED[p.mode] * dt, ox = p.x, oy = p.y;
      p.x += (input.mx / len) * v;
      p.y += (input.my / len) * v;
      w.push(p); w.push(p);
      const d = Math.hypot(p.x - ox, p.y - oy);
      p.stride += d;
      p.phase += d / 15;
      const span = p.mode === 'run' ? 58 : p.mode === 'walk' ? 46 : 34;
      if (p.stride >= span) {
        p.stride = 0;
        if (p.mode === 'run') this.noise(p.x, p.y, 320, 2.5, 'ダッ', 'step');
        else if (p.mode === 'walk') this.noise(p.x, p.y, 84, 0.25, '', 'step');
        else this.say('tiptoe', { x: p.x, y: p.y });
      }
    }
    const key = `${Math.floor(p.x / TILE)},${Math.floor(p.y / TILE)}`;
    if (key !== p.tile) {
      p.tile = key;
      if (w.atPx(p.x, p.y) === 'c' && this.t > 0.2) {
        if (p.mode === 'run') this.noise(p.x, p.y, 430, 11, 'ギシィッ！', 'creak');
        else if (p.mode === 'walk') this.noise(p.x, p.y, 270, 7, 'ミシッ', 'creak');
        else this.noise(p.x, p.y, 95, 1.2, 'ミ…', 'creak');
      }
    }
    if (moving && p.mode !== 'quiet') {
      for (const q of this.piles) {
        if (!q.fallen && dist(q, p) < 27) {
          q.fallen = true;
          this.noise(q.x, q.y, 900, 32, 'ドサドサッ！！', 'pile');
        }
      }
    }
    if (dist(this.mark, p) < 30) {
      this.marks++;
      const bonus = this.marks % 3 === 0;
      if (bonus) this.erasers++;
      this.say('mark', { x: this.mark.x, y: this.mark.y, bonus });
      this.placeMark();
    }
  }

  // くしゃみとスマホ
  updateBody(dt, input) {
    const p = this.player;
    if (this.sneeze) {
      const s = this.sneeze;
      s.t -= dt;
      if (input.quiet) s.hold += dt;
      if (s.hold >= s.need) { this.sneeze = null; this.say('held', { x: p.x, y: p.y }); }
      else if (s.t <= 0) {
        this.sneeze = null;
        this.noise(p.x, p.y, 640, 25, 'へっくしゅん！', 'sneeze');
      }
      if (!this.sneeze) this.sneezeIn = this.stage.sneezeEvery * (0.75 + this.rand() * 0.5);
    } else {
      const dusty = this.world.atPx(p.x, p.y) === 'd';
      this.sneezeIn -= dt * (dusty ? 7 : 1);
      if (this.sneezeIn <= 0 && !this.phone && this.left > 5) {
        this.sneeze = { t: 3.2, hold: 0, need: 1.5 };
        this.say('sneezeWarn');
      }
    }
    if (this.phone) {
      const f = this.phone;
      f.ring -= dt;
      f.hold = input.quiet && p.mode === 'hush' ? f.hold + dt : 0;
      if (f.hold >= f.need) { this.phone = null; this.say('silenced', { x: p.x, y: p.y }); }
      else if (f.ring <= 0) {
        f.ring = 1.2;
        this.noise(p.x, p.y, 380, 8, 'ブブブブ', 'phone');
        if (++f.rings >= 5) this.phone = null;
      }
      if (!this.phone) this.phoneIn = this.stage.phoneEvery * (0.75 + this.rand() * 0.5);
    } else {
      this.phoneIn -= dt;
      if (this.phoneIn <= 0 && !this.sneeze && this.left > 6) {
        this.phone = { ring: 2, rings: 0, hold: 0, need: 0.8 };
        this.say('phoneWarn');
      }
    }
  }

  walk(e, goal, speed, dt, avoid) {
    if (!e.target || (e.think -= dt) <= 0 || dist(e, e.target) < 5) {
      e.target = this.world.next(e, goal, avoid);
      e.think = 0.2;
    }
    const d = dist(e, e.target);
    if (d < 1) return;
    const a = Math.atan2(e.target.y - e.y, e.target.x - e.x);
    e.dir += clamp(angDiff(a, e.dir), -9 * dt, 9 * dt);
    const v = Math.min(d, speed * dt);
    e.x += Math.cos(a) * v; e.y += Math.sin(a) * v;
    this.world.push(e);
    e.phase += v / 15;
  }

  pileTiles() {
    return new Set(this.piles.filter((p) => !p.fallen).map((p) => p.ty * this.world.w + p.tx));
  }

  updateLibrarian(dt) {
    const l = this.lib, p = this.player;
    l.shush = Math.max(0, l.shush - dt);
    if (l.state === 'go') {
      if (dist(l, l.goal) > 60 || !this.world.sees(l, l.goal)) this.walk(l, l.goal, 98, dt, this.pileTiles());
      else { l.state = 'look'; l.wait = 3.2; }
    } else if (l.state === 'look') {
      l.wait -= dt;
      l.dir += Math.sin(l.wait * 2.4) * 1.6 * dt;
      if (l.wait <= 0) { l.state = 'back'; l.target = null; }
    } else if (l.state === 'back') {
      if (dist(l, l.home) > 6) this.walk(l, l.home, 78, dt, this.pileTiles());
      else { l.state = 'seat'; l.dir = Math.PI / 2; }
    }
    // 走っているところを見られる
    if (!this.demo && !this.mask.active && p.mode === 'run' && dist(l, p) < 230 && this.world.sees(l, p)) {
      this.anger = Math.min(100, this.anger + 9 * dt);
      this.peakAnger = Math.max(this.peakAnger, this.anger);
      this.lastNoise = this.t;
      if (this.t - this.scoldAt > 2.5) {
        this.scoldAt = this.t;
        l.dir = Math.atan2(p.y - l.y, p.x - l.x);
        this.say('noRun', { x: l.x, y: l.y });
      }
    }
  }

  canSee(o) {
    const p = this.player, d = dist(o, p);
    if (this.demo || d > 340) return false;
    const inCone = Math.abs(angDiff(Math.atan2(p.y - o.y, p.x - o.x), o.dir)) < 0.95;
    return (inCone || d < 58) && this.world.sees(o, p);
  }

  updateOni(o, dt) {
    const p = this.player, ox = o.x, oy = o.y;
    const sees = this.canSee(o);
    // 鬼も司書の前では走れない
    o.tame = dist(o, this.lib) < 170 && this.world.sees(o, this.lib);
    const ramp = this.stage.time === Infinity ? Math.min(20, this.t / 10) : 0;

    if (o.state === 'scolded') {
      o.wait -= dt;
      if (o.wait <= 0) { o.state = 'patrol'; o.goal = null; }
      return;
    }
    if (o.state !== 'chase') {
      o.notice = clamp(o.notice + (sees ? dt : -dt * 0.7), 0, 0.42);
      if (o.notice >= 0.42) {
        o.state = 'chase'; o.lost = 0; o.think = 0; o.notice = 0;
        this.say('spotted', { x: o.x, y: o.y, id: o.id });
      }
    }
    if (o.state === 'chase') {
      if (sees) { o.lost = 0; o.seen = { x: p.x, y: p.y }; }
      else if ((o.lost += dt) < 0.55) o.seen = { x: p.x, y: p.y };
      const goal = this.reach(o.seen);
      this.walk(o, goal, o.tame ? 92 : this.stage.chase + ramp, dt);
      if (!sees && dist(o, goal) < 14) { o.state = 'search'; o.wait = 2.4; this.say('lost', { x: o.x, y: o.y }); }
      else if (o.lost > 5) { o.state = 'search'; o.wait = 1.5; }
      for (const q of this.piles) {
        if (!q.fallen && dist(q, o) < 24) {
          q.fallen = true;
          o.state = 'scolded'; o.wait = 5; o.target = null;
          this.say('noise', { x: q.x, y: q.y, radius: 900, cost: 32, word: 'ドサドサッ！！', src: 'oniPile', masked: false });
          this.say('oniScolded', { x: o.x, y: o.y });
          this.callLibrarian(q);
          for (const r of this.readers) r.stare = 1.8;
          break;
        }
      }
    } else if (o.state === 'hear') {
      this.walk(o, o.goal, 118, dt, this.pileTiles());
      if (dist(o, o.goal) < 18) { o.state = 'search'; o.wait = 2.2; }
    } else if (o.state === 'search') {
      o.wait -= dt;
      o.dir += Math.sin(o.wait * 2.6) * 3.4 * dt;
      if (o.wait <= 0) { o.state = 'patrol'; o.goal = null; }
    } else {
      if (!o.goal || dist(o, o.goal) < 16) {
        // なんとなくプレイヤーのいるほうへ寄ってくる
        const close = !this.demo && this.rand() < 0.65;
        o.goal = this.freeTile(close ? (c) => dist(c, p) < 330 : null);
        o.target = null;
      }
      this.walk(o, o.goal, 92, dt, this.pileTiles());
    }

    const moved = Math.hypot(o.x - ox, o.y - oy);
    o.moving = moved > 0.2;
    o.stride += moved;
    if (o.stride > (o.state === 'chase' ? 52 : 44)) {
      o.stride = 0;
      this.say('oniStep', { x: o.x, y: o.y, chase: o.state === 'chase' && !o.tame, d: dist(o, p) });
    }
    if (!this.demo && !this.over && dist(o, p) < CATCH && this.world.sees(o, p)) {
      this.catcher = o;
      this.end('caught');
    }
  }
}

export function starsFor(game) {
  if (game.over !== 'clear') return 0;
  return 1 + (game.peakAnger < 50 ? 1 : 0) + (game.marks >= 5 ? 1 : 0);
}
