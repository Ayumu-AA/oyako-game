/* ランキングの 取得。ゲーム×学年×イベント ごとの 上位10 と 自分の 順位。
   つながらないときは 最後に 取れた表を 出す（localStorage）。

   読むのは scores では なく best_scores（supabase/003_best_scores.sql）。
   scores は 1プレイ1行なので、そのまま 並べると 同じ人が 何度も 遊んだぶん 枠を 取ってしまい、
   自分の順位も「自分より上の【行】の数＋1」に なって 実際より 下に 見える。
   best_scores は 人ごとの ベスト 1行だけ。送るのは これまでどおり scores（insert 専用）。 */
import { store } from './storage';
import { ensureUser, getClient } from './supabase';
import { eventCode } from './config';
import { getSeat, seatAsk } from './seat';
import { isSeatMissing, noteSeatMissing, seatUsable } from './schema';
import type { Level, Mode } from '../game/types';

export interface RankRow { nickname: string; score: number; seconds: number; rank_i: number; played_at: string; user_id?: string; seat_no?: number | null }
export interface RankTable {
  rows: RankRow[];                                  // 上位10（1人1行）
  mine: { rank: number; row: RankRow } | null;      // 自分の ベストと 順位
  total: number;                                    // このゲーム×学年で あそんだ【人】の数（プレイ回数ではない）
  fetchedAt: number;
}

/* ランキングに のせる ゲーム。
   当日は「はやおし（ひとり）」だけに しぼる（ほかは 一旦 なし）。
   もどすときは ここに 足せば 画面も 掲示も そのまま 動く。 */
export const RANK_MODES: { mode: Mode; label: string }[] = [
  { mode: 'battle1', label: 'はやおし（ひとり）' },
];
/** ランキングに 出るモードか（クロスワード系は 時間制で 別ものなので 出さない） */
export function rankable(mode: Mode): boolean { return RANK_MODES.some((m) => m.mode === mode); }

/* ===== きかん（今週・今月・ぜんぶ） =====
   おうちで あそぶ アプリに なったので、ぜんぶの 記録だけだと
   さいしょに 良い点を 出した 人が ずっと 1位に 居すわって、あとの子が あきらめる。
   「今週」を はじめに 見せて、毎週 1位を ねらえるように する。 */
export type Span = 'week' | 'month' | 'all';
export const SPANS: { v: Span; b: string }[] = [
  { v: 'week', b: '今週' }, { v: 'month', b: '今月' }, { v: 'all', b: 'ぜんぶ' },
];
export const SPAN_WORD: Record<Span, string> = { week: '今週', month: '今月', all: 'いままで' };

/** その きかんの はじまり。週は 月よう日の 0時、月は 1日の 0時（どちらも 端末の 時計）。
    'all' は かぎりなし なので null */
export function spanStart(span: Span, now: Date = new Date()): Date | null {
  if (span === 'all') return null;
  if (span === 'month') return new Date(now.getFullYear(), now.getMonth(), 1);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));   /* 日よう日(0) は 6日 もどす＝その週の 月よう日 */
  return d;
}

/** 1プレイ1行の 並びを「人ごとに 1行」に まとめる。
    もとの 並びが すでに よい順なので、はじめて 出てきた 人の 行だけ のこせばよい */
export function bestPerUser<T extends { user_id?: string; nickname: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    const k = r.user_id ? 'u:' + r.user_id : 'n:' + r.nickname;
    if (seen.has(k)) continue;
    seen.add(k); out.push(r);
  }
  return out;
}

const cacheKey = (ev: string, mode: string, lv: number, span: Span = 'all') =>
  'oyako-rank-' + ev + '-' + mode + '-' + lv + (span === 'all' ? '' : '-' + span);
export function cachedTable(ev: string, mode: Mode, lv: Level, span: Span = 'all'): RankTable | null {
  try { return JSON.parse(store(cacheKey(ev, mode, lv, span)) || 'null'); } catch { return null; }
}

export const RANK_TABLE = 'best_scores';   /* 人ごとの ベスト 1行だけの view */

/** 自分の行を 引くときの 目じるし。受付番号が あれば 番号（端末が ちがっても 同じ人）、
    無ければ 端末の 匿名ID。supabase/007_score_seat.sql の best_scores と 同じ 考えかた */
export function myKey(lv: Level): { col: 'seat_no' | 'user_id'; val: number } | null {
  const ev = eventCode();
  if (!seatAsk(ev) || !seatUsable()) return null;   /* サーバーが 古いときは 端末の IDで 引く */
  const sn = getSeat(ev, lv);
  return sn && sn > 0 ? { col: 'seat_no', val: sn } : null;
}

/** 今週・今月の 表。best_scores は「いままでの ベスト」なので きかんを しぼれない。
    scores（1プレイ1行）を きかんで しぼって 取り、ここで 人ごとに まとめる。
    点の 高い順に 取るので、上位10人は かならず この中に いる。
    2000件を こえて あそんだ ときだけ「◯人が あそびました」が 少なめに 出る */
