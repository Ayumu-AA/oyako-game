/* ホーム3ステップ（何人で → がくねん → ゲーム）・教科えらび・あそびかた・カウントダウン・せってい・ルール */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CONFIG, MODE_NAME, MODE_SUB, MODE_TAG, MODE_LABEL, GROUPS, HOW_LEDE, STEPS_MISS, STEPS_HINT, STEPS_GEO, STEPS_NUM, STEPS_CROSS, STEPS_CROSS1, STEPS_BATTLE, STEPS_BATTLE1, STEPS_MATH } from '../data/texts';
import { ICON, GROUP_ICON, TILE_ICON } from '../data/icons';
import { missCount, seenCount, clearRecords } from '../game/records';
import { store } from '../lib/storage';
import { sfxVol, setSfxVol, bgmVol, setBgmVol, battleVol, setBattleVol } from '../lib/sound';
import type { Vol } from '../lib/sound';
import { scaleMode, setScaleMode } from '../lib/uiscale';
import type { ScaleMode } from '../lib/uiscale';
import { GRADES, gradeLabel } from '../game/types';
import type { Level, Mode } from '../game/types';
import { PickGrid, Raw } from './parts';
import { plowMark } from '../data/logo';
import { bestKey, isGeo, type Group, type Settings } from './state';
import { SOLO_SECONDS, MISS_NS, okSubj, relayOk, mixFor } from '../game/battle';
import type { BattleSubj } from '../game/battle';

/** えらぶボタンの 中身：絵文字＋ことば（小さい子にも 見分けが つくように） */
const pick = (e: string, t: string) => (<><i className="pi" aria-hidden="true">{e}</i>{t}</>);

/** 画面の いちばん下。「もどる」は 1つ前へ、「さいしょから」は ホームへ。
    えらんでいる とちゅうで 迷子に なっても いつでも 戻れるように する */
function BackRow({ id, onBack, onHome }: { id: string; onBack: () => void; onHome?: () => void }) {
  return (
    <div className="backrow">
      <button className="btn btn-ghost" id={id} data-back="s-title" onClick={onBack}>もどる</button>
      {onHome && <button className="btn btn-ghost btn-home" id={id + '-home'} onClick={onHome}>さいしょから</button>}
    </div>
  );
}

/** メニュー画面の 右上に ずっと 出す 小さな ボタン（ランキング・せってい）。
    ホームまで もどらなくても 音や 時間を かえたり、表を 見たり できるように。
    ランキングは ひとりの はやおしの 表しか ないので、2人の ときは せっていだけ */
export function MenuTools({ onRank, onSettings }: { onRank?: () => void; onSettings: () => void }) {
  return (
    <div className="menutools">
      {onRank && <button type="button" className="toolbtn" id="btn-tool-rank" aria-label="ランキング" onClick={onRank}>👑</button>}
      <button type="button" className="toolbtn" id="btn-tool-set" aria-label="せってい" onClick={onSettings}>⚙</button>
    </div>
  );
}

/** いま 光らせる ジャンル。ミックスは それ 1つだけ、ほかは えらんだ ぶん ぜんぶ */
export function pickedSubs(s: Settings): BattleSubj[] {
  if (s.bsubj === 'mix' || s.bsubj === 'miss') return [s.bsubj];
  return s.subs.length >= 2 ? s.subs : [s.bsubj];
}
/** ジャンルの ボタンを おしたとき。
    ・ミックス … それだけに する（ランキングの 条件なので まぜない）
    ・ほか … おすたびに 入れる・はずす。ぜんぶ はずしたら ミックスに もどる */
export function pickSubj(s: Settings, v: BattleSubj): Partial<Settings> {
  if (v === 'mix') return { bsubj: 'mix', subs: [] };
  const now = s.bsubj === 'mix' || s.bsubj === 'miss' ? [] : (s.subs.length >= 2 ? s.subs : [s.bsubj]);
  const next = now.indexOf(v) >= 0 ? now.filter((x) => x !== v) : now.concat(v);
  if (!next.length) return { bsubj: 'mix', subs: [] };
  if (next.length === 1) return { bsubj: next[0], subs: [] };
  return { bsubj: next[0], subs: next };
}

const MN = MODE_NAME as Record<string, string>;
const G = GROUPS as Record<Group, { eyebrow: string; title: string; lede: string; note: string; modes: string[] }>;
/* はやおし（ひとり）は 教科アイコンが ないので、ホームの タイルと 同じ絵を つかう */
const ICONS: Record<string, string> = { ...(ICON as Record<string, string>), battle1: (GROUP_ICON as Record<string, string>).battle };
const TI = TILE_ICON as Record<string, string>;

/* タイルの絵。TILE_ICON に 無いものだけ ここで 作る（線の色は currentColor＝文字と同じ） */
const svgText = (t: string, size: number) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><text x="12" y="17" text-anchor="middle" font-size="' + size +
  '" font-weight="900" font-family="system-ui,sans-serif" fill="currentColor">' + t + '</text></svg>';
