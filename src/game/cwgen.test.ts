import { describe, it, expect } from 'vitest';
import { makeBoard, type CwPuzzle } from './cwgen';
import { boardFor, CW_KINDS, cwCells, cwKey } from './cross';
import { CW_WORDS } from '../data/cwwords';

/** 2文字いじょう つづく ところが ぜんぶ カギのある ことばか（よけいな ことばが できていないか） */
function stray(p: CwPuzzle): string[] {
  const bad: string[] = [];
  const R = p.g.length, C = p.g[0].length;
  const have = new Set(p.w.map((w) => w.d + ':' + w.r + ':' + w.c + ':' + w.w));
  for (const down of [false, true]) {
    for (let a = 0; a < (down ? C : R); a++) {
      let run = '', sr = 0, sc = 0;
      for (let b = 0; b <= (down ? R : C); b++) {
        const r = down ? b : a, c = down ? a : b;
        const ch = b < (down ? R : C) ? p.g[r][c] : '#';
        if (ch !== '#') { if (!run) { sr = r; sc = c; } run += ch; }
        else {
          if ([...run].length >= 2 && !have.has((down ? 'D' : 'A') + ':' + sr + ':' + sc + ':' + run)) bad.push(run);
          run = '';
        }
      }
    }
  }
  return bad;
}

describe('クロスワードの 単語辞書', () => {
  it('ひらがなだけ・3〜6文字・同じ ことばが 2回 ない・カギ文に こたえが 入っていない', () => {
    for (const lv of [1, 2] as const) {
      const seen = new Set<string>();
      for (const [w, q] of CW_WORDS[lv]) {
        expect(w, w).toMatch(/^[ぁ-んー]+$/);
        expect([...w].length, w).toBeGreaterThanOrEqual(3);
        expect([...w].length, w).toBeLessThanOrEqual(6);
        expect(seen.has(w), w + ' が 2回 出てくる').toBe(false);
        expect(q.indexOf(w), 'カギ文に こたえ: ' + w).toBe(-1);
        seen.add(w);
      }
      expect(seen.size).toBeGreaterThanOrEqual(100);
    }
  });
});

describe('クロスワードの 盤面づくり', () => {
  it('どの 種でも 盤面が でき、よけいな ことばが できない', () => {
    for (const lv of [1, 2] as const) {
      for (let i = 0; i < CW_KINDS; i++) {
        const p = boardFor(lv, i);
        expect(stray(p), 'lv' + lv + ' idx' + i).toEqual([]);
        expect(p.w.length, 'lv' + lv + ' idx' + i).toBeGreaterThanOrEqual(5);
        /* 盤面の 字と ことばが そろっているか */
        for (const w of p.w) cwCells(w).forEach((pos, k) => expect(p.g[pos[0]][pos[1]]).toBe([...w.w][k]));
        /* 行の 長さが そろっているか（画面の マス目が くずれる） */
        p.g.forEach((row) => expect([...row].length).toBe([...p.g[0]].length));
        /* 字のマスは かならず どれかの ことばに 入っている。
           どの ことばにも 入っていない マスが あると、タップしても 字が 入れられず
           「のこり0マス」に ならないので、いつまでも 完成しない */
        const inWord = new Set<string>();
        p.w.forEach((w) => cwCells(w).forEach((c) => inWord.add(cwKey(c[0], c[1]))));
        p.g.forEach((row, r) => [...row].forEach((ch, c) => {
          if (ch !== '#') expect(inWord.has(cwKey(r, c)), 'lv' + lv + ' idx' + i + ' ' + r + ',' + c).toBe(true);
        }));
      }
    }
  });
  it('同じ 種なら 同じ 盤面。ちがう 種なら ちがう 盤面', () => {
    expect(JSON.stringify(makeBoard(1, 42))).toBe(JSON.stringify(makeBoard(1, 42)));
    expect(JSON.stringify(makeBoard(1, 42))).not.toBe(JSON.stringify(makeBoard(1, 43)));
  });
});