async function fetchSpanTable(ev: string, mode: Mode, lv: Level, span: Span): Promise<RankTable | null> {
  const c = getClient(); if (!c) return null;
  const from = spanStart(span);
  if (!from) return null;
  try {
    const { data, error } = await c.from('scores')
      .select('user_id,nickname,score,seconds,rank_i,played_at')
      .eq('event_code', ev).eq('mode', mode).eq('level', lv)
      .gte('played_at', from.toISOString())
      .order('score', { ascending: false }).order('seconds', { ascending: true }).order('played_at', { ascending: true })
      .limit(2000);
    if (error || !data) return null;
    const best = bestPerUser(data as RankRow[]);
    const uid = await ensureUser();
    const i = uid ? best.findIndex((r) => r.user_id === uid) : -1;
    const t: RankTable = {
      rows: best.slice(0, 10),
      mine: i >= 0 ? { rank: i + 1, row: best[i] } : null,
      total: best.length, fetchedAt: Date.now(),
    };
    try { store(cacheKey(ev, mode, lv, span), JSON.stringify(t)); } catch { /* 容量 */ }
    return t;
  } catch { return null; }
}

/** 上位10 と 自分の順位。自分の順位は「自分のベストより 上の【人】の数 + 1」 */
export async function fetchTable(ev: string, mode: Mode, lv: Level, span: Span = 'all'): Promise<RankTable | null> {
  if (span !== 'all') return fetchSpanTable(ev, mode, lv, span);
  const c = getClient(); if (!c) return null;
  try {
    const { data, error } = await c.from(RANK_TABLE)
      .select('nickname,score,seconds,rank_i,played_at,user_id')
      .eq('event_code', ev).eq('mode', mode).eq('level', lv)
      .order('score', { ascending: false }).order('seconds', { ascending: true }).order('played_at', { ascending: true })
      .limit(10);
    if (error || !data) return null;
    const rows = data as RankRow[];
    const { count } = await c.from(RANK_TABLE).select('id', { count: 'exact', head: true }).eq('event_code', ev).eq('mode', mode).eq('level', lv);
    const uid = await ensureUser();
    let key = myKey(lv);
    let mine: RankTable['mine'] = null;
    if (uid || key) {
      const mineQ = (k: typeof key) => c.from(RANK_TABLE).select('nickname,score,seconds,rank_i,played_at')
        .eq('event_code', ev).eq('mode', mode).eq('level', lv).eq(k ? k.col : 'user_id', k ? k.val : uid!)
        .order('score', { ascending: false }).order('seconds', { ascending: true }).limit(1);
      let { data: my, error: myErr } = await mineQ(key);
      /* サーバーが 古くて 受付番号の 列が 無いときは 端末の IDで 引きなおす */
      if (isSeatMissing(myErr) && key) { noteSeatMissing(); key = null; ({ data: my } = await mineQ(null)); }
      const best = my && my[0] as RankRow | undefined;
      if (best) {
        const { count: better } = await c.from(RANK_TABLE).select('id', { count: 'exact', head: true })
          .eq('event_code', ev).eq('mode', mode).eq('level', lv)
          .or(`score.gt.${best.score},and(score.eq.${best.score},seconds.lt.${best.seconds})`);
        mine = { rank: (better || 0) + 1, row: best };
      }
    }
    const t: RankTable = { rows, mine, total: count || rows.length, fetchedAt: Date.now() };
    try { store(cacheKey(ev, mode, lv), JSON.stringify(t)); } catch { /* 容量 */ }
    return t;
  } catch { return null; }
}

/** そのイベントで つかわれている 名前を 取ってくる（名前を 決めるとき かぶりを 教えるため）。
    1クエリ・名前だけ。取れなければ 空（＝かぶり判定なしで 素どおり） */
export async function fetchNames(ev: string, limit = 600): Promise<string[]> {
  const c = getClient(); if (!c) return [];
  try {
    const { data } = await c.from(RANK_TABLE).select('nickname').eq('event_code', ev).limit(limit);
    return [...new Set((data || []).map((r) => String((r as { nickname: string }).nickname)).filter(Boolean))];
  } catch { return []; }
}

/** 掲示用：全モード・両学年を まとめて 取る（こちらも 人ごとの ベストだけ） */
export async function fetchAll(ev: string, limit = 5): Promise<Record<string, RankRow[]>> {
  const c = getClient(); const out: Record<string, RankRow[]> = {};
  if (!c) return out;
  try {
    const { data } = await c.from(RANK_TABLE).select('mode,level,nickname,score,seconds,rank_i,played_at')
      .eq('event_code', ev).order('score', { ascending: false }).order('seconds', { ascending: true }).limit(2000);
    for (const r of (data || []) as (RankRow & { mode: string; level: number })[]) {
      const k = r.mode + '-' + r.level;
      (out[k] ||= []);
      if (out[k].length < limit) out[k].push(r);
    }
  } catch { /* 表示側で 空を 扱う */ }
  return out;
}