const LINE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const TILE_SVG: Record<string, string> = {
  p2: TI.relay, p1: TI.solo,
  lv1: svgText('1-3', 11), lv2: svgText('4-6', 11),
  g1: svgText('1', 15), g2: svgText('2', 15), g3: svgText('3', 15),
  g4: svgText('4', 15), g5: svgText('5', 15), g6: svgText('6', 15),
  relay: TI.relay, battle: TI.battle, battle1: TI.battle, cross: TI.cross, geo: TI.geo,
  math: svgText('=10', 12),
  numcross: LINE + '<rect x="3.2" y="3.2" width="7.6" height="7.6"/><rect x="13.2" y="3.2" width="7.6" height="7.6"/><rect x="3.2" y="13.2" width="7.6" height="7.6"/><rect x="13.2" y="13.2" width="7.6" height="7.6"/></svg>',
  miss: TI.miss, miss1: TI.miss,
  /* ひとりの はやおしの 入口。どちらも 早押しの 絵だと 見分けが つかないので、ランキング＝王かん・練習＝えんぴつ */
  rank: '<svg viewBox="0 0 24 18" aria-hidden="true"><path d="M2 15.2 1 3.6l6 4.4L12 1.4l5 6.6 6-4.4-1 11.6z" fill="currentColor"/>'
    + '<rect x="2" y="15.4" width="20" height="2.4" rx="1.2" fill="currentColor" opacity=".8"/></svg>',
  practice: LINE + '<path d="M4 20l4.6-1.1L19.3 8.2a2.2 2.2 0 0 0-3.1-3.1L5.5 15.8z"/><path d="M14.4 6.9l3.1 3.1"/></svg>',
};

/** ホームの タイル1つぶん。g（ジャンルえらびへ）か m（あそびかたへ）の どちらかを 持つ */
export interface Tile { k: string; g?: Group; m?: Mode; b: string; s: string; soon?: boolean }
/* イベント当日だけ あそべる ゲームを しぼる つまみ。ここに 無いものは「COMING SOON」で 押せない。
   12月の イベントが 無事 おわり、ここからは おうちで あそぶ アプリに なったので null（ぜんぶ あそべる）。
   つぎの イベントで また しぼりたく なったら、['battle', 'battle1', 'miss', 'miss1'] のように 書く */
export function eventOnly(): string[] | null { return null; }
/** ぜんぶ あそべるように する つまみ（作っている あいだ と テスト用）。
    せってい画面には 出さない。localStorage に oyako-allgames=1 を 入れると ひらく */
export const allGames = () => store('oyako-allgames') === '1';
export const playable = (k: string) => {
  const only = eventOnly();
  return allGames() || !only || only.includes(k);
};
export const GAMES: Record<1 | 2, Tile[]> = {
  2: [
    { k: 'relay', g: 'relay', b: '親子ヒントリレー', s: '6つの ジャンル' },
    { k: 'battle', m: 'battle', b: 'はやおしバトル', s: '向かい合って 対戦' },
    { k: 'cross', m: 'cross', b: '親子クロスワード', s: '力を合わせて 完成' },
    { k: 'geo', g: 'geo', b: 'ちずクイズ', s: '地図で 場所さがし' },
  ],
  1: [
    { k: 'battle1', m: 'battle1', b: 'はやおしクイズ', s: '4たくで 早おし' },
    { k: 'geo', g: 'geo', b: 'ちずクイズ', s: '地図で 場所さがし' },
    { k: 'math', m: 'math', b: '10を作る', s: '数で 10を つくる' },
    { k: 'numcross', m: 'numcross', b: 'けいさんクロス', s: '計算を そろえる' },
    { k: 'cross', m: 'cross', b: 'クロスワード', s: 'ことばで マスうめ' },
  ],
};

function TileBtn({ t, wide, hero, lone, onClick }: { t: Tile; wide?: boolean; hero?: boolean; lone?: boolean; onClick: () => void }) {
  const soon = !!t.soon;
  return (
    <button className={'mode' + (wide ? ' wide' : '') + (hero ? ' hero' : '') + (lone ? ' lone' : '') + (soon ? ' soon' : '')} data-tile={t.k} data-group={t.g} data-mode={t.m}
      disabled={soon} aria-disabled={soon} onClick={soon ? undefined : onClick}>
      <Raw className="icon" html={TILE_SVG[t.k]} />
      <span>{soon && <em className="soontag">COMING SOON</em>}<b>{t.b}</b><small>{soon ? 'いまは あそべません' : t.s}</small></span>
    </button>
  );
}

