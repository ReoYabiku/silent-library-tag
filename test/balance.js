// 簡単なボットに遊ばせて難易度の目安を見る: node test/balance.js [ステージID] [回数]
import { STAGES } from '../js/stages.js';
import { Game } from '../js/sim.js';

function bot(g, style) {
  const p = g.player, w = g.world;
  if (style === 'idle') return { mx: 0, my: 0 };
  const near = g.onis.filter((o) => o.state !== 'scolded').map((o) => ({ o, d: Math.hypot(o.x - p.x, o.y - p.y) })).sort((a, b) => a.d - b.d)[0];
  const chased = g.onis.some((o) => o.state === 'chase');
  const seen = near && near.d < 300 && w.sees(near.o, p);
  if (g.phone && !chased) return { mx: 0, my: 0, quiet: true };
  const fields = g.onis.map((o) => w.field(o));
  const mine = w.field(p);
  // 鬼より先に着ける、遠くて見えない場所へ
  let best = null, bs = -1e9;
  for (let y = 1; y < w.h - 1; y++) for (let x = 1; x < w.w - 1; x++) {
    const i = y * w.w + x;
    if (w.solid(x, y) || mine[i] > 14) continue;
    const c = w.center(x, y);
    const od = Math.min(...fields.map((f) => f[i]));
    let s = Math.min(od, 14) * 1.4 - mine[i] * 0.35;
    if (od <= mine[i] * (chased ? 0.75 : 1)) s -= 25;
    if (g.onis.some((o) => w.sees(o, c))) s -= 6;
    if (w.at(x, y) === 'p') s -= 9;
    if (style === 'marks' && !chased) s -= Math.hypot(g.mark.x - c.x, g.mark.y - c.y) / 30;
    if (s > bs) { bs = s; best = c; }
  }
  const avoid = new Set([...g.pileTiles()]);
  const n = w.next(p, best, avoid);
  const dx = n.x - p.x, dy = n.y - p.y;
  if (Math.hypot(dx, dy) < 6) return { mx: 0, my: 0, quiet: !!g.sneeze };
  const urgent = chased && near.d < 190;
  return { mx: dx, my: dy, run: style === 'run' || urgent, quiet: !urgent && style !== 'run' && (!!g.sneeze || (!seen && near?.d < 160)) };
}

const [only, count] = process.argv.slice(2);
for (const s of STAGES.filter((q) => !only || q.id === only)) for (const style of ['idle', 'run', 'careful', 'marks']) {
  const res = { clear: 0, caught: 0, ejected: 0 };
  let t = 0, marks = 0, anger = 0;
  const N = Number(count) || 10;
  for (let seed = 1; seed <= N; seed++) {
    const g = new Game(s, seed);
    let inp = {}, k = 0;
    while (!g.over && g.t < 240) {
      if (k++ % 6 === 0) { const b = bot(g, style); const l = Math.hypot(b.mx, b.my) || 1; inp = { ...b, mx: b.mx / l, my: b.my / l }; }
      g.update(1 / 60, inp); g.drain();
    }
    if (g.over) res[g.over]++;
    t += g.t; marks += g.marks; anger += g.peakAnger;
  }
  console.log(s.id.padEnd(8), style.padEnd(8), JSON.stringify(res), '平均秒', (t / N).toFixed(0), 'しおり', (marks / N).toFixed(1), '最大怒り', (anger / N).toFixed(0));
}
