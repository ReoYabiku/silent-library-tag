import { TILE } from './sim.js';

const H = 24;      // 棚の見かけの高さ
const Q = 2;       // 事前描画の解像度
const TAU = Math.PI * 2;
export const POP = '"Dela Gothic One", "Hiragino Kaku Gothic StdN", "Noto Sans JP", sans-serif';
const PAPER = '#f4eedb', INK = '#1a2320', RED = '#d8402f', YELLOW = '#f5c02e';
const BOOKS = ['#a8433a', '#c98b3c', '#3f6d84', '#7c8f4e', '#d9cda8', '#5b4a72', '#2f5d50', '#bf6a4a', '#8c9aa3', '#e0b04a'];
const LOOK = {
  day: { tint: '#fff3da', dark: 0 },
  dusk: { tint: '#ffc79c', dark: 0.12 },
  night: { tint: '#a3b0dc', dark: 0.66 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const box = (c, x, y, w, h, r, fill) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); };
const dot = (c, x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = fill; c.fill(); };

export class Renderer {
  constructor(el) {
    this.el = el;
    this.c = el.getContext('2d');
    this.dark = canvas(2, 2);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.cam = { x: 0, y: 0 };
    this.fx = [];
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.hh = window.innerHeight;
    this.el.width = this.w * this.dpr; this.el.height = this.hh * this.dpr;
    this.zoom = clamp(Math.min(this.w / 940, this.hh / 640), 0.82, 1.9);
    this.dark.width = Math.ceil(this.w / 3); this.dark.height = Math.ceil(this.hh / 3);
  }

  setGame(g) {
    this.g = g;
    this.fx = [];
    this.shake = 0; this.flash = 0;
    this.look = LOOK[g.stage.look];
    this.alpha = new Map();
    const w = g.world;
    this.floor = this.paintFloor(w);
    this.occluders = w.rects('S');
    this.props = [
      ...w.rects('S').map((r, i) => ({ y: r.y + r.h, r, img: this.paintShelf(r, i) })),
      ...w.rects('T').map((r) => ({ y: r.y + r.h, r, img: this.paintTable(r, false) })),
      ...w.rects('C').map((r) => ({ y: r.y + r.h, r, img: this.paintTable(r, true) })),
      ...w.find('B').map((p) => ({ y: p.y + 14, plant: p })),
    ];
    this.lamps = [...w.rects('T'), ...w.rects('C')].flatMap((r) => (r.w > 240
      ? [{ x: r.x + r.w * 0.25, y: r.y + r.h / 2 - H }, { x: r.x + r.w * 0.75, y: r.y + r.h / 2 - H }]
      : [{ x: r.x + r.w / 2, y: r.y + r.h / 2 - H }]));
    this.cam.x = g.player.x; this.cam.y = g.player.y;
  }

