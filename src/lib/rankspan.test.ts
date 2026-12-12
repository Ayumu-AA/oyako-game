import { describe, it, expect, beforeEach } from 'vitest';
import { spanStart, bestPerUser, SPANS } from './ranking';

describe('ランキングの きかん', () => {
  it('今週は 月よう日の 0時から', () => {
    /* 2026-12-12 は 金よう日 → その週の 月よう日は 12-07 */
    expect(spanStart('week', new Date(2026, 11, 12, 15, 30))?.toDateString())
      .toBe(new Date(2026, 11, 7).toDateString());
    /* 日よう日は「その週」の おわり。月よう日まで 6日 もどす */
    expect(spanStart('week', new Date(2026, 11, 13, 1, 0))?.toDateString())
      .toBe(new Date(2026, 11, 7).toDateString());
    /* 月よう日の 朝は その日の 0時 */
    expect(spanStart('week', new Date(2026, 11, 14, 0, 1))?.toDateString())
      .toBe(new Date(2026, 11, 14).toDateString());
    /* 月をまたぐ 週も ただしく もどる */
    expect(spanStart('week', new Date(2027, 0, 1, 12, 0))?.toDateString())
      .toBe(new Date(2026, 11, 28).toDateString());
  });
  it('今月は 1日の 0時から。ぜんぶは かぎりなし', () => {
    const m = spanStart('month', new Date(2026, 11, 12, 15, 30))!;
    expect(m.getDate()).toBe(1);
    expect(m.getMonth()).toBe(11);
    expect(m.getHours()).toBe(0);
    expect(spanStart('all')).toBe(null);
  });
  it('はじまりは かならず 0時ちょうど', () => {
    for (const d of [new Date(2026, 5, 3, 23, 59, 59), new Date(2026, 0, 1, 0, 0, 1)]) {
      for (const s of ['week', 'month'] as const) {
        const t = spanStart(s, d)!;
        expect([t.getHours(), t.getMinutes(), t.getSeconds()]).toEqual([0, 0, 0]);
      }
    }
  });
  it('えらべるのは 今週・今月・ぜんぶ の 3つ', () => {
    expect(SPANS.map((s) => s.v)).toEqual(['week', 'month', 'all']);
  });
});

describe('人ごとに 1行に まとめる', () => {
  it('同じ人が 何回 あそんでも 1行。よい順の さいしょが のこる', () => {
    const rows = [
      { user_id: 'a', nickname: 'あい', score: 30 },
      { user_id: 'b', nickname: 'ぶん', score: 28 },
      { user_id: 'a', nickname: 'あい', score: 25 },
      { user_id: 'c', nickname: 'しろ', score: 20 },
      { user_id: 'b', nickname: 'ぶん', score: 10 },
    ];
    expect(bestPerUser(rows).map((r) => [r.user_id, r.score])).toEqual([['a', 30], ['b', 28], ['c', 20]]);
  });
  it('user_id が 無い 古い行は なまえで まとめる', () => {
    const rows = [{ nickname: 'あい', score: 9 }, { nickname: 'あい', score: 4 }, { nickname: 'ぶん', score: 3 }];
    expect(bestPerUser(rows).length).toBe(2);
  });
});

/* config.ts は localStorage と location を じかに 見る（画面で 動く ところ）。
   テストは node なので、小さな にせものを 置いてから よみこむ */
describe('おわった イベントの コード', () => {
  const g = globalThis as unknown as { localStorage?: unknown; location?: unknown };
  let box: Record<string, string> = {};
  beforeEach(() => {
    box = {};
    g.localStorage = {
      getItem: (k: string) => (k in box ? box[k] : null),
      setItem: (k: string, v: string) => { box[k] = v; },
      removeItem: (k: string) => { delete box[k]; },
    };
    g.location = { search: '' };
  });

  it('端末に T2026-12 が のこっていたら home に そろえる', async () => {
    const { eventCode } = await import('./config');
    box['oyako-event'] = 'T2026-12';
    expect(eventCode()).toBe('home');
    expect(box['oyako-event']).toBe(undefined);   /* 1回 消すので 2回目からは すなおに home */
    expect(eventCode()).toBe('home');
  });
  it('おわっていない コードは そのまま のこる', async () => {
    const { eventCode } = await import('./config');
    box['oyako-event'] = 'T2027-07';
    expect(eventCode()).toBe('T2027-07');
  });
  it('URL で はっきり わたせば おわった コードでも つかえる（掲示ページ用）', async () => {
    const { eventCode } = await import('./config');
    g.location = { search: '?e=T2026-12' };
    expect(eventCode()).toBe('T2026-12');
  });
  it('なにも なければ home', async () => {
    const { eventCode } = await import('./config');
    expect(eventCode()).toBe('home');
  });
});