/* ===== 1．何人で あそぶ ===== */
export function TitleScreen({ onPlayers, onSettings, onRank }: {
  onPlayers: (p: 1 | 2) => void; onSettings: () => void; onRank: () => void;
}) {
  const brand = [CONFIG.schoolName, CONFIG.eventName].filter(Boolean).join('\u3000');
  return (
    <section className="screen on colortiles" id="s-title">
      <div className="howhead">
        <div className="brandmark">
          <Raw as="div" className="pin" html={plowMark(30)} />
          {/* 塾名は 空いている 幅に あわせて 字を 小さくする（--chars は 文字の 数）。
              それでも 入らない ときは「PLOW」に かえる（app.css の @container） */}
          <span id="brand-title" style={{ '--chars': [...brand].length } as React.CSSProperties}>{brand}</span>
          <span id="brand-short" aria-hidden="true">PLOW</span>
        </div>
        <button type="button" className="rulesbtn" id="btn-rank-title" onClick={onRank}>
          <span className="qm" aria-hidden="true">👑</span>ランキング
        </button>
        <button type="button" className="rulesbtn" id="btn-settings" onClick={onSettings}>
          <span className="qm" aria-hidden="true">⚙</span>せってい
        </button>
      </div>
      <div className="titlelede">
        <h1 className="display">親子ゲーム</h1>
      </div>
      <p className="lede" id="title-q">何人で あそぶ？</p>

      <div className="modes" id="players-modes">
        <button className="mode tall" data-tile="p1" data-players="1" id="btn-p1" onClick={() => onPlayers(1)}>
          <Raw className="icon" html={TILE_SVG.p1} />
          <span><b>1人で あそぶ</b><small>じぶんの ペースで</small></span>
        </button>
        <button className="mode tall" data-tile="p2" data-players="2" id="btn-p2" onClick={() => onPlayers(2)}>
          <Raw className="icon" html={TILE_SVG.p2} />
          <span><b>2人で あそぶ</b><small>おとなと こども</small></span>
        </button>
      </div>

      <div className="spacer"></div>
      <p className="foot" id="brand-foot"><Raw as="span" className="footmark" html={plowMark(20)} />presented by {CONFIG.schoolName}</p>
    </section>
  );
}

/* ===== 2．がくねん ===== */
/** その学年から あたらしく ふえる ジャンル（ボタンの 下に 小さく 出す） */
const GRADE_NEW: Record<Level, string> = {
  1: 'かん字・けいさん・おかいもの', 2: '都道府県も', 3: 'れきし・りか・国旗も',
  4: '', 5: 'えいごも', 6: '',
};
const gradeSub = (g: Level) => (g === 1 ? GRADE_NEW[1]
  : 'ジャンル ' + mixFor(g).length + 'つ' + (GRADE_NEW[g] ? '（' + GRADE_NEW[g] + '）' : ''));
export function LevelScreen({ players, onLevel, onBack, onHome, tools }: { players: 1 | 2; onLevel: (l: Level) => void; onBack: () => void; onHome?: () => void; tools?: ReactNode }) {
  return (
    <section className="screen on colortiles" id="s-level">
      {tools}
      <p className="eyebrow" id="level-eyebrow">{players === 2 ? '2人で あそぶ' : '1人で あそぶ'}</p>
      <h1 className="display">がくねんは？</h1>
      <p className="lede">がくねんで 出る ジャンルと むずかしさが かわります。</p>
      <div className="modes grades" id="level-modes">
        {GRADES.map((g) => (
          <button className="mode wide" data-tile={'g' + g} data-level={g} id={'btn-lv' + g} key={g} onClick={() => onLevel(g)}>
            <Raw className="icon" html={TILE_SVG['g' + g]} />
            <span><b>{gradeLabel(g)}</b><small>{gradeSub(g)}</small></span>
          </button>
        ))}
      </div>
      <div className="spacer"></div>
      <BackRow id="btn-level-back" onBack={onBack} onHome={onHome} />
    </section>
  );
}

