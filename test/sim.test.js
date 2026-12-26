import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/stages.js';
import { Game, World, starsFor } from '../js/sim.js';

const DT = 1 / 60;
const idle = { mx: 0, my: 0, run: false, quiet: false };
const make = (over = {}, seed = 1) => new Game({ ...STAGES[0], onis: 0, sneezeEvery: 999, phoneEvery: 0, ...over }, seed);
const run = (g, sec, input = idle) => { for (let i = 0; i < sec * 60 && !g.over; i++) g.update(DT, input); };
const quietMask = { kind: 'bell', first: 999, every: 999, dur: 1, warn: 1 };

for (const s of STAGES) test(`マップが壊れていない: ${s.id}`, () => {
  const w = new World(s.map);
  s.map.forEach((r, i) => assert.equal(r.length, 30, `行${i}`));
  assert.equal(s.map.length, 20);
  for (const ch of 'POL') assert.ok(w.find(ch).length >= 1, ch);
  const f = w.field(w.find('P')[0]);
  let open = 0;
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    if (y === 0 || x === 0 || y === w.h - 1 || x === w.w - 1) assert.equal(w.at(x, y), '#');
    if (w.solid(x, y)) continue;
    open++;
    assert.ok(f[y * w.w + x] >= 0, `届かない床 ${x},${y}`);
    // 行き止まりは鬼ごっこでは詰みになる
    const exits = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => !w.solid(x + a, y + b)).length;
    assert.ok(exits >= 2, `行き止まり ${x},${y}`);
  }
  assert.ok(open > 200);
});

test('忍び足は静か、走るとうるさい', () => {
  const g = make({ mask: quietMask });
  run(g, 3, { ...idle, mx: 1, quiet: true });
  assert.equal(g.anger, 0);
  const h = make({ mask: quietMask });
  run(h, 3, { ...idle, mx: 1, run: true });
  assert.ok(h.anger > 5);
});

test('鐘が鳴っている間は走っても怒られない', () => {
  const g = make({ mask: { ...quietMask, first: 0, dur: 5 } });
  run(g, 1.5, { ...idle, mx: 1, run: true });
  assert.equal(g.anger, 0);
});

test('本の山は忍び足なら崩れない', () => {
  for (const [quiet, fallen] of [[true, false], [false, true]]) {
    const g = make({ mask: quietMask });
    const p = g.piles[0];
    g.player.x = p.x - 60; g.player.y = p.y;
    run(g, 2, { ...idle, mx: 1, quiet });
    assert.equal(p.fallen, fallen);
  }
});

test('くしゃみはこらえられる', () => {
  const g = make({ mask: quietMask, sneezeEvery: 1 });
  while (!g.sneeze) g.update(DT, idle);
  run(g, 1.6, { ...idle, quiet: true });
  assert.equal(g.sneeze, null);
  assert.equal(g.anger, 0);
  const h = make({ mask: quietMask, sneezeEvery: 1 });
  while (!h.sneeze) h.update(DT, idle);
  while (h.sneeze) h.update(DT, idle);
  assert.ok(h.anger > 8);
});

test('スマホは立ち止まらないと止められない', () => {
  const g = make({ mask: quietMask, phoneEvery: 1 });
  while (!g.phone) g.update(DT, idle);
  run(g, 1, { ...idle, mx: 1, quiet: true });
  assert.ok(g.phone);
  run(g, 0.9, { ...idle, quiet: true });
  assert.equal(g.phone, null);
});

test('消しゴムの音に鬼が釣られる', () => {
  const g = make({ mask: quietMask, onis: 1 });
  const o = g.onis[0], p = g.player;
  Object.assign(o, { x: p.x + 260, y: p.y, dir: 0 });
  g.throwEraser({ x: p.x + 60, y: p.y });
  run(g, 0.6);
  assert.equal(g.erasers, 2);
  assert.notEqual(o.state, 'patrol');
});

test('追ってくる鬼が本の山を崩すと叱られる', () => {
  const g = make({ mask: quietMask, onis: 1 });
  const o = g.onis[0], q = g.piles[0];
  Object.assign(o, { x: q.x - 60, y: q.y, dir: 0, state: 'chase' });
  Object.assign(g.player, { x: q.x + 100, y: q.y });
  run(g, 0.6);
  assert.equal(o.state, 'scolded');
  assert.equal(g.anger, 0);
});

test('静かに逃げきると星3つになりうる', () => {
  const g = make({ mask: quietMask, time: 1 });
  g.marks = 5;
  run(g, 2);
  assert.equal(g.over, 'clear');
  assert.equal(starsFor(g), 3);
});

test('怒りが満ちると退館', () => {
  const g = make({ mask: quietMask });
  g.anger = 99.9;
  g.noise(g.player.x, g.player.y, 100, 30, '', 'x');
  g.update(DT, idle);
  assert.equal(g.over, 'ejected');
});
