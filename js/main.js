import { STAGES } from './stages.js';
import { Game, starsFor } from './sim.js';
import { Renderer } from './render.js';
import { Sound, Mic } from './audio.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'silent-library-tag:v1';
const PAPER = '#f4eedb', RED = '#e4503c', YELLOW = '#f5c02e';
const COVER = {
  bell: { next: '次の鐘', on: '鐘の音', warn: 'もうすぐ鐘が鳴る', go: '鐘が鳴っている！ いまなら走れる' },
  train: { next: '次の電車', on: '電車の音', warn: '電車が近づいてくる', go: '電車が通過中！ いまなら走れる' },
  thunder: { next: '雷雲', on: '雷鳴', warn: '光った！', go: '雷鳴だ！ いまなら走れる' },
};

const sound = new Sound(), mic = new Mic(), view = new Renderer($('view'));
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

let save = {};
try { save = JSON.parse(localStorage.getItem(SAVE)) ?? {}; } catch { /* 保存できない環境でも遊べる */ }
const store = () => { try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* 同上 */ } };

let screen = 'title', game, stageIndex = 0, last = 0, acc = 0, now = 0, beat = 0, endAt = 0, lastTick = 0, closing = false;
let loudCount = 0, lastLoud = '', told = new Set(), tips = [];

