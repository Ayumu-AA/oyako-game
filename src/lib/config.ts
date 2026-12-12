/* サーバーの接続先。publishable key は ブラウザに置いてよい鍵（RLS で守る）。
   secret key / service_role は ここに 絶対に 書かない */
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://wfixrtlthirberxzpsjc.supabase.co';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_t0PU_FyCL3bh2K6fc4nNjA_vogH-oC7';

/** もう おわった イベントの コード。
    当日の QR（?e=T2026-12）で あそんだ 端末は、その コードを ずっと 覚えている。
    おうち用に なった いま、そのままだと 当日 来た子は T2026-12 の 表、
    あとから 入れた子は home の 表と、ランキングが 2つに 割れてしまう。
    なので おわった コードは 端末から 消して home に そろえる。
    board.html?e=T2026-12 のように URL で はっきり わたした ときは そのまま つかえる */
const ENDED = ['T2026-12'];

/** イベントコード。QR に ?e=T2026-12 のように 埋めこむ。無ければ home */
export function eventCode(): string {
  try {
    const e = new URLSearchParams(location.search).get('e');
    if (e && /^[A-Za-z0-9_-]{1,20}$/.test(e)) { localStorage.setItem('oyako-event', e); return e; }
    const saved = localStorage.getItem('oyako-event');
    if (saved && ENDED.indexOf(saved) >= 0) { localStorage.removeItem('oyako-event'); return 'home'; }
    return saved || 'home';
  } catch { return 'home'; }
}

/** 受付の 共用たんまつ（1台を 何人かで つかう）。QR に ?s=1 を 足して 開く。
    このモードでは 学年を えらぶ たびに 受付番号を きき、人が 変わったら 名前も きき直す。
    ?s=0 で もどせる（ふつうの スマホに もどす とき） */
export function shareMode(): boolean {
  try {
    const v = new URLSearchParams(location.search).get('s');
    if (v === '1') { localStorage.setItem('oyako-share', '1'); return true; }
    if (v === '0') { localStorage.removeItem('oyako-share'); return false; }
    return localStorage.getItem('oyako-share') === '1';
  } catch { return false; }
}
