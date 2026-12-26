import { TILE as T } from './sim.js';

// 館内図として描く。黒は図書館と他人、青は自分と自分の音。
const TAU = Math.PI * 2;
const FONT = '"BIZ UDPGothic", "Hiragino Sans", "Noto Sans JP", sans-serif';
const INKS = {
  day: { paper: [244, 246, 245], ink: [20, 24, 28], sound: [31, 69, 255] },
  dusk: { paper: [222, 227, 228], ink: [20, 24, 28], sound: [31, 69, 255] },
  night: { paper: [17, 21, 26], ink: [230, 234, 236], sound: [125, 151, 255] },
  mask: { paper: [31, 69, 255], ink: [255, 255, 255], sound: [214, 222, 255] },
};
// 日本十進分類法の綱目から
const SHELVES = [['010', '図書館'], ['070', '新聞'], ['120', '東洋思想'], ['140', '心理学'], ['160', '宗教'], ['210', '日本史'], ['230', 'ヨーロッパ史'], ['290', '地理'],
  ['310', '政治'], ['330', '経済'], ['370', '教育'], ['380', '民俗学'], ['410', '数学'], ['430', '化学'], ['440', '天文学'], ['450', '地球科学'], ['470', '植物学'],
  ['480', '動物学'], ['490', '医学'], ['520', '建築学'], ['540', '電気工学'], ['590', '家政学'], ['620', '園芸'], ['680', '交通'], ['720', '絵画'], ['740', '写真'],
  ['760', '音楽'], ['780', 'スポーツ'], ['790', '娯楽'], ['810', '日本語'], ['830', '英語'], ['910', '日本文学'], ['920', '中国文学'], ['930', '英米文学'], ['950', 'フランス文学'], ['980', 'ロシア文学']];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

export class Renderer {
  constructor(el) {
    this.el = el;
    this.c = this.main = el.getContext('2d');
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.fx = [];
    this.tint('day', 0, 0);
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.el.width = this.w * this.dpr; this.el.height = this.h * this.dpr;
    this.base = clamp(Math.min(this.w / 940, this.h / 640), 0.82, 1.9);
  }

  tint(look, mask, flash) {
    let p = INKS[look];
    const to = (q, t) => { p = { paper: mix(p.paper, q.paper, t), ink: mix(p.ink, q.ink, t), sound: mix(p.sound, q.sound, t) }; };
    if (flash > 0) to(INKS.day, flash);
    if (mask > 0) to(INKS.mask, mask);
    this.p = p;
  }
  // 色は 'ink' 'paper' 'sound' の3つだけ
  col(name, a = 1) { return `rgba(${this.p[name].map(Math.round).join(',')},${a})`; }

  setGame(g) {
    this.g = g;
    this.fx = []; this.alpha = new Map();
    this.shake = 0; this.flash = 0; this.mask = 0; this.gaze = g.player; this.reviewAt = null;
    this.cam = null;
    const w = g.world;
    this.shelves = w.rects('S').sort((a, b) => a.y - b.y || a.x - b.x);
    this.tables = w.rects('T'); this.counters = w.rects('C');
    this.plan(w);
  }