  paintFloor(w) {
    const cv = canvas(w.pw * Q, w.ph * Q), c = cv.getContext('2d');
    c.scale(Q, Q);
    c.fillStyle = '#4a6b5d'; c.fillRect(0, 0, w.pw, w.ph);
    // カーペットの織り目
    for (let y = 0; y < w.ph; y += 12) for (let x = 0; x < w.pw; x += 12) {
      c.fillStyle = ((x + y) / 12) % 2 ? 'rgba(255,255,255,.022)' : 'rgba(0,0,0,.03)';
      c.fillRect(x, y, 12, 12);
    }
    for (let ty = 0; ty < w.h; ty++) for (let tx = 0; tx < w.w; tx++) {
      const x = tx * TILE, y = ty * TILE, ch = w.at(tx, ty);
      if (ch === 'c') {
        // カーペットがはげて古い板がむき出し
        box(c, x + 1, y + 1, TILE - 2, TILE - 2, 5, '#33493f');
        for (let i = 0; i < 4; i++) {
          const n = hash(tx * 31 + ty * 7 + i);
          box(c, x + 3 + n * 2, y + 4 + i * 10.4, TILE - 7 - n * 3, 9, 1.5, ['#a87a4b', '#96693d', '#b38654'][Math.floor(n * 3)]);
          dot(c, x + 8, y + 8.5 + i * 10.4, 1, '#4c321c'); dot(c, x + TILE - 9, y + 8.5 + i * 10.4, 1, '#4c321c');
        }
        c.strokeStyle = '#3c2715'; c.lineWidth = 1.3; c.beginPath();
        c.moveTo(x + 15, y + 5); c.lineTo(x + 19, y + 14); c.lineTo(x + 16, y + 23); c.lineTo(x + 24, y + 33); c.stroke();
      } else if (ch === 'd') {
        for (let i = 0; i < 26; i++)
          dot(c, x + hash(i + tx) * TILE, y + hash(i * 3 + ty) * TILE, 3 + hash(i * 7) * 7, 'rgba(208,204,182,.085)');
      }
    }
    const T = TILE;
    // 壁
    c.fillStyle = '#242f2b';
    c.fillRect(0, 0, w.pw, T); c.fillRect(0, 0, T, w.ph); c.fillRect(w.pw - T, 0, T, w.ph); c.fillRect(0, w.ph - T, w.pw, T);
    c.fillStyle = '#d3c7a6'; c.fillRect(T, 12, w.pw - T * 2, T - 12);
    c.fillStyle = '#7b5535'; c.fillRect(T, T - 9, w.pw - T * 2, 9);
    const sky = { day: '#cfe6ea', dusk: '#f0a070', night: '#2b3860' }[this.g.stage.look];
    for (let tx = 3; tx < w.w - 3; tx += 4) {
      box(c, tx * T, 15, T * 1.7, 22, 2, '#7b5535');
      box(c, tx * T + 3, 17, T * 0.85 - 5, 18, 1, sky); box(c, tx * T + T * 0.85 + 1, 17, T * 0.85 - 4, 18, 1, sky);
      if (this.g.stage.look !== 'night') {
        const gr = c.createLinearGradient(0, T, 0, T * 6);
        gr.addColorStop(0, 'rgba(255,238,190,.22)'); gr.addColorStop(1, 'rgba(255,238,190,0)');
        c.fillStyle = gr; c.beginPath();
        c.moveTo(tx * T, T); c.lineTo(tx * T + T * 1.7, T); c.lineTo(tx * T + T * 2.9, T * 6); c.lineTo(tx * T + T * 0.8, T * 6); c.fill();
      }
    }
    const e = c.createLinearGradient(0, T, 0, T + 14);
    e.addColorStop(0, 'rgba(0,0,0,.3)'); e.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = e; c.fillRect(T, T, w.pw - T * 2, 14);
    // 家具の接地影
    c.fillStyle = 'rgba(12,22,18,.34)';
    for (const ch of 'STC') for (const r of w.rects(ch)) { c.beginPath(); c.roundRect(r.x - 3, r.y + 6, r.w + 9, r.h, 5); c.fill(); }
    return cv;
  }

  paintShelf(r, seed) {
    const cv = canvas(r.w * Q, (r.h + H) * Q), c = cv.getContext('2d');
    c.scale(Q, Q);
    let k = seed * 97;
    const n = () => hash(++k);
    // 天板
    box(c, 1, 0, r.w - 2, r.h + 3, 3, '#6b4527');
    box(c, 4, 3, r.w - 8, r.h - 5, 2, '#553419');
    const wide = r.w >= r.h;
    const L = wide ? r.w : r.h, D = wide ? r.h : r.w;
    const tops = (off) => {
      for (let p = 6; p < L - 10;) {
        const t = 4 + n() * 5, d = 9 + n() * 4;
        if (n() < 0.93) {
          c.fillStyle = BOOKS[Math.floor(n() * BOOKS.length)];
          if (wide) c.fillRect(p, off, t - 1, d); else c.fillRect(off, p, d, t - 1);
        }
        p += t;
      }
    };
    tops(6); if (D > 40) tops(D - 20);
    c.fillStyle = '#7d5433';
    if (wide) c.fillRect(4, D / 2 - 2, r.w - 8, 3); else c.fillRect(D / 2 - 2, 3, 3, r.h - 5);
    // 正面
    box(c, 1, r.h, r.w - 2, H, 2, '#7d5433');
    c.fillStyle = '#2b1a0d'; c.fillRect(4, r.h + 3, r.w - 8, H - 7);
    for (let x = 5; x < r.w - 9;) {
      const t = 4 + n() * 5, h = 12 + n() * 5;
      if (n() < 0.92) {
        c.fillStyle = BOOKS[Math.floor(n() * BOOKS.length)];
        c.fillRect(x, r.h + H - 4 - h, t - 0.8, h);
        c.fillStyle = 'rgba(255,250,225,.6)'; c.fillRect(x + 0.8, r.h + H - 8, t - 2.4, 2);
      }
      x += t;
    }
    c.fillStyle = '#7d5433';
    for (let x = TILE * 2; x < r.w - 10; x += TILE * 2) c.fillRect(x - 1.5, r.h, 3, H);
    return cv;
  }