/* ===== 3．あそぶ ゲーム ===== */
export function GamesScreen({ players, level, missN, onPick, onBack, onHome, tools }: {
  players: 1 | 2; level: Level; missN: number; onPick: (t: Tile) => void; onBack: () => void; onHome?: () => void; tools?: ReactNode;
}) {
  /* ていがくねんは りか・れきし・えいごを 出さないので、ジャンルの数も それに あわせる */
  const relayN = (G.relay.modes as string[]).filter((m) => relayOk(m, level)).length;
  const list = GAMES[players]
    .map((t) => (t.k === 'relay' ? { ...t, s: relayN + 'つの ジャンル' } : t))
    .map((t) => ({ ...t, soon: !playable(t.k) }))
    /* あそべるものを 先に ならべる（当日 まよわないように） */
    .sort((a, b) => Number(a.soon) - Number(b.soon));
  const playN = list.filter((t) => !t.soon).length;
  /* まちがい直しは 1人用だけ（10/20の 会議で 2人用は やめると 決めた）。
     自分が まちがえた問題を 直すのが ねらいなので、早さを きそう ものでは ない */
  const miss: Tile = { k: 'miss1', m: 'miss1', b: 'まちがい直し', s: 'のこり ' + missN + 'もん・ひとりで' };
  return (
    <section className="screen on colortiles" id="s-games">
      {tools}
      <p className="eyebrow" id="games-eyebrow">{(players === 2 ? '2人で あそぶ' : '1人で あそぶ') + '・' + gradeLabel(level)}</p>
      <h1 className="display">どれで あそぶ？</h1>
      <div className="modes" id="game-modes">
        {list.map((t, i) => {
          /* あそべるのが 1つだけの ときは それを 主役として 大きく。
             数が 奇数のときは 最後の1つを 横いっぱいにして すき間を 作らない。
             ただし 押せない（COMING SOON）タイルは 主役と 同じ 大きさに しない：半分の はばの まま 中央に おく */
          const last = (list.length - (playN === 1 ? 1 : 0)) % 2 === 1 && i === list.length - 1;
          return (
            <TileBtn key={t.k} t={t} hero={playN === 1 && i === 0}
              wide={(playN === 1 && i === 0) || (last && !t.soon)} lone={last && t.soon}
              onClick={() => onPick(t)} />
          );
        })}
        {players === 1 && missN > 0 && <TileBtn t={miss} wide onClick={() => onPick(miss)} />}
      </div>
      <div className="spacer"></div>
      <BackRow id="btn-games-back" onBack={onBack} onHome={onHome} />
    </section>
  );
}

/* ===== せってい ===== */
/* 音の 大きさは「なし→小→ふつう→大」と つづく だんかいなので、ボタン4つより スライダーの ほうが 見て わかる。
   見出しと 1行に ならぶので 高さも 半分。目もりに ぴったり 止まる（とちゅうの 大きさは 作らない） */
const VOL_NAME = ['なし', '小', 'ふつう', '大'];
function VolSlider({ id, label, value, onChange }: { id: string; label: string; value: Vol; onChange: (v: Vol) => void }) {
  return (
    <div className="pickrow volrow" id={'row-' + id.replace(/^seg-/, '')}>
      <span className="picklabel">{label}</span>
      <div className="volctl">
        <span className="volend" aria-hidden="true">🔇</span>
        <input type="range" id={id} min={0} max={3} step={1} value={value} aria-label={label} aria-valuetext={VOL_NAME[value]}
          style={{ '--p': (value / 3) * 100 + '%' } as React.CSSProperties}
          onChange={(e) => { const n = Number(e.target.value) as Vol; if (n !== value) onChange(n); }} />
        <span className="volend" aria-hidden="true">🔊</span>
        <b className="volval">{VOL_NAME[value]}</b>
      </div>
    </div>
  );
}

export function SettingsOverlay({ open, seconds, onSeconds, onClose, onCleared, nick, onName }: { open: boolean; seconds: number; onSeconds: (s: number) => void; onClose: () => void; onCleared: () => void; nick: string | null; onName: () => void }) {
  const [snd, setSnd] = useState<Vol>(sfxVol());
  const [bgm, setBgm2] = useState<Vol>(bgmVol());
  const [bt, setBt] = useState<Vol>(battleVol());
  const [uiS, setUiS] = useState<ScaleMode>(scaleMode());
  const [rec, setRec] = useState({ miss: 0, seen: 0 });
  const [sure, setSure] = useState<0 | 1 | 2>(0);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    setRec({ miss: missCount(), seen: seenCount() }); setSure(0);
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  const clearLabel = sure === 0 ? 'まちがい帳と 出題きろくを 消す' : sure === 1 ? '本当に 消す？（もう一度 おす）' : '消しました';
  return (
    <div className="overlay" id="set-ov" hidden={!open} role="dialog" aria-modal="true" aria-labelledby="set-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet setsheet">
        {/* 上に はりつく 見出し。中身が スクロールしても × は いつも 見える */}
        <div className="sethead">
          <h2 className="display" id="set-title">せってい</h2>
          {/* ひらいた ときの フォーカスは 上の × に。下の「とじる」に あてると シートが 下まで スクロールした 状態で ひらく */}
          <button type="button" className="sheetx" id="btn-set-x" aria-label="とじる" ref={closeBtn} onClick={onClose}>×</button>
        </div>
        <VolSlider id="seg-sound" label="こうかおん" value={snd} onChange={(n) => { setSfxVol(n); setSnd(n); }} />
        <VolSlider id="seg-bgm" label="おんがく" value={bgm} onChange={(n) => { setBgmVol(n); setBgm2(n); }} />
        <VolSlider id="seg-bgm-battle" label="はやおし中" value={bt} onChange={(n) => { setBattleVol(n); setBt(n); }} />
        <PickGrid id="seg-uiscale" label="画面の 大きさ" cols={4} value={uiS} onPick={(v) => { setScaleMode(v); setUiS(v); }}
          options={[{ v: 'auto' as ScaleMode, b: pick('📱', 'じどう') }, { v: 'S' as ScaleMode, b: pick('🔹', '小さめ') }, { v: 'M' as ScaleMode, b: pick('🔷', 'ふつう') }, { v: 'L' as ScaleMode, b: pick('🟦', '大きめ') }]} />
        <p className="setnote" id="set-uiscale-note">「じどう」は つかっている 端末の 画面に あわせます。</p>
        <PickGrid id="seg-time" label="せいげん時間（2人用）" cols={3} value={seconds} onPick={onSeconds}
          options={[{ v: 60, b: '60秒' }, { v: 90, b: '90秒' }, { v: 120, b: '120秒' }]} />
        <div className="pickrow">
          <span className="picklabel">ランキングの なまえ</span>
          <button type="button" className="btn btn-ghost" id="btn-set-name" style={{ fontSize: 14, padding: '11px 14px' }} onClick={onName}>{nick ? nick + '　（かえる）' : 'なまえを きめる'}</button>
        </div>
        <div className="pickrow">
          <span className="picklabel">きろく（この端末だけ）</span>
          <p className="setnote" id="set-rec">まちがい帳 {rec.miss}もん ／ 出題きろく {rec.seen}もん</p>
          <button type="button" className="btn btn-ghost" id="btn-clear-rec" style={{ fontSize: 14, padding: '11px 14px' }}
            onClick={() => {
              if (sure === 0) { setSure(1); return; }
              if (sure === 1) { clearRecords(); setRec({ miss: 0, seen: 0 }); setSure(2); onCleared(); setTimeout(() => setSure(0), 1600); }
            }}>{clearLabel}</button>
        </div>
        <button className="btn btn-ok" id="btn-set-close" style={{ fontSize: 18, padding: '15px 18px' }} onClick={onClose}>とじる</button>
      </div>
    </div>
  );
}

