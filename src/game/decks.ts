/* 出題デッキ。モードと学年から その回に出す問題の並びを作る */
import { PCODE, PREF, FLAG, KOKUGO, RIKA, REKISHI, EIGO, LV1_PREF, LV1_FLAG, HINT2 } from '../data/questions';
import { KANJI_Q } from '../data/kanji';
import { RIKA_Q } from '../data/rika';
import { REKISHI_IMAGES } from '../data/rekishi_images';
import { plain } from './furigana';
import { hasArt } from './art';
import { makePuzzle } from './math10';
import { orderBySeen, missKeys } from './records';
import { pickN } from './util';
import { dataLv } from './types';
import type { DataLv, DeckItem, Level, Mode, RelayQ, Subject } from './types';

type Row = [string, string, string, string[], string, number, string?];
const HINT2_MAP = HINT2 as Record<string, Record<string, string[]>>;
const SRC: Record<string, Row[]> = { kokugo: KOKUGO as Row[], rika: RIKA as Row[], eigo: EIGO as Row[], rekishi: REKISHI as Row[] };
const LV1_PREF_SET = LV1_PREF as Set<string>;
const LV1_FLAG_SET = LV1_FLAG as Set<string>;

/** 親子ヒントリレー系（pref/flag/kokugo/rika/rekishi/eigo）のデッキ */
export function relayDeck(sub: Subject, lv: DataLv): RelayQ[] {
  if (sub === 'pref') {
    return orderBySeen('pref', (PREF as Row[]).map((q, i) => [q, PCODE(i) as string] as const)
      .filter((p) => lv === 2 || LV1_PREF_SET.has(p[0][0]))   /* 高学年は 47 ぜんぶ。低学年は 子どもが 知っている 県だけ */
      .map((p) => { const q = p[0]; return { name: q[0], yomi: q[1], tag: q[2] + '地方', hints: q[3].concat(HINT2_MAP.pref[q[0]] || []), fact: q[4], art: null, mk: p[1], sub: 'pref' as const }; }));
  }
  if (sub === 'flag') {
    type FRow = [string, string, string, string, string[], string];
    return orderBySeen('flag', (FLAG as FRow[]).filter((q) => lv === 1 ? LV1_FLAG_SET.has(q[0]) : !LV1_FLAG_SET.has(q[0]))
      .map((q) => ({ name: q[0], yomi: q[1], tag: q[2], hints: q[4].concat(HINT2_MAP.flag[q[0]] || []), fact: q[5], art: { t: 'flag' as const, k: q[3] }, mk: q[3], sub: 'flag' as const })));
  }
  const src = SRC[sub];
  if (!src) return [];
  const rows: RelayQ[] = src.filter((q) => {
    /* 理科だけ 学年（3〜6）で 持っている。ヒントリレーは 低学年・高学年の 2段階なので ならす */
    if ((q[5] > 2 ? dataLv(q[5] as Level) : q[5]) !== lv) return false;
    /* 英語モードは 絵が用意できている単語だけ出す（IMAGES に足せば自動で仲間入り） */
    if (sub === 'eigo') return hasArt(q[6]);
    return true;
  }).map((q) => ({ name: q[0], yomi: q[1], tag: q[2], hints: q[3].concat((HINT2_MAP[sub] || {})[q[0]] || []), fact: q[4], art: artOf(sub, q), sub }));
  /* 理科は はやおし用に あつめた 400問も ヒントの形に 直して 足す。
     こたえが かぶる ときは 先に ある ほう（もとからの ヒント形式）を のこす */
  return orderBySeen(sub, sub === 'rika' ? byName(rows.concat(rikaQRelay(lv))) : rows);
}
/** こたえが 同じ ものは さいしょの 1つだけ のこす */
function byName(rows: RelayQ[]): RelayQ[] {
  const seen = new Set<string>();
  return rows.filter((q) => !seen.has(q.name) && !!seen.add(q.name));
}

/* ===== 理科の 4たく400問を ヒントリレーの 形に 直す =====
   RIKA_Q は [単元, 問題文, こたえ, まちがい5つ, 解説] で ヒントを 持っていないので、ここで 組み立てる。
     ヒント1 … 問題文（そのまま 読みあげれば ヒントに なる）
     ヒント2 … 解説の こたえを ○○で かくした もの（かくせる 問題だけ）
     ヒント3 … 字の数。1文字の ときは 数だけ（はじめの字を 出すと こたえが そのまま 分かる）
   「どれ？」のように 4つの 選たく肢が ないと 決まらない 問題は、ヒントリレーには 出さない。 */
