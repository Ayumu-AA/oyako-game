/* ランキング：名前入力の シート と 一覧の 画面 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { RANKS } from '../data/texts';
import { checkNick, suggestNick, NICK_MAX, getNick, setNickLocal, isTaken, loadTakenNames, setTakenNames } from '../lib/nickname';
import { enqueueProfile, flush, queueLength } from '../lib/sync';
import { cachedTable, fetchTable, fetchNames, RANK_MODES, SPANS, SPAN_WORD, type RankTable, type Span } from '../lib/ranking';
import { eventCode } from '../lib/config';
import { CONFIG } from './texts';
import { GRADES, gradeLabel } from '../game/types';
import type { Level, Mode } from '../game/types';
import { PickGrid, Raw } from './parts';

const RANKS_T = RANKS as { n: string; c: string }[];

/* ===== 名前入力 ===== */
export function NameSheet({ open, level, initial, onDone, onCancel }: { open: boolean; level: Level; initial?: string | null; onDone: (nick: string) => void; onCancel: () => void }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const inp = useRef<HTMLInputElement>(null);
  const ev = eventCode();
  useEffect(() => {
    if (!open) return;
    loadTakenNames(ev);                                   /* まず 前回の 控えで 判定できるように */
    setV(initial || getNick() || suggestNick()); setErr(null);
    setTimeout(() => inp.current?.focus(), 50);
    /* 最新の 名前一覧を 取ってくる。間に合わなくても 入力は 止めない */
    void fetchNames(ev).then((names) => {
      if (!names.length) return;
      setTakenNames(names, ev);
      setV((cur) => (cur && isTaken(cur) && cur !== getNick() ? suggestNick() : cur));   /* 出した候補が かぶっていたら 差しかえる */
    });
  }, [open, initial, ev]);
  const submit = () => {
    const r = checkNick(v);
    if (!r.ok) { setErr(r.reason); return; }
    /* 同じ名前が 掲示に ならばないように。自分の いまの名前は そのままで いい */
    if (r.value !== getNick() && isTaken(r.value)) { setErr('その なまえは つかわれているよ'); return; }
    setNickLocal(r.value); enqueueProfile(r.value, level);
    onDone(r.value);
  };
  return (
    <div className="overlay" id="name-ov" hidden={!open} role="dialog" aria-modal="true" aria-labelledby="name-title" onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="sheet namesheet">
        <h2 className="display" id="name-title">ランキングの なまえ</h2>
        <p className="namewarn">ほんとうの なまえは いれないでね</p>
        <div className="namein">
          <input ref={inp} id="nick-input" type="text" value={v} maxLength={NICK_MAX + 2} lang="ja" autoComplete="off" autoCapitalize="off" spellCheck={false}
            placeholder="ひらがな 2〜6もじ" onChange={(e) => { setV(e.target.value); setErr(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
          <button type="button" className="namedice" id="btn-nick-dice" onClick={() => { setV(suggestNick()); setErr(null); }} aria-label="べつの なまえ">🎲</button>
        </div>
        <p className={'namehint' + (err ? ' ng' : '')} id="nick-hint">{err || 'ひらがなだけ。2〜6もじ'}</p>
        <button className="btn btn-ok" id="btn-nick-ok" style={{ fontSize: 18, padding: '15px 18px' }} onClick={submit}>これで！</button>
        <button className="btn btn-ghost" id="btn-nick-cancel" onClick={onCancel}>やめる</button>
      </div>
    </div>
  );
}

/* 1・2・3位の 台。画像では なく 線と 四角で 作る（どの端末でも 同じに 出る） */
/** 王かん。色は ボタンの 学年の色（currentColor）に なる */
const CROWN = '<svg viewBox="0 0 24 18" aria-hidden="true">'
  + '<path d="M2 15.2 1 3.6l6 4.4L12 1.4l5 6.6 6-4.4-1 11.6z" fill="currentColor"/>'
  + '<rect x="2" y="15.4" width="20" height="2.4" rx="1.2" fill="currentColor" opacity=".8"/></svg>';

const PODIUM = '<svg viewBox="0 0 120 54" aria-hidden="true">'
  + '<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">'
  + '<path d="M60 7.5 62.4 13l6 .7-4.5 4.1 1.3 5.9L60 20.8l-5.2 2.9 1.3-5.9-4.5-4.1 6-.7z" fill="currentColor" stroke="none"/>'
  + '<rect x="44" y="26" width="32" height="26" rx="2"/><rect x="12" y="34" width="32" height="18" rx="2"/><rect x="76" y="38" width="32" height="14" rx="2"/>'
  + '</g>'
  + '<g fill="currentColor" font-family="system-ui,sans-serif" font-weight="900" text-anchor="middle">'
  + '<text x="60" y="45" font-size="13">1</text><text x="28" y="48" font-size="11">2</text><text x="92" y="49" font-size="10">3</text>'
  + '</g></svg>';

/* ===== 一覧 ===== */
/* はやおし（ひとり）の score は 正解数ではなく「とくてん」（App.tsx で ptsChild を 送っている）。
   時間は いつも 90秒（SOLO_SECONDS）なので 出さない */
function fmtRow(mode: Mode, r: { score: number }) {
  return mode === 'battle1' ? `${r.score}点` : `${r.score}もん`;
}
export function RankingScreen({ mode0, level0, nick, onBack, onName }: { mode0: Mode; level0: Level; nick: string | null; onBack: () => void; onName: () => void }) {
  const [mode, setMode] = useState<Mode>(mode0);
  const [level, setLevel] = useState<Level>(level0);
  /* はじめに 出すのは「今週」。ぜんぶだと 1位が 入れかわらず、あとから 始めた子が あきらめる */
  const [span, setSpan] = useState<Span>('week');
  const ev = eventCode();
  const [t, setT] = useState<RankTable | null>(() => cachedTable(ev, mode0, level0, 'week'));
  const [state, setState] = useState<'loading' | 'ok' | 'offline'>('loading');
  const load = useCallback(async (m: Mode, l: Level, sp: Span) => {
    setState('loading');
    setT(cachedTable(ev, m, l, sp));
    /* 送りかけの 点数（いまの回）を 先に 流してから 表を 取る。つながらない回線で 待たせすぎない：8秒で あきらめる */
    const r = await Promise.race([flush().then(() => fetchTable(ev, m, l, sp)), new Promise<null>((res) => setTimeout(() => res(null), 8000))]);
    if (r) { setT(r); setState('ok'); } else setState('offline');
  }, [ev]);
  useEffect(() => { void load(mode, level, span); }, [mode, level, span, load]);
  useEffect(() => {
    const on = () => { void load(mode, level, span); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [mode, level, span, load]);

  const [pend, setPend] = useState(0);
  useEffect(() => { setPend(queueLength()); }, [t, state]);
  const rows = t?.rows || [];
  const mine = t?.mine || null;
  const inTop = mine ? rows.some((r) => r.user_id && mine.row && r.nickname === mine.row.nickname && r.score === mine.row.score && r.seconds === mine.row.seconds) : false;
  return (
    <section className="screen on" id="s-rank">
      <div className="howhead">
        <div className="howttl">
          <p className="eyebrow">ランキング</p>
          <h2 id="rank-title">{RANK_MODES.find((m) => m.mode === mode)?.label}<Raw as="i" className="crown" html={CROWN} /></h2>
        </div>
        <button type="button" className="rulesbtn" id="btn-rank-name" onClick={onName}>
          <span className="qm" aria-hidden="true">✎</span>{nick ? nick : 'なまえ'}
        </button>
      </div>

      {/* ゲームは「はやおし（ひとり）」だけなので えらばせない。
          2つ以上に もどしたら ここが また 出る */}
      {RANK_MODES.length > 1 && (
        <PickGrid id="seg-rank-mode" label="ゲーム" cols={2} value={mode} onPick={(m) => setMode(m)}
          options={RANK_MODES.map((m) => ({ v: m.mode, b: m.label }))} />
      )}
      <PickGrid id="seg-rank-level" label="がくねん" cols={3} className="grades" value={level} onPick={(l) => setLevel(l)}
        options={GRADES.map((g) => ({ v: g, b: <><Raw as="i" className="gcrown" html={CROWN} />{gradeLabel(g)}</> }))} />
      <PickGrid id="seg-rank-span" label="いつの" cols={3} value={span} onPick={(s) => setSpan(s)}
        options={SPANS.map((s) => ({ v: s.v, b: s.b }))} />

      <div className="ranklist" id="rank-list">
        {state === 'offline' && <p className="rankmsg" id="rank-offline">{t ? 'いまは つながっていません。前に見た表です' : 'つながると 出ます'}</p>}
        {state === 'loading' && !t && <p className="rankmsg">よみこみ中…</p>}
        {t && rows.length === 0 && state !== 'loading' && (
          <p className="rankmsg big"><Raw as="i" className="cup" html={PODIUM} />{SPAN_WORD[span]}は まだ だれも あそんでいません。<br />いちばんのりを ねらおう！</p>
        )}
        {rows.length > 0 && (
          <ol className="ranktbl">
            {rows.map((r, i) => {
              const me = mine && r.nickname === mine.row.nickname && r.score === mine.row.score && r.seconds === mine.row.seconds && i + 1 === mine.rank;
              const rk = RANKS_T[r.rank_i] || RANKS_T[0];
              /* 1位だけ 金の帯＋王冠。2位から下は いままでどおり 番号 */
              const king = i === 0;
              return (
                <li key={i} className={'rankrow' + (me ? ' me' : '') + (i < 3 ? ' top' + (i + 1) : '') + (king ? ' king1' : '')}>
                  {king ? <Raw as="span" className="rcrown" html={CROWN} /> : <span className="rno">{i + 1}</span>}
                  <span className="rname">{r.nickname}</span>
                  <span className="rbadge" style={{ background: rk.c }}>{rk.n}</span>
                  <span className="rscore">{fmtRow(mode, r)}</span>
                </li>
              );
            })}
            {mine && !inTop && (
              <li className="rankrow me apart" id="rank-mine">
                <span className="rno">{mine.rank}</span>
                <span className="rname">{mine.row.nickname}</span>
                <span className="rbadge" style={{ background: (RANKS_T[mine.row.rank_i] || RANKS_T[0]).c }}>{(RANKS_T[mine.row.rank_i] || RANKS_T[0]).n}</span>
                <span className="rscore">{fmtRow(mode, mine.row)}</span>
              </li>
            )}
          </ol>
        )}
        {t && t.total > 0 && <p className="ranknote">{SPAN_WORD[span]}は {t.total}人が あそびました</p>}
        {/* 送れていない 点数が あるときだけ 出す（当日 気づけるように） */}
        {pend > 0 && <p className="ranknote warn" id="rank-pend">まだ 送れていない 点数が {pend}件 あります</p>}
      </div>
      <div className="spacer"></div>
      <div className="backrow"><button className="btn btn-ghost" id="btn-rank-back" onClick={onBack}>もどる</button></div>
      {/* 塾名は タイトル画面の presented by と 同じく「さいごに そっと」。表と もどるの 間には 入れない */}
      <p className="rm-brand">{CONFIG.schoolName}</p>
    </section>
  );
}
