// マップの文字
//  # 壁   S 本棚(視線も遮る)   T 机   C カウンター   B 観葉植物   N 読書中の利用者
//  c きしむ床板   p 積まれた本   d ほこりっぽい場所
//  P プレイヤー   O 鬼   L 司書
const MAP_A = [
  '##############################',
  '#..........................O.#',
  '#.SSSSSS.SSSSSS..SSSSS.SSSSS.#',
  '#.......c...........c........#',
  '#.SSSSSS.SSSSSS..SSSSS.SSSSS.#',
  '#....p..............p........#',
  '#.SSSSSS.SSSSSS..SSSSS.SSSSS.#',
  '#............................#',
  '#..........c......c..........#',
  '#..N..N................N..N..#',
  '#..TTTT....CCCCCCC....TTTT...#',
  '#...N.................N......#',
  '#B............L.............B#',
  '#..SS..SS..........SS..SS....#',
  '#..SS..SS...cccc...SS..SS....#',
  '#..SSp.SS..........SS.pSS....#',
  '#..SS..SS..SSSSSS..SS..SS....#',
  '#............................#',
  '#..P.........................#',
  '##############################',
];

const MAP_B = [
  '##############################',
  '#O....c.................c..O.#',
  '#.SS.SS.SSSSS..SSSSS.SS.SS.S.#',
  '#.SS.SS.........c....SS.SS.S.#',
  '#.SSpSS.SSSSS..SSSSS.SSpSS.S.#',
  '#.SS.SS...p..........SS.SS.S.#',
  '#.SS.SS.SSSSS..SSSSS.SS.SS.S.#',
  '#............cc..............#',
  '#..N..N..N.........N..N..N...#',
  '#..TTTTTTT..CCCCC..TTTTTTT...#',
  '#...N..N.............N..N....#',
  '#.............L..............#',
  '#.SSSSSS.SSS..cc..SSS.SSSSSS.#',
  '#..dd..........p.........dd..#',
  '#.SSSSSS.SSSSS...SSSSSSSSSSS.#',
  '#.......c.....cc......c......#',
  '#.SSSSSSS.SSSSSSS.SSSSS.SSSS.#',
  '#....d.................p.....#',
  '#..............P.............#',
  '##############################',
];

const MAP_C = [
  '##############################',
  '#O..........................O#',
  '#.SSSS.SSSS.SS..SS.SSSS.SSSS.#',
  '#...c......pSS..SS......c....#',
  '#.SSSS.SSSS.SS..SS.SSSS.SSSS.#',
  '#..d..p.....cc..cc......d....#',
  '#.SSSS.SSSS........SSSSpSSSS.#',
  '#............N..N............#',
  '#.S.SS.SSS...TTTT...SSS.SS.S.#',
  '#.S.SS.......N..N.......SS.S.#',
  '#.S.SS.SSS..........SSS.SS.S.#',
  '#.ScSS......CCCCCC......SSpS.#',
  '#.S.SS.SSS.....L....SSS.SS.S.#',
  '#........................c...#',
  '#.SSSSS.SSSS.cccc.SSSS.SSSSS.#',
  '#....p......d....d......p....#',
  '#.SSSSS.SSSS.SSSS.SSSS.SSSSS.#',
  '#.......c.............c......#',
  '#.............P..............#',
  '##############################',
];

export const STAGES = [
  {
    id: 'weekday', floor: '1F', name: '平日の昼下がり', map: MAP_A, time: 60, onis: 1, look: 'day',
    chase: 146, sneezeEvery: 21, phoneEvery: 0,
    mask: { kind: 'bell', first: 13, every: 19, dur: 4.6, warn: 2 },
    note: '鬼は1人。柱時計の鐘が味方です',
  },
  {
    id: 'exam', floor: '2F', name: '試験前の土曜日', map: MAP_B, time: 75, onis: 2, look: 'dusk',
    chase: 150, sneezeEvery: 19, phoneEvery: 27,
    mask: { kind: 'train', first: 12, every: 18, dur: 5, warn: 2.2 },
    note: '鬼は2人。スマホの電源、切りましたか',
  },
  {
    id: 'storm', floor: '3F', name: '雷雨の閉館まぎわ', map: MAP_C, time: 90, onis: 2, look: 'night',
    chase: 154, sneezeEvery: 17, phoneEvery: 25,
    mask: { kind: 'thunder', first: 9, every: 11, jitter: 7, dur: 3.4, warn: 0.9 },
    note: '暗い館内。稲光のすぐあとが走りどき',
  },
  {
    id: 'endless', floor: 'B1', name: '終わらない居残り', map: MAP_B, time: Infinity, onis: 1, look: 'night',
    chase: 144, sneezeEvery: 18, phoneEvery: 26, addOniEvery: 40, maxOnis: 4,
    mask: { kind: 'bell', first: 12, every: 19, dur: 4.6, warn: 2 },
    note: '閉館なし。鬼は40秒ごとに増えます',
  },
];
