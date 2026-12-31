/* 社長めぐり ― ゲームルール本体（DOM非依存・Nodeテスト可能） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data.js'));
  else root.MeguriEngine = factory(root.MeguriData);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (D) {
  'use strict';

  const MAX_HAND = 12;
  const START_CASH = 1000;
  const VERSION = 1;

  // ───────────────────────── 基本ユーティリティ ─────────────────────────
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round10(v) { return Math.round(v / 10) * 10; }
  function pickWeighted(items, weights, rng) {
    let total = 0;
    for (let i = 0; i < weights.length; i++) total += weights[i];
    let r = rng() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }

  // ───────────────────────── 地図・路線インデックス ─────────────────────────
  const STATION_BY_ID = {};
  D.STATIONS.forEach(s => { STATION_BY_ID[s.id] = s; });

  function projectStation(s) {
    if (typeof s.mx === 'number' && typeof s.my === 'number') return { x: s.mx, y: s.my };
    return { x: (s.lon - 122.0) * 42.5, y: (46.5 - s.lat) * 60.0 };
  }

  // 地図ごとの表示範囲（駅の分布＋海岸線が収まる余白）
  const BOUND_PAD = {
    all: { l: 80, r: 85, t: 105, b: 85 },
    east: { l: 80, r: 95, t: 105, b: 80 },
    west: { l: 80, r: 75, t: 80, b: 85 },
    // 左右は目的地マーカー（駅名＋援助金の丸いラベル）が端の駅でもはみ出さない余白
    // 最長「中野富士見町」のマーカーでも収まるよう、左右は広めに取る
    nakano: { l: 150, r: 150, t: 80, b: 120 }
  };

  const MAP_CACHE = {};

  function getMap(mapKey) {
    if (MAP_CACHE[mapKey]) return MAP_CACHE[mapKey];
    const meta = D.MAPS[mapKey];
    if (!meta) throw new Error('unknown map: ' + mapKey);
    const regionSet = new Set(meta.regions);
    const stations = {};
    const stationList = [];
    D.STATIONS.filter(s => regionSet.has(s.region)).forEach(s => {
      const pos = projectStation(s);
      const projected = Object.assign({}, s, { x: pos.x, y: pos.y });
      stations[s.id] = projected;
      stationList.push(projected);
    });
    const adj = {};
    stationList.forEach(s => { adj[s.id] = []; });
    const edges = [];
    D.EDGES.forEach(e => {
      const a = e[0], b = e[1];
      if (!stations[a] || !stations[b]) return;
      edges.push({ a, b, sea: e[2] === 'sea' });
      adj[a].push(b);
      adj[b].push(a);
    });
    // 全駅間の最短距離（BFS）
    const dist = {};
    stationList.forEach(s => {
      const d = {};
      const q = [s.id];
      d[s.id] = 0;
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi];
        for (const nb of adj[cur]) {
          if (d[nb] === undefined) { d[nb] = d[cur] + 1; q.push(nb); }
        }
      }
      dist[s.id] = d;
    });
    // 最寄り駅までの距離（ラベル・寄り添いズーム用）
    const nearest = {};
    stationList.forEach(s => {
      let m = Infinity;
      stationList.forEach(o => {
        if (o.id === s.id) return;
        const dd = Math.hypot(s.x - o.x, s.y - o.y);
        if (dd < m) m = dd;
      });
      nearest[s.id] = m === Infinity ? 60 : m;
    });
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    stationList.forEach(s => {
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    });
    const pad = BOUND_PAD[mapKey] || BOUND_PAD.all;
    const bounds = {
      minX: minX - pad.l, maxX: maxX + pad.r,
      minY: minY - pad.t, maxY: maxY + pad.b
    };
    const info = {
      key: mapKey, meta, stationList, stations, adj, edges, dist, nearest, bounds
    };
    // 連結性の確認（開発用）
    stationList.forEach(s => {
      if (dist[s.id][meta.start] === undefined) console.warn('[map] disconnected station:', mapKey, s.id);
    });
    MAP_CACHE[mapKey] = info;
    return info;
  }

  function neighbors(mapKey, id) { return getMap(mapKey).adj[id].slice(); }
  function distance(mapKey, a, b) {
    const d = getMap(mapKey).dist[a];
    return d ? d[b] : undefined;
  }
  function mapBounds(mapKey) { return Object.assign({}, getMap(mapKey).bounds); }
  function nearestDistance(mapKey, id) { return getMap(mapKey).nearest[id]; }
  function getStation(id) { return STATION_BY_ID[id]; }
  function getStationOnMap(mapKey, id) { return getMap(mapKey).stations[id]; }
  function propKey(stationId, idx) { return stationId + ':' + idx; }

  // ───────────────────────── カレンダー・お金 ─────────────────────────
  function getCalendar(turnIndex) {
    const year = Math.floor(turnIndex / 12) + 1;
    const month = ((turnIndex % 12) + 3) % 12 + 1; // 4月はじまり
    let season, icon;
    if (month >= 3 && month <= 5) { season = '春'; icon = '🌸'; }
    else if (month >= 6 && month <= 8) { season = '夏'; icon = '🌻'; }
    else if (month >= 9 && month <= 11) { season = '秋'; icon = '🍁'; }
    else { season = '冬'; icon = '❄️'; }
    return { year, month, label: `${year}年目 ${month}月`, season, icon };
  }

  function formatYen(man, withUnit) {
    if (man === null || man === undefined || Number.isNaN(man)) return '0円';
    const neg = man < 0;
    const abs = Math.abs(Math.round(man));
    let body;
    if (abs >= 10000) {
      const oku = Math.floor(abs / 10000);
      const rest = abs % 10000;
      body = rest === 0 ? `${oku}億円` : `${oku}億${rest.toLocaleString('ja-JP')}万円`;
    } else {
      body = `${abs.toLocaleString('ja-JP')}万円`;
    }
    return (neg ? '−' : '') + body;
  }

  function formatShortYen(man) {
    const neg = man < 0;
    const abs = Math.abs(man);
    let body;
    if (abs >= 10000) {
      const oku = abs / 10000;
      body = (Math.abs(oku - Math.round(oku)) < 0.005 ? String(Math.round(oku)) : oku.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')) + '億';
    } else {
      body = Math.round(abs).toLocaleString('ja-JP') + '万';
    }
    return (neg ? '−' : '') + body;
  }

  // ───────────────────────── 目的地・援助金 ─────────────────────────
  function destinationRewardBase(mapKey, fromId, toId) {
    const d = distance(mapKey, fromId, toId) || 0;
    return Math.max(300, round10(300 + d * 45));
  }

  function destinationReward(state) {
    const dest = state.destination;
    const months = clamp(state.turnIndex - dest.setTurn, 0, 12);
    return round10(dest.base * Math.min(2.2, 1 + months * 0.10));
  }

  function pickDestination(mapKey, fromId, excludeIds, rng) {
    const map = getMap(mapKey);
    const ex = new Set(excludeIds || []);
    ex.add(fromId);
    let cands = map.stationList.filter(s => s.type !== 'minus' && !ex.has(s.id) && (map.dist[fromId][s.id] || 0) >= 4);
    if (!cands.length) cands = map.stationList.filter(s => s.type !== 'minus' && s.id !== fromId);
    if (!cands.length) cands = map.stationList.filter(s => s.id !== fromId);
    const weights = cands.map(s => {
      const d = map.dist[fromId][s.id] || 1;
      return Math.pow(d, 1.55);
    });
    return pickWeighted(cands, weights, rng).id;
  }

  function setDestinationFrom(state, fromId, rng) {
    const excludes = state.players.map(p => p.pos);
    const id = pickDestination(state.mapKey, fromId, excludes, rng);
    const base = destinationRewardBase(state.mapKey, fromId, id);
    state.destination = { id, base, setTurn: state.turnIndex };
    return state.destination;
  }

  // ───────────────────────── カード ─────────────────────────
  function drawCardId(rng) {
    return pickWeighted(D.CARD_LIST, D.CARD_LIST.map(c => c.weight), rng).id;
  }

  function addCard(state, playerId, cardId, opts) {
    const player = state.players[playerId];
    if (player.hand.length >= MAX_HAND && !(opts && opts.force)) return null;
    const inst = { uid: state.nextCardUid++, cardId };
    player.hand.push(inst);
    return inst;
  }

  function removeCard(state, playerId, uid) {
    const hand = state.players[playerId].hand;
    const i = hand.findIndex(c => c.uid === uid);
    if (i < 0) return null;
    return hand.splice(i, 1)[0];
  }

  function cardUsable(state, playerId, inst) {
    const def = D.CARDS[inst.cardId];
    if (!def) return { ok: false, reason: '不明なカード' };
    const player = state.players[playerId];
    if (def.kind === 'move') return { ok: true };
    switch (inst.cardId) {
      case 'oharai':
        return state.bonbiHolder === playerId ? { ok: true } : { ok: false, reason: '貧乏神がついていない' };
      case 'nasuri':
        if (state.bonbiHolder !== playerId) return { ok: false, reason: '貧乏神がついていない' };
        return state.players.length > 1 ? { ok: true } : { ok: false, reason: '相手がいない' };
      case 'stop':
        return state.players.length > 1 ? { ok: true } : { ok: false, reason: '相手がいない' };
      default:
        return { ok: true };
    }
  }

  function nearestOpponent(state, playerId) {
    return state.players.length > 1 ? (playerId + 1) % state.players.length : null;
  }

  // カードを1枚使用する（進行カードは対象外）。状態を直接書き換える。
  function useCard(state, playerId, uid, opts, rng) {
    opts = opts || {};
    const r = rng || Math.random;
    const player = state.players[playerId];
    const inst = player.hand.find(c => c.uid === uid);
    if (!inst) return { ok: false, reason: 'カードを持っていない' };
    const def = D.CARDS[inst.cardId];
    if (!def) return { ok: false, reason: '不明なカード' };
    if (def.kind === 'move') return { ok: false, reason: '進行カードはサイコロと一緒に使います' };
    const usable = cardUsable(state, playerId, inst);
    if (!usable.ok) return usable;

    if (inst.cardId === 'nasuri') {
      const targetId = opts.targetId;
      if (targetId === undefined || targetId === null || targetId === playerId || !state.players[targetId]) {
        return { ok: false, reason: '相手をえらんでください' };
      }
      removeCard(state, playerId, uid);
      state.bonbiHolder = targetId;
      return { ok: true, cardId: 'nasuri', targetId, text: `${player.name} は なすりつけカードで ${state.players[targetId].name} に貧乏神を押しつけた！` };
    }
    if (inst.cardId === 'stop') {
      const targetId = opts.targetId;
      if (targetId === undefined || targetId === null || targetId === playerId || !state.players[targetId]) {
        return { ok: false, reason: '相手をえらんでください' };
      }
      removeCard(state, playerId, uid);
      state.players[targetId].skipTurns = (state.players[targetId].skipTurns || 0) + 1;
      return { ok: true, cardId: 'stop', targetId, text: `${player.name} は ストップカードで ${state.players[targetId].name} を1回休みにした！` };
    }
    if (inst.cardId === 'oharai') {
      removeCard(state, playerId, uid);
      state.bonbiHolder = null;
      return { ok: true, cardId: 'oharai', text: `${player.name} は お祓いカードで貧乏神を追い払った！` };
    }
    if (inst.cardId === 'destchange') {
      removeCard(state, playerId, uid);
      const dest = setDestinationFrom(state, player.pos, r);
      return { ok: true, cardId: 'destchange', destId: dest.id, base: dest.base, text: `${player.name} は 目的地変更カードを使った！ 新しい目的地は ${STATION_BY_ID[dest.id].name}。` };
    }
    if (inst.cardId === 'fukubukuro') {
      removeCard(state, playerId, uid);
      const cards = [];
      let lost = 0;
      for (let i = 0; i < 2; i++) {
        const cid = drawCardId(r);
        const added = addCard(state, playerId, cid);
        if (added) cards.push(added); else lost++;
      }
      return { ok: true, cardId: 'fukubukuro', cards, lost, text: `${player.name} は 福袋カードを使った！ カードを${cards.length}枚引いた。` };
    }
    if (inst.cardId === 'takarakuji') {
      removeCard(state, playerId, uid);
      const prizes = [300, 300, 500, 500, 800, 1000, 1000, 1500];
      const amount = prizes[Math.floor(r() * prizes.length) % prizes.length];
      player.cash += amount;
      return { ok: true, cardId: 'takarakuji', amount, text: `${player.name} は 宝くじカードで ${formatYen(amount)} を当てた！` };
    }
    return { ok: false, reason: 'このカードはまだ使えません' };
  }

  // 手持ちの進行カードから、目的地までの距離を超えない最大合計（同じ合計なら使用枚数が少ない方）を選ぶ
  function bestMoveSubset(hand, limit) {
    if (limit <= 0) return [];
    const moveCards = hand.filter(c => D.CARDS[c.cardId] && D.CARDS[c.cardId].kind === 'move');
    if (!moveCards.length) return [];
    let maxSum = 0;
    moveCards.forEach(c => { maxSum += D.CARDS[c.cardId].value; });
    const cap = Math.min(limit, maxSum);
    // 各カードを1回だけ使う0/1ナップサック。合計ごとに「最大合計→最少枚数」を優先し、選んだuid列を保持する。
    let best = new Array(cap + 1).fill(null);
    best[0] = { count: 0, uids: [] };
    for (let i = 0; i < moveCards.length; i++) {
      const v = D.CARDS[moveCards[i].cardId].value;
      const prev = best.slice();
      for (let s = 0; s + v <= cap; s++) {
        if (!prev[s]) continue;
        const ns = s + v;
        const nc = prev[s].count + 1;
        if (!best[ns] || nc < best[ns].count) best[ns] = { count: nc, uids: prev[s].uids.concat(moveCards[i].uid) };
      }
    }
    let top = cap;
    while (top > 0 && !best[top]) top--;
    return best[top] ? best[top].uids.slice() : [];
  }

  // ───────────────────────── 物件・資産 ─────────────────────────
  function ownerOf(state, stationId, idx) {
    const v = state.owners[propKey(stationId, idx)];
    return (v === undefined || v === null) ? null : v;
  }

  function stationProperties(stationId) {
    const s = STATION_BY_ID[stationId];
    return s && s.props ? s.props : [];
  }

  function stationOwnerSummary(state, stationId) {
    const props = stationProperties(stationId);
    const counts = {};
    props.forEach((_, i) => {
      const o = ownerOf(state, stationId, i);
      if (o !== null) counts[o] = (counts[o] || 0) + 1;
    });
    return counts;
  }

  function ownsStation(state, playerId, stationId) {
    const props = stationProperties(stationId);
    return props.length > 0 && props.every((_, i) => ownerOf(state, stationId, i) === playerId);
  }

  function stationIncomeFor(state, playerId, stationId) {
    const props = stationProperties(stationId);
    let base = 0, owned = 0;
    props.forEach((pr, i) => {
      if (ownerOf(state, stationId, i) === playerId) { base += pr.income; owned++; }
    });
    if (base === 0) return { base: 0, amount: 0, doubled: false, owned: 0, total: props.length };
    const doubled = owned === props.length;
    return { base, amount: doubled ? base * 2 : base, doubled, owned, total: props.length };
  }

  function buyProperty(state, playerId, stationId, idx) {
    const st = STATION_BY_ID[stationId];
    if (!st || st.type !== 'property') return { ok: false, reason: '物件駅ではありません' };
    const pr = st.props[idx];
    if (!pr) return { ok: false, reason: '物件がありません' };
    if (ownerOf(state, stationId, idx) !== null) return { ok: false, reason: '売約済みです' };
    const player = state.players[playerId];
    if (player.cash < pr.price) return { ok: false, reason: '所持金が足りません' };
    player.cash -= pr.price;
    state.owners[propKey(stationId, idx)] = playerId;
    const completes = ownsStation(state, playerId, stationId);
    return { ok: true, price: pr.price, completes };
  }

  function sellProperty(state, playerId, stationId, idx) {
    if (ownerOf(state, stationId, idx) !== playerId) return { ok: false, reason: '自分の物件ではありません' };
    const pr = STATION_BY_ID[stationId].props[idx];
    const amount = Math.floor(pr.price * 0.8);
    state.players[playerId].cash += amount;
    state.owners[propKey(stationId, idx)] = null;
    return { ok: true, amount, price: pr.price };
  }

  function ownedStationIds(state, playerId) {
    const ids = [];
    getMap(state.mapKey).stationList.forEach(s => {
      if (s.type !== 'property') return;
      if (s.props.some((_, i) => ownerOf(state, s.id, i) === playerId)) ids.push(s.id);
    });
    return ids;
  }

  function propertyValue(state, playerId) {
    let v = 0;
    getMap(state.mapKey).stationList.forEach(s => {
      if (s.type !== 'property') return;
      s.props.forEach((pr, i) => { if (ownerOf(state, s.id, i) === playerId) v += pr.price; });
    });
    return v;
  }

  function propertyCount(state, playerId) {
    let n = 0;
    getMap(state.mapKey).stationList.forEach(s => {
      if (s.type !== 'property') return;
      s.props.forEach((_, i) => { if (ownerOf(state, s.id, i) === playerId) n++; });
    });
    return n;
  }

  function annualIncome(state, playerId) {
    let total = 0;
    ownedStationIds(state, playerId).forEach(id => { total += stationIncomeFor(state, playerId, id).amount; });
    return total;
  }

  function incomeDetails(state, playerId) {
    const out = [];
    ownedStationIds(state, playerId).forEach(id => {
      const inc = stationIncomeFor(state, playerId, id);
      out.push({ stationId: id, stationName: STATION_BY_ID[id].name, base: inc.base, amount: inc.amount, doubled: inc.doubled, owned: inc.owned, total: inc.total });
    });
    return out;
  }

  function totalAssets(state, playerId) {
    const p = state.players[playerId];
    return p.cash + propertyValue(state, playerId);
  }

  // CPU の物件購入（その場で購入まで実行し、買った物件の配列を返す）
  function cpuBuyProperties(state, playerId, stationId) {
    const player = state.players[playerId];
    const st = STATION_BY_ID[stationId];
    const bought = [];
    if (!st || st.type !== 'property') return bought;
    const indices = st.props.map((_, i) => i).filter(i => ownerOf(state, stationId, i) === null);
    for (let guard = 0; guard < 10; guard++) {
      const options = indices.filter(i => ownerOf(state, stationId, i) === null);
      if (!options.length) break;
      const scored = options.map(i => {
        const pr = st.props[i];
        const wouldComplete = st.props.every((_, j) => j === i || ownerOf(state, stationId, j) === playerId);
        const reserve = wouldComplete ? 0 : 80;
        const roi = pr.income / pr.price;
        return { i, pr, wouldComplete, reserve, roi, affordable: player.cash - pr.price >= reserve };
      }).filter(o => o.affordable);
      if (!scored.length) break;
      scored.sort((a, b) => {
        if (a.wouldComplete !== b.wouldComplete) return a.wouldComplete ? -1 : 1;
        if (b.roi !== a.roi) return b.roi - a.roi;
        return a.pr.price - b.pr.price;
      });
      const res = buyProperty(state, playerId, stationId, scored[0].i);
      if (!res.ok) break;
      bought.push({ idx: scored[0].i, name: scored[0].pr.name, price: scored[0].pr.price, completes: res.completes });
    }
    return bought;
  }

  // ───────────────────────── 貧乏神 ─────────────────────────
  function assignBonbi(state, arriverId) {
    const mapKey = state.mapKey;
    const destId = state.destination.id;
    // 到着した本人は貧乏神から逃れられる。残りの社長のうち、新しい目的地から一番遠い人へ。
    let rows = state.players.filter(p => p.id !== arriverId).map(p => ({
      id: p.id,
      d: distance(mapKey, p.pos, destId),
      assets: totalAssets(state, p.id)
    }));
    if (!rows.length) {
      rows = state.players.map(p => ({
        id: p.id,
        d: distance(mapKey, p.pos, destId),
        assets: totalAssets(state, p.id)
      }));
    }
    rows.sort((a, b) => {
      if (b.d !== a.d) return b.d - a.d;
      if (a.assets !== b.assets) return a.assets - b.assets;
      return a.id - b.id;
    });
    const prev = state.bonbiHolder;
    const holder = rows[0].id;
    state.bonbiHolder = holder;
    const prevName = prev === null || prev === undefined ? null : state.players[prev].name;
    return {
      holder, prev, moved: prev !== holder, dist: rows[0].d,
      prevName, holderName: state.players[holder].name,
      text: prev === holder
        ? `貧乏神は ${state.players[holder].name} にとりついたまま。`
        : (prevName ? `貧乏神は ${prevName} から ${state.players[holder].name} にうつった！` : `目的地から一番とおい ${state.players[holder].name} に貧乏神がとりついた！`)
    };
  }

  function bonbiEffect(state, playerId, rng) {
    const r = rng || Math.random;
    const player = state.players[playerId];
    const owned = [];
    getMap(state.mapKey).stationList.forEach(s => {
      if (s.type !== 'property') return;
      s.props.forEach((pr, i) => {
        if (ownerOf(state, s.id, i) === playerId) owned.push({ stationId: s.id, idx: i, pr });
      });
    });
    const options = ['none'];
    const weights = [15];
    if (player.cash > 0) { options.push('cash'); weights.push(30); }
    if (player.hand.length > 0) { options.push('card'); weights.push(25); }
    if (owned.length > 0) { options.push('property'); weights.push(20); }
    const type = pickWeighted(options, weights, r);
    const cal = getCalendar(state.turnIndex);
    if (type === 'cash') {
      const want = 100 + Math.floor(r() * 5) * 40 + (cal.year - 1) * 20;
      const amount = Math.min(player.cash, want);
      player.cash -= amount;
      return { type: 'cash', amount, text: `貧乏神がお金を巻き上げた！ −${formatYen(amount)}` };
    }
    if (type === 'card') {
      const inst = player.hand[Math.floor(r() * player.hand.length) % player.hand.length];
      removeCard(state, playerId, inst.uid);
      const def = D.CARDS[inst.cardId];
      return { type: 'card', cardId: inst.cardId, cardName: def ? def.name : 'カード', text: `貧乏神が ${def ? def.name : 'カード'} を破り捨てた！` };
    }
    if (type === 'property') {
      const target = owned[Math.floor(r() * owned.length) % owned.length];
      const amount = Math.floor(target.pr.price * 0.5);
      state.owners[propKey(target.stationId, target.idx)] = null;
      player.cash += amount;
      return {
        type: 'property', stationId: target.stationId, idx: target.idx, propName: target.pr.name, amount,
        text: `貧乏神が ${STATION_BY_ID[target.stationId].name} の「${target.pr.name}」をたたき売った！ +${formatYen(amount)}`
      };
    }
    return { type: 'none', text: '貧乏神は、今日はいたずらに失敗した。' };
  }

  // ───────────────────────── 決算・順位 ─────────────────────────
  function settle(state) {
    const rows = [];
    state.players.forEach(p => {
      const details = incomeDetails(state, p.id);
      let total = 0, base = 0;
      details.forEach(d => { total += d.amount; base += d.base; });
      p.cash += total;
      rows.push({ playerId: p.id, name: p.name, income: total, base, bonus: total - base, details });
    });
    return rows;
  }

  function getRanking(state) {
    return state.players.map(p => ({
      id: p.id, name: p.name,
      total: totalAssets(state, p.id),
      cash: p.cash,
      propertyValue: propertyValue(state, p.id),
      income: annualIncome(state, p.id),
      count: propertyCount(state, p.id)
    })).sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.cash !== a.cash) return b.cash - a.cash;
      if (b.income !== a.income) return b.income - a.income;
      return a.id - b.id;
    });
  }

  // ───────────────────────── ゲーム初期化 ─────────────────────────
  function createGame(config, rng) {
    const r = rng || Math.random;
    const mapKey = D.MAPS[config.mapKey] ? config.mapKey : 'all';
    const years = clamp(parseInt(config.years, 10) || 3, 1, 5);
    const map = getMap(mapKey);
    const start = map.meta.start;
    const inputPlayers = (config.players && config.players.length ? config.players : [{ name: 'あなた', cpu: false }, { name: 'ミナト', cpu: true }]);
    const players = inputPlayers.slice(0, 4).map((p, i) => ({
      id: i,
      name: String(p.name || D.CPU_NAMES[i] || `社長${i + 1}`).slice(0, 6),
      cpu: !!p.cpu,
      colorIndex: i,
      pos: start,
      cash: START_CASH,
      hand: [],
      skipTurns: 0
    }));
    const owners = {};
    map.stationList.forEach(s => {
      if (s.type === 'property') s.props.forEach((_, i) => { owners[propKey(s.id, i)] = null; });
    });
    const state = {
      version: VERSION,
      mapKey, years, totalTurns: years * 12,
      turnIndex: 0, current: 0,
      players, owners,
      destination: null,
      bonbiHolder: null,
      nextCardUid: 1,
      logs: [],
      over: false, winnerId: null, phase: 'ready',
      stats: { arrivals: [] }
    };
    // 開始時のおみやげカード（進行カード1枚）
    const starterIds = ['kyuko', 'tokkyu', 'shinkansen'];
    const starterWeights = [5, 3, 2];
    players.forEach(p => {
      addCard(state, p.id, pickWeighted(starterIds, starterWeights, r));
    });
    const destId = pickDestination(mapKey, start, players.map(p => p.pos), r);
    state.destination = { id: destId, base: destinationRewardBase(mapKey, start, destId), setTurn: 0 };
    addLog(state, `旅の始まり！ 目的地は ${STATION_BY_ID[destId].name} に決定。`, 'info');
    addLog(state, `最初の目的地までの援助金は ${formatYen(state.destination.base)}。`, 'info');
    return state;
  }

  function addLog(state, text, tone) {
    state.logs = state.logs || [];
    state.logs.push({ t: state.turnIndex, text, tone: tone || 'info' });
    if (state.logs.length > 80) state.logs.splice(0, state.logs.length - 80);
  }

  function snapshot(state) {
    const copy = JSON.parse(JSON.stringify(state));
    copy.phase = 'ready';
    return copy;
  }

  function isValidSave(obj) {
    if (!obj || typeof obj !== 'object') return false;
    if (obj.version !== VERSION) return false;
    if (!D.MAPS[obj.mapKey]) return false;
    if (!Array.isArray(obj.players) || !obj.players.length || obj.players.length > 4) return false;
    if (!obj.owners || !obj.destination || !STATION_BY_ID[obj.destination.id]) return false;
    if (typeof obj.turnIndex !== 'number' || typeof obj.current !== 'number') return false;
    if (typeof obj.nextCardUid !== 'number' || typeof obj.years !== 'number') return false;
    return true;
  }

  // ───────────────────────── CPU の判断 ─────────────────────────
  function cpuChooseRoute(state, playerId, fromId, prevId) {
    const mapKey = state.mapKey;
    const destId = state.destination.id;
    const player = state.players[playerId];
    let opts = neighbors(mapKey, fromId).filter(n => n !== prevId);
    if (!opts.length) opts = neighbors(mapKey, fromId);
    let best = null, bestScore = -Infinity;
    opts.forEach(n => {
      const s = STATION_BY_ID[n];
      const d = distance(mapKey, n, destId);
      let score = -d * 100;
      if (n === destId) score += 500;
      if (s.type === 'plus') score += 6;
      else if (s.type === 'card') score += 7;
      else if (s.type === 'minus') score -= 10;
      else if (s.type === 'property') {
        const unowned = s.props.some((pr, i) => ownerOf(state, n, i) === null && player.cash >= pr.price + 80);
        if (unowned) score += 8;
        if (ownsStation(state, playerId, n)) score -= 2;
      }
      if (score > bestScore) { bestScore = score; best = n; }
    });
    return best;
  }

  function cpuPickTarget(state, playerId, cardId) {
    const others = state.players.filter(p => p.id !== playerId);
    if (!others.length) return null;
    others.sort((a, b) => {
      const diff = totalAssets(state, b.id) - totalAssets(state, a.id);
      if (diff !== 0) return diff;
      return a.id - b.id;
    });
    return others[0].id;
  }

  return {
    VERSION, MAX_HAND, START_CASH,
    getMap, neighbors, distance, mapBounds, nearestDistance, getStation, getStationOnMap, propKey,
    getCalendar, formatYen, formatShortYen,
    destinationRewardBase, destinationReward, pickDestination, setDestinationFrom,
    drawCardId, addCard, removeCard, cardUsable, bestMoveSubset, useCard,
    ownerOf, stationOwnerSummary, ownsStation, stationIncomeFor, buyProperty, sellProperty,
    ownedStationIds, propertyValue, propertyCount, annualIncome, incomeDetails, totalAssets,
    cpuBuyProperties, assignBonbi, bonbiEffect, settle, getRanking, createGame, addLog, snapshot, isValidSave,
    cpuChooseRoute, cpuPickTarget
  };
});