/* ===== グループの中身 ===== */
export function SubScreen({ group, level, onMode, onBack, onHome, tools }: { group: Group; level: Level; onMode: (m: Mode) => void; onBack: () => void; onHome?: () => void; tools?: ReactNode }) {
  const g = G[group];
  /* ていがくねんには りか・れきし・えいごは 出さない */
  const modes = g.modes.filter((m) => relayOk(m, level));
  return (
    <section className="screen on" id="s-sub">
      {tools}
      <p className="eyebrow" id="sub-eyebrow">{g.eyebrow}</p>
      <h1 className="display" id="sub-title">{g.title}</h1>
      <Raw as="p" className="lede" id="sub-lede" html={g.lede} />
      <div className="modes" id="sub-modes">
        {modes.map((m) => (
          <button className="mode" data-mode={m} key={m} onClick={() => onMode(m as Mode)}>
            <Raw className="icon" html={ICONS[m]} />
            <span><b>{(MODE_LABEL as Record<string, string>)[m]}</b><small>{(MODE_TAG as Record<string, string>)[m] || (MODE_SUB as Record<string, string>)[m]}</small></span>
          </button>
        ))}
      </div>
      <p className="best" id="sub-note">{g.note}</p>
      <div className="spacer"></div>
      <BackRow id="btn-sub-back" onBack={onBack} onHome={onHome} />
    </section>
  );
}

/* ===== あそびかた＋やくわり ===== */
function stepsFor(mode: Mode, players: 1 | 2): string[] {
  const S = (x: unknown) => x as string[];
  if (mode === 'battle' && players === 1) return S(STEPS_BATTLE1);
  if (mode === 'cross' && players === 1) return S(STEPS_CROSS1);
  if (mode === 'miss') return S(STEPS_MISS);
  if (isGeo(mode)) return S(STEPS_GEO);
  if (mode === 'numcross') return S(STEPS_NUM);
  if (mode === 'cross') return S(STEPS_CROSS);
  if (mode === 'battle') return S(STEPS_BATTLE);
  if (mode === 'math') return S(STEPS_MATH);
  return S(STEPS_HINT);
}
export function bestLine(mode: Mode, s: Settings): string {
  if (mode === 'battle' && s.bsubj === 'miss') return 'まちがい帳に ' + missCount() + 'もん たまっています';
  /* はやおし（ひとり）は いつも 90秒。この端末の ベストを 出す */
  if (mode === 'battle' && s.players === 1) {
    const b = store(bestKey('battle1', s.level, SOLO_SECONDS));
    return b ? 'この端末のベスト　90秒で ' + b + 'もん' : 'この端末にはまだ記録がありません';
  }
  if (mode === 'battle' || mode === 'cross' || mode === 'numcross' || mode === 'miss') {
    return mode === 'miss' ? 'まちがい帳に ' + missCount() + 'もん たまっています' : '';
  }
  const v = store(bestKey(mode, s.level, s.seconds));
  return v ? 'この端末のベスト　' + s.seconds + '秒で ' + v + 'もん' : 'この端末にはまだ記録がありません';
}

