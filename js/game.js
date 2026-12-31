/* 社長めぐり ― 画面制御・演出・CPU進行 */
(function () {
  'use strict';

  const D = window.MeguriData;
  const E = window.MeguriEngine;
  const MAP = window.JAPAN_MAP;
  if (!D || !E || !MAP) {
    document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">ゲームデータの読み込みに失敗しました。再読み込みしてください。</p>';
    return;
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const pad = (v) => String(v).padStart(2, '0');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const initialOf = (name) => { const a = Array.from(String(name || '?')); return a[0] || '?'; };
  const station = (id) => E.getStation(id);
  const fmtYen = E.formatYen;
  const fmtShort = E.formatShortYen;
  const fmtShortYen = (v) => E.formatShortYen(v) + '円';

  const SAVE_KEY = 'shacho-meguri-save-v1';
  const SETTINGS_KEY = 'shacho-meguri-settings-v1';
  const MAX_HAND = E.MAX_HAND;
  const MAX_ZOOM = 6.2;
  const TOKEN_OFFSETS = {
    1: [[0, 0]],
    2: [[-11, -9], [11, 9]],
    3: [[-12, -9], [12, -9], [0, 11]],
    4: [[-11, -10], [11, -10], [-11, 11], [11, 11]]
  };
  const DIR_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const COLOR_MEDALS = ['🥇', '🥈', '🥉', '4'];

  const DEFAULT_SETUP = {
    mapKey: 'all', years: 3,
    players: [{ name: 'あなた', cpu: false }, { name: 'ミナト', cpu: true }, { name: 'ハルト', cpu: true }]
  };

  // ───────────────────────── グローバル状態 ─────────────────────────
  let S = null;                 // 現在のゲーム状態
  let runToken = 0;             // 非同期処理の世代管理
  let settings = { sound: true, speed: 'normal', seenIntro: false, lastSetup: null };
  let setupState = null;
  let selectedCards = [];       // サイコロに使う進行カードの uid
  let turnStartSnapshot = null; // 現在の番のはじめの状態（途中でタイトルへ戻る用）
  let activeModal = null;
  let mapKey = null, mapInfo = null, baseView = null, labelMin = {};
  let cam = { cx: 0, cy: 0, rel: 1 };
  let cameraAnim = null, hopAnim = null, diceTimeout = null;
  let screenPos = {};
  const overlay = { stations: {}, tokens: {}, floatLayer: null, dest: null };
  const pointers = new Map();
  let gesture = null;
  let resizeRaf = 0;

  // ───────────────────────── サウンド（WebAudioで軽量合成） ─────────────────────────
  const Sound = {
    ctx: null,
    init() {
      if (!settings.sound) return;
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) this.ctx = new AC();
        }
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) { /* 音が出せない環境では無視 */ }
    },
    tone(freq, dur, type, gain, delay) {
      if (!settings.sound || !this.ctx) return;
      try {
        const t0 = this.ctx.currentTime + (delay || 0);
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain || 0.04, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g); g.connect(this.ctx.destination);
        osc.start(t0); osc.stop(t0 + dur + 0.03);
      } catch (e) { /* 無視 */ }
    },
    click() { this.tone(620, 0.055, 'triangle', 0.035); },
    hop() { this.tone(430 + Math.random() * 80, 0.045, 'triangle', 0.024); },
    dice() { for (let i = 0; i < 5; i++) this.tone(190 + i * 32, 0.03, 'square', 0.016, i * 0.06); },
    pip() { this.tone(840, 0.06, 'square', 0.03); },
    card() { this.tone(680, 0.08, 'triangle', 0.045); this.tone(1020, 0.12, 'triangle', 0.04, 0.07); },
    coin() { this.tone(1040, 0.07, 'square', 0.028); this.tone(1380, 0.13, 'square', 0.028, 0.07); },
    plus() { this.coin(); },
    minus() { this.tone(330, 0.14, 'sawtooth', 0.026); this.tone(220, 0.2, 'sawtooth', 0.026, 0.1); },
    bonbi() { this.tone(170, 0.22, 'sawtooth', 0.032); this.tone(120, 0.28, 'sawtooth', 0.03, 0.16); },
    arrive() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.042, i * 0.085)); },
    win() { [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.045, i * 0.11)); }
  };

  // ───────────────────────── 設定・保存 ─────────────────────────
  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      if (typeof raw.sound === 'boolean') settings.sound = raw.sound;
      if (raw.speed === 'fast' || raw.speed === 'normal') settings.speed = raw.speed;
      if (raw.seenIntro === true) settings.seenIntro = true;
      if (raw.lastSetup) settings.lastSetup = raw.lastSetup;
    } catch (e) { /* 読み込み失敗時は初期値 */ }
  }
  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({
        sound: settings.sound, speed: settings.speed, seenIntro: settings.seenIntro,
        lastSetup: settings.lastSetup || setupFromState(S)
      }));
    } catch (e) { /* 保存できない環境では無視 */ }
  }
  function pnum(ms) { return Math.max(1, Math.round(ms * (settings.speed === 'fast' ? 0.55 : 1))); }
  function wait(ms) { return sleep(pnum(ms)); }
  function colorOf(p) { return D.COLORS[p.colorIndex % D.COLORS.length] || D.COLORS[0]; }
  function cur() { return S ? S.players[S.current] : null; }
  function log(text, tone) { if (S) E.addLog(S, text, tone || 'info'); }
  function setupFromState(state) {
    if (!state) return null;
    return { mapKey: state.mapKey, years: state.years, players: state.players.map(p => ({ name: p.name, cpu: !!p.cpu })) };
  }
  function saveGame() {
    if (!S || S.over) return;
    try {
      const snap = E.snapshot(S);
      snap.phase = 'ready';
      localStorage.setItem(SAVE_KEY, JSON.stringify(snap));
    } catch (e) { /* 容量不足などは無視 */ }
  }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 無視 */ } }

  function toggleSound() {
    settings.sound = !settings.sound;
    if (settings.sound) { Sound.init(); Sound.click(); }
    saveSettings();
    updateSoundButtons();
  }
  function updateSoundButtons() {
    const b1 = $('#btnSound'), b2 = $('#btnSoundTitle');
    if (b1) b1.textContent = settings.sound ? '🔊' : '🔇';
    if (b2) b2.textContent = settings.sound ? '🔊 サウンド ON' : '🔇 サウンド OFF';
  }

  // ───────────────────────── 画面切替・トースト ─────────────────────────
  const SCREEN_IDS = ['screen-title', 'screen-setup', 'screen-game', 'screen-result'];
  function activateScreen(id) {
    SCREEN_IDS.forEach(sid => {
      const el = document.getElementById(sid);
      if (el) el.classList.toggle('is-active', sid === id);
    });
  }
  function showGlobalToast(text, dur) {
    const el = $('#globalToast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-show');
    clearTimeout(showGlobalToast._t);
    showGlobalToast._t = setTimeout(() => el.classList.remove('is-show'), dur || 2200);
  }
  function showToast(text, tone, opts) {
    opts = opts || {};
    const layer = $('#toastLayer');
    if (!layer) return;
    while (layer.children.length >= 3) layer.removeChild(layer.firstElementChild);
    const el = document.createElement('div');
    el.className = 'toast toast-' + (tone || 'info');
    let html = '';
    if (opts.playerId !== undefined && S && S.players[opts.playerId]) {
      html += `<span class="toast-dot" style="background:${colorOf(S.players[opts.playerId]).main}"></span>`;
    }
    html += `<span class="toast-text">${text}</span>`;
    el.innerHTML = html;
    layer.appendChild(el);
    const life = Math.max(700, Math.round((opts.dur || 2000) * pnum(1)));
    setTimeout(() => {
      el.classList.add('is-out');
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, life);
  }

  // ───────────────────────── モーダル基盤 ─────────────────────────
  function baseModal(inner, className, opts) {
    opts = opts || {};
    const root = $('#modalRoot');
    root.innerHTML = `<div class="modal-backdrop ${opts.sheet ? 'is-sheet' : ''}"><div class="modal ${className || ''}" role="dialog" aria-modal="true">${inner}</div></div>`;
    root.classList.add('is-open');
    const backdrop = root.firstElementChild;
    const card = backdrop.querySelector('.modal');
    return { root, backdrop, card };
  }
  function closeModalDom() {
    const root = $('#modalRoot');
    if (!root) return;
    root.classList.remove('is-open');
    root.innerHTML = '';
    activeModal = null;
  }
  function openDialog(opts) {
    return new Promise(resolve => {
      const buttons = opts.buttons || [];
      const btnsHtml = buttons.map((b, i) => {
        const cls = ['btn', b.className || '', b.primary ? 'btn-primary' : (b.kind === 'ghost' ? 'btn-ghost' : 'btn-paper')].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-bi="${i}" ${b.disabled ? 'disabled' : ''}>${b.label}</button>`;
      }).join('');
      const kicker = `${opts.icon ? `<span>${opts.icon}</span>` : ''}${opts.kicker || ''}`;
      const xBtn = opts.closeX ? '<button type="button" class="modal-x" data-modal-x aria-label="とじる">✕</button>' : '';
      const html = `${xBtn}<div class="modal-head ${opts.closeX ? '' : 'no-x'}"><div class="kicker">${kicker}</div><h2>${opts.title || ''}</h2>${opts.subtitle ? `<p class="sub">${opts.subtitle}</p>` : ''}</div>${opts.bodyHtml !== undefined ? `<div class="modal-body">${opts.bodyHtml}</div>` : ''}<div class="modal-foot">${btnsHtml}</div>`;
      const m = baseModal(html, opts.className || '', { sheet: false });
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        closeModalDom();
        resolve(value);
      };
      const dismissible = opts.dismissible !== false;
      if (dismissible) {
        m.backdrop.addEventListener('click', e => { if (e.target === m.backdrop) finish(null); });
      }
      const x = m.card.querySelector('[data-modal-x]');
      if (x) x.addEventListener('click', () => finish(null));
      m.card.querySelectorAll('[data-bi]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          Sound.click();
          finish(buttons[Number(btn.dataset.bi)].value);
        });
      });
      activeModal = { kind: 'dialog', dismissible, dismiss: () => finish(null), el: m.card };
    });
  }
  function openCustomModal(inner, className, opts) {
    opts = opts || {};
    const m = baseModal(inner, className, { sheet: !!opts.sheet });
    let closed = false;
    const close = (result) => {
      if (closed) return false;
      closed = true;
      closeModalDom();
      if (opts.onClose) opts.onClose(result);
      return true;
    };
    const dismissible = opts.dismissible !== false;
    if (dismissible) {
      m.backdrop.addEventListener('click', e => { if (e.target === m.backdrop) close(null); });
    }
    activeModal = { kind: 'custom', dismissible, dismiss: () => close(null), el: m.card, close };
    m.card.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => close(null)));
    return m;
  }
  function handleError(err) {
    console.error(err);
    try { hideDice(); } catch (e) { /* 無視 */ }
    showGlobalToast('処理中にエラーが発生しました。タイトルへもどって再開してください。', 3800);
  }

  // ───────────────────────── タイトル ─────────────────────────
  function refreshTitle() {
    let valid = null;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const obj = JSON.parse(raw);
        if (E.isValidSave(obj)) valid = obj; else clearSave();
      }
    } catch (e) { valid = null; clearSave(); }
    const btn = $('#btnContinue'), info = $('#continueInfo');
    if (valid) {
      const cal = E.getCalendar(valid.turnIndex);
      btn.hidden = false;
      info.textContent = `${D.MAPS[valid.mapKey].badge}・${cal.label}・${valid.players.length}人`;
    } else {
      btn.hidden = true;
      info.textContent = '';
    }
    updateSoundButtons();
  }

  // ───────────────────────── ゲーム設定画面 ─────────────────────────
  function normalizeSetup(raw) {
    const src = raw && typeof raw === 'object' ? raw : DEFAULT_SETUP;
    let mapKey = D.MAPS[src.mapKey] ? src.mapKey : 'all';
    let years = [1, 3, 5].includes(Number(src.years)) ? Number(src.years) : 3;
    let players = [];
    if (Array.isArray(src.players) && src.players.length >= 2) {
      players = src.players.slice(0, 4).map((p, i) => ({
        name: (p && p.name ? String(p.name).trim().slice(0, 6) : '') || D.CPU_NAMES[i] || ('社長' + (i + 1)),
        cpu: !!(p && p.cpu)
      }));
    }
    while (players.length < 2) {
      const i = players.length;
      players.push({ name: i === 0 ? 'あなた' : (D.CPU_NAMES[i] || ('社長' + (i + 1))), cpu: i !== 0 });
    }
    if (!players.some(p => !p.cpu)) players[0].cpu = false;
    return { mapKey, years, players };
  }
  function openSetup(prefill) {
    setupState = normalizeSetup(prefill || settings.lastSetup || DEFAULT_SETUP);
    activateScreen('screen-setup');
    renderSetup();
    $('#setupBody').scrollTop = 0;
  }
  function setupCounts() {
    const humans = setupState.players.filter(p => !p.cpu).length;
    return { humans, cpus: setupState.players.length - humans };
  }
  const YEAR_OPTIONS = [
    { years: 1, label: '1年', sub: 'サクッと', hint: '1年（12か月）でサクッと決着。まずはお試しに。' },
    { years: 3, label: '3年', sub: '定番', hint: '3年（36か月）の定番勝負。物件を育てて大逆転を狙おう。' },
    { years: 5, label: '5年', sub: 'たっぷり', hint: '5年（60か月）の長期戦。独占物件をいくつ集められるか。' }
  ];
  function renderSetup() {
    // マップ
    $('#mapChoices').innerHTML = ['all', 'east', 'west'].map(key => {
      const meta = D.MAPS[key];
      const count = E.getMap(key).stationList.length;
      const sel = setupState.mapKey === key;
      return `<button type="button" class="map-choice ${sel ? 'is-selected' : ''}" data-map="${key}" aria-pressed="${sel}">
        <span class="mc-icon">${meta.icon}</span>
        <span class="mc-text"><span class="mc-name">${meta.name}<span class="mc-stations">${count}駅</span></span><span class="mc-desc">${meta.tagline} ／ ${meta.desc}</span></span>
        <span class="mc-check" aria-hidden="true"></span>
      </button>`;
    }).join('');

    // 年数
    $('#yearChoices').innerHTML = YEAR_OPTIONS.map(o => {
      const sel = setupState.years === o.years;
      return `<button type="button" class="seg-btn ${sel ? 'is-selected' : ''}" data-years="${o.years}" aria-pressed="${sel}"><strong>${o.label}</strong><span>${o.sub}</span></button>`;
    }).join('');
    const yo = YEAR_OPTIONS.find(o => o.years === setupState.years) || YEAR_OPTIONS[1];
    $('#yearHint').textContent = yo.hint;

    // 人数
    $('#playerCountChoices').innerHTML = [2, 3, 4].map(n => {
      const sel = setupState.players.length === n;
      const sub = n === 2 ? 'ふたり対決' : n === 3 ? '定番3人' : 'にぎやか';
      return `<button type="button" class="seg-btn ${sel ? 'is-selected' : ''}" data-count="${n}" aria-pressed="${sel}"><strong>${n}人</strong><span>${sub}</span></button>`;
    }).join('');

    // 社長一覧
    $('#playerRows').innerHTML = setupState.players.map((p, i) => {
      const c = D.COLORS[i];
      return `<div class="prow" style="--pc:${c.main};--pci:${c.ink};--pcd:${c.dark};--pcs:${c.soft}">
        <span class="prow-avatar">${esc(initialOf(p.name))}</span>
        <input type="text" value="${esc(p.name)}" data-pi="${i}" maxlength="6" placeholder="${esc(D.CPU_NAMES[i] || '社長')}" autocomplete="off" spellcheck="false" aria-label="${i + 1}人目の社長の名前">
        <span class="prow-toggle" role="group" aria-label="操作">
          <button type="button" class="ptype-btn ${!p.cpu ? 'is-on' : ''}" data-pi="${i}" data-type="human">にんげん</button>
          <button type="button" class="ptype-btn ${p.cpu ? 'is-on' : ''}" data-pi="${i}" data-type="cpu">CPU</button>
        </span>
      </div>`;
    }).join('');

    // まとめ
    const meta = D.MAPS[setupState.mapKey];
    const count = E.getMap(setupState.mapKey).stationList.length;
    const co = setupCounts();
    $('#setupSummary').innerHTML = `🚄 ${meta.name}（${count}駅）・${setupState.years}年・${setupState.players.length}人（にんげん${co.humans}／CPU${co.cpus}）`;
  }
  function bindSetupEvents() {
    $('#mapChoices').addEventListener('click', e => {
      const btn = e.target.closest('[data-map]');
      if (!btn) return;
      setupState.mapKey = btn.dataset.map;
      Sound.click(); renderSetup();
    });
    $('#yearChoices').addEventListener('click', e => {
      const btn = e.target.closest('[data-years]');
      if (!btn) return;
      setupState.years = Number(btn.dataset.years);
      Sound.click(); renderSetup();
    });
    $('#playerCountChoices').addEventListener('click', e => {
      const btn = e.target.closest('[data-count]');
      if (!btn) return;
      const n = Number(btn.dataset.count);
      while (setupState.players.length < n) {
        const i = setupState.players.length;
        setupState.players.push({ name: D.CPU_NAMES[i] || ('社長' + (i + 1)), cpu: true });
      }
      if (setupState.players.length > n) setupState.players = setupState.players.slice(0, n);
      if (!setupState.players.some(p => !p.cpu)) setupState.players[0].cpu = false;
      Sound.click(); renderSetup();
    });
    $('#playerRows').addEventListener('input', e => {
      const input = e.target.closest('input[data-pi]');
      if (!input) return;
      const i = Number(input.dataset.pi);
      if (!setupState.players[i]) return;
      setupState.players[i].name = input.value;
      const av = input.closest('.prow').querySelector('.prow-avatar');
      if (av) av.textContent = initialOf(input.value || setupState.players[i].name || '?');
    });
    $('#playerRows').addEventListener('change', e => {
      const input = e.target.closest('input[data-pi]');
      if (!input) return;
      const i = Number(input.dataset.pi);
      if (!setupState.players[i]) return;
      let name = input.value.trim().slice(0, 6);
      if (!name) name = D.CPU_NAMES[i] || ('社長' + (i + 1));
      setupState.players[i].name = name;
      input.value = name;
      const av = input.closest('.prow').querySelector('.prow-avatar');
      if (av) av.textContent = initialOf(name);
    });
    $('#playerRows').addEventListener('click', e => {
      const btn = e.target.closest('.ptype-btn');
      if (!btn) return;
      const i = Number(btn.dataset.pi);
      const wantCpu = btn.dataset.type === 'cpu';
      if (!setupState.players[i]) return;
      if (!wantCpu && setupState.players[i].cpu) {
        // にんげんに戻すだけ
      }
      if (wantCpu && !setupState.players[i].cpu) {
        const othersHuman = setupState.players.some((p, idx) => idx !== i && !p.cpu);
        if (!othersHuman) { showGlobalToast('ひとりは「にんげん」の社長が必要です'); return; }
      }
      setupState.players[i].cpu = wantCpu;
      // 名前が空ならデフォルトを入れる
      if (!String(setupState.players[i].name || '').trim()) setupState.players[i].name = D.CPU_NAMES[i] || ('社長' + (i + 1));
      Sound.click(); renderSetup();
    });
    $('#setupBack').addEventListener('click', () => { Sound.click(); refreshTitle(); activateScreen('screen-title'); $('#screen-title').scrollTop = 0; });
    $('#btnStart').addEventListener('click', () => {
      // 入力途中の名前も確定させる
      $$('#playerRows input[data-pi]').forEach(input => {
        const i = Number(input.dataset.pi);
        if (!setupState.players[i]) return;
        let name = input.value.trim().slice(0, 6);
        if (!name) name = D.CPU_NAMES[i] || ('社長' + (i + 1));
        setupState.players[i].name = name;
      });
      const config = {
        mapKey: setupState.mapKey, years: setupState.years,
        players: setupState.players.map(p => ({ name: p.name, cpu: !!p.cpu }))
      };
      settings.lastSetup = config;
      saveSettings();
      Sound.init(); Sound.arrive();
      startNewGame(config).catch(handleError);
    });
  }

  // ───────────────────────── 地図カメラ・描画 ─────────────────────────
  function computeBaseView() {
    const vp = $('#mapViewport');
    const rect = vp.getBoundingClientRect();
    if (!mapInfo || rect.width < 5 || rect.height < 5) return false;
    const b = mapInfo.bounds;
    const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
    // 目的地バー（上）と地図コントロール（右）に重ならない安全領域へ全景を収める
    const safe = { left: 6, top: 76, right: 52, bottom: 6 };
    const sw = Math.max(60, rect.width - safe.left - safe.right);
    const sh = Math.max(60, rect.height - safe.top - safe.bottom);
    const ar = rect.width / rect.height;
    let w = bw * rect.width / sw, h = bh * rect.height / sh;
    if (w / h < ar) w = h * ar; else h = w / ar;
    const safeCx = safe.left + sw / 2, safeCy = safe.top + sh / 2;
    baseView = {
      x: (b.minX + b.maxX) / 2 - safeCx * w / rect.width,
      y: (b.minY + b.maxY) / 2 - safeCy * h / rect.height,
      w, h
    };
    updateLabelThresholds();
    return true;
  }
  // 駅ごとに「ラベルを出してよい拡大率」を決める。周囲に駅が密な駅ほど、より拡大するまで名前を出さない。
  function updateLabelThresholds() {
    const vp = $('#mapViewport');
    const rect = vp.getBoundingClientRect();
    labelMin = {};
    if (!baseView || !mapInfo || rect.width < 5) return;
    const px1 = rect.width / baseView.w;
    mapInfo.stationList.forEach(s => {
      labelMin[s.id] = clamp(26 / (Math.max(1, mapInfo.nearest[s.id] || 30) * px1), 1.3, 4.8);
    });
  }
  function clampTarget(t) {
    const rel = clamp(t.rel || 1, 1, MAX_ZOOM);
    const w = baseView.w / rel, h = baseView.h / rel;
    const cx = baseView.w <= w ? baseView.x + baseView.w / 2 : clamp(t.cx, baseView.x + w / 2, baseView.x + baseView.w - w / 2);
    const cy = baseView.h <= h ? baseView.y + baseView.h / 2 : clamp(t.cy, baseView.y + h / 2, baseView.y + baseView.h - h / 2);
    return { cx, cy, rel };
  }
  function clampCam() { if (!baseView) return; const c = clampTarget(cam); cam.cx = c.cx; cam.cy = c.cy; cam.rel = c.rel; }
  function hideDice() {
    if (diceTimeout) { clearTimeout(diceTimeout); diceTimeout = null; }
    const stage = $('#diceStage');
    if (stage) {
      stage.hidden = true; stage.classList.remove('settled');
      const face = $('#dieFace'); if (face) face.classList.remove('rolling');
    }
  }
  function cancelCameraAnim() {
    if (!cameraAnim) return;
    cancelAnimationFrame(cameraAnim.raf);
    const res = cameraAnim.resolve; cameraAnim = null;
    if (res) res(false);
  }
  function tweenCamera(target, duration) {
    cancelCameraAnim();
    if (!baseView) return Promise.resolve(false);
    const t = clampTarget(target);
    const dur = Math.round(pnum(duration === undefined ? 300 : duration));
    if (dur <= 12 || (Math.abs(t.cx - cam.cx) < 0.05 && Math.abs(t.cy - cam.cy) < 0.05 && Math.abs(t.rel - cam.rel) < 0.002)) {
      cam.cx = t.cx; cam.cy = t.cy; cam.rel = t.rel; applyCamera();
      return Promise.resolve(true);
    }
    return new Promise(resolve => {
      const from = { cx: cam.cx, cy: cam.cy, rel: cam.rel };
      const t0 = performance.now();
      cameraAnim = { raf: 0, resolve };
      const step = (now) => {
        const k = Math.min(1, (now - t0) / Math.max(1, dur));
        const e = 1 - Math.pow(1 - k, 3);
        cam.cx = from.cx + (t.cx - from.cx) * e;
        cam.cy = from.cy + (t.cy - from.cy) * e;
        cam.rel = from.rel + (t.rel - from.rel) * e;
        applyCamera();
        if (k < 1) {
          if (cameraAnim) cameraAnim.raf = requestAnimationFrame(step);
        } else {
          cameraAnim = null; resolve(true);
        }
      };
      cameraAnim.raf = requestAnimationFrame(step);
    });
  }
  function getFocusRel(id) {
    if (!baseView) return 2.2;
    const rect = $('#mapViewport').getBoundingClientRect();
    if (rect.width < 5) return 2.2;
    const px1 = rect.width / baseView.w;
    const near = (mapInfo && mapInfo.nearest[id]) || 40;
    return clamp(34 / (near * px1), 2.0, 6.0);
  }
  function focusStation(id, rel, duration) {
    if (!mapInfo || !baseView) return Promise.resolve(false);
    const s = mapInfo.stations[id];
    if (!s) return Promise.resolve(false);
    return tweenCamera({ cx: s.x, cy: s.y, rel: rel || getFocusRel(id) }, duration === undefined ? 360 : duration);
  }
  function applyCamera() {
    if (!baseView || !mapInfo) return;
    const w = baseView.w / cam.rel, h = baseView.h / cam.rel;
    const vx = cam.cx - w / 2, vy = cam.cy - h / 2;
    const svg = $('#mapSvg');
    svg.setAttribute('viewBox', `${vx.toFixed(2)} ${vy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
    const vp = $('#mapViewport');
    vp.classList.toggle('is-overview', cam.rel < 1.3);
    updateOverlay();
  }
  function screenToMap(clientX, clientY, rect) {
    const vw = baseView.w / cam.rel, vh = baseView.h / cam.rel;
    const vx = cam.cx - vw / 2, vy = cam.cy - vh / 2;
    return {
      x: vx + (clientX - rect.left) / rect.width * vw,
      y: vy + (clientY - rect.top) / rect.height * vh
    };
  }
  function zoomAtClient(clientX, clientY, newRel) {
    if (!baseView) return;
    newRel = clamp(newRel, 1, MAX_ZOOM);
    const rect = $('#mapViewport').getBoundingClientRect();
    const anchor = screenToMap(clientX, clientY, rect);
    const nvw = baseView.w / newRel, nvh = baseView.h / newRel;
    cancelCameraAnim();
    cam.rel = newRel;
    cam.cx = anchor.x - (clientX - (rect.left + rect.width / 2)) * nvw / rect.width;
    cam.cy = anchor.y - (clientY - (rect.top + rect.height / 2)) * nvh / rect.height;
    clampCam();
    applyCamera();
  }

  // ───────────────────────── 地図の構築 ─────────────────────────
  function buildMapSvg() {
    const edgesSvg = mapInfo.edges.map(e => {
      const a = mapInfo.stations[e.a], b = mapInfo.stations[e.b];
      return `<g class="route ${e.sea ? 'is-sea' : ''}"><line class="route route-under" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/><line class="route route-line" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/></g>`;
    }).join('');
    const compass = `<g transform="translate(232 190)" opacity=".55">
      <circle r="30" fill="none" stroke="#2d6f75" stroke-width="2"/>
      <circle r="23" fill="none" stroke="#2d6f75" stroke-width="1" stroke-dasharray="2 4"/>
      <path d="M0 -27 L7 0 L0 27 L-7 0 Z" fill="#2d6f75"/><path d="M-27 0 L0 -7 L27 0 L0 7 Z" fill="none" stroke="#2d6f75" stroke-width="1.5"/>
      <text x="0" y="-37" text-anchor="middle" font-size="14" font-weight="800" fill="#1f5f65" font-family="sans-serif">N</text>
    </g>`;
    const svg = $('#mapSvg');
    svg.innerHTML = `<defs>
      <linearGradient id="seaGrad" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#c9ece7"/><stop offset="0.55" stop-color="#a9dddd"/><stop offset="1" stop-color="#8ccdd4"/></linearGradient>
      <linearGradient id="landGrad" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#fffbf2"/><stop offset="0.6" stop-color="#faefd9"/><stop offset="1" stop-color="#f1dfbf"/></linearGradient>
      <pattern id="wavePat" width="64" height="40" patternUnits="userSpaceOnUse"><path d="M0 20 q16 -9 32 0 t32 0" fill="none" stroke="#ffffff" stroke-opacity=".32" stroke-width="1.6" stroke-linecap="round"/></pattern>
    </defs>
    <rect x="-240" y="-240" width="1500" height="1860" fill="url(#seaGrad)"/>
    <rect x="-240" y="-240" width="1500" height="1860" fill="url(#wavePat)"/>
    <g class="sea-decor">
      <text class="sea-label" x="505" y="402" transform="rotate(-64 505 402)">日本海</text>
      <text class="sea-label" x="846" y="902">太平洋</text>
      <text class="sea-label sea-small" x="196" y="1082">東シナ海</text>
      ${compass}
    </g>
    <g class="land-layer">
      <path class="land-shadow" d="${MAP.land}" transform="translate(0 9)"/>
      <path class="land" d="${MAP.land}"/>
    </g>
    <g class="routes">${edgesSvg}</g>`;
  }
  function buildOverlay() {
    const ovStations = $('#ovStations');
    ovStations.innerHTML = mapInfo.stationList.map(s => `<div class="ov-station" data-id="${s.id}"><div class="node type-${s.type}"><span class="node-glyph"></span></div><div class="st-label dir-${s.ld || 'b'}">${esc(s.name)}</div></div>`).join('');
    overlay.stations = {};
    $$('.ov-station', ovStations).forEach(el => { overlay.stations[el.dataset.id] = el; });
    const ovTokens = $('#ovTokens');
    ovTokens.innerHTML = S.players.map(p => {
      const c = colorOf(p);
      return `<div class="ov-token" data-pid="${p.id}" style="--pc:${c.main};--pci:${c.ink}"><div class="token">${esc(initialOf(p.name))}</div><span class="bonbi-badge">👹</span></div>`;
    }).join('');
    overlay.tokens = {};
    $$('.ov-token', ovTokens).forEach(el => { overlay.tokens[Number(el.dataset.pid)] = el; });
    overlay.dest = $('#ovDest');
    overlay.floatLayer = $('#floatLayer');
    hopAnim = null; screenPos = {};
    updateDestMarkerText();
  }
  function setupMap(key) {
    mapKey = key; mapInfo = E.getMap(key);
    buildMapSvg(); buildOverlay();
    baseView = null;
    computeBaseView();
    if (!baseView) {
      // レイアウト前の保険（直後のResizeObserverで再計算される）
      baseView = { x: mapInfo.bounds.minX, y: mapInfo.bounds.minY, w: mapInfo.bounds.maxX - mapInfo.bounds.minX, h: mapInfo.bounds.maxY - mapInfo.bounds.minY };
    }
    cam = { cx: baseView.x + baseView.w / 2, cy: baseView.y + baseView.h / 2, rel: 1 };
    cancelCameraAnim(); hideDice();
    applyCamera();
  }
  function resetCameraForGame(centerId) {
    if (!baseView) return;
    cam = { cx: baseView.x + baseView.w / 2, cy: baseView.y + baseView.h / 2, rel: 1 };
    applyCamera();
  }
  function updateDestMarkerText() {
    if (!S) return;
    const st = station(S.destination.id);
    const nm = $('#dmName'), rw = $('#dmReward');
    if (nm) nm.textContent = st.name;
    if (rw) rw.textContent = fmtShort(E.destinationReward(S)) + '円';
  }
  function getTokenScreenPos(pid) {
    if (!S) return { x: 0, y: 0 };
    const p = S.players[pid]; if (!p) return { x: 0, y: 0 };
    if (hopAnim && hopAnim.playerId === pid) {
      const vw = baseView.w / cam.rel, vh = baseView.h / cam.rel;
      const rect = $('#mapViewport').getBoundingClientRect();
      return { x: (hopAnim.x - (cam.cx - vw / 2)) / vw * rect.width, y: (hopAnim.y - (cam.cy - vh / 2)) / vh * rect.height };
    }
    const sp = screenPos[p.pos]; if (!sp) return { x: 0, y: 0 };
    const ids = S.players.filter(x => x.pos === p.pos).map(x => x.id);
    const idx = ids.indexOf(pid);
    const off = (TOKEN_OFFSETS[ids.length] || TOKEN_OFFSETS[4])[idx] || [0, 0];
    return { x: sp.x + off[0], y: sp.y + off[1] };
  }
  function updateOverlay() {
    if (!S || !baseView || !mapInfo) return;
    const rect = $('#mapViewport').getBoundingClientRect();
    const cw = rect.width, ch = rect.height;
    if (cw < 2 || ch < 2) return;
    const vw = baseView.w / cam.rel, vh = baseView.h / cam.rel;
    const vx = cam.cx - vw / 2, vy = cam.cy - vh / 2;
    const kx = cw / vw, ky = ch / vh;
    const curP = cur();
    // 目的地
    const ds = mapInfo.stations[S.destination.id];
    overlay.dest.style.setProperty('--x', ((ds.x - vx) * kx).toFixed(1) + 'px');
    overlay.dest.style.setProperty('--y', ((ds.y - vy) * ky).toFixed(1) + 'px');
    // 駅
    mapInfo.stationList.forEach(s => {
      const el = overlay.stations[s.id]; if (!el) return;
      const px = (s.x - vx) * kx, py = (s.y - vy) * ky;
      el.style.setProperty('--x', px.toFixed(1) + 'px');
      el.style.setProperty('--y', py.toFixed(1) + 'px');
      screenPos[s.id] = { x: px, y: py };
      const isCur = !!(curP && curP.pos === s.id);
      const isDest = S.destination.id === s.id;
      if (el.classList.contains('is-current') !== isCur) el.classList.toggle('is-current', isCur);
      if (el.classList.contains('is-dest') !== isDest) el.classList.toggle('is-dest', isDest);
      const showLabel = cam.rel >= (labelMin[s.id] || 2.2) - 0.015;
      if (el.classList.contains('show-label') !== showLabel) el.classList.toggle('show-label', showLabel);
      if (isCur) el.style.setProperty('--cur', colorOf(curP).main);
    });
    // プレイヤー
    const groups = {};
    S.players.forEach(p => { (groups[p.pos] = groups[p.pos] || []).push(p.id); });
    S.players.forEach(p => {
      const el = overlay.tokens[p.id]; if (!el) return;
      let px, py;
      if (hopAnim && hopAnim.playerId === p.id) {
        px = (hopAnim.x - vx) * kx;
        py = (hopAnim.y - vy) * ky - Math.sin(Math.PI * clamp(hopAnim.k, 0, 1)) * 9;
      } else {
        const sp = screenPos[p.pos]; if (!sp) return;
        const ids = groups[p.pos] || [p.id];
        const off = (TOKEN_OFFSETS[ids.length] || TOKEN_OFFSETS[4])[ids.indexOf(p.id)] || [0, 0];
        px = sp.x + off[0]; py = sp.y + off[1];
      }
      el.style.setProperty('--x', px.toFixed(1) + 'px');
      el.style.setProperty('--y', py.toFixed(1) + 'px');
      const isCur = !!(curP && curP.id === p.id);
      if (el.classList.contains('is-current') !== isCur) el.classList.toggle('is-current', isCur);
      const hasB = S.bonbiHolder === p.id;
      if (el.classList.contains('has-bonbi') !== hasB) el.classList.toggle('has-bonbi', hasB);
    });
  }
  function clearFloaters() {
    if (overlay.floatLayer) overlay.floatLayer.innerHTML = '';
    const layer = $('#floatLayer'); if (layer) layer.innerHTML = '';
  }
  function spawnFloater(text, pid, tone) {
    if (!overlay.floatLayer) return;
    updateOverlay();
    const pos = getTokenScreenPos(pid);
    const el = document.createElement('div');
    el.className = 'floater ' + (tone || '');
    el.textContent = text;
    el.style.left = (pos.x + (Math.random() * 14 - 7)).toFixed(1) + 'px';
    el.style.top = (pos.y - 18).toFixed(1) + 'px';
    overlay.floatLayer.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1250);
  }
  function burstConfetti(count, x, y) {
    if (!overlay.floatLayer) return;
    const colors = ['#e9553f', '#f1ad2d', '#2f7fdc', '#239b69', '#ffffff', '#f78fb3'];
    const n = settings.speed === 'fast' ? Math.round(count * 0.6) : count;
    for (let i = 0; i < n; i++) {
      const sp = document.createElement('span');
      sp.className = 'mini-confetti';
      const ang = Math.random() * Math.PI * 2;
      const dist = 35 + Math.random() * 75;
      sp.style.left = x.toFixed(1) + 'px';
      sp.style.top = y.toFixed(1) + 'px';
      sp.style.background = colors[i % colors.length];
      sp.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
      sp.style.setProperty('--dy', (Math.sin(ang) * dist - 30).toFixed(1) + 'px');
      sp.style.setProperty('--rot', Math.round(Math.random() * 720 - 360) + 'deg');
      overlay.floatLayer.appendChild(sp);
      setTimeout(() => { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 1050);
    }
  }

  // ───────────────────────── 地図ジェスチャー ─────────────────────────
  function onPointerDown(e) {
    if (!S || activeModal) return;
    if (e.target.closest && e.target.closest('.map-ui')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelCameraAnim();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  }
  function startGesture(keepMoved) {
    const vp = $('#mapViewport');
    const rect = vp.getBoundingClientRect();
    const pts = Array.from(pointers.values());
    if (pts.length === 1) {
      gesture = { mode: 'pan', sx: pts[0].x, sy: pts[0].y, cam: { cx: cam.cx, cy: cam.cy, rel: cam.rel }, moved: !!keepMoved };
    } else if (pts.length >= 2) {
      const a = pts[0], b = pts[1];
      const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      gesture = {
        mode: 'pinch', mid: { x: midX, y: midY },
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        cam: { cx: cam.cx, cy: cam.cy, rel: cam.rel },
        anchor: screenToMap(midX, midY, rect)
      };
    }
  }
  function onPointerMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!gesture || !S || !baseView) return;
    const rect = $('#mapViewport').getBoundingClientRect();
    const pts = Array.from(pointers.values());
    if (gesture.mode === 'pan' && pts.length === 1) {
      const dx = pts[0].x - gesture.sx, dy = pts[0].y - gesture.sy;
      if (!gesture.moved && Math.hypot(dx, dy) > 5) gesture.moved = true;
      if (gesture.moved) {
        const vw = baseView.w / gesture.cam.rel, vh = baseView.h / gesture.cam.rel;
        cam.rel = gesture.cam.rel;
        cam.cx = gesture.cam.cx - dx * vw / rect.width;
        cam.cy = gesture.cam.cy - dy * vh / rect.height;
        clampCam(); applyCamera();
      }
    } else if (gesture.mode === 'pinch' && pts.length >= 2) {
      const a = pts[0], b = pts[1];
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      const rel = clamp(gesture.cam.rel * dist / gesture.dist, 1, MAX_ZOOM);
      const vw = baseView.w / rel, vh = baseView.h / rel;
      cam.rel = rel;
      cam.cx = gesture.anchor.x - (midX - (rect.left + rect.width / 2)) * vw / rect.width;
      cam.cy = gesture.anchor.y - (midY - (rect.top + rect.height / 2)) * vh / rect.height;
      clampCam(); applyCamera();
    }
  }
  function onPointerUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
    const g = gesture;
    if (pointers.size === 0) {
      gesture = null;
      if (g && g.mode === 'pan' && !g.moved && e.type === 'pointerup') handleMapTap(e.clientX, e.clientY);
    } else {
      startGesture(g && g.mode === 'pinch');
    }
  }
  function onWheel(e) {
    if (!S || activeModal || !baseView) return;
    if (e.target.closest && e.target.closest('.map-ui')) return;
    e.preventDefault();
    const rel = clamp(cam.rel * Math.exp(-e.deltaY * 0.0014), 1, MAX_ZOOM);
    if (Math.abs(rel - cam.rel) < 0.001) return;
    zoomAtClient(e.clientX, e.clientY, rel);
  }
  function handleMapTap(clientX, clientY) {
    if (!S || S.phase !== 'ready' || activeModal) return;
    const rect = $('#mapViewport').getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    let best = null, bd = 28;
    mapInfo.stationList.forEach(s => {
      const sp = screenPos[s.id]; if (!sp) return;
      const d = Math.hypot(sp.x - x, sp.y - y);
      if (d < bd) { bd = d; best = s; }
    });
    if (!best) return;
    Sound.click();
    focusStation(best.id, Math.max(getFocusRel(best.id), cam.rel), 320);
    const info = stationTapInfo(best);
    showToast(`${best.icon} ${esc(best.name)}駅（${esc(best.pref)}） ${info}`, 'info', { dur: 1600 });
  }
  function stationTapInfo(st) {
    const p = cur();
    if (st.type === 'plus') return `プラス駅 ＋${stationCashValue(st)}万`;
    if (st.type === 'minus') return `マイナス駅 −${stationCashValue(st)}万`;
    if (st.type === 'card') return 'カード駅（カード1枚）';
    const unowned = st.props.filter((_, i) => E.ownerOf(S, st.id, i) === null).length;
    const mine = st.props.filter((_, i) => E.ownerOf(S, st.id, i) === (p ? p.id : -1)).length;
    return `物件駅・空き${unowned}件${mine ? `（${esc(p.name)}所有${mine}件）` : ''}`;
  }

  // ───────────────────────── カード・物件などの表示部品 ─────────────────────────
  function cardMiniHtml(def) {
    return `<div class="card-mini tone-${def.tone}"><div class="cm-ico">${def.icon}</div><div class="cm-main"><strong>${def.name}</strong><small>${def.desc}</small></div></div>`;
  }
  function stationCashValue(st) {
    const year = S ? E.getCalendar(Math.min(S.turnIndex, S.totalTurns - 1)).year : 1;
    return Math.max(10, Math.round(st.value * (1 + 0.2 * (year - 1)) / 10) * 10);
  }
  function getSelectedMoveCards() {
    if (!S) return [];
    const p = cur(); if (!p) return [];
    return selectedCards.map(uid => p.hand.find(c => c.uid === uid)).filter(c => c && D.CARDS[c.cardId] && D.CARDS[c.cardId].kind === 'move');
  }
  function renderHud() {
    if (!S) return;
    const p = cur(); if (!p) return;
    const cal = E.getCalendar(Math.min(S.turnIndex, S.totalTurns - 1));
    $('#dateIcon').textContent = cal.icon;
    $('#dateText').textContent = cal.label;
    // 目的地バー
    const ds = station(S.destination.id);
    $('#destName').textContent = ds.name;
    $('#destPref').textContent = ds.pref;
    $('#destReward').textContent = fmtShort(E.destinationReward(S)) + '円';
    const dist = E.distance(mapKey, p.pos, ds.id);
    $('#destDist').textContent = `${p.name}まで ${dist === undefined ? '?' : dist}マス`;
    updateDestMarkerText();
    // プレイヤーチップ
    $('#playersRow').innerHTML = S.players.map(pl => {
      const c = colorOf(pl);
      const active = pl.id === S.current;
      const onBonbi = S.bonbiHolder === pl.id;
      return `<button type="button" class="pchip ${active ? 'is-active' : ''}" data-pid="${pl.id}" style="--pc:${c.main};--pcd:${c.dark};--pcs:${c.soft};--pci:${c.ink}" aria-label="${esc(pl.name)}の社長カルテを開く">
        <span class="pavatar">${esc(initialOf(pl.name))}${onBonbi ? '<span class="pbonbi">👹</span>' : ''}</span>
        <span class="pinfo"><span class="pname">${esc(pl.name)}${pl.skipTurns > 0 ? ' <span class="pskip">💤</span>' : ''}</span><span class="pmoney">${fmtShort(E.totalAssets(S, pl.id))}</span></span>
      </button>`;
    }).join('');
    // カードボタン
    const canAct = S.phase === 'ready' && !p.cpu;
    const cardsBtn = $('#btnCards');
    $('#cardCount').textContent = p.hand.length;
    cardsBtn.classList.toggle('is-empty', p.hand.length === 0);
    cardsBtn.disabled = !canAct;
    // サイコロボタン
    const rollBtn = $('#btnRoll'), rollText = $('#rollText'), rollBonus = $('#rollBonus');
    const bonus = getSelectedMoveCards().reduce((sum, c) => sum + D.CARDS[c.cardId].value, 0);
    let label = 'お待ちください', disabled = true;
    if (S.phase === 'ready') {
      if (p.cpu) { label = `${p.name} は考え中…`; }
      else { disabled = false; label = 'サイコロをふる'; }
    } else if (S.phase === 'rolling') label = 'サイコロをふってる…';
    else if (S.phase === 'moving') label = '移動中…';
    else if (S.phase === 'resolving') label = 'マスを確認中…';
    else if (S.phase === 'settling') label = '決算中…';
    rollText.textContent = label;
    rollBtn.disabled = disabled;
    rollBonus.hidden = !(bonus > 0 && S.phase === 'ready' && !p.cpu);
    if (bonus > 0) rollBonus.textContent = '+' + bonus;
    // メニュー・サウンド
    $('#btnMenu').disabled = !(S.phase === 'ready' && !p.cpu);
    updateSoundButtons();
  }
  function renderDieInto(el, n) {
    const on = DIR_PIPS[n] || [];
    let html = '';
    for (let i = 0; i < 9; i++) html += `<i class="${on.indexOf(i) >= 0 ? 'on' : ''}"></i>`;
    el.innerHTML = html;
  }
  function diePipsHtml(n) {
    const on = DIR_PIPS[n] || [];
    let html = '';
    for (let i = 0; i < 9; i++) html += `<i class="${on.indexOf(i) >= 0 ? 'on' : ''}"></i>`;
    return html;
  }

  // ───────────────────────── ゲーム開始・再開・タイトルへ ─────────────────────────
  async function startNewGame(config) {
    Sound.init();
    const token = ++runToken;
    cancelCameraAnim(); hideDice(); closeModalDom();
    selectedCards = []; turnStartSnapshot = null; hopAnim = null;
    S = E.createGame(config, Math.random);
    S.phase = 'intro';
    settings.lastSetup = setupFromState(S);
    saveSettings();
    activateScreen('screen-game');
    setupMap(S.mapKey);
    resetCameraForGame();
    renderHud();
    // ドックの高さが確定してから地図の基準ビューを作り直す（初回カメラ移動が寸断されないように）
    await settleLayout();
    if (token !== runToken) return;
    refreshBaseView();
    saveGame();
    if (!settings.seenIntro) {
      await openDialog({
        kicker: 'はじめての旅', title: '旅の心得', icon: '🧭',
        bodyHtml: `<div class="intro-rules">
          <div class="intro-rule"><span>🎲</span><div><b>サイコロをふって目的地へ</b><small>出た数だけ線路を進む。目的地に着くと援助金をゲット！</small></div></div>
          <div class="intro-rule"><span>🏢</span><div><b>物件を買って稼ごう</b><small>物件駅に止まったら購入。3月の決算で収益がもらえる。駅の独占で収益2倍！</small></div></div>
          <div class="intro-rule"><span>👹</span><div><b>貧乏神に気をつけて</b><small>目的地から一番遠い社長にとりつく。カードや目的地到着で追い払おう。</small></div></div>
          <div class="intro-rule"><span>🃏</span><div><b>カードで大逆転</b><small>カード駅でゲット。進行カードはサイコロに加算、便利カードはその場で使える。</small></div></div>
          <p class="modal-note center">地図はピンチ／ドラッグで拡大・移動できます。</p>
        </div>`,
        buttons: [{ label: '出発進行！ 🚄', value: 'ok', primary: true }],
        dismissible: false, closeX: false, className: 'modal-intro'
      });
      if (token !== runToken) return;
      settings.seenIntro = true; saveSettings();
    }
    S.phase = 'ready'; renderHud(); saveGame();
    await beginTurn(token);
  }

  async function continueGame() {
    let obj = null;
    try { obj = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { obj = null; }
    if (!E.isValidSave(obj)) { clearSave(); refreshTitle(); showGlobalToast('セーブデータを読み込めませんでした'); return; }
    Sound.init();
    const token = ++runToken;
    cancelCameraAnim(); hideDice(); closeModalDom();
    selectedCards = []; turnStartSnapshot = null; hopAnim = null;
    S = obj; S.phase = 'ready'; S.over = false;
    settings.lastSetup = setupFromState(S);
    activateScreen('screen-game');
    setupMap(S.mapKey);
    resetCameraForGame();
    renderHud();
    await settleLayout();
    if (token !== runToken) return;
    refreshBaseView();
    await beginTurn(token);
  }
  function settleLayout() {
    return new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
    });
  }
  function refreshBaseView() {
    if (!mapInfo) return;
    const old = baseView;
    const fx = old ? clamp((cam.cx - old.x) / old.w, 0, 1) : 0.5;
    const fy = old ? clamp((cam.cy - old.y) / old.h, 0, 1) : 0.5;
    computeBaseView();
    if (!baseView) return;
    updateLabelThresholds();
    cam.cx = baseView.x + fx * baseView.w;
    cam.cy = baseView.y + fy * baseView.h;
    cancelCameraAnim();
    clampCam();
    applyCamera();
  }

  function leaveToTitle() {
    runToken++;
    cancelCameraAnim(); hideDice(); closeModalDom();
    pointers.clear(); gesture = null; hopAnim = null;
    if (S && !S.over) {
      try {
        if (turnStartSnapshot) localStorage.setItem(SAVE_KEY, JSON.stringify(turnStartSnapshot));
        else saveGame();
      } catch (e) { /* 無視 */ }
    } else if (S && S.over) {
      clearSave();
    }
    S = null; selectedCards = []; turnStartSnapshot = null;
    clearFloaters();
    refreshTitle();
    activateScreen('screen-title');
    $('#screen-title').scrollTop = 0;
  }
  function backToTitleFromResult() {
    runToken++;
    cancelCameraAnim(); hideDice(); closeModalDom(); clearFloaters();
    S = null; selectedCards = []; turnStartSnapshot = null;
    refreshTitle();
    activateScreen('screen-title');
    $('#screen-title').scrollTop = 0;
  }

  // ───────────────────────── ターンの進行 ─────────────────────────
  async function beginTurn(token) {
    if (token !== runToken || !S) return;
    if (S.turnIndex >= S.totalTurns) { finishGame(token); return; }
    selectedCards = [];
    S.phase = 'turn';
    turnStartSnapshot = E.snapshot(S);
    hopAnim = null;
    renderHud();
    const p = cur();
    try { await focusStation(p.pos, getFocusRel(p.pos), 360); } catch (e) { /* 無視 */ }
    if (token !== runToken) return;
    // ストップカードによる休み
    if (p.skipTurns > 0) {
      p.skipTurns = Math.max(0, p.skipTurns - 1);
      S.phase = 'resolving'; renderHud();
      log(`${p.name} はストップカードで1回休み。`, 'warn');
      Sound.minus();
      if (p.cpu) {
        showToast(`💤 ${esc(p.name)} は ストップカードで1回休み！`, 'warn', { playerId: p.id, dur: 1700 });
        await wait(900);
      } else {
        await openDialog({
          kicker: 'ストップカード', title: 'この番は お休み…', icon: '💤',
          bodyHtml: `<p class="center">${esc(p.name)} はストップカードで1回休み！<br>次の番まで待って、また巻き返そう。</p>`,
          buttons: [{ label: 'わかった', value: 'ok', primary: true }], dismissible: false, closeX: false
        });
      }
      if (token !== runToken) return;
      await finishTurn(token);
      return;
    }
    // 貧乏神のいたずら
    if (S.bonbiHolder === p.id) {
      S.phase = 'resolving'; renderHud();
      await wait(360); if (token !== runToken) return;
      const eff = E.bonbiEffect(S, p.id, Math.random);
      Sound.bonbi();
      log(`貧乏神（${p.name}）：${eff.text}`, 'bonbi');
      renderHud(); updateOverlay();
      if (p.cpu) {
        showToast(`👹 ${esc(p.name)}：${esc(eff.text)}`, 'bonbi', { playerId: p.id, dur: 2300 });
        await wait(1150);
      } else {
        await openDialog({
          kicker: '貧乏神のいたずら', title: '貧乏神が やってきた！', icon: '👹',
          bodyHtml: `<div class="bonbi-attack"><div class="ba-emoji">👹</div><p>${esc(eff.text)}</p></div>`,
          buttons: [{ label: 'ぎゃー！', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-bonbi'
        });
      }
      if (token !== runToken) return;
      renderHud();
    }
    S.phase = 'ready'; selectedCards = []; renderHud();
    if (p.cpu) {
      await wait(420); if (token !== runToken) return;
      await runCpuTurn(token);
    } else if (S.turnIndex === 0 && S.current === 0 && S.stats.arrivals.length === 0) {
      showToast('💡 地図はピンチで拡大、ドラッグで移動。「カード」から進行カードを使えるよ', 'info', { dur: 3200 });
    }
  }

  function onHumanRoll() {
    if (!S || S.phase !== 'ready') return;
    const p = cur(); if (!p || p.cpu) return;
    Sound.init();
    const cards = getSelectedMoveCards();
    executeRollAndMove(runToken, cards).catch(handleError);
  }

  async function executeRollAndMove(token, cards) {
    if (!S || token !== runToken) return;
    const p = cur(), pid = p.id;
    S.phase = 'rolling';
    selectedCards = [];
    let bonus = 0;
    const usedNames = [];
    (cards || []).forEach(inst => {
      if (!inst) return;
      const def = D.CARDS[inst.cardId];
      if (!def || def.kind !== 'move') return;
      const live = p.hand.find(c => c.uid === inst.uid);
      if (!live) return;
      E.removeCard(S, pid, live.uid);
      bonus += def.value; usedNames.push(def.name);
    });
    renderHud();
    Sound.dice();
    const roll = 1 + Math.floor(Math.random() * 6);
    if (usedNames.length) log(`${p.name} は ${usedNames.join('・')} を使った（+${bonus}マス）。`, 'move');
    const okDice = await showDiceRoll(roll, bonus, token);
    if (!okDice || token !== runToken) return;
    log(`${p.name} のサイコロは ${roll}${bonus ? ` ＋ カード${bonus}` : ''}。合計 ${roll + bonus}マス進む。`, 'roll');
    S.phase = 'moving'; renderHud();
    const move = await movePlayerAlong(roll + bonus, token);
    if (!move || move.cancelled || token !== runToken) return;
    S.phase = 'resolving'; renderHud();
    if (move.arrived) {
      await handleArrival(p, token);
      if (token !== runToken) return;
    }
    await resolveLanding(p, token);
    if (token !== runToken) return;
    await finishTurn(token);
  }

  function showDiceRoll(roll, bonus, token) {
    return new Promise(resolve => {
      hideDice();
      const stage = $('#diceStage'), face = $('#dieFace'), cap = $('#diceCaption'), bon = $('#diceBonus');
      stage.hidden = false; stage.classList.remove('settled'); face.classList.add('rolling');
      bon.hidden = !(bonus > 0); if (bonus > 0) bon.textContent = `カード +${bonus}マス`;
      cap.textContent = 'サイコロをふる！';
      const spin = pnum(640), hold = pnum(580);
      const start = performance.now();
      let lastFace = 0, lastTick = 0, settled = false;
      const finish = () => { hideDice(); resolve(token === runToken); };
      const frame = (now) => {
        if (token !== runToken) { finish(); return; }
        const elapsed = now - start;
        if (elapsed < spin) {
          if (now - lastTick > 58) {
            lastTick = now;
            let f = 1 + Math.floor(Math.random() * 6);
            if (f === lastFace) f = (f % 6) + 1;
            lastFace = f; renderDieInto(face, f);
          }
          requestAnimationFrame(frame);
        } else if (!settled) {
          settled = true;
          renderDieInto(face, roll);
          face.classList.remove('rolling'); stage.classList.add('settled');
          cap.textContent = bonus > 0 ? `${roll} ＋ ${bonus} ＝ ${roll + bonus}マス！` : `${roll} が出た！`;
          Sound.pip();
          diceTimeout = setTimeout(finish, hold);
        }
      };
      requestAnimationFrame(frame);
    });
  }

  async function movePlayerAlong(steps, token) {
    const p = cur();
    let prev = null, remaining = steps;
    while (remaining > 0) {
      if (token !== runToken) return { cancelled: true };
      const fromId = p.pos;
      let opts = mapInfo.adj[fromId].filter(n => n !== prev);
      if (!opts.length) opts = mapInfo.adj[fromId].slice();
      let nextId;
      if (opts.length === 1) nextId = opts[0];
      else if (p.cpu) {
        await wait(180); if (token !== runToken) return { cancelled: true };
        nextId = E.cpuChooseRoute(S, p.id, fromId, prev);
      } else {
        nextId = await askDirection(p, opts, remaining);
        if (token !== runToken) return { cancelled: true };
      }
      const destBefore = S.destination.id;
      const arrived = await animateHop(p, nextId, token);
      if (!arrived) return { cancelled: true };
      prev = fromId; remaining--;
      if (nextId === destBefore) return { arrived: true, cameFrom: fromId };
    }
    return { arrived: false };
  }

  function askDirection(p, opts, remaining) {
    const destId = S.destination.id;
    const buttons = opts.map(id => {
      const st = station(id);
      const d = E.distance(mapKey, id, destId);
      const meta = stationOptionMeta(id, p);
      return {
        value: id, className: 'btn-dir',
        label: `<span class="dir-ico">${st.icon}</span><span class="dir-main"><strong>${esc(st.name)}</strong><small>${esc(st.pref)}・${meta.text}</small></span><span class="dir-right">目的地まで<strong>あと${d}マス</strong>${meta.note ? `<small>${meta.note}</small>` : ''}</span>`
      };
    });
    return openDialog({
      kicker: '🛤️ 分かれ道', title: 'どちらの線路へ進む？', icon: '',
      bodyHtml: `<p class="small-note center" style="margin:0 0 10px">${esc(station(p.pos).name)}駅から のこり${remaining}マス。進む方向をえらんでね。</p>`,
      buttons, dismissible: false, closeX: false, className: 'modal-direction'
    });
  }
  function stationOptionMeta(id, p) {
    const st = station(id);
    if (st.type === 'plus') return { text: `プラス駅 ＋${stationCashValue(st)}万`, note: '' };
    if (st.type === 'minus') return { text: `マイナス駅 −${stationCashValue(st)}万`, note: '' };
    if (st.type === 'card') return { text: 'カード駅（カード1枚）', note: '' };
    const unowned = st.props.filter((_, i) => E.ownerOf(S, st.id, i) === null).length;
    if (E.ownsStation(S, p.id, st.id)) return { text: `物件駅・空き${unowned}件`, note: 'この駅を独占中！' };
    if (unowned === 0) return { text: '物件駅・売約済み', note: '' };
    return { text: `物件駅・空き${unowned}件`, note: '' };
  }

  function animateHop(player, toId, token) {
    return new Promise(resolve => {
      const from = mapInfo.stations[player.pos], to = mapInfo.stations[toId];
      const dur = pnum(190);
      const t0 = performance.now();
      hopAnim = { playerId: player.id, x: from.x, y: from.y, k: 0 };
      Sound.hop();
      // 次の駅が画面の端に寄るときだけカメラを追従
      const vp = $('#mapViewport'), rect = vp.getBoundingClientRect();
      const vw = baseView.w / cam.rel, vh = baseView.h / cam.rel;
      const tx = (to.x - (cam.cx - vw / 2)) / vw * rect.width;
      const ty = (to.y - (cam.cy - vh / 2)) / vh * rect.height;
      if (tx < rect.width * 0.2 || tx > rect.width * 0.8 || ty < rect.height * 0.22 || ty > rect.height * 0.8) {
        tweenCamera({ cx: to.x, cy: to.y, rel: cam.rel }, dur + 90);
      }
      const step = (now) => {
        if (token !== runToken) { hopAnim = null; resolve(false); return; }
        const k = Math.min(1, (now - t0) / Math.max(1, dur));
        const e = k * k * (3 - 2 * k);
        hopAnim.x = from.x + (to.x - from.x) * e;
        hopAnim.y = from.y + (to.y - from.y) * e;
        hopAnim.k = k;
        updateOverlay();
        if (k < 1) requestAnimationFrame(step);
        else { hopAnim = null; player.pos = toId; updateOverlay(); resolve(true); }
      };
      requestAnimationFrame(step);
    });
  }

  async function handleArrival(p, token) {
    const st = station(S.destination.id);
    const reward = E.destinationReward(S);
    p.cash += reward;
    if (!S.stats) S.stats = { arrivals: [] };
    if (!Array.isArray(S.stats.arrivals)) S.stats.arrivals = [];
    S.stats.arrivals.push({ pid: p.id, stationId: st.id, reward, turn: S.turnIndex });
    Sound.arrive();
    renderHud();
    updateOverlay();
    const pos = getTokenScreenPos(p.id);
    spawnFloater(`+${reward.toLocaleString()}万`, p.id, 'plus');
    burstConfetti(18, pos.x, pos.y);
    const newDest = E.setDestinationFrom(S, st.id, Math.random);
    const nd = station(newDest.id);
    const bonbi = E.assignBonbi(S, p.id);
    log(`${p.name} が ${st.name} に到着！ 援助金 ${fmtYen(reward)} を獲得。`, 'arrive');
    log(`次の目的地は ${nd.name}（援助金 ${fmtYen(newDest.base)}）。`, 'info');
    log(bonbi.text, bonbi.moved ? 'bonbi' : 'info');
    updateDestMarkerText(); renderHud(); updateOverlay();
    if (p.cpu) {
      showToast(`🚩 ${esc(p.name)} が ${esc(st.name)} に到着！ 援助金 +${fmtShort(reward)}円`, 'arrive', { playerId: p.id, dur: 2200 });
      await wait(950); if (token !== runToken) return;
      showToast(`👹 ${esc(bonbi.text)}`, 'bonbi', { dur: 2100 });
      await wait(800);
    } else {
      const bonbiTitle = bonbi.moved ? `${esc(bonbi.holderName)} にとりついた！` : `貧乏神は ${esc(bonbi.holderName)} のまま`;
      const body = `<div class="arrive-hero"><small>援助金をゲット！</small><strong>+${fmtYen(reward)}</strong></div>
        <div class="arrive-grid">
          <div class="arrive-row newdest-row"><div class="ar-ico">${nd.icon}</div><div class="ar-main"><small>次の目的地</small><strong>${esc(nd.name)}（${esc(nd.pref)}）</strong><span>援助金 ${fmtYen(newDest.base)} ・ ${esc(nd.desc)}</span></div></div>
          <div class="arrive-row bonbi-row"><div class="ar-ico">👹</div><div class="ar-main"><small>貧乏神</small><strong>${bonbiTitle}</strong><span>${esc(bonbi.text)}</span></div></div>
        </div>`;
      await openDialog({
        kicker: `🚩 ${st.name}駅に到着`, title: `${esc(p.name)} が ${esc(st.name)} に とうちゃく！`, icon: '🎉',
        bodyHtml: body, buttons: [{ label: '次の目的地へ しゅっぱつ！', value: 'ok', primary: true }],
        dismissible: false, closeX: false, className: 'modal-arrive'
      });
    }
  }

  async function resolveLanding(p, token) {
    const st = station(p.pos), pid = p.id, isCpu = p.cpu;
    if (st.type === 'plus' || st.type === 'minus') {
      const amt = stationCashValue(st);
      if (st.type === 'plus') {
        p.cash += amt;
        Sound.plus();
        renderHud(); updateOverlay();
        spawnFloater(`+${amt.toLocaleString()}万`, pid, 'plus');
        log(`${p.name} は ${st.name} のプラス駅で +${fmtYen(amt)}。`, 'money');
        showToast(`${st.icon} ${esc(p.name)}：${esc(st.name)}のプラス駅 +${fmtShort(amt)}円`, 'plus', { playerId: pid, dur: 1500 });
        await wait(520);
      } else {
        const loss = Math.min(Math.max(p.cash, 0), amt);
        p.cash -= loss;
        Sound.minus();
        renderHud(); updateOverlay();
        if (loss > 0) {
          spawnFloater(`−${loss.toLocaleString()}万`, pid, 'minus');
          log(`${p.name} は ${st.name} のマイナス駅で −${fmtYen(loss)}。`, 'minus');
          showToast(`${st.icon} ${esc(p.name)}：${esc(st.name)}のマイナス駅 −${fmtShort(loss)}円`, 'minus', { playerId: pid, dur: 1500 });
        } else {
          log(`${p.name} は ${st.name} のマイナス駅に止まったが、払えるお金がなかった。`, 'minus');
          showToast(`💸 ${esc(p.name)}：マイナス駅…でも手持ちがなくてセーフ！`, 'warn', { playerId: pid, dur: 1500 });
        }
        await wait(520);
      }
      return;
    }
    if (st.type === 'card') {
      if (p.hand.length >= MAX_HAND) {
        log(`${p.name} は ${st.name} でカードを拾おうとしたが、手札がいっぱいだった。`, 'warn');
        showToast(`🃏 カードがいっぱい！ ${esc(p.name)} はカードを拾えなかった…`, 'warn', { playerId: pid, dur: 1500 });
        await wait(500); return;
      }
      const cid = E.drawCardId(Math.random);
      const inst = E.addCard(S, pid, cid);
      if (!inst) { await wait(200); return; }
      const def = D.CARDS[cid];
      Sound.card();
      log(`${p.name} は ${st.name} のカード駅で「${def.name}」を手に入れた。`, 'card');
      renderHud();
      if (isCpu) {
        showToast(`🃏 ${esc(p.name)} は「${def.name}」を手に入れた！`, 'card', { playerId: pid, dur: 1700 });
        await wait(560);
      } else {
        await openDialog({
          kicker: `${st.icon} ${st.name}駅・カード駅`, title: 'カードを手に入れた！', icon: '🃏',
          bodyHtml: `<div class="drawn-cards">${cardMiniHtml(def)}</div><p class="center small-note">カードは「カード」ボタンからいつでも使えるよ。</p>`,
          buttons: [{ label: 'やったね！', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-cardget'
        });
      }
      return;
    }
    if (st.type === 'property') {
      const unowned = st.props.map((_, i) => i).filter(i => E.ownerOf(S, st.id, i) === null);
      if (!unowned.length) {
        showToast(`🏢 ${esc(st.name)}の物件はすべて売約済み`, 'info', { dur: 1300 });
        await wait(360); return;
      }
      if (isCpu) {
        const bought = E.cpuBuyProperties(S, pid, st.id);
        if (bought.length) {
          Sound.coin();
          const spent = bought.reduce((s, b) => s + b.price, 0);
          const names = bought.map(b => `「${b.name}」`).join('');
          const gotExclusive = bought.some(b => b.completes);
          const ex = gotExclusive ? ' 👑 駅を独占！収益が2倍！' : '';
          log(`${p.name} は ${st.name}駅で ${names} を購入（合計 ${fmtYen(spent)}）。${ex}`, 'money');
          renderHud(); updateOverlay();
          spawnFloater(`−${spent.toLocaleString()}万`, pid, 'minus');
          showToast(`🏢 ${esc(p.name)} が ${esc(st.name)}で ${names} を購入${ex}`, gotExclusive ? 'arrive' : 'money', { playerId: pid, dur: 2000 });
          await wait(680);
        } else {
          log(`${p.name} は ${st.name}駅の物件を見送った。`, 'info');
          await wait(180);
        }
        return;
      }
      const affordable = unowned.some(i => p.cash >= st.props[i].price);
      if (!affordable) {
        log(`${p.name} は ${st.name}駅で物件を買えなかった。`, 'info');
        showToast(`💸 ${esc(st.name)}の物件は高くて買えない…（所持金 ${fmtShortYen(p.cash)}）`, 'warn', { dur: 1700 });
        await wait(560); return;
      }
      await openPurchaseModal(p, st);
    }
  }

  function purchaseInner(p, st) {
    const allMine = E.ownsStation(S, p.id, st.id);
    const ownedCount = st.props.filter((_, i) => E.ownerOf(S, st.id, i) === p.id).length;
    const rows = st.props.map((pr, i) => {
      const owner = E.ownerOf(S, st.id, i);
      let side = '';
      if (owner === null) {
        const can = p.cash >= pr.price;
        side = `<button type="button" class="btn btn-primary prop-buy" data-buy="${i}" ${can ? '' : 'disabled'}>${can ? '買う' : 'お金不足'}</button>`;
      } else if (owner === p.id) {
        side = '<span class="prop-owner mine">所有中</span>';
      } else {
        const op = S.players[owner], c = colorOf(op);
        side = `<span class="prop-owner" style="--pcs:${c.soft};--pcd:${c.dark}"><span class="prop-owner-dot" style="background:${c.main}"></span>${esc(op.name)}</span>`;
      }
      const isMine = owner === p.id;
      return `<div class="prop-row ${isMine ? 'is-mine' : (owner !== null ? 'is-other' : '')} ${owner === null && p.cash < pr.price ? 'is-unaffordable' : ''}">
        <div class="prop-ico">${pr.icon}</div>
        <div class="prop-main"><strong>${esc(pr.name)}</strong>
          <div class="prop-meta"><span>価格 <b>${pr.price.toLocaleString('ja-JP')}万</b></span><span>年間収益 <b class="${allMine ? 'inc-double' : ''}">${pr.income.toLocaleString('ja-JP')}万${allMine ? ' ×2' : ''}</b></span></div>
        </div>
        <div class="prop-side">${side}</div>
      </div>`;
    }).join('');
    const banner = allMine
      ? `<div class="exclusive-banner"><span>👑</span><div>この駅を独占！<small>この駅の収益が2倍になった</small></div></div>`
      : `<p class="prop-note">同じ駅の物件をぜんぶ買うと「独占」！ この駅の収益が2倍になるよ。所持金が足りない物件は買えない。</p>`;
    return `<button type="button" class="modal-x" data-done aria-label="とじる">✕</button>
      <div class="modal-head"><div class="kicker">🏢 物件駅</div><h2>${st.icon} ${esc(st.name)}駅</h2><p class="sub">${esc(st.desc)} ・ この駅の物件 ${ownedCount}/${st.props.length} 所有</p></div>
      <div class="modal-body">
        <div class="cash-banner"><span>${esc(p.name)} の所持金</span><strong>${fmtYen(p.cash)}</strong></div>
        <div class="prop-list">${rows}</div>
        ${banner}
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-primary btn-block btn-buy-done" data-done>完了</button></div>`;
  }
  function openPurchaseModal(p, st) {
    return new Promise(resolve => {
      const m = baseModal('', 'modal-purchase');
      let done = false;
      const finish = () => { if (done) return; done = true; closeModalDom(); resolve(); };
      activeModal = { kind: 'custom', dismissible: false, dismiss: () => {}, el: m.card };
      const render = () => {
        m.card.innerHTML = purchaseInner(p, st);
        $$('[data-done]', m.card).forEach(btn => btn.addEventListener('click', () => { Sound.click(); finish(); }));
        $$('[data-buy]', m.card).forEach(btn => btn.addEventListener('click', () => {
          if (btn.disabled) return;
          const idx = Number(btn.dataset.buy);
          const res = E.buyProperty(S, p.id, st.id, idx);
          if (!res.ok) { showToast(res.reason || '買えませんでした', 'warn'); return; }
          const pr = st.props[idx];
          Sound.coin();
          log(`${p.name} は ${st.name}駅の「${pr.name}」を ${fmtYen(pr.price)} で購入。`, 'money');
          if (res.completes) {
            Sound.arrive();
            log(`${p.name} は ${st.name}駅を独占！ 収益が2倍になった。`, 'arrive');
            showToast(`👑 ${esc(st.name)}駅を独占！ 収益が2倍になった！`, 'arrive', { playerId: p.id, dur: 2200 });
          }
          renderHud(); updateOverlay(); render();
        }));
      };
      render();
    });
  }

  async function finishTurn(token) {
    if (token !== runToken || !S) return;
    const n = S.players.length;
    selectedCards = [];
    if (S.current < n - 1) {
      S.current++; renderHud(); saveGame();
      await beginTurn(token); return;
    }
    const cal = E.getCalendar(S.turnIndex);
    if (cal.month === 3) {
      S.phase = 'settling'; renderHud();
      const year = cal.year;
      const final = S.turnIndex + 1 >= S.totalTurns;
      const rows = E.settle(S);
      rows.forEach(r => { log(`${year}年目 決算：${r.name} の物件収入は ${fmtYen(r.income)}。`, 'money'); });
      Sound.arrive();
      renderHud(); updateOverlay();
      await wait(320); if (token !== runToken) return;
      await showSettlement(rows, final, year);
      if (token !== runToken) return;
      S.current = 0; S.turnIndex++;
      renderHud();
      if (final) { finishGame(token); return; }
      saveGame();
      await beginTurn(token); return;
    }
    S.current = 0; S.turnIndex++;
    renderHud(); saveGame();
    await beginTurn(token);
  }

  async function showSettlement(rows, final, year) {
    const ranking = E.getRanking(S);
    const body = rows.map(r => {
      const p = S.players[r.playerId], c = colorOf(p);
      const parts = [];
      if (r.details.length) parts.push(`物件収入 ${r.details.length}駅`);
      if (r.bonus > 0) parts.push(`独占ボーナス +${fmtYen(r.bonus)}`);
      return `<div class="settle-row" style="--pc:${c.main}">
        <div class="settle-top"><strong>${esc(r.name)}</strong><span class="settle-income">+${fmtYen(r.income)}</span></div>
        <div class="settle-sub">${parts.length ? parts.join(' ・ ') + ' ／ ' : ''}手元資金 ${fmtYen(p.cash)}</div>
      </div>`;
    }).join('');
    const total = `<p class="settle-total">決算後の総資産トップ：<b>${esc(ranking[0].name)}（${fmtYen(ranking[0].total)}）</b></p>`;
    await openDialog({
      kicker: '💰 3月決算', title: final ? `${year}年目 最終決算！` : `${year}年目 3月 決算！`, icon: '',
      subtitle: final ? '持ち物件の年間収益がまとめて入りました。いよいよ最終結果発表です。' : '持ち物件の年間収益がまとめて入りました。',
      bodyHtml: body + total,
      buttons: [{ label: final ? '最終結果を発表！ 🏆' : `${year + 1}年目へ しゅっぱつ！ 🚄`, value: 'ok', primary: true }],
      dismissible: false, closeX: false, className: 'modal-settle'
    });
  }

  function finishGame(token) {
    if (!S || token !== runToken) return;
    S.phase = 'over'; S.over = true;
    const ranking = E.getRanking(S);
    S.winnerId = ranking[0].id;
    log(`ゲーム終了！ 優勝は ${ranking[0].name}（総資産 ${fmtYen(ranking[0].total)}）！`, 'arrive');
    clearSave();
    renderHud();
    showResults(ranking);
  }

  function showResults(ranking) {
    Sound.win();
    const winner = S.players[ranking[0].id];
    $('#resWinner').textContent = winner.name;
    $('#resSub').textContent = `総資産 ${fmtYen(ranking[0].total)} で 優勝！`;
    $('#resList').innerHTML = ranking.map((r, i) => {
      const p = S.players[r.id], c = colorOf(p);
      const first = i === 0;
      const cpuTag = p.cpu ? ' <span style="font-size:9px;color:var(--ink-3);font-weight:700">CPU</span>' : '';
      return `<div class="res-row ${first ? 'is-first' : ''}" style="--pc:${c.main};--pci:${c.ink}; animation-delay:${i * 90}ms">
        <div class="res-rank"><span class="rk-medal">${COLOR_MEDALS[i] || ''}</span><span class="rk-no">${i + 1}位</span></div>
        <div class="res-avatar">${esc(initialOf(p.name))}</div>
        <div class="res-main"><div class="res-name">${esc(p.name)}${cpuTag}</div><div class="res-detail">現金 ${fmtShort(r.cash)}円 ／ 物件${r.count}件 ${fmtShort(r.propertyValue)}円<br>年間収益 ${fmtShort(r.income)}円</div></div>
        <div class="res-total"><small>総資産</small><strong>${fmtYen(r.total)}</strong></div>
      </div>`;
    }).join('');
    buildResultConfetti();
    activateScreen('screen-result');
    const scr = $('#screen-result'); if (scr) scr.scrollTop = 0;
  }
  function buildResultConfetti() {
    const deco = $('.res-deco'); if (!deco) return;
    deco.innerHTML = '';
    const colors = ['#e9553f', '#f1ad2d', '#2f7fdc', '#239b69', '#f78fb3', '#ffffff', '#8b66c9'];
    const count = settings.speed === 'fast' ? 24 : 42;
    for (let i = 0; i < count; i++) {
      const sp = document.createElement('span');
      sp.className = 'confetti';
      sp.style.left = (Math.random() * 100) + '%';
      sp.style.background = colors[i % colors.length];
      sp.style.animationDuration = (2.8 + Math.random() * 2.2) + 's';
      sp.style.animationDelay = (Math.random() * 1.2) + 's';
      sp.style.setProperty('--drift', Math.round(Math.random() * 100 - 50) + 'px');
      sp.style.setProperty('--spin', Math.round(Math.random() * 900 + 300) + 'deg');
      deco.appendChild(sp);
    }
  }

  // ───────────────────────── CPU の進行 ─────────────────────────
  function cpuPickSpecialCard(p, destUsed) {
    const find = id => p.hand.find(c => c.cardId === id);
    if (S.bonbiHolder === p.id) {
      if (find('nasuri')) return { inst: find('nasuri'), targetId: E.cpuPickTarget(S, p.id, 'nasuri') };
      if (find('oharai')) return { inst: find('oharai'), targetId: null };
    }
    if (find('fukubukuro')) return { inst: find('fukubukuro'), targetId: null };
    if (find('takarakuji')) return { inst: find('takarakuji'), targetId: null };
    if (find('stop')) return { inst: find('stop'), targetId: E.cpuPickTarget(S, p.id, 'stop') };
    if (!destUsed && find('destchange') && (E.distance(mapKey, p.pos, S.destination.id) || 0) >= 12) return { inst: find('destchange'), targetId: null };
    return null;
  }
  async function runCpuTurn(token) {
    const p = cur(); if (!p) return;
    let destUsed = false, guard = 0;
    while (token === runToken && S.phase === 'ready' && guard++ < 8) {
      const plan = cpuPickSpecialCard(p, destUsed);
      if (!plan) break;
      await wait(400); if (token !== runToken) return;
      if (plan.inst.cardId === 'destchange') destUsed = true;
      await useCardAction(p.id, plan.inst, { targetId: plan.targetId }, true, token);
      if (token !== runToken) return;
    }
    if (token !== runToken || S.phase !== 'ready') return;
    await wait(240); if (token !== runToken) return;
    const dist = E.distance(mapKey, p.pos, S.destination.id) || 0;
    const uids = E.bestMoveSubset(p.hand, dist);
    const cards = p.hand.filter(c => uids.indexOf(c.uid) >= 0);
    if (cards.length) {
      selectedCards = uids; renderHud();
      const bonus = cards.reduce((s, c) => s + D.CARDS[c.cardId].value, 0);
      const names = cards.map(c => D.CARDS[c.cardId].name).join('・');
      Sound.card();
      showToast(`🃏 ${esc(p.name)} は ${names} を使った！ +${bonus}マス`, 'card', { playerId: p.id, dur: 1800 });
      await wait(520); if (token !== runToken) return;
    }
    await executeRollAndMove(token, cards);
  }

  async function useCardAction(pid, inst, opts, isCpu, token) {
    if (!S || token !== runToken) return { ok: false };
    const p = S.players[pid];
    const def = D.CARDS[inst.cardId];
    const res = E.useCard(S, pid, inst.uid, { targetId: opts ? opts.targetId : undefined }, Math.random);
    if (!res.ok) {
      if (isCpu) { log(`${p.name} は ${def ? def.name : 'カード'} を使えなかった（${res.reason || '条件不足'}）。`, 'info'); }
      else showToast(res.reason || 'そのカードはいま使えない', 'warn');
      return res;
    }
    let logText = res.text;
    if (res.cardId === 'fukubukuro') {
      if (res.cards.length) logText += `（${res.cards.map(c => D.CARDS[c.cardId].name).join('、')}）`;
      if (res.lost) logText += ` ※手札上限で${res.lost}枚あふれた`;
    }
    log(logText, def.tone === 'devil' ? 'bonbi' : (def.kind === 'move' ? 'move' : 'card'));
    renderHud(); updateOverlay();
    if (res.cardId === 'destchange') {
      updateDestMarkerText();
      const nd = station(res.destId);
      if (isCpu) {
        showToast(`🧭 新しい目的地は ${esc(nd.name)}！ 援助金 ${fmtShortYen(E.destinationReward(S))}`, 'info', { playerId: pid, dur: 2100 });
        await wait(820); if (token !== runToken) return res;
      } else {
        await openDialog({
          kicker: '🧭 目的地変更カード', title: `新しい目的地は ${esc(nd.name)}！`, icon: '',
          bodyHtml: `<div class="dest-change-box"><span class="dest-change-icon">${nd.icon}</span><strong>${esc(nd.name)}（${esc(nd.pref)}）</strong><span>援助金 ${fmtYen(E.destinationReward(S))}</span></div><p class="center small-note">${esc(nd.desc)}</p>`,
          buttons: [{ label: 'めざせ！', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-destchange'
        });
      }
    } else if (res.cardId === 'fukubukuro') {
      Sound.card();
      const cardsHtml = res.cards.length ? res.cards.map(c => cardMiniHtml(D.CARDS[c.cardId])).join('') : '<p class="center small-note">カードがいっぱいで、袋は空っぽだった…</p>';
      const lostHtml = res.lost ? `<p class="center small-note">カードがいっぱいで ${res.lost}枚 あふれた…</p>` : '';
      if (isCpu) {
        showToast(`🎁 ${esc(p.name)} は福袋カードで ${res.cards.length}枚 ゲット！`, 'card', { playerId: pid, dur: 1700 });
        await wait(540); if (token !== runToken) return res;
      } else {
        await openDialog({
          kicker: '🎁 福袋カード', title: 'カードを2枚引いた！', icon: '',
          bodyHtml: `<div class="drawn-cards">${cardsHtml}</div>${lostHtml}`,
          buttons: [{ label: 'やったー！', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-fuku'
        });
      }
    } else if (res.cardId === 'takarakuji') {
      Sound.coin(); renderHud(); updateOverlay();
      spawnFloater(`+${res.amount.toLocaleString()}万`, pid, 'plus');
      if (isCpu) {
        showToast(`🎫 ${esc(p.name)} の宝くじが ${fmtShortYen(res.amount)} 当たった！`, 'plus', { playerId: pid, dur: 1800 });
        await wait(560); if (token !== runToken) return res;
      } else {
        await openDialog({
          kicker: '🎫 宝くじカード', title: '大当たり！', icon: '',
          bodyHtml: `<div class="big-money">+${fmtYen(res.amount)}</div><p class="center small-note">宝くじが当たった！</p>`,
          buttons: [{ label: 'わーい！', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-lottery'
        });
      }
    } else if (res.cardId === 'oharai') {
      Sound.arrive();
      if (isCpu) {
        showToast(`🧹 ${esc(p.name)} は貧乏神を追い払った！`, 'plus', { playerId: pid, dur: 1600 });
        await wait(500); if (token !== runToken) return res;
      } else {
        await openDialog({
          kicker: '🧹 お祓いカード', title: '貧乏神を追い払った！', icon: '',
          bodyHtml: `<div class="bonbi-attack purify"><div class="ba-emoji">🧹✨</div><p>${esc(p.name)} の周りがすっきりした！<br>これで心おきなく旅ができる。</p></div>`,
          buttons: [{ label: 'ありがたい！', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-oharai'
        });
      }
    } else if (res.cardId === 'nasuri') {
      Sound.bonbi();
      const target = S.players[res.targetId];
      if (isCpu) {
        showToast(`👹 ${esc(p.name)} は ${esc(target.name)} に貧乏神を押しつけた！`, 'bonbi', { playerId: pid, dur: 2000 });
        await wait(720); if (token !== runToken) return res;
      } else {
        await openDialog({
          kicker: '👹 なすりつけカード', title: `${esc(target.name)} に押しつけた！`, icon: '',
          bodyHtml: `<div class="bonbi-attack"><div class="ba-emoji">👹➡️</div><p>貧乏神は ${esc(target.name)} にとりついた。<br>${esc(target.name)} の番が楽しみだ…。</p></div>`,
          buttons: [{ label: 'ニヤリ', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-nasuri'
        });
      }
    } else if (res.cardId === 'stop') {
      Sound.card();
      const target = S.players[res.targetId];
      if (isCpu) {
        showToast(`✋ ${esc(p.name)} は ${esc(target.name)} を1回休みにした！`, 'info', { playerId: pid, dur: 1700 });
        await wait(520); if (token !== runToken) return res;
      } else {
        await openDialog({
          kicker: '✋ ストップカード', title: `${esc(target.name)} は 1回休み！`, icon: '',
          bodyHtml: `<div class="bonbi-attack stop"><div class="ba-emoji">✋💤</div><p>${esc(target.name)} は次の番に動けない。<br>その間に差をつけよう！</p></div>`,
          buttons: [{ label: 'よし！', value: 'ok', primary: true }], dismissible: false, closeX: false, className: 'modal-stop'
        });
      }
    }
    renderHud(); updateOverlay();
    return res;
  }

  // ───────────────────────── 人間のカード操作 ─────────────────────────
  function openHandSheet() {
    if (!S || S.phase !== 'ready' || cur().cpu) return;
    const m = openCustomModal('', 'modal-sheet hand-sheet', { sheet: true, dismissible: true });
    const render = () => {
      const p = cur(); if (!p) return;
      const cards = p.hand.map(inst => {
        const def = D.CARDS[inst.cardId];
        const usable = def.kind === 'move' ? true : E.cardUsable(S, p.id, inst).ok;
        const selected = selectedCards.indexOf(inst.uid) >= 0;
        return `<button type="button" class="hcard tone-${def.tone} ${selected ? 'is-selected' : ''}" data-uid="${inst.uid}" ${def.kind === 'special' && !usable ? 'disabled' : ''}>
          <span class="hcard-top"><span class="hcard-ico">${def.icon}</span><span class="hcard-tag">${D.CARD_TONES[def.tone].label}</span></span>
          <span class="hcard-name">${def.name}</span><span class="hcard-desc">${def.desc}</span>
          <span class="hcard-cta">${def.kind === 'move' ? (selected ? '選択中 ✓' : 'えらぶ') : (usable ? '使う' : 'いまは使えない')}</span>
        </button>`;
      }).join('');
      const bonus = getSelectedMoveCards().reduce((s, c) => s + D.CARDS[c.cardId].value, 0);
      const body = p.hand.length
        ? `<div class="hand-summary"><span>持ちカード <b>${p.hand.length}</b> / ${MAX_HAND}枚</span><span>${bonus > 0 ? `進行ボーナス <b>+${bonus}マス</b>` : '進行カードは何枚でも組み合わせOK'}</span></div><div class="hand-grid">${cards}</div>`
        : `<div class="hand-empty"><div class="he-ico">🃏</div>まだカードを持っていない。<br>カード駅や福袋カードで集めよう！</div>`;
      m.card.innerHTML = `<button type="button" class="modal-x" data-close-sheet aria-label="とじる">✕</button>
        <div class="sheet-head"><div><div class="kicker">🃏 持ちカード</div><h2>${esc(p.name)} のカード</h2><p class="sub">進行カードはサイコロに加算。妨害・便利カードはその場で使える。</p></div></div>
        <div class="hand-body">${body}</div>
        <div class="hand-foot">
          <button type="button" class="btn btn-paper" data-close-sheet>とじる</button>
          <button type="button" class="btn btn-roll" data-hand-roll><span class="roll-die" aria-hidden="true">${diePipsHtml(5)}</span><span>サイコロをふる</span>${bonus > 0 ? `<span class="roll-bonus">+${bonus}</span>` : ''}</button>
        </div>`;
      bind();
    };
    const bind = () => {
      $$('[data-close-sheet]', m.card).forEach(btn => btn.addEventListener('click', () => {
        Sound.click(); closeModalDom(); renderHud();
      }));
      $$('.hcard', m.card).forEach(btn => btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const uid = Number(btn.dataset.uid);
        const p = cur(); if (!p) return;
        const inst = p.hand.find(c => c.uid === uid); if (!inst) return;
        const def = D.CARDS[inst.cardId];
        if (def.kind === 'move') {
          const i = selectedCards.indexOf(uid);
          if (i >= 0) selectedCards.splice(i, 1); else selectedCards.push(uid);
          Sound.click(); render(); renderHud();
        } else {
          const usable = E.cardUsable(S, p.id, inst);
          if (!usable.ok) { showToast(usable.reason || 'いまは使えない', 'warn'); return; }
          Sound.click();
          closeModalDom();
          humanUseSpecial(inst).catch(handleError);
        }
      }));
      const hr = m.card.querySelector('[data-hand-roll]');
      if (hr) hr.addEventListener('click', () => { Sound.click(); closeModalDom(); onHumanRoll(); });
    };
    render();
  }

  async function pickTargetDialog(pid, def) {
    const others = S.players.filter(p => p.id !== pid);
    const buttons = others.map(p => {
      const c = colorOf(p);
      return {
        value: String(p.id), className: 'btn-target',
        label: `<span class="pavatar" style="--pc:${c.main};--pci:${c.ink}">${esc(initialOf(p.name))}</span><span class="dir-main"><strong>${esc(p.name)}</strong><small>総資産 ${fmtYen(E.totalAssets(S, p.id))}${S.bonbiHolder === p.id ? ' ・ 貧乏神つき' : ''}</small></span><span class="dir-right">${def.id === 'stop' ? '1回休みに' : '貧乏神を'}<small>${def.id === 'stop' ? 'ストップ' : 'なすりつけ'}</small></span>`
      };
    });
    buttons.push({ label: 'やめる', value: 'cancel', kind: 'ghost' });
    const v = await openDialog({
      kicker: `${def.icon} ${def.name}`, title: 'だれに使う？', icon: '',
      subtitle: def.id === 'stop' ? '相手を1人えらんで、次の番を1回休みにしよう。' : '貧乏神を押しつける相手をえらぼう。',
      buttons, dismissible: true, closeX: true, className: 'modal-target'
    });
    if (v === null || v === 'cancel') return null;
    return Number(v);
  }

  async function humanUseSpecial(inst) {
    if (!S || S.phase !== 'ready') return;
    const p = cur(); if (!p || p.cpu) return;
    const def = D.CARDS[inst.cardId];
    let targetId = null;
    if (def.id === 'nasuri' || def.id === 'stop') {
      targetId = await pickTargetDialog(p.id, def);
      if (targetId === null) return;
    }
    const token = runToken;
    await useCardAction(p.id, inst, { targetId }, false, token);
    if (token !== runToken) return;
    renderHud();
  }

  // ───────────────────────── モーダル：社長カルテ ─────────────────────────
  function openPlayerSheet(pid) {
    if (!S || S.phase !== 'ready') return;
    const p = S.players[pid]; if (!p) return;
    const c = colorOf(p);
    const canSell = S.phase === 'ready' && S.current === pid && !cur().cpu;
    const details = E.incomeDetails(S, pid);
    const count = E.propertyCount(S, pid);
    const propVal = E.propertyValue(S, pid);
    const income = E.annualIncome(S, pid);
    const total = E.totalAssets(S, pid);
    const blocks = details.map(d => {
      const st = station(d.stationId);
      const rows = st.props.map((pr, i) => {
        if (E.ownerOf(S, st.id, i) !== pid) return '';
        const sellAmount = Math.floor(pr.price * 0.8);
        const inc = allDouble(d) ? pr.income * 2 : pr.income;
        return `<div class="asset-prop"><div class="ap-ico">${pr.icon}</div><div class="ap-main"><strong>${esc(pr.name)}</strong><small>価格 ${pr.price.toLocaleString('ja-JP')}万 ・ 年間収益 <b>${inc.toLocaleString('ja-JP')}万</b>${allDouble(d) ? '（×2）' : ''}</small></div>${canSell ? `<button type="button" class="btn btn-primary ap-sell" data-sell-station="${st.id}" data-sell-idx="${i}">売却 +${sellAmount.toLocaleString('ja-JP')}万</button>` : ''}</div>`;
      }).join('');
      return `<div class="asset-station"><div class="asset-station-head"><span>${st.icon}</span><span>${esc(st.name)}駅</span>${d.doubled ? '<span class="exclusive-tag">👑 独占 ×2</span>' : ''}</div>${rows}</div>`;
    }).join('');
    const badges = [];
    if (S.bonbiHolder === pid) badges.push('<span class="asset-badge">👹 貧乏神つき</span>');
    if (p.skipTurns > 0) badges.push(`<span class="asset-badge skip">💤 あと${p.skipTurns}回休み</span>`);
    if (!p.cpu) badges.push('<span class="asset-badge skip">🧑 にんげん</span>'); else badges.push('<span class="asset-badge skip">🤖 CPU</span>');
    const inner = `<button type="button" class="modal-x" data-close aria-label="とじる">✕</button>
      <div class="modal-head">
        <div class="kicker">📋 社長カルテ</div>
        <div class="asset-hero"><div class="asset-avatar" style="--pc:${c.main};--pci:${c.ink}">${esc(initialOf(p.name))}</div><div class="asset-name"><strong>${esc(p.name)}</strong><span>${esc(D.MAPS[S.mapKey].name)} ・ ${E.getCalendar(Math.min(S.turnIndex, S.totalTurns - 1)).label}</span><div class="asset-badges">${badges.join('')}</div></div></div>
      </div>
      <div class="modal-body">
        <div class="asset-stats">
          <div class="asset-stat total"><small>総資産</small><strong>${fmtShortYen(total)}</strong></div>
          <div class="asset-stat"><small>手元資金</small><strong>${fmtShortYen(p.cash)}</strong></div>
          <div class="asset-stat"><small>年間収益</small><strong>${fmtShortYen(income)}</strong></div>
        </div>
        <div class="asset-section-title"><span>持ち物件 <small>${count}件</small></span><small>物件資産 ${fmtShortYen(propVal)}</small></div>
        ${blocks || '<div class="asset-empty"><div class="ae-ico">🏢</div>まだ物件を持っていない。<br>物件駅に止まって、買ってみよう！</div>'}
        ${canSell ? '<p class="modal-note">物件は価格の80%で売却できます（自分の番のみ）。売却ボタンを押すと確認画面が開きます。</p>' : ''}
        <p class="modal-note">総資産 ＝ 手元資金 ＋ 持ち物件の価格。年間収益は3月の決算でまとめて手に入ります。</p>
      </div>`;
    const m = openCustomModal(inner, 'modal-assets', { sheet: false, dismissible: true });
    $$('[data-sell-station]', m.card).forEach(btn => btn.addEventListener('click', async () => {
      const sid = btn.dataset.sellStation, idx = Number(btn.dataset.sellIdx);
      const st = station(sid), pr = st.props[idx];
      if (!st || !pr || E.ownerOf(S, sid, idx) !== pid) return;
      const amount = Math.floor(pr.price * 0.8);
      closeModalDom();
      const ans = await openDialog({
        kicker: '💼 物件の売却', title: `「${esc(pr.name)}」を売却する？`, icon: '',
        bodyHtml: `<p class="center">売却価格は <b>${fmtYen(amount)}</b>（価格の80%）。<br>この駅の年間収益 <b>${fmtYen(pr.income)}</b> もなくなります。</p>`,
        buttons: [{ label: 'やめる', value: 'no', kind: 'ghost' }, { label: `売却する +${fmtShortYen(amount)}`, value: 'yes', primary: true }],
        dismissible: true, closeX: true, className: 'modal-confirm'
      });
      if (ans === 'yes' && S) {
        const res = E.sellProperty(S, pid, sid, idx);
        if (res.ok) {
          Sound.coin();
          log(`${p.name} は ${st.name}駅の「${pr.name}」を ${fmtYen(res.amount)} で売却した。`, 'money');
          showToast(`💼 「${esc(pr.name)}」を ${fmtShortYen(res.amount)} で売却`, 'money', { playerId: pid, dur: 1800 });
          renderHud(); updateOverlay();
        }
      }
      if (S && S.phase === 'ready') openPlayerSheet(pid);
    }));
  }
  function allDouble(d) { return !!d.doubled; }

  // ───────────────────────── モーダル：ヘルプ・記録・メニュー ─────────────────────────
  const HELP_HTML = `<div class="help-list">
    <section><h4>🎯 めざすもの</h4><p>決められた年数が終わったとき、<b>総資産（手元の現金＋物件の価格）</b>が一番多い社長の勝ち！ 最初の持ち金は1,000万円、カードを1枚持って出発します。</p></section>
    <section><h4>🎲 ターンの流れ</h4><p>サイコロをふって、出た数だけ線路を進みます。分かれ道は好きな方向へ。<b>目的地</b>にたどり着くと援助金がもらえて、新しい目的地が決まります。目的地を通り過ぎる途中でも、着いた時点でストップします。</p></section>
    <section><h4>🚉 駅の種類</h4><ul class="legend-list">
      <li><i class="lg lg-property"></i><span><b>物件駅</b>：物件を買える。3月末の決算で年間収益がもらえる。</span></li>
      <li><i class="lg lg-plus"></i><span><b>プラス駅</b>：お金がもらえる。年が進むほど金額アップ。</span></li>
      <li><i class="lg lg-minus"></i><span><b>マイナス駅</b>：お金がへる。年が進むほど金額アップ。</span></li>
      <li><i class="lg lg-card"></i><span><b>カード駅</b>：カードを1枚もらえる（手札12枚まで）。</span></li>
    </ul></section>
    <section><h4>🏢 物件と独占</h4><p>物件駅に止まったら、所持金の範囲で好きなだけ買えます。同じ駅の物件を<b>ぜんぶ買うと「独占」</b>になり、その駅の収益が2倍！ 物件は自分の番なら社長チップをタップして「社長カルテ」を開き、価格の80%で売却できます。</p></section>
    <section><h4>👹 貧乏神</h4><p>誰かが目的地に着くと、<b>新しい目的地から一番遠い社長</b>に貧乏神がとりつきます。貧乏神がついている社長の番のはじめに、お金を巻き上げられる・カードを破られる・物件を半額でたたき売られる…などのいたずらが起きます。目的地に着くか、お祓いカード・なすりつけカードで追い払いましょう。</p></section>
    <section><h4>🃏 カード</h4><p>手札は12枚まで。カード駅や福袋カードで手に入ります。<b>進行カード</b>（急行＋3、特急＋5、新幹線＋8、のぞみ＋12、はやぶさ＋18、リニア＋25）はサイコロの前に何枚でも組み合わせて使え、出た目に加算されます。<b>便利・妨害カード</b>は自分の番ならいつでもその場で使えます。</p></section>
    <section><h4>💰 3月の決算</h4><p>3月は決算月。持ち物件の年間収益がまとめて手元に入ります。年数が進むと、援助金も少しずつアップしていきます。</p></section>
    <section><h4>📱 地図の操作</h4><p>ピンチ／ホイールで拡大・縮小、ドラッグで移動。右上の＋・−・全体・📍ボタンでも操作できます。駅をタップすると駅の情報を表示します。</p></section>
  </div>`;

  function openHelp() {
    openDialog({
      kicker: '📖 あそびかた', title: '社長めぐりのルール', icon: '',
      bodyHtml: HELP_HTML, buttons: [{ label: 'とじる', value: 'ok', primary: true }],
      dismissible: true, closeX: true, className: 'modal-help'
    });
  }
  function openLog() {
    if (!S) return;
    const items = S.logs.slice().reverse().map(l => {
      const cal = E.getCalendar(Math.min(l.t, S.totalTurns - 1));
      return `<div class="log-item tone-${l.tone || 'info'}"><span class="li-date">${cal.year}年目 ${cal.month}月</span><span class="li-text">${esc(l.text)}</span></div>`;
    }).join('');
    openDialog({
      kicker: '📜 旅の記録', title: 'これまでの旅', icon: '',
      bodyHtml: `<div class="log-list">${items || '<p class="center small-note">まだ記録がありません。</p>'}</div>`,
      buttons: [{ label: 'とじる', value: 'ok', primary: true }],
      dismissible: true, closeX: true, className: 'modal-log'
    });
  }
  function menuInner() {
    const cal = E.getCalendar(Math.min(S.turnIndex, S.totalTurns - 1));
    return `<button type="button" class="modal-x" data-close aria-label="とじる">✕</button>
      <div class="modal-head"><div class="kicker">☰ メニュー</div><h2>旅の途中です</h2></div>
      <div class="modal-body">
        <div class="menu-summary"><span>${D.MAPS[S.mapKey].name}</span><span>${S.years}年</span><span>${cal.label}</span><span>${S.players.length}人</span></div>
        <div class="menu-list">
          <button type="button" class="menu-item" data-menu="help"><span class="mi-ico">📖</span>あそびかた<span class="mi-arrow">›</span></button>
          <button type="button" class="menu-item" data-menu="log"><span class="mi-ico">📜</span>旅の記録<span class="mi-arrow">›</span></button>
          <button type="button" class="menu-item danger" data-menu="title"><span class="mi-ico">🏠</span>タイトルへもどる<span class="mi-arrow">›</span></button>
        </div>
        <div class="menu-settings">
          <div class="setting-row"><span>🔊 サウンド</span><button type="button" class="toggle-pill ${settings.sound ? 'is-on' : ''}" data-toggle="sound">${settings.sound ? 'ON' : 'OFF'}</button></div>
          <div class="setting-row"><span>⏩ 演出スピード</span><div class="seg-mini"><button type="button" data-speed="normal" class="${settings.speed === 'normal' ? 'is-on' : ''}">ふつう</button><button type="button" data-speed="fast" class="${settings.speed === 'fast' ? 'is-on' : ''}">はやい</button></div></div>
        </div>
        <p class="modal-note">タイトルへもどっても、いまの番のはじめから「つづきから」で再開できます。</p>
      </div>`;
  }
  function openMenu() {
    if (!S || S.phase !== 'ready' || cur().cpu) return;
    const m = openCustomModal(menuInner(), 'modal-menu', { sheet: false, dismissible: true });
    const soundBtn = m.card.querySelector('[data-toggle="sound"]');
    if (soundBtn) soundBtn.addEventListener('click', () => {
      toggleSound();
      soundBtn.classList.toggle('is-on', settings.sound);
      soundBtn.textContent = settings.sound ? 'ON' : 'OFF';
    });
    $$('[data-speed]', m.card).forEach(btn => btn.addEventListener('click', () => {
      settings.speed = btn.dataset.speed; saveSettings(); Sound.click();
      $$('[data-speed]', m.card).forEach(b => b.classList.toggle('is-on', b.dataset.speed === settings.speed));
    }));
    $$('[data-menu]', m.card).forEach(btn => btn.addEventListener('click', async () => {
      const action = btn.dataset.menu;
      Sound.click();
      closeModalDom();
      if (action === 'help') openHelp();
      else if (action === 'log') openLog();
      else if (action === 'title') {
        const ok = await openDialog({
          kicker: '🏠 確認', title: 'タイトルへもどる？', icon: '',
          bodyHtml: '<p class="center">ここまでの進行は保存されます。<br>タイトルの「つづきから」で、この番のはじめから再開できます。</p>',
          buttons: [{ label: '旅を続ける', value: 'no', kind: 'ghost' }, { label: 'タイトルへ', value: 'yes', primary: true }],
          dismissible: true, closeX: true, className: 'modal-confirm'
        });
        if (ok === 'yes') leaveToTitle();
      }
    }));
  }

  // ───────────────────────── イベント登録・初期化 ─────────────────────────
  function bindStaticEvents() {
    // タイトル
    $('#btnNew').addEventListener('click', () => { Sound.init(); Sound.click(); openSetup(settings.lastSetup || DEFAULT_SETUP); });
    $('#btnContinue').addEventListener('click', () => { Sound.init(); Sound.click(); continueGame().catch(handleError); });
    $('#btnHowtoTitle').addEventListener('click', () => { Sound.init(); Sound.click(); openHelp(); });
    $('#btnSoundTitle').addEventListener('click', () => { toggleSound(); });
    $('#btnSound').addEventListener('click', () => { toggleSound(); });
    // 設定
    bindSetupEvents();
    // ヘッダー
    $('#btnMenu').addEventListener('click', () => { if (!S || S.phase !== 'ready' || cur().cpu) return; Sound.click(); openMenu(); });
    // 目的地バー
    $('#destBar').addEventListener('click', () => {
      if (!S || activeModal) return;
      Sound.click();
      const id = S.destination.id;
      focusStation(id, Math.max(getFocusRel(id), Math.min(cam.rel, 5.4)), 340);
      showToast(`🚩 目的地：${esc(station(id).name)}（援助金 ${fmtShortYen(E.destinationReward(S))}）`, 'info', { dur: 1500 });
    });
    // 地図コントロール
    $('#btnZoomIn').addEventListener('click', () => { if (!S || activeModal || !baseView) return; Sound.click(); tweenCamera({ cx: cam.cx, cy: cam.cy, rel: cam.rel * 1.4 }, 220); });
    $('#btnZoomOut').addEventListener('click', () => { if (!S || activeModal || !baseView) return; Sound.click(); tweenCamera({ cx: cam.cx, cy: cam.cy, rel: cam.rel / 1.4 }, 220); });
    $('#btnFit').addEventListener('click', () => { if (!S || activeModal || !baseView) return; Sound.click(); tweenCamera({ cx: baseView.x + baseView.w / 2, cy: baseView.y + baseView.h / 2, rel: 1 }, 330); });
    $('#btnLocate').addEventListener('click', () => { if (!S || activeModal || !baseView) return; Sound.click(); const p = cur(); if (p) focusStation(p.pos, getFocusRel(p.pos), 330); });
    // プレイヤーチップ
    $('#playersRow').addEventListener('click', e => {
      const btn = e.target.closest('.pchip'); if (!btn) return;
      if (!S || S.phase !== 'ready') { if (S) showToast('いまは開けません。自分の番になってから見てね', 'info', { dur: 1400 }); return; }
      Sound.click(); openPlayerSheet(Number(btn.dataset.pid));
    });
    // アクションボタン
    $('#btnCards').addEventListener('click', () => { if (!S || S.phase !== 'ready' || cur().cpu) return; Sound.click(); openHandSheet(); });
    $('#btnRoll').addEventListener('click', () => { if (!S || S.phase !== 'ready' || cur().cpu) return; Sound.click(); onHumanRoll(); });
    // 地図ジェスチャー
    const vp = $('#mapViewport');
    vp.addEventListener('pointerdown', onPointerDown);
    vp.addEventListener('pointermove', onPointerMove);
    vp.addEventListener('pointerup', onPointerUp);
    vp.addEventListener('pointercancel', onPointerUp);
    vp.addEventListener('wheel', onWheel, { passive: false });
    // 結果画面
    $('#btnAgain').addEventListener('click', () => {
      if (!S) return; Sound.click();
      const config = setupFromState(S);
      startNewGame(config).catch(handleError);
    });
    $('#btnResultSetup').addEventListener('click', () => { Sound.click(); const config = S ? setupFromState(S) : settings.lastSetup; openSetup(config || settings.lastSetup || DEFAULT_SETUP); });
    $('#btnResultTitle').addEventListener('click', () => { Sound.click(); backToTitleFromResult(); });
    // キーボード
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && activeModal && activeModal.dismissible) { if (activeModal.dismiss) activeModal.dismiss(); }
    });
    // 最初のタップで音を有効化
    document.addEventListener('pointerdown', () => Sound.init(), { passive: true });
    // 初期フォーカス・リサイズ
    let resizeTimer = 0;
    const onResize = () => {
      if (!S || !mapInfo || !baseView) return;
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (!S || !mapInfo || !baseView) return;
        const vpEl = $('#mapViewport'); const r = vpEl.getBoundingClientRect();
        if (r.width < 5 || r.height < 5) return;
        const old = baseView;
        const fx = (cam.cx - old.x) / old.w, fy = (cam.cy - old.y) / old.h;
        computeBaseView();
        if (!baseView) return;
        cam.cx = baseView.x + fx * baseView.w; cam.cy = baseView.y + fy * baseView.h;
        // カメラ移動中なら中断せず、そのまま目標へ向かわせる
        clampCam(); applyCamera();
      });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(onResize);
      ro.observe($('#mapViewport'));
    }
  }

  function init() {
    loadSettings();
    $('#rollDie').innerHTML = diePipsHtml(5);
    bindStaticEvents();
    refreshTitle();
    if (/[?&]debug=1/.test(location.search)) {
      window.__meguriDebug = {
        state: () => S,
        cam: () => ({ cam: Object.assign({}, cam), base: baseView ? Object.assign({}, baseView) : null, labelMin: Object.assign({}, labelMin) }),
        activeModal: () => (activeModal ? activeModal.kind : null),
        focus: (id, rel, dur) => focusStation(id, rel, dur)
      };
    }
    // PWA（対応ブラウザのみ）
    if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