  paintTable(r, counter) {
    const cv = canvas(r.w * Q, (r.h + H) * Q), c = cv.getContext('2d');
    c.scale(Q, Q);
    const top = H - 14;
    if (counter) {
      box(c, 0, top + 10, r.w, r.h + 4, 3, '#4d3019');
      for (let x = 8; x < r.w - 10; x += 46) box(c, x, top + r.h - 2, 36, 12, 1, '#5e3c20');
      box(c, 0, top, r.w, r.h - 4, 4, '#a37546'); box(c, 4, top + 4, r.w - 8, r.h - 12, 3, '#b58553');
      box(c, 26, top + 9, 34, 22, 2, '#d9d2ba'); box(c, 30, top + 12, 26, 14, 1, '#38514d');
      for (let i = 0; i < 4; i++) box(c, r.w - 66 + (i % 2) * 2, top + 24 - i * 5, 32, 6, 1, BOOKS[i * 2]);
    } else {
      c.fillStyle = '#4d3019'; c.fillRect(6, top + r.h - 8, 6, 20); c.fillRect(r.w - 12, top + r.h - 8, 6, 20);
      box(c, 0, top + 6, r.w, r.h - 6, 5, '#7a5230'); box(c, 0, top, r.w, r.h - 6, 5, '#bd8d5a');
      for (let i = 0; i < r.w / 60; i++) {
        c.save(); c.translate(24 + i * 62, top + 14 + (i % 2) * 12); c.rotate((hash(i + r.x) - 0.5) * 0.7);
        box(c, -11, -7, 11, 14, 1, PAPER); box(c, 0, -7, 11, 14, 1, '#e6dfc8');
        c.fillStyle = 'rgba(40,40,40,.35)';
        for (let j = 0; j < 4; j++) { c.fillRect(-9, -4.5 + j * 3, 7, 0.8); c.fillRect(2, -4.5 + j * 3, 7, 0.8); }
        c.restore();
      }
    }
    return cv;
  }

  // 世界座標 → 画面座標
  toWorld(sx, sy) { return { x: this.vx + sx / this.zoom, y: this.vy + sy / this.zoom }; }

  add(e) { this.fx.push({ t: 0, life: 1, ...e }); }
  jolt(v) { if (!this.calm) this.shake = Math.max(this.shake, v); }

