/* 社長めぐり ― ルールエンジンの自動テスト（node tests/test-engine.js） */
'use strict';
const assert = require('assert');
const D = require('../js/data.js');
const E = require('../js/engine.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (err) { console.error('  NG  ' + name); console.error(err); process.exitCode = 1; }
}
function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fresh(mapKey, years, playerCount, seed) {
  const names = ['あなた', 'ミナト', 'ハルト', 'ソラ'];
  const players = [];
  for (let i = 0; i < (playerCount || 2); i++) players.push({ name: names[i], cpu: i > 0 });
  return E.createGame({ mapKey: mapKey || 'east', years: years || 1, players }, seeded(seed || 1));
}

console.log('■ マップとデータ');
test('駅数と物件数', () => {
  assert.strictEqual(E.getMap('all').stationList.length, 69);
  assert.strictEqual(E.getMap('east').stationList.length, 39);
  assert.strictEqual(E.getMap('west').stationList.length, 30);
  let props = 0; E.getMap('all').stationList.forEach(s => { if (s.props) props += s.props.length; });
  assert.strictEqual(props, 145);
});
test('全マップが連結で、表示範囲が有限', () => {
  for (const key of ['all', 'east', 'west']) {
    const map = E.getMap(key);
    const b = E.mapBounds(key);
    assert.ok(Number.isFinite(b.minX) && Number.isFinite(b.maxY), 'bounds');
    for (const s of map.stationList) {
      assert.notStrictEqual(map.dist[map.meta.start][s.id], undefined, key + ':' + s.id);
      assert.ok(E.nearestDistance(key, s.id) > 0, 'nearest ' + s.id);
    }
  }
});
test('ID重複なし・路線の参照先が存在・東西は全国の部分グラフ', () => {
  const ids = D.STATIONS.map(s => s.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  const allEdges = new Set(E.getMap('all').edges.map(e => [e.a, e.b].sort().join('-')));
  for (const e of D.EDGES) assert.ok(D.STATIONS.find(s => s.id === e[0]) && D.STATIONS.find(s => s.id === e[1]), e.join('-'));
  for (const key of ['east', 'west']) {
    for (const e of E.getMap(key).edges) assert.ok(allEdges.has([e.a, e.b].sort().join('-')), key + ':' + e.a + '-' + e.b);
  }
});
test('物件価格・収益が正の整数', () => {
  D.STATIONS.forEach(s => { if (s.type === 'property') s.props.forEach(p => { assert.ok(p.price > 0 && p.income > 0); assert.ok(p.income < p.price); }); });
});

console.log('■ カレンダーとお金の表示');
test('4月はじまり・3月決算・年またぎ', () => {
  assert.deepStrictEqual([E.getCalendar(0).year, E.getCalendar(0).month], [1, 4]);
  assert.deepStrictEqual([E.getCalendar(8).year, E.getCalendar(8).month], [1, 12]);
  // 年度は4月はじまり。1月〜3月は同じ年度（1年目）に含まれる
  assert.deepStrictEqual([E.getCalendar(9).year, E.getCalendar(9).month], [1, 1]);
  assert.deepStrictEqual([E.getCalendar(11).year, E.getCalendar(11).month], [1, 3]);
  assert.deepStrictEqual([E.getCalendar(12).year, E.getCalendar(12).month], [2, 4]);
  assert.strictEqual(E.getCalendar(35).label, '3年目 3月');
});
test('金額表示', () => {
  assert.strictEqual(E.formatYen(1000), '1,000万円');
  assert.strictEqual(E.formatYen(12340), '1億2,340万円');
  assert.strictEqual(E.formatYen(10000), '1億円');
  assert.strictEqual(E.formatYen(-250), '−250万円');
  assert.strictEqual(E.formatShortYen(12340), '1.23億');
  assert.strictEqual(E.formatShortYen(8500), '8,500万');
});

console.log('■ ゲーム開始と目的地');
test('初期状態', () => {
  const s = fresh('east', 3, 3, 42);
  assert.strictEqual(s.players.length, 3);
  assert.ok(s.players.every(p => p.cash === 1000 && p.pos === 'tokyo' && p.hand.length === 1));
  assert.ok(s.players.every(p => ['kyuko', 'tokkyu', 'shinkansen'].includes(p.hand[0].cardId)));
  const dest = E.getStation(s.destination.id);
  assert.ok(dest && dest.type !== 'minus');
  assert.notStrictEqual(s.destination.id, 'tokyo');
  assert.strictEqual(Object.keys(s.owners).length, 72);
  assert.strictEqual(s.bonbiHolder, null);
  assert.strictEqual(s.totalTurns, 36);
});
test('年数は1〜5に丸める（未指定は3年）', () => {
  assert.strictEqual(E.createGame({ mapKey: 'east', years: 99, players: [{ name: 'A' }, { name: 'B' }] }, seeded(1)).years, 5);
  assert.strictEqual(E.createGame({ mapKey: 'east', years: -2, players: [{ name: 'A' }, { name: 'B' }] }, seeded(1)).years, 1);
  assert.strictEqual(E.createGame({ mapKey: 'east', years: 0, players: [{ name: 'A' }, { name: 'B' }] }, seeded(1)).years, 3);
});
test('目的地抽選はマイナス駅・除外駅を避ける', () => {
  const rng = seeded(7);
  for (let i = 0; i < 400; i++) {
    const id = E.pickDestination('all', 'tokyo', ['sapporo', 'naha'], rng);
    const st = E.getStation(id);
    assert.notStrictEqual(st.type, 'minus');
    assert.notStrictEqual(id, 'tokyo'); assert.notStrictEqual(id, 'sapporo'); assert.notStrictEqual(id, 'naha');
  }
});
test('援助金は距離に応じて増え、月が進むとアップ（上限2.2倍）', () => {
  const s = fresh('east', 1, 2, 5);
  s.turnIndex = 0; s.destination = { id: 'sapporo', base: 500, setTurn: 0 };
  assert.strictEqual(E.destinationReward(s), 500);
  s.turnIndex = 1; assert.strictEqual(E.destinationReward(s), 550);
  s.turnIndex = 5; assert.strictEqual(E.destinationReward(s), 750);
  s.turnIndex = 12; assert.strictEqual(E.destinationReward(s), 1100);
  s.turnIndex = 30; assert.strictEqual(E.destinationReward(s), 1100);
  const far = E.destinationRewardBase('all', 'tokyo', 'naha');
  const near = E.destinationRewardBase('all', 'tokyo', 'yokohama');
  assert.ok(far > near);
});
test('setDestinationFrom は全員のいる駅を避ける', () => {
  const s = fresh('east', 1, 2, 11);
  s.players[1].pos = 'sendai';
  for (let i = 0; i < 30; i++) {
    E.setDestinationFrom(s, 'tokyo', seeded(100 + i));
    assert.notStrictEqual(s.destination.id, 'tokyo');
    assert.notStrictEqual(s.destination.id, 'sendai');
    assert.notStrictEqual(E.getStation(s.destination.id).type, 'minus');
  }
});

console.log('■ 物件・決算・資産');
test('物件の購入・独占・売却', () => {
  const s = fresh('east', 1, 2, 9);
  s.players[0].cash = 5000;
  assert.strictEqual(E.buyProperty(s, 0, 'otaru', 0).completes, false);
  assert.strictEqual(E.buyProperty(s, 0, 'otaru', 1).completes, false);
  const third = E.buyProperty(s, 0, 'otaru', 2);
  assert.strictEqual(third.completes, true);
  assert.strictEqual(s.players[0].cash, 5000 - 420 - 360 - 300);
  assert.ok(E.ownsStation(s, 0, 'otaru'));
  const inc = E.stationIncomeFor(s, 0, 'otaru');
  assert.strictEqual(inc.base, 42 + 36 + 30);
  assert.strictEqual(inc.amount, (42 + 36 + 30) * 2);
  assert.strictEqual(E.annualIncome(s, 0), (42 + 36 + 30) * 2);
  assert.strictEqual(E.buyProperty(s, 0, 'otaru', 0).ok, false);
  assert.strictEqual(E.buyProperty(s, 1, 'otaru', 0).ok, false);
  const sell = E.sellProperty(s, 0, 'otaru', 0);
  assert.ok(sell.ok && sell.amount === Math.floor(420 * 0.8));
  assert.strictEqual(E.ownerOf(s, 'otaru', 0), null);
  assert.strictEqual(E.stationIncomeFor(s, 0, 'otaru').amount, 36 + 30); // 独占解除
});
test('所持金不足では買えない', () => {
  const s = fresh('east', 1, 2, 9);
  s.players[0].cash = 100;
  assert.strictEqual(E.buyProperty(s, 0, 'otaru', 2).ok, false);
  assert.strictEqual(E.ownerOf(s, 'otaru', 2), null);
});
test('総資産と3月決算', () => {
  const s = fresh('east', 1, 2, 12);
  s.players[0].cash = 3000;
  E.buyProperty(s, 0, 'otaru', 0); E.buyProperty(s, 0, 'otaru', 1); E.buyProperty(s, 0, 'otaru', 2);
  E.buyProperty(s, 1, 'chiba', 0);
  s.players[1].cash += 1750; // チャンスカード等で増えた想定
  E.buyProperty(s, 1, 'chiba', 1); E.buyProperty(s, 1, 'chiba', 2);
  const cash0 = s.players[0].cash, cash1 = s.players[1].cash;
  const total0 = E.totalAssets(s, 0);
  const rows = E.settle(s);
  assert.strictEqual(rows[0].income, (42 + 36 + 30) * 2);
  assert.strictEqual(rows[0].bonus, 42 + 36 + 30);
  assert.strictEqual(rows[0].details.length, 1);
  assert.strictEqual(rows[1].income, (30 + 36 + 32) * 2);
  assert.strictEqual(s.players[0].cash, cash0 + rows[0].income);
  assert.strictEqual(s.players[1].cash, cash1 + rows[1].income);
  assert.strictEqual(E.totalAssets(s, 0), total0 + rows[0].income);
  const ranking = E.getRanking(s);
  assert.strictEqual(ranking[0].id, 0);
});
test('CPUの物件購入は独占を優先し、現金がマイナスにならない', () => {
  const s = fresh('east', 1, 2, 13);
  s.players[1].cash = 1100;
  const bought = E.cpuBuyProperties(s, 1, 'otaru');
  assert.strictEqual(bought.length, 3);
  assert.ok(bought.some(b => b.completes));
  assert.ok(s.players[1].cash >= 0);
  s.players[1].cash = 100;
  assert.strictEqual(E.cpuBuyProperties(s, 1, 'hakodate').length, 0);
});

console.log('■ カード');
test('カードを12枚までしか持てない', () => {
  const s = fresh('east', 1, 2, 21);
  s.players[0].hand = [];
  for (let i = 0; i < 15; i++) E.addCard(s, 0, 'kyuko');
  assert.strictEqual(s.players[0].hand.length, 12);
  assert.strictEqual(E.addCard(s, 0, 'kyuko'), null);
});
test('お祓い・なすりつけ・ストップ', () => {
  const s = fresh('east', 1, 3, 22);
  s.players[0].hand.push({ uid: 900, cardId: 'oharai' });
  assert.strictEqual(E.useCard(s, 0, 900, {}, seeded(1)).ok, false); // 貧乏神がいない
  s.bonbiHolder = 0;
  assert.strictEqual(E.useCard(s, 0, 900, {}, seeded(1)).ok, true);
  assert.strictEqual(s.bonbiHolder, null);
  s.bonbiHolder = 0;
  s.players[0].hand.push({ uid: 901, cardId: 'nasuri' });
  assert.strictEqual(E.useCard(s, 0, 901, { targetId: 0 }, seeded(1)).ok, false);
  const r = E.useCard(s, 0, 901, { targetId: 2 }, seeded(1));
  assert.ok(r.ok && s.bonbiHolder === 2);
  s.players[0].hand.push({ uid: 902, cardId: 'stop' });
  assert.strictEqual(E.useCard(s, 0, 902, {}, seeded(1)).ok, false);
  assert.strictEqual(E.useCard(s, 0, 902, { targetId: 1 }, seeded(1)).ok, true);
  assert.strictEqual(s.players[1].skipTurns, 1);
});
test('福袋は2枚（上限を超えた分はあふれる）', () => {
  const s = fresh('east', 1, 2, 23);
  s.players[0].hand.push({ uid: 910, cardId: 'fukubukuro' });
  const before = s.players[0].hand.length;
  const r = E.useCard(s, 0, 910, {}, seeded(3));
  assert.ok(r.ok && r.cards.length === 2 && r.lost === 0);
  assert.strictEqual(s.players[0].hand.length, before - 1 + 2);
  s.players[0].hand = [];
  for (let i = 0; i < 11; i++) s.players[0].hand.push({ uid: 1000 + i, cardId: 'kyuko' });
  s.players[0].hand.push({ uid: 910, cardId: 'fukubukuro' });
  const r2 = E.useCard(s, 0, 910, {}, seeded(4));
  assert.strictEqual(r2.cards.length, 1); assert.strictEqual(r2.lost, 1);
  assert.strictEqual(s.players[0].hand.length, 12);
});
test('宝くじと目的地変更', () => {
  const s = fresh('east', 1, 2, 24);
  s.players[0].hand.push({ uid: 920, cardId: 'takarakuji' });
  const cash = s.players[0].cash;
  const r = E.useCard(s, 0, 920, {}, seeded(7));
  assert.ok(r.ok && r.amount >= 300 && r.amount <= 1500 && s.players[0].cash === cash + r.amount);
  const oldDest = s.destination.id;
  s.players[0].hand.push({ uid: 921, cardId: 'destchange' });
  const r2 = E.useCard(s, 0, 921, {}, seeded(8));
  assert.ok(r2.ok && s.destination.id !== oldDest && s.destination.setTurn === s.turnIndex);
});
test('進行カードはサイコロと一緒以外では使えない', () => {
  const s = fresh('east', 1, 2, 25);
  const inst = s.players[0].hand[0];
  assert.strictEqual(E.useCard(s, 0, inst.uid, {}, seeded(1)).ok, false);
  assert.strictEqual(s.players[0].hand.length, 1);
});
test('bestMoveSubset は上限を超えず最大合計・最小枚数', () => {
  const hand = [{ uid: 1, cardId: 'kyuko' }, { uid: 2, cardId: 'tokkyu' }, { uid: 3, cardId: 'shinkansen' }, { uid: 4, cardId: 'nozomi' }];
  const sum = (uids) => uids.reduce((s, uid) => s + D.CARDS[hand.find(c => c.uid === uid).cardId].value, 0);
  const pick = (limit) => { const r = E.bestMoveSubset(hand, limit); assert.ok(sum(r) <= limit); return r; };
  assert.strictEqual(sum(pick(15)), 15); // のぞみ12＋急行3
  assert.strictEqual(pick(15).length, 2);
  assert.strictEqual(sum(pick(12)), 12); // のぞみ1枚
  assert.strictEqual(pick(12).length, 1);
  assert.strictEqual(sum(pick(28)), 28); // 全合計
  assert.strictEqual(pick(28).length, 4);
  assert.strictEqual(sum(pick(1)), 0);
  assert.strictEqual(pick(0).length, 0);
  assert.strictEqual(pick(8).length, 1); // 新幹線ちょうど
});
test('抽選カードの種類はすべて定義済み', () => {
  const rng = seeded(99);
  for (let i = 0; i < 500; i++) { const c = E.drawCardId(rng); assert.ok(D.CARDS[c]); }
});

console.log('■ 貧乏神');
test('到着した本人は除外され、残りの最遠プレイヤーにつく', () => {
  const s = fresh('east', 1, 3, 31);
  // 到着地を札幌、新目的地を東京とする
  s.players[0].pos = 'sapporo'; // 到着者
  s.players[1].pos = 'sendai';
  s.players[2].pos = 'shizuoka';
  s.destination = { id: 'tokyo', base: 500, setTurn: 0 };
  for (let k = 0; k < 20; k++) {
    const res = E.assignBonbi(s, 0);
    assert.strictEqual(res.holder, 1); // 仙台のほうが東京から遠い
    assert.notStrictEqual(res.holder, 0);
  }
  s.players[1].pos = 'yokohama'; s.players[2].pos = 'sendai';
  const res = E.assignBonbi(s, 0);
  assert.strictEqual(res.holder, 2);
});
test('貧乏神のいたずら：現金・カード・物件・不発', () => {
  const s = fresh('east', 1, 2, 32);
  s.players[0].cash = 1000;
  s.players[0].hand = [{ uid: 1, cardId: 'kyuko' }, { uid: 2, cardId: 'nozomi' }];
  s.owners['otaru:0'] = 0;
  // 物件：r=0.9 で property を選択（重み合計90のうち70以上）
  const eProp = E.bonbiEffect(s, 0, () => 0.9);
  assert.strictEqual(eProp.type, 'property');
  assert.strictEqual(s.owners['otaru:0'], null);
  assert.strictEqual(s.players[0].cash, 1000 + Math.floor(420 * 0.5));
  // カード：所持金を0にして options=['none','card'] weights [15,25] にする
  s.players[0].cash = 0;
  const eCard = E.bonbiEffect(s, 0, () => 0.5); // 0.5*40=20 → card
  assert.strictEqual(eCard.type, 'card');
  assert.strictEqual(s.players[0].hand.length, 1);
  // 現金：カードも物件もなし → options=['none','cash'] weights [15,30]
  s.players[0].hand = []; s.players[0].cash = 500;
  const eCash = E.bonbiEffect(s, 0, () => 0.5); // 0.5*45=22.5 → cash
  assert.strictEqual(eCash.type, 'cash');
  assert.ok(eCash.amount > 0 && s.players[0].cash === 500 - eCash.amount);
  // 不発：r=0.1
  s.players[0].cash = 500; s.players[0].hand = [{ uid: 3, cardId: 'kyuko' }];
  const eNone = E.bonbiEffect(s, 0, () => 0.1);
  assert.strictEqual(eNone.type, 'none');
  assert.strictEqual(s.players[0].cash, 500);
  assert.strictEqual(s.players[0].hand.length, 1);
});
test('所持金0・カード0・物件0なら何も起きない', () => {
  const s = fresh('east', 1, 2, 33);
  s.players[0].cash = 0; s.players[0].hand = [];
  const e = E.bonbiEffect(s, 0, () => 0.99);
  assert.strictEqual(e.type, 'none');
  assert.strictEqual(s.players[0].cash, 0);
});

console.log('■ CPU判断・セーブ');
test('CPU経路選択は目的地に近づく方向を選ぶ', () => {
  const s = fresh('east', 1, 2, 41);
  s.players[1].pos = 'tokyo';
  s.destination = { id: 'sendai', base: 500, setTurn: 0 };
  assert.strictEqual(E.cpuChooseRoute(s, 1, 'tokyo', null), 'utsunomiya');
  s.destination = { id: 'shizuoka', base: 500, setTurn: 0 };
  assert.strictEqual(E.cpuChooseRoute(s, 1, 'tokyo', null), 'yokohama');
  s.destination = { id: 'yokohama', base: 500, setTurn: 0 };
  assert.strictEqual(E.cpuChooseRoute(s, 1, 'tokyo', null), 'yokohama');
});
test('CPUの標的は総資産トップの相手', () => {
  const s = fresh('east', 1, 3, 42);
  s.players[1].cash = 5000; s.players[2].cash = 100;
  assert.strictEqual(E.cpuPickTarget(s, 0, 'stop'), 1);
  assert.strictEqual(E.cpuPickTarget(s, 1, 'stop'), 0);
});
test('スナップショットとセーブ検証', () => {
  const s = fresh('west', 3, 2, 43);
  const snap = E.snapshot(s);
  snap.phase = 'ready';
  assert.ok(E.isValidSave(snap));
  snap.phase = 'moving';
  assert.ok(E.isValidSave(snap));
  assert.ok(!E.isValidSave(null));
  assert.ok(!E.isValidSave({}));
  assert.ok(!E.isValidSave(Object.assign({}, snap, { version: 99 })));
  assert.ok(!E.isValidSave(Object.assign({}, snap, { mapKey: 'mars' })));
  assert.ok(!E.isValidSave(Object.assign({}, snap, { destination: { id: 'nowhere' } })));
  assert.notStrictEqual(snap.players, s.players);
});
test('東西の境界駅は全国マップでのみつながる', () => {
  assert.strictEqual(E.distance('east', 'fukui', 'gifu'), 1);
  assert.strictEqual(E.distance('east', 'fukui', 'kyoto'), undefined);
  assert.strictEqual(E.distance('east', 'nagoya', 'ise'), undefined);
  assert.strictEqual(E.distance('west', 'kyoto', 'nara'), 1);
  assert.strictEqual(E.distance('west', 'fukui', 'gifu'), undefined);
  assert.strictEqual(E.distance('west', 'nagoya', 'ise'), undefined);
  assert.strictEqual(E.distance('all', 'fukui', 'kyoto'), 1);
  assert.strictEqual(E.distance('all', 'nagoya', 'ise'), 1);
  assert.strictEqual(E.distance('all', 'fukui', 'gifu'), 1);
});

console.log('■ 中野区編（方眼マップ）');
test('中野区内の全11駅・23物件で構成される', () => {
  assert.ok(D.MAPS.nakano);
  assert.strictEqual(D.MAPS.nakano.style, 'grid');
  const map = E.getMap('nakano');
  assert.strictEqual(map.stationList.length, 11);
  assert.strictEqual(map.meta.start, 'nk_nakano');
  assert.strictEqual(map.stationList.filter(s => s.type === 'property').length, 8);
  assert.strictEqual(map.stationList.filter(s => s.type === 'plus').length, 1);
  assert.strictEqual(map.stationList.filter(s => s.type === 'minus').length, 1);
  assert.strictEqual(map.stationList.filter(s => s.type === 'card').length, 1);
  let props = 0;
  map.stationList.forEach(s => {
    assert.strictEqual(s.region, 'nakano');
    assert.strictEqual(s.pref, '東京都');
    assert.ok(s.x >= 70 && s.x <= 490 && s.y >= 80 && s.y <= 740, s.name + ' の座標');
    if (s.props) props += s.props.length;
  });
  assert.strictEqual(props, 23);
  assert.ok(D.STATIONS.filter(s => s.region === 'nakano').every(s => s.id.startsWith('nk_')));
  // 既存マップには混ざらない
  assert.ok(!E.getMap('all').stations['nk_nakano']);
  assert.ok(!E.getMap('east').stations['nk_nakano']);
  assert.ok(!E.getMap('west').stations['nk_nakano']);
});
test('全路線が縦横どちらかの直線で、全体がつながっている', () => {
  const map = E.getMap('nakano');
  assert.strictEqual(map.edges.length, 11);
  map.edges.forEach(e => {
    const a = map.stations[e.a], b = map.stations[e.b];
    assert.ok(a.x === b.x || a.y === b.y, `${a.name}-${b.name} が斜め`);
  });
  map.stationList.forEach(s => { assert.notStrictEqual(map.dist[map.meta.start][s.id], undefined, s.name); });
  // 方眼のライン定義も実在する路線だけを指す
  const pairs = new Set(map.edges.map(e => [e.a, e.b].sort().join('-')));
  const used = new Set();
  map.meta.routeLines.forEach(line => line.edges.forEach(pair => {
    assert.ok(pairs.has([pair[0], pair[1]].sort().join('-')), line.name + ':' + pair.join('-'));
    used.add([pair[0], pair[1]].sort().join('-'));
  }));
  assert.strictEqual(used.size, map.edges.length);
});
test('中野区編のゲーム開始・目的地抽選・CPU経路', () => {
  const s = E.createGame({ mapKey: 'nakano', years: 1, players: [{ name: 'あなた', cpu: false }, { name: 'ミナト', cpu: true }] }, seeded(77));
  assert.ok(s.players.every(p => p.pos === 'nk_nakano' && p.cash === 1000));
  assert.strictEqual(Object.keys(s.owners).length, 23);
  assert.strictEqual(s.totalTurns, 12);
  const rng = seeded(78);
  for (let i = 0; i < 300; i++) {
    const id = E.pickDestination('nakano', 'nk_nakano', [], rng);
    assert.notStrictEqual(id, 'nk_nakano');
    assert.notStrictEqual(id, 'nk_shinnakano'); // マイナス駅は目的地にならない
    assert.ok(E.distance('nakano', 'nk_nakano', id) >= 4, id);
  }
  s.players[1].pos = 'nk_nakano';
  s.destination = { id: 'nk_shinnakano', base: 500, setTurn: 0 };
  assert.strictEqual(E.cpuChooseRoute(s, 1, 'nk_nakano', null), 'nk_shinnakano');
  s.destination = { id: 'nk_nogata', base: 500, setTurn: 0 };
  assert.strictEqual(E.cpuChooseRoute(s, 1, 'nk_nakano', null), 'nk_araisakuyamae');
  // 中野新橋へは 新中野経由と東中野経由が同じ3マス。どちらかを選べばよい
  s.destination = { id: 'nk_nakanoshinbashi', base: 500, setTurn: 0 };
  assert.ok(['nk_shinnakano', 'nk_higashinakano'].includes(E.cpuChooseRoute(s, 1, 'nk_nakano', null)));
});
test('中野区編でも物件の独占・決算ができる', () => {
  const s = fresh('nakano', 1, 2, 79);
  s.players[0].cash = 5000;
  s.players[0].pos = 'nk_nogata';
  assert.strictEqual(E.buyProperty(s, 0, 'nk_nogata', 0).completes, false);
  assert.strictEqual(E.buyProperty(s, 0, 'nk_nogata', 1).completes, false);
  assert.strictEqual(E.buyProperty(s, 0, 'nk_nogata', 2).completes, false);
  assert.strictEqual(E.buyProperty(s, 0, 'nk_nogata', 3).completes, true);
  assert.strictEqual(E.stationIncomeFor(s, 0, 'nk_nogata').amount, (40 + 34 + 30 + 28) * 2);
  const rows = E.settle(s);
  assert.ok(rows[0].income > 0);
});

console.log('\n' + (process.exitCode ? 'FAILED' : 'ALL TESTS PASSED') + ' (' + passed + ')');
