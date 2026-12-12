/* クロスワードの 盤面づくり。

   手作りの 盤面は 6つ しか なく、家で あそぶと すぐ 一周して しまうので、
   単語辞書（src/data/cwwords.ts）から 盤面を 組み立てる。

   ・同じ 種（seed）からは いつも 同じ 盤面が できる。
     「さいしょから やりなおす」で 同じ問題を もう一度 出すために 必要。
   ・ヨコ・タテとも、2文字いじょう つづく ところは かならず カギの ある ことばに する。
     （となり合わせで 意味のない 2文字が できると、こたえが 合っているのに
       まちがいに 見える ので） */
import { CW_WORDS } from '../data/cwwords';
import type { DataLv } from './types';

export interface CwWord { d: 'A' | 'D'; r: number; c: number; w: string; q: string }
export interface CwPuzzle { g: string[]; w: CwWord[] }

/** たねつきの 乱数（mulberry32）。Math.random とちがい、同じ たねなら 同じ 並びに なる */
export function seeded(seed: number): () => number {
  let a = (seed * 0x9e3779b1 + 0x6d2b79f5) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function mix<T>(a: readonly T[], rnd: () => number): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; }
  return b;
}

type Cell = string;                 /* '' は 空きマス */
type Grid = Cell[][];
const EMPTY = '';

/** その ことばを その むきで そこに 置けるか。置けるなら 交わる 数を 返す（置けないときは -1） */
function fitAt(g: Grid, word: string, r: number, c: number, down: boolean): number {
  const R = g.length, C = g[0].length, L = [...word].length;
  const ch = [...word];
  if (down ? r + L > R : c + L > C) return -1;
  /* ことばの 前後は 空き（または 盤の外）で ないと、よけいな つながりが できる */
  if (down) {
    if (r > 0 && g[r - 1][c] !== EMPTY) return -1;
    if (r + L < R && g[r + L][c] !== EMPTY) return -1;
  } else {
    if (c > 0 && g[r][c - 1] !== EMPTY) return -1;
    if (c + L < C && g[r][c + L] !== EMPTY) return -1;
  }
  let cross = 0;
  for (let i = 0; i < L; i++) {
    const rr = down ? r + i : r, cc = down ? c : c + i;
    const cur = g[rr][cc];
    if (cur !== EMPTY) {
      if (cur !== ch[i]) return -1;
      cross++;
      continue;
    }
    /* 空きマスに 字を 置くなら、直交する となりは 空きで なければ ならない */
    if (down) {
      if (cc > 0 && g[rr][cc - 1] !== EMPTY) return -1;
      if (cc + 1 < C && g[rr][cc + 1] !== EMPTY) return -1;
    } else {
      if (rr > 0 && g[rr - 1][cc] !== EMPTY) return -1;
      if (rr + 1 < R && g[rr + 1][cc] !== EMPTY) return -1;
    }
  }
  return cross;
}

function put(g: Grid, word: string, r: number, c: number, down: boolean) {
  [...word].forEach((ch, i) => { if (down) g[r + i][c] = ch; else g[r][c + i] = ch; });
}

/** 字が ある ところだけを 切り出して、文字列の 盤面に する */
function trim(g: Grid, ws: CwWord[]): CwPuzzle {
  let r0 = g.length, r1 = -1, c0 = g[0].length, c1 = -1;
  g.forEach((row, r) => row.forEach((ch, c) => {
    if (ch === EMPTY) return;
    if (r < r0) r0 = r; if (r > r1) r1 = r;
    if (c < c0) c0 = c; if (c > c1) c1 = c;
  }));
  const out: string[] = [];
  for (let r = r0; r <= r1; r++) {
    let line = '';
    for (let c = c0; c <= c1; c++) line += g[r][c] === EMPTY ? '#' : g[r][c];
    out.push(line);
  }
  return { g: out, w: ws.map((w) => ({ ...w, r: w.r - r0, c: w.c - c0 })) };
}

interface Built { puz: CwPuzzle; n: number }
function build(rows: readonly (readonly [string, string])[], size: number, want: number, rnd: () => number): Built {
  const g: Grid = Array.from({ length: size }, () => Array.from({ length: size }, () => EMPTY));
  const pool = mix(rows, rnd).filter((x) => [...x[0]].length <= size);
  const ws: CwWord[] = [];
  const used = new Set<string>();
  /* 1つめは まん中あたりに ヨコに 置く。長めの ことばを えらぶと 交わりが 作りやすい */
  const first = pool.find((x) => [...x[0]].length >= Math.min(4, size)) || pool[0];
  if (!first) return { puz: { g: [], w: [] }, n: 0 };
  const fl = [...first[0]].length;
  const fr = Math.floor(size / 2), fc = Math.floor((size - fl) / 2);
  put(g, first[0], fr, fc, false);
  ws.push({ d: 'A', r: fr, c: fc, w: first[0], q: first[1] });
  used.add(first[0]);

  for (let pass = 0; pass < 4 && ws.length < want; pass++) {
    for (const [word, clue] of pool) {
      if (ws.length >= want) break;
      if (used.has(word)) continue;
      const spots: { r: number; c: number; down: boolean; cross: number }[] = [];
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) for (const down of [true, false]) {
        const cross = fitAt(g, word, r, c, down);
        if (cross > 0) spots.push({ r, c, down, cross });
      }
      if (!spots.length) continue;
      /* 交わりが 多い ところを 先に（ばらけた 盤面に ならないように） */
      spots.sort((a, b) => b.cross - a.cross);
      const top = spots.filter((s) => s.cross === spots[0].cross);
      const s = top[Math.floor(rnd() * top.length)];
      put(g, word, s.r, s.c, s.down);
      ws.push({ d: s.down ? 'D' : 'A', r: s.r, c: s.c, w: word, q: clue });
      used.add(word);
    }
  }
  return { puz: trim(g, ws), n: ws.length };
}

/** 種から 盤面を 1つ 作る。ていがくねん 6×6・6語、こうがくねん 7×7・8語 を ねらう */
export function makeBoard(lv: DataLv, seed: number): CwPuzzle {
  const size = lv === 1 ? 6 : 7;
  const want = lv === 1 ? 6 : 8;
  const rows = CW_WORDS[lv] || CW_WORDS[1];
  let best: Built | null = null;
  for (let t = 0; t < 24; t++) {
    const got = build(rows, size, want, seeded(seed * 97 + t));
    if (got.n >= want) return got.puz;
    if (!best || got.n > best.n) best = got;
  }
  return (best as Built).puz;
}
