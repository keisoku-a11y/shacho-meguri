/* 社長めぐり ― ゲームデータ（駅・路線・カード・マップ）
   外部通信なし。画像・キャラクター・名称はすべて本作オリジナルです。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MeguriData = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const COLORS = [
    { name: '赤', main: '#e4513f', dark: '#b83729', soft: '#ffe4de', ink: '#ffffff' },
    { name: '青', main: '#2f7fdc', dark: '#1e5da8', soft: '#deedff', ink: '#ffffff' },
    { name: '緑', main: '#239b69', dark: '#15724b', soft: '#dcf6e9', ink: '#ffffff' },
    { name: '黄', main: '#e7a01d', dark: '#b47708', soft: '#fff0cf', ink: '#3a2a08' }
  ];

  const CPU_NAMES = ['あなた', 'ミナト', 'ハルト', 'ソラ'];

  // 物件定義ヘルパー
  const p = (name, price, income, icon) => ({ name, price, income, icon });
  const prop = (id, name, pref, region, lon, lat, icon, desc, props, extra) => Object.assign({
    id, name, pref, region, lon, lat, icon, desc, type: 'property', props
  }, extra || {});
  const plus = (id, name, pref, region, lon, lat, icon, desc, value, extra) => Object.assign({
    id, name, pref, region, lon, lat, icon, desc, type: 'plus', value
  }, extra || {});
  const minus = (id, name, pref, region, lon, lat, icon, desc, value, extra) => Object.assign({
    id, name, pref, region, lon, lat, icon, desc, type: 'minus', value
  }, extra || {});
  const card = (id, name, pref, region, lon, lat, icon, desc, extra) => Object.assign({
    id, name, pref, region, lon, lat, icon, desc, type: 'card'
  }, extra || {});

  // 中野区編（方眼マップ）用：緯度経度の代わりに盤面座標 mx/my を持たせる
  const gprop = (id, name, x, y, icon, desc, props) => prop(id, name, '東京都', 'nakano', 0, 0, icon, desc, props, { mx: x, my: y, ld: 'b' });
  const gplus = (id, name, x, y, icon, desc, value) => plus(id, name, '東京都', 'nakano', 0, 0, icon, desc, value, { mx: x, my: y, ld: 'b' });
  const gminus = (id, name, x, y, icon, desc, value) => minus(id, name, '東京都', 'nakano', 0, 0, icon, desc, value, { mx: x, my: y, ld: 'b' });
  const gcard = (id, name, x, y, icon, desc) => card(id, name, '東京都', 'nakano', 0, 0, icon, desc, { mx: x, my: y, ld: 'b' });

  const STATIONS = [
    // ───────── 北海道 ─────────
    prop('sapporo', '札幌', '北海道', 'hokkaido', 141.354, 43.062, '🍜', '時計台と味噌ラーメンの街', [
      p('札幌時計台ビル', 780, 72, '🕰️'), p('雪まつり会場', 560, 52, '⛄'), p('札幌ラーメン本舗', 420, 42, '🍜')
    ], { ld: 'r' }),
    prop('otaru', '小樽', '北海道', 'hokkaido', 140.994, 43.191, '🕯️', '運河とガラス工房の港町', [
      p('小樽運河クルーズ', 420, 42, '🚢'), p('北一ガラス工房', 360, 36, '🕯️'), p('小樽寿司横丁', 300, 30, '🍣')
    ], { ld: 'l' }),
    prop('hakodate', '函館', '北海道', 'hokkaido', 140.729, 41.769, '🦑', '夜景と朝市の港町', [
      p('函館山ロープウェイ', 620, 58, '🌃'), p('函館朝市海鮮市場', 480, 46, '🦑'), p('元町洋館カフェ', 360, 34, '☕')
    ], { ld: 'l' }),
    prop('asahikawa', '旭川', '北海道', 'hokkaido', 142.365, 43.771, '🐧', '動物園とラーメンの街', [
      p('旭山動物園', 650, 62, '🐧'), p('旭川ラーメン村', 380, 36, '🍜'), p('大雪山ロープウェイ', 450, 42, '🏔️')
    ], { ld: 't' }),
    plus('abashiri', '網走', '北海道', 'hokkaido', 144.273, 44.021, '🧊', '流氷とオホーツクの海', 180, { ld: 't' }),
    plus('obihiro', '帯広', '北海道', 'hokkaido', 143.197, 42.923, '🐴', 'ばんえい競馬と十勝平野', 170, { ld: 'bl' }),
    minus('kushiro', '釧路', '北海道', 'hokkaido', 144.382, 42.985, '🌫️', '霧と湿原の街', 180, { ld: 'br' }),
    card('furano', '富良野', '北海道', 'hokkaido', 142.383, 43.342, '🌸', 'ラベンダー畑と丘の風景', { ld: 'tl' }),

    // ───────── 東北 ─────────
    prop('aomori', '青森', '青森県', 'tohoku', 140.740, 40.820, '🎆', 'ねぶた祭とりんごの港', [
      p('ねぶたの家', 480, 46, '🎆'), p('青森りんご園', 360, 34, '🍎'), p('大間まぐろ市場', 620, 58, '🐟')
    ], { ld: 'r' }),
    prop('akita', '秋田', '秋田県', 'tohoku', 140.100, 39.720, '👹', 'なまはげと稲庭うどん', [
      p('なまはげ館', 420, 40, '👹'), p('稲庭うどん本舗', 350, 34, '🍜'), p('秋田の酒蔵', 450, 44, '🍶')
    ], { ld: 'l' }),
    plus('morioka', '盛岡', '岩手県', 'tohoku', 141.150, 39.700, '🍜', 'わんこそばの街', 170, { ld: 'r' }),
    minus('sakata', '酒田', '山形県', 'tohoku', 139.840, 38.910, '🌊', '日本海の荒波と港町', 180, { ld: 'l' }),
    prop('sendai', '仙台', '宮城県', 'tohoku', 140.870, 38.270, '🎋', '七夕祭りと杜の都', [
      p('仙台七夕まつり', 520, 50, '🎋'), p('牛たん炭焼き通り', 430, 42, '🥩'), p('伊達政宗騎馬像', 600, 56, '🐎')
    ], { ld: 'r' }),
    prop('yamagata', '山形', '山形県', 'tohoku', 140.330, 38.240, '🍒', 'さくらんぼと山寺', [
      p('さくらんぼ農園', 450, 44, '🍒'), p('米沢牛レストラン', 620, 58, '🥩'), p('山寺の階段', 330, 30, '⛰️')
    ], { ld: 'l' }),
    prop('fukushima', '福島', '福島県', 'tohoku', 140.470, 37.760, '🍑', '桃と会津の歴史', [
      p('福島の桃園', 380, 36, '🍑'), p('喜多方ラーメン蔵', 350, 34, '🍜'), p('会津漆器工房', 300, 28, '🪵')
    ], { ld: 'br' }),
    minus('koriyama', '郡山', '福島県', 'tohoku', 140.390, 37.400, '🌪️', '風の都', 160, { ld: 'r' }),
    plus('iwaki', 'いわき', '福島県', 'tohoku', 140.890, 37.050, '🌺', 'ハワイアンズと海', 190, { ld: 'r' }),

    // ───────── 関東 ─────────
    prop('tokyo', '東京', '東京都', 'kanto', 139.767, 35.681, '🗼', '日本の中心、夢と高層ビルの街', [
      p('東京タワー', 1100, 100, '🗼'), p('浅草寺', 720, 66, '🏮'), p('渋谷スクランブル', 920, 84, '🚦'),
      p('東京スカイツリー', 1050, 96, '🗼'), p('築地の海鮮市場', 780, 72, '🍣')
    ], { ld: 'tr' }),
    prop('yokohama', '横浜', '神奈川県', 'kanto', 139.638, 35.444, '⚓', '港と中華街の国際都市', [
      p('横浜中華街', 680, 64, '🥟'), p('みなとみらい', 820, 76, '🎡'), p('シウマイ工場', 420, 40, '🥟')
    ], { ld: 'bl' }),
    prop('chiba', '千葉', '千葉県', 'kanto', 140.113, 35.607, '🥜', '落花生と房総の海', [
      p('落花生畑', 300, 30, '🥜'), p('房総サーフポイント', 380, 36, '🏄'), p('醤油蔵見学', 340, 32, '🍶')
    ], { ld: 'r' }),
    card('narita', '成田', '千葉県', 'kanto', 140.316, 35.777, '✈️', '空の玄関口', { ld: 'tr' }),
    prop('utsunomiya', '宇都宮', '栃木県', 'kanto', 139.884, 36.559, '🥟', '餃子と大谷石の街', [
      p('宇都宮餃子会館', 380, 36, '🥟'), p('大谷石の蔵', 320, 30, '🪨'), p('餃子像広場', 260, 26, '🗿')
    ], { ld: 'l' }),
    minus('mito', '水戸', '茨城県', 'kanto', 140.472, 36.371, '🌧️', '梅雨と納豆の街', 150, { ld: 'r' }),
    prop('nikko', '日光', '栃木県', 'kanto', 139.600, 36.720, '⛩️', '世界遺産と温泉の聖地', [
      p('日光東照宮', 620, 56, '⛩️'), p('華厳の滝', 430, 40, '💦'), p('湯葉料理の宿', 380, 36, '🍲')
    ], { ld: 'tl' }),
    card('takasaki', '高崎', '群馬県', 'kanto', 139.000, 36.320, '🎎', 'だるまの街', { ld: 'tl' }),
    prop('karuizawa', '軽井沢', '長野県', 'kanto', 138.635, 36.343, '🍂', '高原リゾートと別荘地', [
      p('旧軽井沢銀座', 560, 52, '🛍️'), p('高原ゴルフ場', 720, 64, '⛳'), p('軽井沢の森カフェ', 420, 40, '☕')
    ], { ld: 'bl' }),

    // ───────── 中部 ─────────
    prop('niigata', '新潟', '新潟県', 'chubu', 139.036, 37.916, '🌾', 'コシヒカリと日本酒', [
      p('コシヒカリ農園', 560, 52, '🌾'), p('日本酒の蔵元', 480, 46, '🍶'), p('笹川流れクルーズ', 380, 36, '🚤')
    ], { ld: 't' }),
    prop('toyama', '富山', '富山県', 'chubu', 137.213, 36.696, '💊', '薬と白えびと黒部ダム', [
      p('富山の配置薬', 420, 40, '💊'), p('白えび市場', 360, 34, '🦐'), p('黒部ダム', 680, 62, '🏞️')
    ], { ld: 'tl' }),
    prop('kanazawa', '金沢', '石川県', 'chubu', 136.657, 36.561, '✨', '金箔と兼六園の加賀百万石', [
      p('兼六園', 620, 58, '🌳'), p('金箔工房', 480, 46, '✨'), p('近江町市場', 420, 40, '🦀')
    ], { ld: 'l' }),
    minus('fukui', '福井', '福井県', 'chubu', 136.222, 36.065, '🦕', '恐竜と雪国の城下町', 170, { ld: 'bl' }),
    prop('nagano', '長野', '長野県', 'chubu', 138.181, 36.648, '🍎', '善光寺と信州の自然', [
      p('善光寺', 480, 46, '🛕'), p('信州そば処', 350, 34, '🍜'), p('りんご園', 380, 36, '🍎')
    ], { ld: 't' }),
    plus('matsumoto', '松本', '長野県', 'chubu', 137.972, 36.238, '🏯', '国宝の松本城', 170, { ld: 'bl' }),
    prop('shizuoka', '静岡', '静岡県', 'chubu', 138.383, 34.975, '🍵', 'お茶と富士山の眺め', [
      p('牧之原の茶畑', 480, 46, '🍵'), p('富士山ビューホテル', 620, 58, '🗻'), p('由比の桜えび', 360, 34, '🦐')
    ], { ld: 'bl' }),
    prop('hamamatsu', '浜松', '静岡県', 'chubu', 137.726, 34.711, '🎹', 'うなぎと楽器のものづくり', [
      p('浜松うなぎ屋', 420, 40, '🍱'), p('ピアノ工場', 620, 58, '🎹'), p('遠州灘の漁港', 320, 30, '🎣')
    ], { ld: 'b' }),
    prop('nagoya', '名古屋', '愛知県', 'chubu', 136.906, 35.181, '🏯', 'ものづくりと名古屋めし', [
      p('名古屋城', 640, 60, '🏯'), p('味噌カツ食堂', 420, 40, '🍱'), p('自動車工場', 860, 78, '🚗'), p('手羽先横丁', 360, 34, '🍗')
    ], { ld: 'br' }),
    card('gifu', '岐阜', '岐阜県', 'chubu', 136.762, 35.423, '🐦', '鵜飼と清流の国', { ld: 'tl' }),
    prop('takayama', '高山', '岐阜県', 'chubu', 137.252, 36.146, '🐮', '飛騨牛と古い町並み', [
      p('飛騨牛ステーキ店', 560, 52, '🥩'), p('古い町並み保存地区', 440, 42, '🏘️'), p('高山の温泉旅館', 480, 46, '♨️')
    ], { ld: 'tl' }),
    plus('kofu', '甲府', '山梨県', 'chubu', 138.568, 35.664, '🍇', 'ぶどうとワインの盆地', 170, { ld: 'l' }),
    card('fujisan', '富士山', '静岡県', 'chubu', 138.727, 35.360, '🗻', '日本一の霊峰', { ld: 'bl' }),

    // ───────── 近畿 ─────────
    prop('kyoto', '京都', '京都府', 'kansai', 135.768, 35.012, '⛩️', '千年の都と寺社めぐり', [
      p('金閣寺', 860, 80, '🏯'), p('清水寺', 760, 70, '🛕'), p('祇園の街並み', 680, 62, '🏮'), p('錦市場', 520, 50, '🍢')
    ], { ld: 't' }),
    prop('osaka', '大阪', '大阪府', 'kansai', 135.502, 34.694, '🐙', '天下の台所と粉もん文化', [
      p('大阪城', 700, 64, '🏯'), p('たこ焼き屋', 380, 36, '🐙'), p('道頓堀', 620, 58, '🎡'), p('通天閣', 480, 46, '🗼')
    ], { ld: 'b' }),
    prop('kobe', '神戸', '兵庫県', 'kansai', 135.195, 34.690, '⚓', '港町と異人館、神戸牛', [
      p('北野異人館', 520, 50, '🏠'), p('神戸牛ステーキ', 860, 78, '🥩'), p('港の観覧車', 460, 44, '🎡')
    ], { ld: 'l' }),
    prop('nara', '奈良', '奈良県', 'kansai', 135.805, 34.685, '🦌', '大仏さまと鹿の古都', [
      p('奈良の大仏', 600, 56, '🛕'), p('奈良公園の鹿', 320, 30, '🦌'), p('柿の葉寿司本舗', 360, 34, '🍣')
    ], { ld: 'r' }),
    prop('himeji', '姫路', '兵庫県', 'kansai', 134.691, 34.815, '🏯', '白鷺城と播州の城下町', [
      p('姫路城', 680, 64, '🏯'), p('播州そうめん蔵', 340, 32, '🍜'), p('姫路おでん横丁', 300, 28, '🍢')
    ], { ld: 'l' }),
    prop('wakayama', '和歌山', '和歌山県', 'kansai', 135.172, 34.226, '🍊', '紀州の梅とみかん', [
      p('紀州梅干し工房', 380, 36, '🍙'), p('みかん農園', 320, 30, '🍊'), p('和歌山城', 430, 42, '🏯')
    ], { ld: 'bl' }),
    plus('shirahama', '白浜', '和歌山県', 'kansai', 135.348, 33.678, '🐼', '白い砂浜と温泉', 210, { ld: 'b' }),
    prop('ise', '伊勢', '三重県', 'kansai', 136.710, 34.490, '🦞', '伊勢神宮と海の幸', [
      p('伊勢神宮', 660, 60, '⛩️'), p('伊勢えび料理店', 480, 46, '🦞'), p('おかげ横丁', 380, 36, '🍡')
    ], { ld: 'r' }),
    card('kinosaki', '城崎', '兵庫県', 'kansai', 134.810, 35.620, '♨️', '柳並木と外湯めぐり', { ld: 'tl' }),

    // ───────── 中国 ─────────
    prop('tottori', '鳥取', '鳥取県', 'chugoku', 134.237, 35.504, '🐫', '砂丘と二十世紀梨', [
      p('鳥取砂丘', 480, 46, '🐫'), p('二十世紀梨園', 360, 34, '🍐'), p('らっきょう畑', 280, 28, '🧅')
    ], { ld: 't' }),
    prop('matsue', '松江', '島根県', 'chugoku', 133.050, 35.472, '🏯', '水の都と宍道湖', [
      p('松江城', 480, 46, '🏯'), p('宍道湖の夕日クルーズ', 380, 36, '🌅'), p('出雲そば処', 320, 30, '🍜')
    ], { ld: 't' }),
    card('izumo', '出雲', '島根県', 'chugoku', 132.755, 35.367, '💮', '縁結びの聖地', { ld: 'bl' }),
    prop('okayama', '岡山', '岡山県', 'chugoku', 133.918, 34.666, '🍑', '桃太郎と瀬戸内の太陽', [
      p('岡山城', 480, 46, '🏯'), p('桃太郎像', 300, 28, '🍑'), p('きびだんご本舗', 280, 26, '🍡'), p('倉敷デニム工房', 440, 42, '👖')
    ], { ld: 'tl' }),
    prop('hiroshima', '広島', '広島県', 'chugoku', 132.455, 34.397, '🍁', '牡蠣とお好み焼き、厳島神社', [
      p('厳島神社', 680, 64, '⛩️'), p('もみじ饅頭本舗', 320, 30, '🍁'), p('牡蠣養殖場', 520, 50, '🦪'), p('お好み焼き横丁', 380, 36, '🍳')
    ], { ld: 'bl' }),
    minus('yamaguchi', '山口', '山口県', 'chugoku', 131.474, 34.185, '🏞️', '静かな城下町と秋吉台', 170, { ld: 't' }),
    prop('shimonoseki', '下関', '山口県', 'chugoku', 130.950, 33.950, '🐡', 'ふぐと関門海峡の港町', [
      p('ふぐ料理店', 580, 54, '🐡'), p('唐戸市場', 380, 36, '🐟'), p('関門海峡クルーズ', 320, 30, '🚢')
    ], { mx: 388, my: 724, ld: 'l' }),

    // ───────── 四国 ─────────
    prop('takamatsu', '高松', '香川県', 'shikoku', 134.046, 34.340, '🍜', '讃岐うどんと瀬戸の島々', [
      p('讃岐うどん本舗', 320, 30, '🍜'), p('栗林公園', 420, 40, '🌲'), p('屋島の展望台', 350, 34, '⛰️')
    ], { ld: 'tl' }),
    card('tokushima', '徳島', '徳島県', 'shikoku', 134.560, 34.070, '💃', '阿波おどりと渦潮', { ld: 'br' }),
    prop('kochi', '高知', '高知県', 'shikoku', 133.530, 33.560, '🐟', 'カツオと龍馬のふるさと', [
      p('カツオのたたき店', 460, 44, '🐟'), p('坂本龍馬像', 350, 34, '🗿'), p('四万十川カヌー', 420, 40, '🛶')
    ], { ld: 'b' }),
    prop('matsuyama', '松山', '愛媛県', 'shikoku', 132.765, 33.840, '♨️', '道後温泉とみかん', [
      p('道後温泉本館', 560, 52, '♨️'), p('みかん畑', 300, 30, '🍊'), p('松山城', 420, 40, '🏯')
    ], { ld: 'bl' }),

    // ───────── 九州・沖縄 ─────────
    plus('kokura', '小倉', '福岡県', 'kyushu', 130.880, 33.886, '🚢', '門司港レトロと関門海峡', 180, { ld: 'br' }),
    prop('hakata', '博多', '福岡県', 'kyushu', 130.420, 33.590, '🍜', 'ラーメンと屋台の街', [
      p('博多ラーメン本舗', 380, 36, '🍜'), p('明太子工房', 420, 40, '🥚'), p('中洲の屋台街', 500, 48, '🏮'), p('太宰府天満宮', 620, 58, '⛩️')
    ], { ld: 'l' }),
    plus('saga', '佐賀', '佐賀県', 'kyushu', 130.300, 33.263, '🍶', '有田焼と嬉野茶', 160, { ld: 'bl' }),
    prop('nagasaki', '長崎', '長崎県', 'kyushu', 129.870, 32.750, '🍰', '異国文化香る坂の港町', [
      p('長崎カステラ本舗', 420, 40, '🍰'), p('ちゃんぽん名店', 360, 34, '🍜'), p('軍艦島クルーズ', 640, 60, '🚢'), p('稲佐山の夜景', 520, 50, '🌃')
    ], { ld: 'l' }),
    minus('aso', '阿蘇', '熊本県', 'kyushu', 131.090, 32.880, '🌋', '火山と草原の大地', 220, { ld: 'r' }),
    prop('kumamoto', '熊本', '熊本県', 'kyushu', 130.710, 32.800, '🏯', '熊本城と馬刺し', [
      p('熊本城', 620, 58, '🏯'), p('馬刺し専門店', 440, 42, '🥩'), p('阿蘇の赤牛牧場', 520, 50, '🐄')
    ], { ld: 'bl' }),
    prop('oita', '大分', '大分県', 'kyushu', 131.600, 33.240, '🐟', '関サバと由布院の湯', [
      p('関サバの店', 460, 44, '🐟'), p('由布院温泉の宿', 620, 58, '♨️'), p('高崎山のサル園', 320, 30, '🐒')
    ], { ld: 'r' }),
    prop('miyazaki', '宮崎', '宮崎県', 'kyushu', 131.420, 31.910, '🥭', '南国の太陽とマンゴー', [
      p('完熟マンゴー農園', 480, 46, '🥭'), p('宮崎地鶏炭火焼', 400, 38, '🍗'), p('高千穂峡ボート', 460, 44, '🛶')
    ], { ld: 'br' }),
    prop('kagoshima', '鹿児島', '鹿児島県', 'kyushu', 130.550, 31.600, '🌋', '桜島と黒豚の南国', [
      p('桜島フェリー', 320, 30, '🚢'), p('黒豚とんかつ店', 480, 46, '🐷'), p('屋久島の縄文杉', 680, 64, '🌲')
    ], { ld: 'l' }),
    prop('naha', '那覇', '沖縄県', 'okinawa', 127.680, 26.210, '🏝️', '沖縄そばと泡盛、青い海', [
      p('沖縄そば本舗', 350, 34, '🍜'), p('泡盛の蔵元', 420, 40, '🥃'), p('美ら海の青', 640, 62, '🐠'), p('国際通り', 440, 42, '🛍️')
    ], { ld: 'r' }),

    // ───────── 中野区（東京都・方眼マップ） ─────────
    // 中野区内の全11駅。座標は方眼（列 c1=70, c2=210, c3=350, c4=490 / 行 r1=80, r2=300, r3=520, r4=740）。
    gprop('nk_nakano', '中野', 350, 300, '🏙️', 'サブカルと商店街、再開発の街', [
      p('中野ブロードウェイ', 880, 80, '🛍️'), p('中野セントラルパーク', 720, 66, '🌳'), p('鍋横商店街', 520, 48, '🍢'),
      p('中野レンガ通り', 460, 42, '🧱'), p('中野四季の森公園', 600, 54, '🌲')
    ]),
    gprop('nk_nogata', '野方', 350, 80, '🍢', '下町の商店街とラーメンの街', [
      p('野方商店街', 420, 40, '🏮'), p('野方の焼き鳥横丁', 360, 34, '🍢'), p('野方ラーメン店', 320, 30, '🍜'), p('妙正寺川の桜並木', 300, 28, '🌸')
    ]),
    gprop('nk_araisakuyamae', '新井薬師前', 490, 300, '⛩️', 'お薬師さまと緑の公園', [
      p('新井薬師 梅照院', 480, 44, '⛩️'), p('薬師あいロード商店街', 360, 34, '🛍️'), p('平和の森公園', 420, 40, '🌳')
    ]),
    gprop('nk_nakanosakaue', '中野坂上', 210, 520, '🏢', 'オフィスと大学、新高層の街', [
      p('中野坂上サンブライト', 620, 56, '🏢'), p('東京工芸大学 中野キャンパス', 540, 50, '🎨'), p('中野坂上オフィス街', 460, 42, '🏬')
    ]),
    gprop('nk_higashinakano', '東中野', 350, 520, '🌉', '神田川と下町情緒の街', [
      p('東中野銀座通り', 360, 34, '🏮'), p('神田川沿いのカフェ', 320, 30, '☕')
    ]),
    gprop('nk_saginomiya', '鷺ノ宮', 70, 80, '☕', '住宅街にひろがる商店街', [
      p('鷺ノ宮駅前商店街', 340, 32, '🛍️'), p('鷺宮の喫茶店', 280, 26, '☕')
    ]),
    gprop('nk_numabukuro', '沼袋', 490, 80, '⛩️', '氷川神社と下町の商店街', [
      p('沼袋氷川神社', 380, 36, '⛩️'), p('沼袋商店街', 300, 28, '🏮')
    ]),
    gprop('nk_todai', '都立家政', 210, 80, '🍛', 'カレーと商店街の街', [
      p('都立家政商店街', 320, 30, '🏮'), p('家政のカレー店', 260, 26, '🍛')
    ]),
    gcard('nk_nakanoshinbashi', '中野新橋', 70, 520, '🌉', '神田川に架かる橋のたもと'),
    gplus('nk_nakanofujimicho', '中野富士見町', 70, 740, '🏘️', '住宅街のなかのプラス駅', 160),
    gminus('nk_shinnakano', '新中野', 210, 300, '🚉', 'オフィス街のマイナス駅', 150)
  ];

  // 路線（双方向）。第3要素が 'sea' のものは航路・海底トンネル（破線表示）。
  const EDGES = [
    // 北海道
    ['hakodate', 'sapporo'], ['sapporo', 'otaru'], ['sapporo', 'asahikawa'],
    ['asahikawa', 'abashiri'], ['asahikawa', 'furano'], ['furano', 'obihiro'],
    ['obihiro', 'kushiro'], ['kushiro', 'abashiri'], ['hakodate', 'aomori', 'sea'],
    // 東北
    ['aomori', 'morioka'], ['aomori', 'akita'], ['akita', 'morioka'], ['akita', 'sakata'],
    ['sakata', 'niigata'], ['morioka', 'sendai'], ['sendai', 'yamagata'],
    ['yamagata', 'fukushima'], ['sendai', 'fukushima'], ['fukushima', 'koriyama'],
    ['koriyama', 'iwaki'], ['iwaki', 'mito'], ['koriyama', 'utsunomiya'],
    // 関東
    ['utsunomiya', 'nikko'], ['utsunomiya', 'tokyo'], ['utsunomiya', 'mito'],
    ['tokyo', 'chiba'], ['chiba', 'narita'], ['narita', 'mito'],
    ['tokyo', 'yokohama'], ['yokohama', 'shizuoka'], ['tokyo', 'takasaki'],
    ['takasaki', 'karuizawa'], ['karuizawa', 'nagano'], ['takasaki', 'niigata'],
    ['tokyo', 'kofu'],
    // 中部
    ['niigata', 'nagano'], ['niigata', 'toyama'], ['toyama', 'kanazawa'],
    ['kanazawa', 'fukui'], ['fukui', 'gifu'], ['toyama', 'takayama'],
    ['takayama', 'matsumoto'], ['takayama', 'nagoya'], ['matsumoto', 'nagano'],
    ['matsumoto', 'kofu'], ['kofu', 'fujisan'], ['fujisan', 'shizuoka'],
    ['shizuoka', 'hamamatsu'], ['hamamatsu', 'nagoya'], ['nagoya', 'gifu'],
    // 全国接続（東日本編・西日本編では使われない）
    ['fukui', 'kyoto'], ['nagoya', 'ise'],
    // 近畿
    ['kyoto', 'osaka'], ['kyoto', 'nara'], ['kyoto', 'kinosaki'],
    ['osaka', 'kobe'], ['osaka', 'nara'], ['osaka', 'wakayama'],
    ['kobe', 'himeji'], ['wakayama', 'shirahama'], ['shirahama', 'ise'],
    ['ise', 'nara'],
    // 中国
    ['himeji', 'tottori'], ['kinosaki', 'tottori'], ['tottori', 'matsue'],
    ['matsue', 'izumo'], ['matsue', 'okayama'], ['izumo', 'hiroshima'],
    ['okayama', 'hiroshima'], ['hiroshima', 'yamaguchi'], ['yamaguchi', 'shimonoseki'],
    ['shimonoseki', 'kokura'],
    // 四国
    ['okayama', 'takamatsu'], ['takamatsu', 'tokushima'], ['tokushima', 'kochi'],
    ['kochi', 'matsuyama'], ['matsuyama', 'takamatsu'], ['matsuyama', 'hiroshima', 'sea'],
    ['tokushima', 'wakayama', 'sea'],
    // 九州・沖縄
    ['kokura', 'hakata'], ['hakata', 'saga'], ['saga', 'nagasaki'],
    ['hakata', 'kumamoto'], ['kokura', 'oita'], ['oita', 'aso'], ['aso', 'kumamoto'],
    ['oita', 'miyazaki'], ['kumamoto', 'kagoshima'], ['miyazaki', 'kagoshima'],
    ['kagoshima', 'naha', 'sea'],
    // 中野区編（すべて縦横どちらかの直線。'bus' は破線のバス路線）
    ['nk_saginomiya', 'nk_todai'], ['nk_todai', 'nk_nogata'], ['nk_nogata', 'nk_numabukuro'],
    ['nk_numabukuro', 'nk_araisakuyamae'],
    ['nk_araisakuyamae', 'nk_nakano', 'bus'],
    ['nk_nakano', 'nk_shinnakano'], ['nk_shinnakano', 'nk_nakanosakaue'],
    ['nk_nakano', 'nk_higashinakano'], ['nk_higashinakano', 'nk_nakanosakaue'],
    ['nk_nakanosakaue', 'nk_nakanoshinbashi'], ['nk_nakanoshinbashi', 'nk_nakanofujimicho']
  ];

  const REGIONS = {
    hokkaido: { name: '北海道', color: '#3f8fd8' },
    tohoku: { name: '東北', color: '#3a9a78' },
    kanto: { name: '関東', color: '#e8804f' },
    chubu: { name: '中部', color: '#c9961e' },
    kansai: { name: '近畿', color: '#8b66c9' },
    chugoku: { name: '中国', color: '#d95c78' },
    shikoku: { name: '四国', color: '#2a9a9a' },
    kyushu: { name: '九州', color: '#d9822b' },
    okinawa: { name: '沖縄', color: '#db5d8a' },
    nakano: { name: '中野区', color: '#2f7f8a' }
  };

  const MAPS = {
    all: {
      key: 'all', name: '日本全国', badge: '全国', icon: '🗾',
      tagline: '東日本＋西日本を一周', desc: '全国69駅をめぐる大紀行。定番のフルマップ。',
      regions: ['hokkaido', 'tohoku', 'kanto', 'chubu', 'kansai', 'chugoku', 'shikoku', 'kyushu', 'okinawa'],
      start: 'tokyo'
    },
    east: {
      key: 'east', name: '東日本編', badge: '東日本', icon: '🌅',
      tagline: '北海道・東北・関東・中部', desc: '北の大地から富士山まで。39駅の東日本マップ。',
      regions: ['hokkaido', 'tohoku', 'kanto', 'chubu'],
      start: 'tokyo'
    },
    west: {
      key: 'west', name: '西日本編', badge: '西日本', icon: '🌇',
      tagline: '近畿・中国・四国・九州・沖縄', desc: '古都から南の島へ。30駅の西日本マップ。',
      regions: ['kansai', 'chugoku', 'shikoku', 'kyushu', 'okinawa'],
      start: 'osaka'
    },
    nakano: {
      key: 'nakano', name: '中野区編', badge: '中野', icon: '🏙️', style: 'grid', isNew: true,
      tagline: '中野区内11駅・方眼マップ', desc: '中野区だけのコンパクトな街めぐり。縦横ラインのシンプル盤面。1年がおすすめ。',
      regions: ['nakano'],
      start: 'nk_nakano',
      // 方眼マップの路線表示（色・破線・線のまとまり）。駅の並びは STATIONS / EDGES 側で定義。
      // 見た目は紺のラインに統一（バス路線だけ破線）。色は持たせずシンプルに。
      routeLines: [
        { name: '西武新宿線', edges: [['nk_saginomiya', 'nk_todai'], ['nk_todai', 'nk_nogata'], ['nk_nogata', 'nk_numabukuro'], ['nk_numabukuro', 'nk_araisakuyamae']] },
        { name: '中野通りバス', dash: '1 7', edges: [['nk_araisakuyamae', 'nk_nakano']] },
        { name: '丸ノ内線', edges: [['nk_nakano', 'nk_shinnakano'], ['nk_shinnakano', 'nk_nakanosakaue'], ['nk_nakanosakaue', 'nk_nakanoshinbashi'], ['nk_nakanoshinbashi', 'nk_nakanofujimicho']] },
        { name: 'JR中央線', edges: [['nk_nakano', 'nk_higashinakano']] },
        { name: '都営大江戸線', edges: [['nk_nakanosakaue', 'nk_higashinakano']] }
      ]
    }
  };

  const CARD_TONES = {
    move: { label: '進行', color: '#2f7fdc' },
    luck: { label: '便利', color: '#239b69' },
    devil: { label: '妨害', color: '#d9483b' }
  };

  // kind: move = サイコロに加算 / special = その場で発動
  const CARDS = {
    kyuko: { id: 'kyuko', name: '急行カード', icon: '🚃', kind: 'move', tone: 'move', value: 3, weight: 18, desc: 'サイコロに +3 マス。' },
    tokkyu: { id: 'tokkyu', name: '特急カード', icon: '🚆', kind: 'move', tone: 'move', value: 5, weight: 16, desc: 'サイコロに +5 マス。' },
    shinkansen: { id: 'shinkansen', name: '新幹線カード', icon: '🚄', kind: 'move', tone: 'move', value: 8, weight: 14, desc: 'サイコロに +8 マス。' },
    nozomi: { id: 'nozomi', name: 'のぞみカード', icon: '🚅', kind: 'move', tone: 'move', value: 12, weight: 10, desc: 'サイコロに +12 マス。' },
    hayabusa: { id: 'hayabusa', name: 'はやぶさカード', icon: '🚄', kind: 'move', tone: 'move', value: 18, weight: 7, desc: 'サイコロに +18 マス。' },
    linear: { id: 'linear', name: 'リニアカード', icon: '🚝', kind: 'move', tone: 'move', value: 25, weight: 4, desc: 'サイコロに +25 マス。' },
    oharai: { id: 'oharai', name: 'お祓いカード', icon: '🧹', kind: 'special', tone: 'luck', weight: 7, desc: '自分についている貧乏神を追い払う。' },
    nasuri: { id: 'nasuri', name: 'なすりつけカード', icon: '👹', kind: 'special', tone: 'devil', weight: 5, desc: '貧乏神を、えらんだ相手に押しつける。' },
    destchange: { id: 'destchange', name: '目的地変更カード', icon: '🧭', kind: 'special', tone: 'luck', weight: 6, desc: '目的地を新しく抽選しなおす。' },
    fukubukuro: { id: 'fukubukuro', name: '福袋カード', icon: '🎁', kind: 'special', tone: 'luck', weight: 5, desc: 'カードを2枚引く。' },
    stop: { id: 'stop', name: 'ストップカード', icon: '✋', kind: 'special', tone: 'devil', weight: 6, desc: '相手を1人えらび、次の1回を休みにする。' },
    takarakuji: { id: 'takarakuji', name: '宝くじカード', icon: '🎫', kind: 'special', tone: 'luck', weight: 7, desc: '300万〜1,500万円が当たる！' }
  };

  const CARD_LIST = Object.keys(CARDS).map(k => CARDS[k]);
  const TOTAL_CARD_WEIGHT = CARD_LIST.reduce((s, c) => s + c.weight, 0);

  return { COLORS, CPU_NAMES, STATIONS, EDGES, REGIONS, MAPS, CARDS, CARD_LIST, CARD_TONES, TOTAL_CARD_WEIGHT };
});