/* はやおしの ジャンル。9つを 4れつに ならべると あまりが 出て ごちゃっと 見えるので、
   ミックスだけ 上に、のこりは 2れつに ならべる（きょうか→ものしりの じゅん）。
   ボタンは みな 同じ はばで 中央よせ。学年で 出ない ジャンルは ぬけて つめるだけ。
   ミックス いがいは いくつでも えらべる（光らせる ものは values、おした ときの きまりは pickSubj） */
const SUBJ_GROUPS: { h: string; o: { v: BattleSubj; e: string; t: string }[] }[] = [
  { h: 'きょうか', o: [{ v: 'kokugo', e: '📖', t: 'かん字' }, { v: 'calc', e: '🔢', t: 'けいさん' }, { v: 'rika', e: '🧪', t: 'りか' }, { v: 'rekishi', e: '🏯', t: 'れきし' }, { v: 'eigo', e: '🔤', t: 'えいご' }] },
  { h: 'ものしり', o: [{ v: 'pref', e: '🗾', t: '都道府県' }, { v: 'flag', e: '🚩', t: '国旗' }, { v: 'word', e: '🛒', t: 'おかいもの' }] },
];
function SubjectPick({ level, values, onPick, head }: { level: Level; values: readonly BattleSubj[]; onPick: (v: BattleSubj) => void; head: ReactNode }) {
  const btn = (v: BattleSubj, body: ReactNode) => (
    <button type="button" key={v} aria-pressed={values.indexOf(v) >= 0} onClick={() => onPick(v)} data-v={v}>{body}</button>
  );
  return (
    <div className="pickrow" id="row-subject">
      <span className="picklabel">ジャンル</span>
      <div className="subjpick" id="seg-subject" role="group" aria-label="ジャンル">
        {/* 「ぜんぶの ジャンルから」「えらんだ ジャンルから」を 同じ かたちの 見出しに して、2たくだと 見て わかるように する */}
        <div className="subjgrp">
          <span className="subjh">ぜんぶの ジャンルから</span>
          <div className="pickgrid subjrow">{btn('mix', pick('⭐', 'ミックス'))}</div>
        </div>
        <div className="subjgrp">
          {/* いくつでも えらべる ことは、べつの 行の 注記に せず この 見出しで つたえる（1行 ふえると 2人用が 1画面に おさまらない） */}
          <span className="subjh" id="subj-head">{head}</span>
          <div className="pickgrid subjrow">
            {SUBJ_GROUPS.flatMap((g) => g.o).filter((o) => okSubj(o.v, level))
              .map((o) => btn(o.v, <><i className="pi" aria-hidden="true">{o.e}</i>{o.t}</>))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HowScreen({ mode, s, onChange, onStart, onBack, onHome, tools }: { mode: Mode; s: Settings; onChange: (p: Partial<Settings> | ((cur: Settings) => Partial<Settings>)) => void; onStart: () => void; onBack: () => void; onHome?: () => void; tools?: ReactNode }) {
  const [rules, setRules] = useState(false);
  /* ひとりの はやおしは「ランキングに のる」か「れんしゅう」かを 先に えらぶ */
  const [entry, setEntry] = useState<'none' | 'rank' | 'practice'>('none');
  const isBattle = mode === 'battle', isCross = mode === 'cross', isNum = mode === 'numcross', isMath = mode === 'math', geo = isGeo(mode);
  const solo = isBattle && s.players === 1;
  /* まちがい直しは えらぶ 余地が ないので 今までどおり */
  const twoWay = solo && s.bsubj !== 'miss';
  const soloCross = isCross && s.players === 1;   /* 1人の クロスワード：役わりの わりふりは 出さない */
  const missN = missCount();
  const showRole = !(isMath || isBattle || isCross || isNum || geo);
  /* まちがい直しは 自分の 帳から 出すので、ジャンル・しょうぶの きめかた・ハンデは 関係ない。
     出すと 画面が 長くなるうえ、ここで ジャンルを さわれると まぎらわしい */
  const missOnly = isBattle && s.bsubj === 'miss';
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { setRules(false); }, [mode]);
  useEffect(() => {
    if (!rules) return;
    /* 「わかった」は いちばん下。ふつうに フォーカスすると シートが 下まで スクロールして ひらくので 動かさない */
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setRules(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [rules]);
  return (
    <>
      {/* ランキング／練習を えらぶ あいだは トップの「何人で」と 同じ ならべかた（entrypick） */}
      <section className={'screen on' + (twoWay && entry === 'none' ? ' entrypick' : '')} id="s-how">
        <div className="howhead">
          <div className="howttl">
            <p className="eyebrow">あそぶ ゲーム<span className="lvchip" id="how-lv">{gradeLabel(s.level)}</span></p>
            <h2 id="how-title">{missOnly ? MN.miss : solo ? MN.battle1 : soloCross ? MN.cross1 : MN[mode]}</h2>
          </div>
          <button type="button" className="rulesbtn" id="btn-rules" onClick={() => setRules(true)}>
            <span className="qm" aria-hidden="true">?</span>ルールを見る
          </button>
          {tools}
        </div>

        <Raw as="p" className="howlede" id="how-lede" html={(HOW_LEDE as Record<string, string>)[missOnly ? 'miss' : solo ? 'battle1' : soloCross ? 'cross1' : mode] || (HOW_LEDE as Record<string, string>).pref} />

        <div className="spacer top"></div>

        <div className="rolesplit" id="cross-roles" hidden={!isCross || soloCross}>
          <div className="rs yoko"><b>ヨコのカギ</b><span className="arrow">→</span><span className="who">こども</span></div>
          <div className="rs tate"><b>タテのカギ</b><span className="arrow">↓</span><span className="who">おとな</span></div>
        </div>

        {isBattle && !missOnly && (!twoWay || entry === 'practice') && <SubjectPick level={s.level} values={pickedSubs(s)}
          onPick={(v) => onChange((cur) => pickSubj(cur, v))}
          head={s.subs.length >= 2 ? 'えらんだ ' + s.subs.length + 'つの ジャンルから' : 'えらんだ ジャンルから（いくつでも）'} />}

        {/* まちがい直しは ジャンルでは ないので べつわくに する（色も ジャンルと 変える）。
            2人用には 出さない（まちがい直しは 1人用だけ と 決めた） */}
        {isBattle && s.players === 1 && missN > 0 && (!twoWay || entry === 'practice') && (
          <div className="pickrow missrow" id="row-missonly">
            {/* 見出しは こどもにも わかる ことばで（まえは 作る がわの ことば「べつわく」だった） */}
            <span className="picklabel">ふくしゅう</span>
            <button type="button" className="misspick" id="btn-miss-only" aria-pressed={s.bsubj === 'miss'}
              onClick={() => onChange({ bsubj: s.bsubj === 'miss' ? 'mix' : 'miss' })}>
              <span className="mi" aria-hidden="true">✓</span>
              <span><b>まちがい直し</b><small>まちがえた {missN}もんだけ 出す</small></span>
            </button>
          </div>
        )}

        {/* まちがい直しは「のこり ぜんぶ」だと 多すぎて 途中で いやに なることが ある。
            何もん 直すかを 先に えらべるように する（帳に ある数より 多い えらびは 出さない） */}
        {missOnly && missN > 0 && (
          <PickGrid id="seg-missn" label="もんだいの 数" cols={4} className="centerpick" value={s.missN}
            onPick={(v) => { onChange({ missN: v }); store('oyako-missn', String(v)); }}
            options={MISS_NS.filter((n) => n === 0 || n < missN)
              .map((n) => ({ v: n as number, b: n === 0 ? pick('📚', 'ぜんぶ') : pick('✏️', n + 'もん'), s: n === 0 ? missN + 'もん' : undefined }))} />
        )}

        {/* ひとりモードは せいげん時間だけ。〇もん先取は 相手が いてこそ */}
        {isBattle && !solo && !missOnly && <PickGrid id="seg-goal" label="しょうぶの きめかた" cols={3} value={s.goal} onPick={(v) => { onChange({ goal: v }); store('oyako-goal', String(v)); }}
          options={[{ v: 5, b: pick('🖐', '5もん'), s: '先に とったら かち' }, { v: 10, b: pick('🔟', '10もん'), s: '先に とったら かち' }, { v: 0, b: pick('⏱', 'じかん'), s: 'せいげん時間まで' }]} />}

        {isBattle && !solo && !missOnly && <PickGrid id="seg-handi" label="おとなの ハンデ" cols={3} value={s.handi} onPick={(v) => onChange({ handi: v })}
          options={[{ v: 0, b: pick('🚫', 'なし'), s: '3たく・3たく' }, { v: 1, b: pick('📊', 'ふつう'), s: '子2・親4' }, { v: 2, b: pick('💪', 'たっぷり'), s: '子2・親6' }]} />}

        {isCross && <PickGrid id="seg-kana" label="もじの 入れかた" cols={3} value={s.kana} onPick={(v) => { onChange({ kana: v }); store('oyako-kana', v); }}
          options={[{ v: 'R' as const, b: pick('➡️', 'みぎから'), s: '五十音表と 同じ' }, { v: 'L' as const, b: pick('⬅️', 'ひだりから'), s: 'あ か さ た な…' }, { v: 'F' as const, b: pick('👆', 'フリック'), s: 'スマホと 同じ' }]} />}

        <div className="pickrow" id="row-role" hidden={!showRole}>
          <span className="picklabel" id="role-label">スマホを持つのは？（ヒントを出す人）</span>
          <div className="roles" id="roles">
            <button className="role" data-role="child" aria-pressed={s.role === 'child'} onClick={() => onChange({ role: 'child' })}>
              <div className="face" aria-hidden="true">🧒</div>
              <b>こども</b><small>こどもが出題する</small>
            </button>
            <button className="role" data-role="adult" aria-pressed={s.role === 'adult'} onClick={() => onChange({ role: 'adult' })}>
              <div className="face" aria-hidden="true">🧑</div>
              <b>おとな</b><small>おとなが出題する</small>
            </button>
          </div>
        </div>

        {twoWay && entry === 'none' && (
          <div className="modes colortiles" id="solo-entry">
            <button className="mode wide" data-tile="battle1" data-entry="rank" id="btn-entry-rank"
              onClick={() => { onChange({ bsubj: 'mix', subs: [], practice: false }); setEntry('rank'); }}>
              <Raw className="icon" html={TILE_SVG.rank} />
              <span><b>ランキング</b><small>ミックス・90秒・とくてんで きそう</small></span>
            </button>
            <button className="mode wide" data-tile="miss1" data-entry="practice" id="btn-entry-practice"
              onClick={() => { onChange({ practice: true }); setEntry('practice'); }}>
              <Raw className="icon" html={TILE_SVG.practice} />
              <span><b>練習</b><small>ジャンルを えらぶ・きろくに のこりません</small></span>
            </button>
          </div>
        )}

        {twoWay && entry === 'rank' && (
          <div className="entrynote" id="rank-note">
            <b>ランキングに のる モード</b>
            <p>ジャンルは <b>ミックス</b>、時間は <b>90秒</b>。早く こたえるほど とくてんが 高くなります。</p>
            <p>ジャンルを えらんで あそびたい ときは「練習」へ。みんなと くらべるために、ランキングは ミックスだけに しています。</p>
          </div>
        )}

        <p className="best" id="best-line">{twoWay && entry === 'none' ? '' : bestLine(mode, s)}</p>
        <div className="spacer"></div>
        {(!twoWay || entry !== 'none') && <button className="btn btn-go" id="btn-start" onClick={onStart}>はじめる</button>}
        <div className="backrow">
          <button className="btn btn-ghost" id="btn-how-back"
            onClick={() => { if (twoWay && entry !== 'none') { onChange({ practice: false }); setEntry('none'); } else onBack(); }}>もどる</button>
          {onHome && <button className="btn btn-ghost btn-home" id="btn-how-home" onClick={onHome}>さいしょから</button>}
        </div>
      </section>

      <div className="overlay" id="rules-ov" hidden={!rules} role="dialog" aria-modal="true" aria-labelledby="rules-title" onClick={(e) => { if (e.target === e.currentTarget) setRules(false); }}>
        <div className="sheet rulesheet">
          <h2 className="display" id="rules-title">あそびかた</h2>
          <p className="rulesmode" id="rules-mode">{solo ? MN.battle1 : soloCross ? MN.cross1 : MN[mode]}</p>
          <div className="steps" id="steps">
            {stepsFor(mode, s.players).map((t, i) => (
              <div className="step" key={i}><div className="num">{i + 1}</div><Raw as="p" html={t} /></div>
            ))}
          </div>
          <button className="btn btn-ok" id="btn-rules-close" style={{ fontSize: 18, padding: '15px 18px' }} ref={closeBtn} onClick={() => setRules(false)}>わかった</button>
        </div>
      </div>
    </>
  );
}

/* ===== カウントダウン ===== */
export function CountScreen({ mode, role, players, onDone }: { mode: Mode; role: 'child' | 'adult'; players: 1 | 2; onDone: () => void }) {
  const isB = mode === 'battle' && players === 2;   /* 向かい合う 案内は 2人のときだけ */
  const fast = mode === 'battle';
  const [n, setN] = useState(3);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    let k = 3; setN(3);
    const iv = setInterval(() => {
      k--;
      if (k > 0) setN(k);
      else { clearInterval(iv); done.current(); }
    }, fast ? 1000 : 800);
    return () => clearInterval(iv);
  }, [fast]);
  const note = isB ? '' : mode === 'battle' ? 'できるだけ 早く こたえてね' : isGeo(mode) ? 'おとなが 名前を 読んであげてね' : mode === 'math' ? 'じぶんのペースで だいじょうぶ' : (role === 'child' ? 'こども' : 'おとな') + 'がスマホを持ってね';
  return (
    <section className="screen on" id="s-count">
      <div className="orient" id="count-orient" hidden={!isB}>
        <div className="o child"><small>こども側</small><b>キッズ</b></div>
        <div className="mid"><span>スマホを 机に置いて 向かい合ってね</span><span className="n" id="count-num2">{n}</span></div>
        <div className="o adult"><small>おとな側</small><b>おとな</b></div>
      </div>
      <div className="count display" id="count-num" hidden={isB}>{n}</div>
      <p className="best" id="count-note" hidden={isB}>{note}</p>
    </section>
  );
}
