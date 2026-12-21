// セットの記録をMacへ送る（端末には「まだ送れていない分」だけ残す）
// 流れ: セット終了 → 送信待ちに入れる → 保存先へ送る → 送れたら端末の送信待ちから消す → Macが取り込んで保存先からも消す
(function () {
  const BASE = window.SETLOG_BASE || 'https://morumasa-score-4818b-default-rtdb.asia-southeast1.firebasedatabase.app';
  const Q = 'molkky_setlog_queue', SENT = 'molkky_setlog_sent';
  const sent = () => { try { return JSON.parse(localStorage.getItem(SENT)) || []; } catch (e) { return []; } };
  const get = () => { try { return JSON.parse(localStorage.getItem(Q)) || {}; } catch (e) { return {}; } };
  const put = q => { try { localStorage.setItem(Q, JSON.stringify(q)); } catch (e) {} };
  let busy = false;
  function pack(sr, meta) {
    const throws = [];   // [チーム番号, 点, 開始からの秒]
    (sr.scores || []).forEach((sc, i) => (sc.throws || []).forEach(h => throws.push([i, h.points, h.timestamp || 0])));
    if (!throws.length) return null;
    throws.sort((a, b) => a[2] - b[2]);
    const t0 = throws[0][2]; throws.forEach(h => { h[2] = Math.round((h[2] - t0) / 1000); });
    const win = sr.scores.findIndex(sc => sc.teamId === sr.winnerId);
    return { v: 1, id: `${meta.startedAt || t0}_${sr.setNum}`, at: t0, set: sr.setNum, tournament: meta.tournament || '', game: meta.gameName || '',
      reg: [meta.regMode, meta.regN], target: meta.targetScore, maxMiss: meta.maxMiss, teams: sr.scores.map(s => s.teamName), win, throws };
  }
  function add(sr, S, startedAt) {
    const r = pack(sr, { ...S.settings, startedAt }); if (!r) return;
    const q = get(); q[r.id] = r; put(q);
  }
  async function flush() {
    if (busy) return; busy = true;
    try {
      for (const id of Object.keys(get())) {
        const d = JSON.stringify(get()[id]);
        const res = await fetch(`${BASE}/sets/${id}.json`, { method: 'PUT', body: JSON.stringify({ at: Date.now(), d }) });
        if (!res.ok) break;                       // 送れない時は残しておき、次の機会に送り直す
        const q = get(); if (JSON.stringify(q[id]) === d) {
          delete q[id]; put(q);
          try { localStorage.setItem(SENT, JSON.stringify([...sent().filter(x => x !== id), id].slice(-600))); } catch (e) {}
        }
      }
    } catch (e) {} finally { busy = false; }
  }
  window.SetLog = {
    onSetEnd(S) { try { add(S.setResults[S.setResults.length - 1], S, S.startedAt); flush(); } catch (e) {} },   // 記録で失敗しても点数入力は止めない
    backfill(S) {                                 // 開いた時に、端末に残っているセットのうち、まだ送っていないものを拾う
      try {
        const done = new Set(sent());
        const pick = (list, settings, startedAt) => (list || []).forEach(sr => {
          const r = pack(sr, { ...settings, startedAt }); if (!r || done.has(r.id)) return;
          const q = get(); q[r.id] = r; put(q);
        });
        (S.history || []).forEach(g => pick(g.setResults, g.settings || {}, g.startedAt));
        pick(S.setResults, S.settings || {}, S.startedAt);
        flush();
      } catch (e) {}
    },
    pending: () => Object.keys(get()).length,
  };
  addEventListener('online', flush);
})();