  draw(dt, view) {
    const { c, g, zoom, dpr } = this;
    const vw = this.w / zoom, vh = this.hh / zoom;
    const focus = view.demo
      ? { x: g.world.pw / 2 + Math.sin(view.now * 0.07) * 260, y: g.world.ph / 2 + Math.cos(view.now * 0.05) * 130 }
      : { x: g.player.x, y: g.player.y - 10 };
    const k = 1 - Math.exp(-dt * 6);
    this.cam.x += (focus.x - this.cam.x) * k; this.cam.y += (focus.y - this.cam.y) * k;
    const fit = (cam, v, size) => (v >= size ? (size - v) / 2 : clamp(cam - v / 2, 0, size - v));
    this.shake = Math.max(0, this.shake - dt * 22);
    const sh = () => (Math.random() - 0.5) * this.shake;
    this.vx = fit(this.cam.x, vw, g.world.pw); // HUD や操作ボタンの下に人物が隠れないよう、上下に余白を足す
    const pad = view.demo ? [0, 0] : view.pad.map((v) => v / zoom);
    this.vy = fit(this.cam.y + pad[0], vh, g.world.ph + pad[0] + pad[1]) - pad[0];
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#18211e'; c.fillRect(0, 0, this.w, this.hh);
    const world = () => c.setTransform(dpr * zoom, 0, 0, dpr * zoom, (-this.vx * zoom + sx) * dpr, (-this.vy * zoom + sy) * dpr);
    const sx = sh(), sy = sh();
    world();
    c.drawImage(this.floor, 0, 0, g.world.pw, g.world.ph);

    const seen = new Map();
    for (const o of g.onis) {
      const vis = view.demo || g.over || g.world.sees(g.player, o);
      let a = this.alpha.get(o) ?? 0;
      a = clamp(a + (vis ? dt * 7 : -dt * 3.5), 0, 1);
      this.alpha.set(o, a); seen.set(o, a);
      if (a > 0 && o.state !== 'scolded') this.cone(o, a);
    }
    if (!view.demo) this.shadows(g.player);

    const list = this.props.map((p) => ({ y: p.y, f: () => (p.img ? c.drawImage(p.img, p.r.x, p.r.y - H, p.r.w, p.r.h + H) : this.plant(p.plant)) }));
    for (const p of g.piles) list.push({ y: p.y + 8, f: () => this.pile(p, g, view) });
    g.readers.forEach((r, i) => list.push({ y: r.y + 4, f: () => this.reader(r, i) }));
    if (!view.demo) {
      list.push({ y: g.mark.y, f: () => this.bookmark(g.mark, view.now) });
      list.push({ y: g.player.y, f: () => this.player(g, view) });
    }
    list.push({ y: g.lib.y, f: () => this.librarian(g.lib) });
    for (const o of g.onis) if (seen.get(o) > 0) list.push({ y: o.y, f: () => { c.globalAlpha = seen.get(o); this.oni(o, view.now); c.globalAlpha = 1; } });
    for (const l of this.lamps) list.push({ y: l.y + H + 26, f: () => this.lamp(l) });
    for (const f of g.fly) list.push({ y: f.y1 + 2, f: () => this.eraser(f) });
    this.top = [];   // 棚や暗がりに隠してはいけない表示
    list.sort((a, b) => a.y - b.y).forEach((e) => e.f());

    // 時間帯の色と暗がり
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = this.look.tint; c.fillRect(0, 0, this.w, this.hh);
    c.globalCompositeOperation = 'source-over';
    this.flash = Math.max(0, this.flash - dt * 1.1);
    const dark = this.look.dark * (1 - Math.min(1, this.flash * 1.6));
    if (dark > 0.01) this.darkness(dark, view);
    if (this.flash > 0) { c.fillStyle = `rgba(225,235,255,${this.flash * (this.calm ? 0.12 : 0.3)})`; c.fillRect(0, 0, this.w, this.hh); }

    world();
    this.top.forEach((f) => f());
    this.effects(dt, view);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!view.demo) this.edges(view);
  }

  cone(o, a) {
    const { c, g } = this, hot = o.state === 'chase', half = 0.95, len = 250;
    const gr = c.createRadialGradient(o.x, o.y, 10, o.x, o.y, len);
    const rgb = hot ? '232,70,48' : o.state === 'patrol' ? '255,226,160' : '247,160,60';
    gr.addColorStop(0, `rgba(${rgb},${0.34 * a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = gr; c.beginPath(); c.moveTo(o.x, o.y);
    for (let i = 0; i <= 22; i++) {
      const t = o.dir - half + (2 * half * i) / 22, ux = Math.cos(t), uy = Math.sin(t);
      let d = 12;
      while (d < len) { const ch = g.world.atPx(o.x + ux * d, o.y + uy * d); if (ch === '#' || ch === 'S') break; d += 10; }
      c.lineTo(o.x + ux * d, o.y + uy * d);
    }
    c.fill();
  }

  // 棚の向こうは見えない
  shadows(p) {
    const { c } = this, far = 1900;
    c.beginPath();
    for (const r of this.occluders) {
      if (Math.abs(r.x + r.w / 2 - p.x) > 1300 || Math.abs(r.y + r.h / 2 - p.y) > 1000) continue;
      const v = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = v[i], [bx, by] = v[(i + 1) % 4];
        const da = Math.hypot(ax - p.x, ay - p.y) || 1, db = Math.hypot(bx - p.x, by - p.y) || 1;
        const q = [[ax, ay], [bx, by], [bx + ((bx - p.x) / db) * far, by + ((by - p.y) / db) * far], [ax + ((ax - p.x) / da) * far, ay + ((ay - p.y) / da) * far]];
        const area = (bx - ax) * (p.y - ay) - (by - ay) * (p.x - ax);
        if (area > 0) q.reverse();
        c.moveTo(...q[0]); c.lineTo(...q[1]); c.lineTo(...q[2]); c.lineTo(...q[3]); c.closePath();
      }
    }
    c.fillStyle = 'rgba(14,24,24,.46)'; c.fill();
  }

  darkness(amount, view) {
    const d = this.dark.getContext('2d'), s = this.dark.width / this.w, { g, zoom } = this;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, this.dark.width, this.dark.height);
    d.fillStyle = `rgba(7,11,30,${amount})`; d.fillRect(0, 0, this.dark.width, this.dark.height);
    d.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, a) => {
      const px = (x - this.vx) * zoom * s, py = (y - this.vy) * zoom * s, pr = r * zoom * s;
      if (px < -pr || py < -pr || px > this.dark.width + pr || py > this.dark.height + pr) return;
      const gr = d.createRadialGradient(px, py, 0, px, py, pr);
      gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(0.55, `rgba(0,0,0,${a * 0.6})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = gr; d.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    };
    if (!view.demo) hole(g.player.x, g.player.y - 15, 270, 0.95);
    for (const l of this.lamps) hole(l.x, l.y, 190, 0.9);
    hole(g.lib.x, g.lib.y - 10, 120, 0.6);
    this.c.drawImage(this.dark, 0, 0, this.w, this.hh);
  }

  // ---- 人物 ----
  person(o) {
    const c = this.c, fx = Math.cos(o.dir), fy = Math.sin(o.dir), back = fy < -0.55;
    const bob = o.moving ? Math.abs(Math.sin(o.phase)) * 2.6 : 0, low = o.low ?? 0;
    const x = o.x, y = o.y;
    c.beginPath(); c.ellipse(x, y + 1, 12, 5.5, 0, 0, TAU); c.fillStyle = 'rgba(8,16,14,.4)'; c.fill();
    const s = o.moving ? Math.sin(o.phase) * 4.5 : 0;
    box(c, x - 6.5 + s * fx * 0.6, y - 6 - Math.max(0, s) * 0.5, 5.5, 8, 2, o.legs); box(c, x + 1 - s * fx * 0.6, y - 6 - Math.max(0, -s) * 0.5, 5.5, 8, 2, o.legs);
    const by = y - 20 - bob + low, bh = 17 - low;
    if (o.pack && !back) box(c, x - 9 - fx * 6, by, 18, 13, 4, o.pack);
    c.beginPath(); c.roundRect(x - 9, by, 18, bh, [7, 7, 4, 4]); c.fillStyle = o.top; c.fill();
    if (o.apron && !back) box(c, x - 6 + fx * 3, by + 4, 12, bh - 4, 2, o.apron);
    if (o.pack && back) { box(c, x - 8.5, by, 17, 14, 4, o.pack); box(c, x - 8.5, by, 17, 6, 3, '#c25b41'); }
    // 腕
    const arm = o.reach ? 11 : 8;
    dot(c, x - 9 + fx * (o.reach ? arm : 0) , by + 9 + fy * (o.reach ? 5 : 0) + s * 0.4, 3.2, o.skin);
    dot(c, x + 9 + fx * (o.reach ? arm : 0), by + 9 + fy * (o.reach ? 5 : 0) - s * 0.4, 3.2, o.skin);
    const hx = x + fx * 2.5, hy = by - 8 + low * 0.3;
    dot(c, hx, hy, 11.5, o.hair);
    if (!back) { c.beginPath(); c.ellipse(hx + fx * 3, hy + 2.2, 9.4 - Math.abs(fx) * 1.4, 8.8, 0, 0, TAU); c.fillStyle = o.face ?? o.skin; c.fill(); }
    const spread = 1.6 + Math.abs(fy) * 2.8;
    return { hx, hy, fx, fy, back, by, eyes: [hx + fx * 6 - spread, hx + fx * 6 + spread], ey: hy + 2.5 + fy * 1.2 };
  }

  player(g, view) {
    const p = g.player, c = this.c;
    const hush = p.mode === 'quiet' || p.mode === 'hush';
    const red = g.sneeze ? '#f09a7e' : '#f3cda5';
    const shiver = g.sneeze && !this.calm ? Math.sin(view.now * 50) * 1.1 : 0;
    const h = this.person({ x: p.x + shiver, y: p.y, dir: p.dir, phase: p.phase, moving: !['still', 'hush'].includes(p.mode), low: hush ? 4 : 0,
      legs: '#28344a', top: '#33589a', skin: '#f3cda5', face: red, hair: '#3a2a20', pack: '#a8402c' });
    if (!h.back) {
      for (const e of h.eyes) {
        if (g.sneeze || g.over === 'caught') { c.strokeStyle = INK; c.lineWidth = 1.5; c.beginPath(); c.moveTo(e - 2, h.ey - 1.5); c.lineTo(e + 1, h.ey); c.lineTo(e - 2, h.ey + 1.5); c.stroke(); }
        else dot(c, e, h.ey, 1.7, INK);
      }
      if (hush) box(c, h.hx + h.fx * 6 - 1.3, h.ey + 1.5, 2.6, 7, 1.3, '#f8dcbc');
    }
    // 黄色い帽子
    c.beginPath(); c.arc(h.hx, h.hy - 1.5, 12, Math.PI, 0); c.closePath(); c.fillStyle = YELLOW; c.fill();
    c.beginPath(); c.ellipse(h.hx + h.fx * 7, h.hy - 1.5 + Math.max(0, h.fy) * 2, 12.5, 3.4, 0, 0, TAU); c.fillStyle = h.back ? YELLOW : '#dba51b'; c.fill();
    const e = g.sneeze ?? g.phone;
    if (e && !g.over) {
      this.top.push(() => {
        const total = e.need, y = p.y - 66;
        c.lineWidth = 6; c.strokeStyle = 'rgba(20,30,26,.8)'; c.beginPath(); c.arc(p.x, p.y - 20, 34, 0, TAU); c.stroke();
        c.lineWidth = 4; c.strokeStyle = '#8fe0a8'; c.beginPath(); c.arc(p.x, p.y - 20, 34, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(e.hold / total, 0, 1)); c.stroke();
        this.word(g.sneeze ? 'へ…へっ…' : 'スマホが…！', p.x, y, 19, RED, PAPER, -0.05);
      });
    }
  }

  oni(o, now) {
    const c = this.c, chase = o.state === 'chase', sad = o.state === 'scolded';
    const h = this.person({ x: o.x, y: o.y, dir: sad ? Math.PI / 2 : o.dir, phase: o.phase, moving: o.moving, low: sad ? 5 : 0, reach: chase,
      legs: '#3c3f45', top: '#ece6d6', skin: '#f0c49b', face: RED, hair: '#211a18' });
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(h.hx + s * 3, h.hy - 9); c.lineTo(h.hx + s * 9, h.hy - 20); c.lineTo(h.hx + s * 10, h.hy - 6); c.closePath();
      c.fillStyle = '#f3dfa0'; c.fill(); c.strokeStyle = '#8b6a2d'; c.lineWidth = 1; c.stroke();
    }
    if (!h.back) {
      h.eyes.forEach((e, i) => {
        c.beginPath(); c.ellipse(e, h.ey - 1, 2.9, sad ? 1.2 : 2.7, 0, 0, TAU); c.fillStyle = '#fff6d8'; c.fill();
        dot(c, e + h.fx, h.ey - 1, 1.2, INK);
        c.strokeStyle = INK; c.lineWidth = 1.8; c.beginPath();
        const d = (i ? 1 : -1) * (sad ? -1 : 1);
        c.moveTo(e - 3, h.ey - 5 + (d < 0 ? -1.6 : 1)); c.lineTo(e + 3, h.ey - 5 + (d < 0 ? 1 : -1.6)); c.stroke();
      });
      const mx = h.hx + h.fx * 5;
      box(c, mx - 3.5, h.ey + 3.5, 7, 2.6, 1, '#5d120c'); box(c, mx - 3.5, h.ey + 2.5, 1.6, 3.4, 0.5, PAPER); box(c, mx + 1.9, h.ey + 2.5, 1.6, 3.4, 0.5, PAPER);
    }
    const icon = { chase: '！', hear: '？', search: '？' }[o.state];
    if (sad) this.top.push(() => this.word('ごめんなさい…', o.x, o.y - 62, 13, PAPER, INK, 0));
    else if (icon) this.top.push(() => this.word(icon, o.x, o.y - 64 - (this.calm ? 0 : Math.abs(Math.sin(now * 6)) * 3), 22, chase ? RED : YELLOW, INK, 0));
  }

  librarian(l) {
    const c = this.c;
    const h = this.person({ x: l.x, y: l.y, dir: l.dir, phase: l.phase, moving: l.state === 'go' || l.state === 'back',
      legs: '#4a4038', top: '#e4dcc6', apron: '#2f6b55', skin: '#eec39c', hair: '#6d6a70' });
    dot(c, h.hx - h.fx * 5, h.hy - 11, 5.2, '#5e5b61');
    if (!h.back) {
      c.strokeStyle = INK; c.lineWidth = 1.3;
      for (const e of h.eyes) { dot(c, e, h.ey, 1.3, INK); c.beginPath(); c.arc(e, h.ey, 3.4, 0, TAU); c.stroke(); }
    }
  }

  reader(r, i) {
    const c = this.c, up = this.g.world.atPx(r.x, r.y - TILE) === 'T';
    const stare = r.stare > 0;
    const p = this.g.player, dir = stare ? Math.atan2(p.y - r.y, p.x - r.x) : up ? -Math.PI / 2 : Math.PI / 2;
    box(c, r.x - 11, r.y - 8, 22, 12, 3, '#5a3b21');
    const h = this.person({ x: r.x, y: r.y, dir, phase: 0, moving: false, legs: '#3a3a3a',
      top: ['#7d8a9b', '#9b7466', '#66806c', '#8a7b9c'][i % 4], skin: ['#eec39c', '#d9a679', '#f3cda5'][i % 3], hair: ['#2c2624', '#8a8580', '#5c3f2a'][i % 3] });
    if (!h.back) for (const e of h.eyes) stare ? dot(c, e, h.ey, 2, INK) : box(c, e - 1.8, h.ey, 3.6, 1.3, 0.6, INK);
    if (stare) this.word('…！', r.x, r.y - 52, 15, PAPER, INK, 0);
  }

  // ---- 小物 ----
  pile(p, g, view) {
    const c = this.c;
    if (p.fallen) {
      for (let i = 0; i < 9; i++) {
        c.save(); c.translate(p.x + (hash(i + p.x) - 0.5) * 42, p.y + (hash(i * 5 + p.y) - 0.5) * 30); c.rotate(hash(i * 9) * TAU);
        box(c, -8, -5, 16, 10, 1, BOOKS[i % BOOKS.length]); box(c, -6, -3.5, 12, 7, 0.5, i % 3 ? 'rgba(255,255,255,.12)' : PAPER);
        c.restore();
      }
      return;
    }
    c.beginPath(); c.ellipse(p.x, p.y + 9, 17, 6, 0, 0, TAU); c.fillStyle = 'rgba(8,16,14,.4)'; c.fill();
    const d = Math.hypot(g.player.x - p.x, g.player.y - p.y), near = !view.demo && d < 95;
    const sway = this.calm ? 0 : near ? Math.sin(view.now * 14) * (95 - d) * 0.02 : 0;
    for (let i = 0; i < 7; i++) {
      const w = 27 - (i % 3) * 3, x = p.x - w / 2 + Math.sin(i * 2.3 + p.x) * 3 + sway * i;
      box(c, x, p.y + 4 - i * 5.4, w, 5.6, 1.2, BOOKS[(i * 3 + p.tx) % BOOKS.length]);
      box(c, x + w - 4, p.y + 5 - i * 5.4, 3.2, 3.4, 0.5, PAPER);
    }
    if (near && g.player.mode !== 'quiet') this.top.push(() => this.word('そーっと', p.x, p.y - 48, 14, YELLOW, INK, 0));
  }

  bookmark(m, now) {
    const c = this.c, y = m.y - 16 + (this.calm ? 0 : Math.sin(now * 3) * 3);
    c.beginPath(); c.ellipse(m.x, m.y + 4, 9, 4, 0, 0, TAU); c.fillStyle = 'rgba(8,16,14,.35)'; c.fill();
    c.save(); c.translate(m.x, y); c.rotate(0.14);
    dot(c, 0, 0, 23, 'rgba(255,220,130,.16)');
    c.strokeStyle = YELLOW; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -12); c.quadraticCurveTo(8, -20, 3, -23); c.stroke();
    box(c, -7.5, -14, 15, 28, 2, INK); box(c, -6, -12.5, 12, 25, 1.5, RED);
    dot(c, 0, -8, 2, PAPER); c.fillStyle = PAPER; c.fillRect(-3, -1, 6, 1.6); c.fillRect(-3, 3, 6, 1.6);
    c.restore();
  }

  plant(p) {
    const c = this.c;
    c.beginPath(); c.ellipse(p.x, p.y + 14, 17, 7, 0, 0, TAU); c.fillStyle = 'rgba(8,16,14,.4)'; c.fill();
    box(c, p.x - 11, p.y - 5, 22, 20, 4, '#b9b2a0');
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.36;
      c.save(); c.translate(p.x, p.y - 4); c.rotate(a);
      c.beginPath(); c.ellipse(18, 0, 17, 5, 0, 0, TAU); c.fillStyle = i % 2 ? '#3f7a4e' : '#5b9a5d'; c.fill(); c.restore();
    }
  }

  lamp(l) {
    const c = this.c;
    const gr = c.createRadialGradient(l.x, l.y + 5, 2, l.x, l.y + 5, 62);
    gr.addColorStop(0, 'rgba(255,226,140,.5)'); gr.addColorStop(1, 'rgba(255,226,140,0)');
    c.fillStyle = gr; c.fillRect(l.x - 62, l.y - 57, 124, 124);
    box(c, l.x - 7, l.y + 9, 14, 4, 2, '#8c6a24'); box(c, l.x - 1.2, l.y - 6, 2.4, 16, 1, '#c99b3a');
    c.beginPath(); c.roundRect(l.x - 14, l.y - 13, 28, 10, [6, 6, 2, 2]); c.fillStyle = '#1f7a58'; c.fill();
    box(c, l.x - 11, l.y - 11.5, 15, 2, 1, 'rgba(255,255,255,.35)'); box(c, l.x - 12, l.y - 3.5, 24, 2, 1, '#ffe9a6');
  }

  eraser(f) {
    const c = this.c, t = Math.min(1, f.t / f.dur);
    c.save(); c.translate(f.x0 + (f.x1 - f.x0) * t, f.y0 + (f.y1 - f.y0) * t - 14 * (1 - t) - Math.sin(t * Math.PI) * 34); c.rotate(t * 9);
    box(c, -7, -4.5, 14, 9, 2, '#fbfaf4'); box(c, -7, -4.5, 9, 9, 1.5, '#3b67b0'); c.restore();
  }

  // ---- 音の見える化 ----
  word(s, x, y, size, fill, stroke, rot = 0, hollow = false) {
    const c = this.c;
    c.save(); c.translate(x, y); c.rotate(rot);
    c.font = `${size}px ${POP}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = Math.max(3, size * 0.24); c.strokeStyle = stroke;
    if (hollow) { c.lineWidth = 2; c.strokeStyle = fill; c.strokeText(s, 0, 0); }
    else { c.strokeText(s, 0, 0); c.fillStyle = fill; c.fillText(s, 0, 0); }
    c.restore();
  }

  effects(dt) {
    const c = this.c;
    for (const e of this.fx) {
      e.t += dt;
      const t = Math.min(1, e.t / e.life), out = 1 - (1 - t) ** 3;
      if (e.kind === 'ring') {
        c.globalAlpha = (1 - t) * (e.a ?? 0.8);
        c.strokeStyle = e.color; c.lineWidth = e.lw ?? 3;
        if (e.dash) c.setLineDash([5, 8]);
        for (let i = 0; i < (e.n ?? 1); i++) { c.beginPath(); c.arc(e.x, e.y, Math.max(1, e.r * out - i * 16), 0, TAU); c.stroke(); }
        c.setLineDash([]);
      } else if (e.kind === 'word') {
        c.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
        const pop = this.calm ? 1 : t < 0.12 ? 0.6 + (t / 0.12) * 0.55 : 1.15 - Math.min(0.15, (t - 0.12) * 1.2);
        this.word(e.s, e.x, e.y - out * 14, e.size * pop, e.color, e.stroke ?? INK, e.rot ?? 0, e.hollow);
      }
      c.globalAlpha = 1;
    }
    this.fx = this.fx.filter((e) => e.t < e.life);
  }

  // 画面外の気配と、危険・チャンスの縁どり
  edges(view) {
    const { c, g, zoom } = this, w = this.w, h = this.hh;
    for (const o of g.onis) {
      const x = (o.x - this.vx) * zoom, y = (o.y - this.vy) * zoom;
      const d = Math.hypot(o.x - g.player.x, o.y - g.player.y);
      if ((x > 0 && x < w && y > 0 && y < h) || (d > 430 && o.state !== 'chase') || o.state === 'scolded') continue;
      const px = clamp(x, 30, w - 30), py = clamp(y, 84, h - 40), a = Math.atan2(y - py, x - px);
      c.save(); c.globalAlpha = o.state === 'chase' ? 1 : 0.65; c.translate(px, py);
      dot(c, 0, 0, 13, RED);
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 3, -11); c.lineTo(s * 10, -20); c.lineTo(s * 11, -7); c.fillStyle = '#f3dfa0'; c.fill(); }
      dot(c, -4, 0, 2, PAPER); dot(c, 4, 0, 2, PAPER);
      c.rotate(a); c.beginPath(); c.moveTo(24, 0); c.lineTo(16, -6); c.lineTo(16, 6); c.fillStyle = RED; c.fill(); c.restore();
    }
    const glow = (rgb, a) => {
      const gr = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56);
      gr.addColorStop(0, `rgba(${rgb},0)`); gr.addColorStop(1, `rgba(${rgb},${a})`);
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
    };
    if (g.mask.active) glow('246,200,90', 0.5);
    else if (view.danger > 0) glow('150,20,10', view.danger * (0.4 + view.beat * 0.35));
  }
}