const RQ_SKIP = /どれ|どちら|どっち|正しい|ただしい/;
/** 「水{みず}」→「みず」。ぜんぶ かなに ならない ときは 空（ふりがな なし の あつかい） */
function yomiOf(s: string): string {
  const y = s.replace(/([一-鿿々〆ヶ]+)\{([ぁ-ゟー]+)\}/g, '$2');
  return /[一-鿿]/.test(y) ? '' : y;
}
export function rikaQRelay(lv: DataLv): RelayQ[] {
  const out: RelayQ[] = [];
  for (let g = 3; g <= 6; g++) {
    if (dataLv(g as Level) !== lv) continue;
    for (const row of RIKA_Q[g] || []) {
      const [tag, ask, rawAns, , fact] = row;
      const name = plain(rawAns);
      if (RQ_SKIP.test(plain(ask))) continue;
      if (plain(ask).indexOf(name) >= 0) continue;   /* 問題文の 中に こたえが 出てしまう */
      const hints = [ask];
      if (fact.indexOf(name) >= 0) hints.push(fact.split(name).join('○○'));
      const n = [...name].length;
      hints.push(n === 1 ? 'こたえは 1文字' : 'こたえは ' + n + '文字。はじめは「' + [...name][0] + '」');
      out.push({ name, yomi: yomiOf(rawAns), tag, hints, fact, art: null, sub: 'rika' });
    }
  }
  return out;
}
/** その問題の 絵。えいごは データの 7番目の キー、れきしの 人物は 名前で 似顔絵を さがす */
function artOf(sub: Subject, q: Row): RelayQ['art'] {
  if (q[6]) return { t: 'icon', k: q[6] };
  if (sub === 'rekishi' && REKISHI_IMAGES[q[0]]) return { t: 'icon', k: q[0] };
  return null;
}

/** はやおしの 理科デッキ。その学年のぶん＋1つ下の学年（3年は その学年だけ）。
    理科は 学校でも 3年からなので、1・2年は からっぽ（ジャンル自体 出さない） */
export function rikaDeck(g: Level): RelayQ[] {
  if (g < 3) return [];
  const want = new Set<number>([g]);
  if (g > 3) want.add(g - 1);
  const seen = new Set<string>();
  return orderBySeen('rika', (RIKA as Row[]).filter((q) => want.has(q[5]) && !seen.has(q[0]) && seen.add(q[0]))
    .map((q) => ({ name: q[0], yomi: q[1], tag: q[2], hints: q[3].concat((HINT2_MAP.rika || {})[q[0]] || []), fact: q[4], art: null, sub: 'rika' as const })));
}

/* ===== はやおしバトル「かん字の読み」 =====
   国語の ジャンルは 学年べつの 漢字の よみ。1年生は 一文字、2年生から じゅくご。
   その学年だけだと 同じ問題ばかりに なるので、1つ下の 学年も まぜる。 */
export function kanjiRows(g: Level): RelayQ[] {
  const rows = KANJI_Q[g] || [];
  return rows.map(([w, y, imi]) => ({
    name: w, yomi: y, tag: KANJI_TAG, sub: 'kokugo' as const, art: null,
    /* ヒント1＝いみ、ヒント2＝よみの 文字数と 1文字目 */
    hints: [imi, 'よみは ' + [...y].length + '文字。はじめは「' + y[0] + '」'],
    fact: '「' + w + '」は「' + y + '」。' + imi + '。',
  }));
}
/** その学年の「かん字の読み」デッキ（1つ下の 学年も まぜる） */
export function kanjiDeck(g: Level): RelayQ[] {
  const seen = new Set<string>();
  const rows = (g > 1 ? kanjiRows((g - 1) as Level) : []).concat(kanjiRows(g));
  return orderBySeen('kokugo', rows.filter((q) => !seen.has(q.name) && seen.add(q.name)));
}
/** かん字の読みの 問題だと わかる しるし（ことわざの 問題と 見わけるため） */
export const KANJI_TAG = '漢字の読み';

/* まちがい直しのデッキを 作るための 問題さがし（学年をまたいで さがす） */
const ITEMCACHE: Record<string, Record<string, RelayQ>> = {};
export function findItem(sub: string, name: string): RelayQ | undefined {
  if (!ITEMCACHE[sub]) {
    const m: Record<string, RelayQ> = {};
    for (const lv of [1, 2] as DataLv[]) {
      try { relayDeck(sub as Subject, lv).forEach((q) => { if (!m[q.name]) m[q.name] = q; }); } catch { /* 教科が無い */ }
    }
    /* 「かん字の読み」は 学年べつなので ぜんぶの 学年から あつめる（まちがい直しで 出せるように） */
    if (sub === 'kokugo') for (let g = 1; g <= 6; g++) kanjiRows(g as Level).forEach((q) => { if (!m[q.name]) m[q.name] = q; });
    ITEMCACHE[sub] = m;
  }
  return ITEMCACHE[sub][name];
}

/** まちがえた問題だけを 集める。多くまちがえたものを 先に */
export function missDeck(): RelayQ[] {
  const out: RelayQ[] = [];
  for (const { sub, name } of missKeys()) {
    const it = findItem(sub, name);
    if (it) out.push({ ...it, sub: sub as Subject });
  }
  return out;
}

export function deckFor(mode: Mode, lv: Level): DeckItem[] {
  const d = dataLv(lv);
  if (mode === 'miss') return missDeck();
  if (mode === 'math') { const a = []; for (let i = 0; i < 40; i++) a.push(makePuzzle(d)); return a; }
  if (mode === 'battle' || mode === 'cross' || mode === 'numcross' || mode === 'geopref' || mode === 'geoflag') return [];
  return relayDeck(mode as Subject, d);
}

/** ヒントのたねは 出題ごとに 3つを 抽選する（同じ問題の再描画では 呼び出し側が結果を保つ） */
export function hints3(q: RelayQ): string[] {
  const pool = q.hints || [];
  return pool.length <= 3 ? pool.slice() : pickN(pool, 3);
}