  // 動かない線は一度だけ組み立てる
  plan(w) {
    const wall = new Path2D(), glass = new Path2D(), fine = new Path2D(), planks = new Path2D(), dust = new Path2D(), body = new Path2D(), desk = new Path2D();
    const x0 = T, y0 = T, x1 = w.pw - T, y1 = w.ph - T, t = 11;
    const span = (ax, ay, bx, by, n) => { // 窓で区切られた壁
      const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
      const seg = (a, b, win) => {
        const x = ax + ux * a, y = ay + uy * a, l = b - a, W = ux ? l : t, H = ux ? t : l;
        if (!win) wall.rect(x, y, W, H);
        else { glass.rect(x, y, W, H); if (ux) { glass.moveTo(x, y + t / 2); glass.lineTo(x + l, y + t / 2); } else { glass.moveTo(x + t / 2, y); glass.lineTo(x + t / 2, y + l); } }
      };
      const step = len / n;
      for (let i = 0; i < n; i++) { seg(i * step, (i + 0.3) * step); seg((i + 0.3) * step, (i + 0.7) * step, true); seg((i + 0.7) * step, (i + 1) * step); }
    };
    span(x0 - t, y0 - t, x1 + t, y0 - t, 7); span(x0 - t, y1, x1 + t, y1, 7);
    span(x0 - t, y0, x0 - t, y1, 4); span(x1, y0, x1, y1, 4);
    for (let ty = 1; ty < w.h - 1; ty++) for (let tx = 1; tx < w.w - 1; tx++) {
      const x = tx * T, y = ty * T, ch = w.at(tx, ty);
      if (tx > 1 && ty > 1) { fine.moveTo(x - 3, y); fine.lineTo(x + 3, y); fine.moveTo(x, y - 3); fine.lineTo(x, y + 3); }
      if (ch === 'c') this.planks(planks, x, y);
      if (ch === 'd') this.dust(dust, x, y);
    }
    for (const r of this.shelves) {
      body.rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      const wide = r.w >= r.h;
      if (wide) { fine.moveTo(r.x + 2, r.y + r.h / 2); fine.lineTo(r.x + r.w - 2, r.y + r.h / 2); for (let x = r.x + 24; x < r.x + r.w - 4; x += 24) { fine.moveTo(x, r.y + 2); fine.lineTo(x, r.y + r.h - 2); } }
      else { fine.moveTo(r.x + r.w / 2, r.y + 2); fine.lineTo(r.x + r.w / 2, r.y + r.h - 2); for (let y = r.y + 24; y < r.y + r.h - 4; y += 24) { fine.moveTo(r.x + 2, y); fine.lineTo(r.x + r.w - 2, y); } }
    }
    for (const r of this.tables) desk.roundRect(r.x + 2, r.y + 3, r.w - 4, r.h - 6, 7);
    for (const r of this.counters) { desk.rect(r.x + 2, r.y + 3, r.w - 4, r.h - 6); desk.rect(r.x + 7, r.y + 8, r.w - 14, r.h - 16); }
    for (const p of w.find('B')) {
      desk.moveTo(p.x + 19, p.y); desk.arc(p.x, p.y, 19, 0, TAU);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; desk.moveTo(p.x, p.y); desk.quadraticCurveTo(p.x + Math.cos(a + 0.4) * 11, p.y + Math.sin(a + 0.4) * 11, p.x + Math.cos(a) * 17, p.y + Math.sin(a) * 17); }
    }
    this.paths = { wall, glass, fine, planks, dust, body, desk };
  }
  planks(p, x, y) {
    p.rect(x + 3, y + 3, T - 6, T - 6);
    for (let i = 1; i < 6; i++) { p.moveTo(x + 3, y + 3 + i * 7); p.lineTo(x + T - 3, y + 3 + i * 7); }
    for (let i = 0; i < 6; i++) { const jx = x + 12 + ((i * 17) % 26); p.moveTo(jx, y + 3 + i * 7); p.lineTo(jx, y + 10 + i * 7); }
  }
  dust(p, x, y) {
    for (let i = 0; i < 34; i++) {
      const dx = x + 3 + hash(i + x) * (T - 6), dy = y + 3 + hash(i * 3 + y + 5) * (T - 6), r = 0.7 + hash(i * 7) * 1.1;
      p.moveTo(dx + r, dy); p.arc(dx, dy, r, 0, TAU);
    }
  }

  toWorld(sx, sy) { return { x: this.vx + sx / this.zoom, y: this.vy + sy / this.zoom }; }
  add(e) { this.fx.push({ t: 0, life: 1, ...e }); }
  jolt(v) { if (!this.calm) this.shake = Math.max(this.shake, v); }

  // view.area は図面を見せる画面上の範囲 [x, y, w, h]
  aim(dt, view) {
    const { g } = this, W = g.world, [ax, ay, aw, ah] = view.area;
    let to;
    if (view.review) to = { z: Math.min(aw / (W.pw - T), ah / (W.ph - T)), x: W.pw / 2, y: W.ph / 2 };
    else {
      const f = view.demo ? { x: g.onis[0].x, y: g.onis[0].y } : g.player;
      const fit = (c, v, size) => (v >= size ? size / 2 : clamp(c, v / 2, size - v / 2));
      to = { z: this.base, x: fit(f.x, aw / this.base, W.pw), y: fit(f.y, ah / this.base, W.ph) };
    }
    Object.assign(to, { ox: ax + aw / 2, oy: ay + ah / 2 });
    if (!this.cam) this.cam = { ...to };
    const k = view.review && this.calm ? 1 : 1 - Math.exp(-dt * (view.review ? 4 : view.demo ? 1.5 : 7));
    for (const i in to) this.cam[i] += (to[i] - this.cam[i]) * k;
    this.zoom = this.cam.z;
    this.vx = this.cam.x - this.cam.ox / this.zoom; this.vy = this.cam.y - this.cam.oy / this.zoom;
  }

  draw(dt, view) {
    const { g, dpr } = this, c = this.c, W = g.world;
    this.aim(dt, view);
    const z = this.zoom;
    this.mask += ((g.mask.active && !g.over ? 1 : 0) - this.mask) * (1 - Math.exp(-dt * 9));
    this.flash = Math.max(0, this.flash - dt * 1.1);
    this.tint(view.demo ? 'day' : g.stage.look, this.mask, Math.min(1, this.flash * 1.5) * (this.calm ? 0.25 : 1));
    this.shake = Math.max(0, this.shake - dt * 22);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    const world = () => c.setTransform(dpr * z, 0, 0, dpr * z, (-this.vx * z + sx) * dpr, (-this.vy * z + sy) * dpr);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = this.col('paper'); c.fillRect(0, 0, this.el.width, this.el.height);
    world();

    const { wall, glass, fine, planks, dust, body, desk } = this.paths;
    const line = (p, a, lw) => { c.strokeStyle = this.col('ink', a); c.lineWidth = lw; c.stroke(p); };
    line(planks, 0.75, 1.1);
    c.fillStyle = this.col('ink', 0.7); c.fill(dust);

    if (!view.demo && !view.review) this.unseen(g.player);
    for (const o of g.onis) {
      const vis = view.demo || g.over || W.sees(g.player, o);
      this.alpha.set(o, clamp((this.alpha.get(o) ?? 0) + (vis ? dt * 7 : -dt * 3.5), 0, 1));
      if (!view.review && o.state !== 'scolded') this.cone(o, this.alpha.get(o));
    }

    c.fillStyle = this.col('paper'); c.fill(body); c.fill(desk);
    c.fillStyle = this.col('ink', 0.1); c.fill(body);
    line(fine, 0.26, 0.9);
    line(body, 1, 1.8); line(desk, 1, 1.4);
    c.fillStyle = this.col('ink'); c.fill(wall); line(glass, 1, 1.2);
    this.labels();

    for (const p of g.piles) this.pile(p, !view.demo && !view.review && g.player.mode !== 'quiet' && Math.hypot(g.player.x - p.x, g.player.y - p.y) < 95);
    for (const r of g.readers) this.reader(r);
    if (view.review) this.route(dt, view.log);
    this.librarian(g.lib.x, g.lib.y);
    for (const f of g.fly) this.eraser(f);
    if (!view.demo) {
      if (!view.review) this.bookmark(g.mark.x, g.mark.y, view.now);
      for (const o of g.onis) { c.globalAlpha = this.alpha.get(o); this.oni(o.x, o.y, o.state); c.globalAlpha = 1; }
      if (this.g.stage.look === 'night' && !g.over) this.gloom(g.player);
      this.player(g, view);
    } else for (const o of g.onis) this.oni(o.x, o.y, o.state);
    this.effects(dt);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!view.demo && !view.review) this.edges(view);
  }

  text(s, x, y, size, color = 'ink', { bold = true, halo = 4, align = 'center', a = 1 } = {}) {
    const c = this.c;
    c.font = `${bold ? 700 : 400} ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
    if (halo) { c.strokeStyle = this.col('paper', a); c.lineWidth = halo; c.strokeText(s, x, y); }
    c.fillStyle = this.col(color, a); c.fillText(s, x, y);
  }
  disc(x, y, r, fill, stroke, lw = 2) {
    const c = this.c;
    c.beginPath(); c.arc(x, y, r, 0, TAU);
    if (fill) { c.fillStyle = this.col(fill); c.fill(); }
    if (stroke) { c.strokeStyle = this.col(stroke); c.lineWidth = lw; c.stroke(); }
  }

  labels() {
    const c = this.c;
    this.shelves.forEach((r, i) => {
      const [no, name] = SHELVES[Math.floor((i * SHELVES.length) / this.shelves.length)];
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2 + 0.5, long = r.w > T * 3;
      const w = long ? 44 + name.length * 13 : 34;
      if (r.w < T * 2) { c.fillStyle = this.col('paper'); c.fillRect(cx - 15, cy - 9, 30, 18); this.text(no, cx, cy, 13, 'ink', { halo: 0 }); return; }
      c.fillStyle = this.col('paper'); c.fillRect(cx - w / 2 - 4, cy - 10, w + 8, 20);
      if (long) { this.text(no, cx - w / 2, cy, 15, 'ink', { halo: 0, align: 'left' }); this.text(name, cx - w / 2 + 38, cy, 12, 'ink', { halo: 0, align: 'left', bold: false }); }
      else this.text(no, cx, cy, 15, 'ink', { halo: 0 });
    });
    for (const r of this.tables) this.text('閲覧席', r.x + r.w / 2, r.y + r.h / 2, 12, 'ink', { halo: 0, bold: false });
    for (const r of this.counters) this.text('カウンター', r.x + r.w / 2, r.y + r.h / 2, 12, 'ink', { halo: 0 });
  }

  // 棚の向こうは見えない。製図のハッチングで示す
  unseen(p) {
    const { c } = this, far = 1900, area = new Path2D();
    for (const r of this.shelves) {
      const v = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = v[i], [bx, by] = v[(i + 1) % 4];
        const da = Math.hypot(ax - p.x, ay - p.y) || 1, db = Math.hypot(bx - p.x, by - p.y) || 1;
        const q = [[ax, ay], [bx, by], [bx + ((bx - p.x) / db) * far, by + ((by - p.y) / db) * far], [ax + ((ax - p.x) / da) * far, ay + ((ay - p.y) / da) * far]];
        if ((bx - ax) * (p.y - ay) - (by - ay) * (p.x - ax) > 0) q.reverse();
        area.moveTo(...q[0]); area.lineTo(...q[1]); area.lineTo(...q[2]); area.lineTo(...q[3]); area.closePath();
      }
    }
    const W = this.g.world;
    c.save();
    c.beginPath(); c.rect(T, T, W.pw - T * 2, W.ph - T * 2); c.clip();
    c.fillStyle = this.hatch(); c.fill(area);
    c.restore();
  }

  // 9px 間隔の斜線。毎フレーム線を引くと重いので、小さな模様にして塗る
  hatch() {
    const ink = this.p.ink.map(Math.round).join();
    if (this.hatchInk !== ink) {
      const n = 36, cv = Object.assign(document.createElement('canvas'), { width: n, height: n }), h = cv.getContext('2d');
      h.fillStyle = this.col('ink', 0.075); h.fillRect(0, 0, n, n);
      h.strokeStyle = this.col('ink', 0.17); h.lineWidth = 2.4; h.beginPath();
      for (const o of [-n, 0, n]) { h.moveTo(o - 4, -4); h.lineTo(o + n + 4, n + 4); }
      h.stroke();
      this.hatchFill = this.c.createPattern(cv, 'repeat');
      this.hatchFill.setTransform(new DOMMatrix().scale(9 / n));
      this.hatchInk = ink;
    }
    return this.hatchFill;
  }

  cone(o, a) {
    if (a <= 0) return;
    const { c, g } = this, hot = o.state === 'chase', half = 0.95, len = 250;
    c.beginPath(); c.moveTo(o.x, o.y);
    for (let i = 0; i <= 28; i++) {
      const t = o.dir - half + (2 * half * i) / 28, ux = Math.cos(t), uy = Math.sin(t);
      let d = 10;
      while (d < len) { const ch = g.world.atPx(o.x + ux * d, o.y + uy * d); if (ch === '#' || ch === 'S') break; d += 6; }
      c.lineTo(o.x + ux * d, o.y + uy * d);
    }
    c.closePath();
    c.fillStyle = this.col('ink', (hot ? 0.3 : o.state === 'patrol' ? 0.1 : 0.18) * a); c.fill();
    c.setLineDash(hot ? [] : [5, 4]); c.lineWidth = 1.1; c.strokeStyle = this.col('ink', 0.75 * a); c.stroke(); c.setLineDash([]);
  }

  // 夜の館内は手もとしか見えない
  gloom(p) {
    const { c } = this, k = 0.86 * (1 - Math.min(1, this.flash * 1.5)) * (1 - this.mask * 0.6);
    const gr = c.createRadialGradient(p.x, p.y, 130, p.x, p.y, 360);
    gr.addColorStop(0, this.col('paper', 0)); gr.addColorStop(1, this.col('paper', k));
    c.fillStyle = gr; c.fillRect(this.vx - 50, this.vy - 50, this.w / this.zoom + 100, this.h / this.zoom + 100);
  }

  // ---- 記号 ----
  player(g, view) {
    const { c } = this, p = g.player;
    this.you(p.x, p.y, p.dir, p.mode);
    if (view.review) return;
    if (g.t < 5) this.text('現在地', p.x, p.y + 27, 12, 'sound');
    const e = g.sneeze ?? g.phone;
    if (e && !g.over) {
      c.lineWidth = 5; c.strokeStyle = this.col('paper'); c.beginPath(); c.arc(p.x, p.y, 25, 0, TAU); c.stroke();
      c.lineWidth = 1.2; c.strokeStyle = this.col('sound'); c.stroke();
      c.lineWidth = 5; c.beginPath(); c.arc(p.x, p.y, 25, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(e.hold / e.need, 0, 1)); c.stroke();
      const j = this.calm ? 0 : Math.sin(view.now * 45) * 1.3;
      this.text(g.sneeze ? 'へ…へっ…' : 'ブ…ブブ…', p.x + j, p.y - 42, 18, 'sound');
    }
  }
  // 忍び足は輪郭だけ、走ると大きく塗りつぶす
  you(x, y, dir, mode) {
    const { c } = this, hush = mode === 'quiet' || mode === 'hush', r = mode === 'run' ? 11.5 : hush ? 8 : 9.5;
    c.save(); c.translate(x, y); c.rotate(dir);
    c.beginPath(); c.arc(0, 0, r, 0.62, TAU - 0.62); c.lineTo(r + 8, 0); c.closePath();
    c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = this.col('paper'); c.stroke();
    c.fillStyle = this.col(hush ? 'paper' : 'sound'); c.fill();
    c.lineWidth = 2.4; c.strokeStyle = this.col('sound'); c.stroke();
    c.restore();
  }
  oni(x, y, state) {
    const { c } = this, sad = state === 'scolded', r = state === 'chase' ? 15 : 13;
    c.beginPath();
    for (const s of [-1, 1]) { const q = [[2, 2 - r], [r * 0.82, -r - 7], [r * 0.95, -r * 0.25]]; if (s < 0) q.reverse(); q.forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](x + s * a, y + b)); c.closePath(); }
    c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU);
    c.lineJoin = 'round'; c.lineWidth = 5; c.strokeStyle = this.col('paper'); c.stroke();
    c.fillStyle = this.col(sad ? 'paper' : 'ink'); c.fill('nonzero');
    if (sad) { c.lineWidth = 1.6; c.strokeStyle = this.col('ink'); c.stroke(); }
    this.text('鬼', x, y + 0.5, r * 1.18, sad ? 'ink' : 'paper', { halo: 0 });
    const s = { chase: '発見！', hear: '音がした？', search: 'どこだ？', scolded: 'ごめんなさい' }[state];
    if (s && !this.g.over) this.text(s, x, y - 33, 13);
  }
  librarian(x, y) {
    const { c } = this;
    c.fillStyle = this.col('paper'); c.strokeStyle = this.col('ink'); c.lineWidth = 2;
    c.beginPath(); c.rect(x - 12, y - 12, 24, 24); c.fill(); c.stroke();
    this.text('司', x, y + 0.5, 15, 'ink', { halo: 0 });
  }
  reader(r) {
    const { c } = this, on = r.stare > 0;
    if (on) { // 視線が音のしたほうへ集まる
      c.strokeStyle = this.col('ink', Math.min(1, r.stare)); c.lineWidth = 1; c.beginPath(); c.moveTo(r.x, r.y); c.lineTo(this.gaze.x, this.gaze.y); c.stroke();
    }
    this.disc(r.x, r.y, on ? 10 : 9, on ? 'ink' : 'paper', 'ink', 1.4);
    this.disc(r.x, r.y, 3, on ? 'paper' : 'ink');
  }
  pile(p, warn) {
    const { c } = this;
    c.strokeStyle = this.col('ink'); c.lineWidth = 1.3; c.fillStyle = this.col('paper');
    const n = p.fallen ? 8 : 4;
    for (let i = 0; i < n; i++) {
      c.save();
      if (p.fallen) c.translate(p.x + (hash(i + p.x) - 0.5) * 44, p.y + (hash(i * 5 + p.y) - 0.5) * 36);
      else c.translate(p.x, p.y);
      c.rotate(p.fallen ? hash(i * 9) * TAU : i * 0.42 - 0.3);
      const s = p.fallen ? 1 : 1.75 - i * 0.24;
      c.beginPath(); c.rect(-8 * s, -6 * s, 16 * s, 12 * s); c.moveTo(-5.5 * s, -6 * s); c.lineTo(-5.5 * s, 6 * s);
      c.fill(); c.stroke(); c.restore();
    }
    if (warn && !p.fallen) this.text('そーっと', p.x, p.y - 27, 13);
  }
  bookmark(x, y, now) {
    const { c } = this, s = this.calm ? 1 : 1 + Math.sin(now * 3.4) * 0.07;
    c.save(); c.translate(x, y); c.scale(s, s);
    c.beginPath(); c.moveTo(-6, -13); c.lineTo(6, -13); c.lineTo(6, 13); c.lineTo(0, 7); c.lineTo(-6, 13); c.closePath();
    c.lineJoin = 'round'; c.lineWidth = 5; c.strokeStyle = this.col('paper'); c.stroke();
    c.fillStyle = this.col('sound'); c.fill(); c.restore();
  }
  eraser(f) {
    const { c } = this, t = Math.min(1, f.t / f.dur), x = f.x0 + (f.x1 - f.x0) * t, y = f.y0 + (f.y1 - f.y0) * t;
    if (t < 1) { c.setLineDash([3, 4]); c.strokeStyle = this.col('sound'); c.lineWidth = 1.2; c.beginPath(); c.moveTo(f.x0, f.y0); c.lineTo(x, y); c.stroke(); c.setLineDash([]); }
    c.save(); c.translate(x, y); c.rotate(0.5 + t * 6);
    c.fillStyle = this.col('paper'); c.strokeStyle = this.col('sound'); c.lineWidth = 1.5; c.beginPath(); c.rect(-7, -4, 14, 8); c.fill(); c.stroke();
    c.fillStyle = this.col('sound'); c.fillRect(-7, -4, 8, 8); c.restore();
  }

  // 凡例の絵柄。ゲーム中とまったく同じ関数で描く
  icon(el, kind) {
    const s = 2.5, keep = [this.c, this.p];
    el.width = el.height = 44 * s;
    this.c = el.getContext('2d'); this.p = INKS.day;
    const c = this.c; c.setTransform(s, 0, 0, s, 22 * s, 22 * s);
    if (kind === 'you') this.you(-3, 0, 0, 'walk');
    if (kind === 'oni') this.oni(0, 3, '');
    if (kind === 'lib') this.librarian(0, 0);
    if (kind === 'pile') this.pile({ x: 0, y: 0 });
    if (kind === 'mark') this.bookmark(0, 0, 0);
    if (kind === 'creak' || kind === 'dust') {
      const p = new Path2D(); c.scale(0.85, 0.85);
      if (kind === 'creak') { this.planks(p, -T / 2, -T / 2); c.strokeStyle = this.col('ink', 0.75); c.lineWidth = 1.1; c.stroke(p); }
      else { this.dust(p, -T / 2, -T / 2); c.fillStyle = this.col('ink', 0.7); c.fill(p); }
    }
    [this.c, this.p] = keep;
  }

  // ---- 音 ----
  effects(dt) {
    const c = this.c;
    for (const e of this.fx) {
      e.t += dt;
      const t = Math.min(1, e.t / e.life), out = 1 - (1 - t) ** 3;
      if (e.kind === 'ring') {
        const R = Math.max(1, e.r * out);
        c.strokeStyle = this.col(e.color, (1 - t) * (e.a ?? 1)); c.lineWidth = e.lw ?? 1.6;
        if (e.dash) c.setLineDash([4, 7]);
        for (let i = 0; i < (e.n ?? 1); i++) { const q = R - i * (e.gap ?? 9); if (q > 0) { c.beginPath(); c.arc(e.x, e.y, q, 0, TAU); c.stroke(); } }
        c.setLineDash([]);
        if (e.s) this.wave(e, R, 1 - t);
      } else {
        const a = t > 0.7 ? (1 - t) / 0.3 : 1;
        this.text(e.s, e.x, e.y, e.size * (this.calm ? 1 : 0.8 + 0.2 * Math.min(1, t * 9)), e.color, { halo: 3 + e.size * 0.16, a });
      }
    }
    this.fx = this.fx.filter((e) => e.t < e.life);
  }
  // 大きな音は、文字そのものが波になって広がる
  wave(e, R, a) {
    const c = this.c, size = e.ws ?? 17, r = R + size, chars = [...`${e.s}　`], step = size * 1.05;
    const n = Math.floor((TAU * r) / step / chars.length) * chars.length;
    if (n < chars.length) return;
    c.font = `700 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = this.col(e.color, a);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU - Math.PI / 2;
      c.save(); c.translate(e.x + Math.cos(t) * r, e.y + Math.sin(t) * r); c.rotate(t + Math.PI / 2); c.fillText(chars[i % chars.length], 0, 0); c.restore();
    }
  }

  // ---- 結果: 歩いた跡 ----
  route(dt, log) {
    const c = this.c;
    this.reviewAt = (this.reviewAt ?? 0) + (this.calm ? 9 : dt);
    const shown = Math.ceil(log.path.length * clamp((this.reviewAt - 0.4) / 1.6, 0, 1));
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = this.col('ink', 0.45); c.lineWidth = 1.5; c.setLineDash([2, 6]);
    for (const tr of log.onis) { c.beginPath(); tr.slice(0, Math.max(0, shown - (log.path.length - tr.length))).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
    c.setLineDash([]);
    const wid = { quiet: 2, hush: 2, still: 2, walk: 4.5, run: 10 };
    for (let i = 1; i < shown; i++) {
      const [ax, ay] = log.path[i - 1], [bx, by, m] = log.path[i];
      c.strokeStyle = this.col('sound'); c.lineWidth = wid[m]; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
    }
    for (const q of log.noises) {
      if (q.i > shown) continue;
      const r = 14 + q.cost * 2.2;
      c.strokeStyle = this.col('sound'); c.lineWidth = 2;
      for (let k = r; k > 6; k -= 9) { c.beginPath(); c.arc(q.x, q.y, k, 0, TAU); c.stroke(); }
      this.text(q.word, q.x, q.y - r - 14, 24, 'sound', { halo: 7 });
    }
    if (log.path.length) { const [x, y] = log.path[0]; this.disc(x, y, 8, 'paper', 'sound', 3); this.text('スタート', x, y + 26, 20, 'sound', { halo: 6 }); }
    c.lineCap = 'butt';
  }

  // 画面外の鬼の方角と、近づく危険
  edges(view) {
    const { c, g, zoom, w, h } = this, [ax, ay, aw, ah] = view.area;
    for (const o of g.onis) {
      const x = (o.x - this.vx) * zoom, y = (o.y - this.vy) * zoom, d = Math.hypot(o.x - g.player.x, o.y - g.player.y);
      if ((x > 0 && x < w && y > ay && y < h) || (d > 430 && o.state !== 'chase') || o.state === 'scolded') continue;
      const px = clamp(x, ax + 34, ax + aw - 34), py = clamp(y, ay + 40, ay + ah - 34), a = Math.atan2(y - py, x - px);
      this.oni(px, py, o.state === 'chase' ? 'chase' : '');
      c.save(); c.translate(px, py); c.rotate(a); c.beginPath(); c.moveTo(30, 0); c.lineTo(20, -7); c.lineTo(20, 7); c.closePath();
      c.fillStyle = this.col('ink'); c.strokeStyle = this.col('paper'); c.lineWidth = 3; c.stroke(); c.fill(); c.restore();
    }
    // 鼓動にあわせて図面の枠が太る
    if (view.danger > 0 && !g.mask.active) {
      const b = view.danger * (5 + view.beat * 15);
      c.strokeStyle = this.col('ink'); c.lineWidth = b * 2; c.strokeRect(0, 0, w, h);
    }
  }
}