function show(name) { screen = name; document.body.dataset.screen = name; }
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---- 入力 ----
const keys = new Set(), pad = { mx: 0, my: 0, run: false, quiet: false };
let pointer = null;
const MOVE = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
function input() {
  let mx = pad.mx, my = pad.my;
  for (const k of keys) if (MOVE[k]) { mx += MOVE[k][0]; my += MOVE[k][1]; }
  return { mx, my, run: pad.run || keys.has('ShiftLeft') || keys.has('ShiftRight'), quiet: pad.quiet || keys.has('Space') };
}
function releaseAll() {
  keys.clear(); Object.assign(pad, { mx: 0, my: 0, run: false, quiet: false });
  stickId = null; $('stick').firstElementChild.style.transform = '';
  document.querySelectorAll('.pads .on').forEach((b) => b.classList.remove('on'));
}
addEventListener('keydown', (e) => {
  if (screen === 'play') {
    if (MOVE[e.code] || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'KeyE') { game.throwEraser(pointer && view.toWorld(pointer.x, pointer.y)); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { pause(); return; }
    keys.add(e.code);
  } else if (screen === 'pause' && !e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) resume();
  if (e.code === 'KeyM' && !e.repeat) mute(!sound.muted);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { releaseAll(); if (screen === 'play' && !game.over) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play' && !game.over) pause(); });
addEventListener('resize', () => view.resize());
addEventListener('contextmenu', (e) => { if (screen === 'play') e.preventDefault(); });

let stickId = null, origin = null;
$('view').addEventListener('pointerdown', (e) => {
  if (screen !== 'play') return;
  if (e.pointerType === 'mouse') { if (e.button === 0) game.throwEraser(view.toWorld(e.clientX, e.clientY)); return; }
  if (stickId === null && e.clientX < innerWidth * 0.6) {
    const r = $('stick').getBoundingClientRect();
    const inside = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2) < r.width * 0.75;
    stickId = e.pointerId;
    origin = inside ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : { x: e.clientX, y: e.clientY };
    moveStick(e);
  }
});
function moveStick(e) {
  const dx = e.clientX - origin.x, dy = e.clientY - origin.y, d = Math.hypot(dx, dy), k = Math.min(1, 44 / (d || 1));
  $('stick').firstElementChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  pad.mx = d > 10 ? dx / d : 0; pad.my = d > 10 ? dy / d : 0;
}
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
  if (e.pointerId === stickId) moveStick(e);
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => {
  if (e.pointerId !== stickId) return;
  stickId = null; pad.mx = pad.my = 0; $('stick').firstElementChild.style.transform = '';
});
function hold(id, key) {
  const b = $(id), set = (v) => { pad[key] = v; b.classList.toggle('on', v); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
}
hold('padRun', 'run'); hold('padQuiet', 'quiet');
$('padThrow').addEventListener('pointerdown', (e) => { e.preventDefault(); if (screen === 'play') game.throwEraser(); });

// ---- 画面 ----
function buildTitle() {
  $('stages').replaceChildren(...STAGES.map((s, i) => {
    const li = document.createElement('li'), b = document.createElement('button'), text = document.createElement('span');
    const name = document.createElement('strong'), note = document.createElement('small'), st = document.createElement('span');
    b.type = 'button'; name.textContent = s.name; note.textContent = s.note;
    const rec = save[s.id];
    st.className = rec ? 'stamp' : 'stamp none';
    if (rec) st.innerHTML = s.id === 'endless' ? `記録<br>${fmt(rec.best)}` : `逃切<br>${'★'.repeat(rec.stars)}`;
    text.append(name, note); b.append(text, st); li.append(b);
    b.addEventListener('click', () => start(i));
    return li;
  }));
}
const rows = touch
  ? [['スティック', '歩く'], ['そーっと', '忍び足。くしゃみもスマホもこれで止める'], ['走る', '速い。でも足音が響く'], ['消しゴム', '向いている方へ投げて音で鬼を釣る']]
  : [['W A S D', '歩く。矢印キーでも可'], ['Space', '忍び足。くしゃみもスマホもこれで止める'], ['Shift', '走る。速いけれど足音が響く'], ['クリック / E', '消しゴムを投げて音で鬼を釣る']];
$('keys').append(...rows.flatMap(([k, v]) => {
  const dt = document.createElement('dt'), dd = document.createElement('dd'), kb = document.createElement('kbd');
  kb.textContent = k; dt.append(kb); dd.textContent = v; return [dt, dd];
}));

function toTitle() {
  buildTitle();
  game = new Game(STAGES[Math.floor(Math.random() * 3)], Date.now(), true);
  view.setGame(game);
  view.cam.x = game.world.pw / 2; view.cam.y = game.world.ph / 2;
  say('', 0); hint('', 0);
  show('title');
}

const quietKey = touch ? '「そーっと」' : 'Space';
function start(i) {
  sound.unlock();
  document.activeElement?.blur();
  stageIndex = i;
  game = new Game(STAGES[i], (Math.random() * 2 ** 31) | 0);
  view.setGame(game);
  releaseAll();
  acc = 0; endAt = 0; lastTick = 0; closing = false; loudCount = 0; lastLoud = ''; told = new Set();
  tips = i === 0 && !save.weekday ? [
    [0.6, '閉館まで60秒。赤い面の鬼から逃げきろう'],
    [6, `歩くと小さな足音がする。鬼が近いときは ${quietKey} で忍び足`],
    [18, '赤いしおりを5枚集めると星がふえる'],
    [27, `消しゴムを投げると、落ちた音に鬼が釣られる`],
  ] : [[0.6, i === 3 ? 'いつまで逃げられる？' : `閉館まで${STAGES[i].time}秒、逃げきろう`]];
  $('clockLabel').textContent = game.stage.time === Infinity ? '居残り時間' : '閉館まで';
  say('', 0); hint('', 0);
  show('play');
}
function pause() { if (game.over) return; releaseAll(); sound.suspend(); show('pause'); $('resumeBtn').focus(); }
function resume() { sound.resume(); last = 0; $('resumeBtn').blur(); show('play'); }
function mute(m) { sound.setMuted(m); $('muteBtn').textContent = m ? '音を出す' : '音を消す'; }

function finish() {
  const s = game.stage, how = game.over, stars = starsFor(game), endless = s.time === Infinity;
  let record = false;
  if (endless) { record = game.t > (save[s.id]?.best ?? 0); if (record) save[s.id] = { best: game.t }; }
  else if (stars > (save[s.id]?.stars ?? 0)) save[s.id] = { stars };
  store();
  const seal = $('seal');
  seal.innerHTML = { clear: `逃切<small>${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</small>`, caught: '捕獲', ejected: '退館<br>処分' }[how];
  $('resTitle').textContent = { clear: '逃げきった！', caught: '捕まった！', ejected: 'つまみ出された' }[how];
  $('resText').textContent = {
    clear: game.peakAnger < 15 ? '閉館時刻。あなたがいたことに、誰も気づいていません。' : '閉館時刻。何食わぬ顔で図書館を出ました。',
    caught: '肩をたたかれて、思わず悲鳴。館内の視線が集まります。',
    ejected: lastLoud ? `決め手は「${lastLoud}」。司書さんの我慢が限界に達しました。` : '走りまわる姿に、司書さんの我慢が限界に達しました。',
  }[how];
  const line = (k, v, ok) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; if (ok) dd.className = 'ok'; return [dt, dd]; };
  $('resStats').replaceChildren(
    ...line(endless ? '居残り時間' : '逃げた時間', fmt(game.t) + (record ? '（新記録）' : ''), record),
    ...line('いらいらの最大値（50未満で★）', `${Math.round(game.peakAnger)}`, how === 'clear' && game.peakAnger < 50),
    ...line('しおり（5枚で★）', `${game.marks}枚`, how === 'clear' && game.marks >= 5),
    ...line('大きな音を立てた回数', `${loudCount}回`),
  );
  const next = how === 'clear' && stageIndex < STAGES.length - 1;
  $('nextBtn').hidden = !next; $('nextBtn').textContent = '次の日へ';
  $('retryBtn').classList.toggle('main', !next);
  show('result'); sound.stamp();
  $(next ? 'nextBtn' : 'retryBtn').focus();
}
$('nextBtn').onclick = () => start(stageIndex + 1);
$('retryBtn').onclick = () => start(stageIndex);
$('titleBtn').onclick = toTitle;
$('quitBtn').onclick = () => { sound.resume(); toTitle(); };
$('resumeBtn').onclick = resume;
$('pauseBtn').onclick = pause;
$('muteBtn').onclick = () => mute(!sound.muted);
const micText = $('micNote').textContent;
$('micBtn').onclick = async () => {
  if (mic.on) { mic.stop(); $('micNote').textContent = micText; }
  else {
    try {
      sound.unlock();
      await mic.start(sound.ctx);
      $('micNote').textContent = 'マイク接続中。くしゃみも独り言も、もう鬼に聞こえます。';
    } catch { $('micNote').textContent = 'マイクを使えませんでした。ブラウザのマイク許可を確認してください。'; }
  }
  $('micBtn').setAttribute('aria-pressed', mic.on);
};

let bannerUntil = 0, hintUntil = 0;
function say(s, sec = 2) { if (s) $('banner').textContent = s; $('banner').classList.toggle('on', !!s); bannerUntil = now + sec; }
function hint(s, sec = 4.5) { if (s) $('hint').textContent = s; $('hint').classList.toggle('on', !!s); hintUntil = now + sec; }
function once(key, s) { if (told.has(key) || save.exam || game.sneeze || game.phone) return; told.add(key); hint(s); }

// ---- できごと → 音と絵 ----
function handle(e) {
  const p = game.player, pan = e.x === undefined ? 0 : (e.x - p.x) / 380;
  const ring = (r, color, o = {}) => view.add({ kind: 'ring', x: e.x, y: e.y, r, color, life: 0.7, ...o });
  const word = (s, size, color, o = {}) => view.add({ kind: 'word', s, x: e.x, y: e.y - 52, size, color, life: 1.1, rot: (Math.random() - 0.5) * 0.3, ...o });
  const cover = COVER[e.kind];
  switch (e.type) {
    case 'noise': {
      const big = e.cost >= 6 && e.src !== 'oniPile', loud = Math.min(1, e.cost / 26);
      if (e.src === 'step') sound.step(e.cost > 1);
      else if (e.src === 'creak') sound.creak(Math.min(1.3, 0.25 + e.cost / 8));
      else if (e.src === 'pile' || e.src === 'oniPile') { sound.crash(pan); view.jolt(12); }
      else if (e.src === 'sneeze') { sound.sneeze(); view.jolt(9); }
      else if (e.src === 'phone') sound.phone();
      else if (e.src === 'eraser') sound.eraser(pan);
      if (big && !e.masked) { loudCount++; lastLoud = e.word; }
      else if (!e.masked && e.cost > 2 && e.src === 'step') lastLoud = 'バタバタという足音';
      if (e.src === 'step' && e.cost < 1) ring(e.masked ? 30 : e.radius * 0.6, PAPER, { a: 0.28, lw: 1.5, life: 0.5 });
      else if (e.masked) { ring(50, YELLOW, { a: 0.5, dash: true }); word(e.word, 15, YELLOW, { hollow: true }); }
      else {
        const color = e.src === 'oniPile' ? RED : PAPER;
        ring(e.radius, color, { n: big ? 4 : 2, lw: 2 + loud * 4, life: 0.7 + loud * 0.6, a: 0.45 + loud * 0.4 });
        word(e.word, 17 + loud * 34, color);
      }
      if (e.src === 'creak') once('creak', '板がむき出しの床はきしむ。よけるか、忍び足で');
      if (e.src === 'pile') once('pile', '本の山のそばは忍び足で通ろう');
      if (e.src === 'step' && e.cost > 1 && !e.masked) once('run', '走ると足音が響く。司書のいらいらが満ちたら退館だ');
      break;
    }
    case 'tiptoe': sound.tiptoe(); break;
    case 'oniStep':
      sound.oniStep(e.d, pan, e.chase);
      if (e.d < 430) {
        ring(e.chase ? 46 : 32, RED, { lw: 2.5, life: 0.55, a: 0.75 });
        if (e.chase || Math.random() < 0.4) word(e.chase ? 'ドッ' : 'ヒタ', e.chase ? 16 : 12, RED, { y: e.y - 14, life: 0.6 });
      }
      break;
    case 'spotted': sound.spotted(); view.jolt(3); say('見つかった！', 1.3); once('spot', '棚の陰に入って視線を切ろう。司書の前では鬼も走れない'); break;
    case 'lost': word('…どこだ？', 14, YELLOW); break;
    case 'oniHear': word('ん？', 16, YELLOW); break;
    case 'oniScolded': word('しずかに！', 24, PAPER, { life: 1.8, y: e.y - 88 }); say('鬼が叱られている！', 2.2); break;
    case 'newOni': say('鬼がふえた！', 2.4); sound.spotted(); break;
    case 'shush': sound.shush(pan); word('しーっ！', 40, PAPER, { life: 1.8 }); view.add({ kind: 'word', s: 'しーっ！', x: p.x, y: p.y - 96, size: 34, color: PAPER, life: 1.5 }); view.jolt(4); break;
    case 'noRun': sound.shush(pan); word('走らない！', 25, PAPER, { life: 1.6 }); break;
    case 'maskWarn':
      if (e.kind === 'thunder') view.flash = 1;
      say(cover.warn, e.warn); break;
    case 'maskStart': sound[e.kind](e.dur); say(cover.go, e.dur); if (e.kind !== 'bell') view.jolt(5); break;
    case 'maskEnd': say('', 0); break;
    case 'sneezeWarn': sound.inhale(); hint(`くしゃみが出そう！ ${quietKey} を押しつづけてこらえる`, 3); break;
    case 'held': sound.relief(); hint('', 0); word('…ふぅ', 17, '#a9e6bb'); break;
    case 'phoneWarn': sound.tone({ type: 'square', freq: 148, peak: 0.03, decay: 0.2 }); hint(`マナーモードを忘れてた！ 立ち止まって ${quietKey} で止める`, 4); break;
    case 'silenced': sound.relief(); hint('', 0); word('ピッ', 17, '#a9e6bb'); break;
    case 'mark': sound.mark(); word(e.bonus ? '消しゴム+1' : 'しおり', 16, YELLOW); break;
    case 'over':
      endAt = now + (e.how === 'clear' ? 0.9 : 1.5);
      if (e.how === 'caught') { sound.scream(); view.jolt(14); view.add({ kind: 'word', s: 'ひゃああっ！！', x: p.x, y: p.y - 70, size: 46, color: PAPER, life: 3, rot: -0.08 }); view.add({ kind: 'ring', x: p.x, y: p.y, r: 900, color: PAPER, n: 6, lw: 5, life: 1.4 }); }
      if (e.how === 'ejected') { sound.shush(); view.add({ kind: 'word', s: 'お引き取りください', x: p.x, y: p.y - 80, size: 32, color: PAPER, stroke: '#c5321f', life: 3 }); }
      if (e.how === 'clear') sound.bell(2);
  }
}

function hud() {
  const g = game, m = g.mask, c = g.stage.mask;
  $('clock').textContent = fmt(g.stage.time === Infinity ? g.t : Math.ceil(g.left));
  $('angerFill').style.transform = `scaleX(${g.anger / 100})`;
  $('anger').className = `anger ${g.anger >= 75 ? 'high' : g.anger >= 45 ? 'mid' : ''}`;
  $('anger').setAttribute('aria-valuenow', Math.round(g.anger));
  $('cover').classList.toggle('on', m.active);
  $('coverName').textContent = COVER[c.kind][m.active ? 'on' : 'next'];
  // 雷だけは、いつ来るか教えない
  const k = m.active ? (m.until - g.t) / c.dur : c.kind === 'thunder' ? 0 : 1 - (m.at - g.t) / (m.start === undefined ? c.first : c.every);
  $('coverFill').style.transform = `scaleX(${Math.max(0, Math.min(1, k))})`;
  $('erasers').textContent = g.erasers; $('marks').textContent = g.marks;
}

function frame(ms) {
  const dt = last ? Math.min(0.05, (ms - last) / 1000) : 0;
  last = ms; now += dt;
  let danger = 0;
  const live = screen === 'play' || screen === 'title';
  if (live) {
    if (screen === 'play' && !game.over && mic.on) {
      const v = mic.read();
      if (v > 0 && game.t > 1) game.micNoise(v);
    }
    acc += dt;
    const inp = input();
    while (acc >= 1 / 60) { acc -= 1 / 60; game.update(1 / 60, inp); }
    const events = game.drain();
    if (screen === 'play') events.forEach(handle);
  }
  if (screen === 'play') {
    if (tips.length && game.t >= tips[0][0] && !game.sneeze && !game.phone) hint(tips.shift()[1]);
    for (const o of game.onis) {
      if (o.state === 'scolded') continue;
      const d = Math.hypot(o.x - game.player.x, o.y - game.player.y);
      danger = Math.max(danger, (1 - d / 330) * (o.state === 'chase' ? 1 : 0.65));
    }
    if (game.over) danger = 0;
    if (sound.heart(danger, now)) beat = 1;
    const sec = Math.floor(game.t);
    if (sec !== lastTick) { lastTick = sec; if (!game.over && danger <= 0) sound.tick(sec % 2); }
    if (!closing && game.left <= 9) { closing = true; sound.closing(); say('まもなく閉館です', 2.5); }
    if (now > bannerUntil) say('', 0);
    if (now > hintUntil) hint('', 0);
    hud();
    if (game.over && now >= endAt) finish();
  }
  beat = Math.max(0, beat - dt * 2.4);
  const tall = innerHeight > innerWidth;
  view.draw(live ? dt : 0, { now, danger, beat, demo: game.demo, pad: touch ? (tall ? [130, 210] : [60, 30]) : [60, 60] });
  requestAnimationFrame(frame);
}

toTitle();
document.fonts?.load('20px "Dela Gothic One"', 'しーっ！');
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('debug')) window.dbg = { get game() { return game; }, start, view, mic };
