(function () {
  'use strict';

  /* ======================================================================
     SiPasti prototype behaviour
     Scripted demo data: every flow step works locally inside the handset.
     ====================================================================== */

  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  const byId = function (id) { return document.getElementById(id); };

  const phoneContent = $('.phone-content');
  const phoneScreen = $('.phone-screen');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- cancellable timers ---------- */
  const pendingTimers = new Set();
  function later(fn, ms) {
    const id = setTimeout(function () {
      pendingTimers.delete(id);
      fn();
    }, ms);
    pendingTimers.add(id);
    return id;
  }
  function clearPendingTimers() {
    pendingTimers.forEach(function (id) { clearTimeout(id); });
    pendingTimers.clear();
  }

  /* ---------- state ---------- */
  const PRODUCT_SHOPEE = { name: 'Charger GaN 65W 3 Port Fast Charging', price: 'Rp189.000', source: 'Shopee' };
  const PRODUCT_TOKOPEDIA = { name: 'Charger GaN 65W Portable', price: 'Rp129.000', source: 'Tokopedia' };
  const EXAMPLE_PROMPT = 'Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu.';
  const EXAMPLE_ANSWER = 'Lenovo IdeaPad 3, HP Samsung A54';
  const RESEARCH_STEPS = [
    'Mengenali produk & model',
    'Membaca spesifikasi',
    'Membaca ulasan',
    'Mencari alternatif ≤ Rp350rb'
  ];
  const QUICK_REPLIES = [
    { text: 'Ada yang lebih murah?', icon: 'i-tag' },
    { text: 'Aman buat kerja berat?', icon: 'i-help' }
  ];

  const state = {
    view: 'onboarding',
    ob: 1,
    perms: { overlay: false, screen: false },
    sheet: null,            // null | 'check'
    step: null,             // new | d1 | d2 | d3 | d4 | d5 (chat phases)
    checkMode: 'overlay',   // overlay (bottom sheet dari bubble) | full (fallback)
    product: PRODUCT_SHOPEE,
    userText: '',
    enterD1Extra: false,
    attach: false,
    pending: false,
    focusReturn: null
  };

  const chatThread = byId('chatThread');
  const chatInput = byId('chatInput');
  const chatSend = byId('chatSend');
  const chatAttachRow = byId('chatAttachRow');
  const chatSub = byId('chatSub');

  /* ======================================================================
     Views
     ====================================================================== */
  function setView(name) {
    state.view = name;
    clearPendingTimers();
    $$('.view').forEach(function (view) {
      view.hidden = view.dataset.view !== name;
    });
    const market = name === 'marketplace';
    byId('marketBottom').hidden = !market;
    byId('bubble').hidden = !market;
    phoneContent.scrollTop = 0;
    if (name === 'settings') renderSettings();
    if (market) requestAnimationFrame(placeBubbleInitial);
  }

  /* ======================================================================
     Onboarding
     ====================================================================== */
  function showObStep(n) {
    state.ob = n;
    $$('[data-ob]').forEach(function (step) {
      step.hidden = Number(step.dataset.ob) !== n;
    });
    if (n === 2) {
      byId('ob2Note').hidden = true;
      const btn = byId('ob2Activate');
      btn.disabled = false;
      btn.textContent = 'Aktifkan izin';
    }
    if (n === 3) {
      byId('ob3Note').hidden = true;
      const btn = byId('ob3Activate');
      btn.disabled = false;
      btn.textContent = 'Aktifkan';
    }
    phoneContent.scrollTop = 0;
  }

  byId('ob1Next').addEventListener('click', function () { showObStep(2); });
  byId('ob2Back').addEventListener('click', function () { clearPendingTimers(); showObStep(1); });
  byId('ob3Back').addEventListener('click', function () { clearPendingTimers(); showObStep(2); });
  byId('ob4Back').addEventListener('click', function () { clearPendingTimers(); showObStep(3); });

  byId('ob2Activate').addEventListener('click', function () {
    clearPendingTimers();
    state.perms.overlay = true;
    byId('ob2Note').hidden = false;
    const btn = byId('ob2Activate');
    btn.disabled = true;
    btn.textContent = 'Izin overlay aktif';
    later(function () { showObStep(3); }, reduced ? 0 : 650);
  });

  byId('ob3Activate').addEventListener('click', function () {
    clearPendingTimers();
    state.perms.screen = true;
    byId('ob3Note').hidden = false;
    const btn = byId('ob3Activate');
    btn.disabled = true;
    btn.textContent = 'Izin baca layar aktif';
    later(function () { showObStep(4); }, reduced ? 0 : 650);
  });

  byId('ob4Start').addEventListener('click', function () { setView('home'); });

  function bindHelp(toggleId, bodyId) {
    const toggle = byId(toggleId);
    const body = byId(bodyId);
    toggle.addEventListener('click', function () {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      body.hidden = open;
    });
  }
  bindHelp('ob3HelpToggle', 'ob3Help');
  bindHelp('settingsHelpToggle', 'settingsHelp');

  /* ======================================================================
     Beranda + Pengaturan
     ====================================================================== */
  function renderSettings() {
    byId('setOverlayState').textContent = state.perms.overlay ? 'Aktif' : 'Belum aktif';
    byId('setScreenState').textContent = state.perms.screen ? 'Aktif' : 'Belum aktif';
    byId('swOverlay').setAttribute('aria-checked', state.perms.overlay ? 'true' : 'false');
    byId('swScreen').setAttribute('aria-checked', state.perms.screen ? 'true' : 'false');
  }

  function classifyLink(raw) {
    const low = String(raw || '').toLowerCase();
    if (low.indexOf('tokopedia') !== -1) return 'tokopedia';
    if (low.indexOf('shopee') !== -1) return 'shopee';
    return null;
  }

  function detectProductLink(raw) {
    const text = String(raw || '');
    if (!/(https?:\/\/|www\.)/i.test(text) && !/(shopee|tokopedia)\.[a-z]+/i.test(text)) return null;
    return classifyLink(text);
  }

  byId('homeSettings').addEventListener('click', function () { setView('settings'); });
  byId('homeChat').addEventListener('click', function () {
    state.product = null;
    state.enterD1Extra = false;
    state.userText = '';
    openCheck('new', byId('homeChat'), 'full');
  });
  byId('homeRecent').addEventListener('click', function () {
    state.product = PRODUCT_SHOPEE;
    state.enterD1Extra = false;
    state.userText = EXAMPLE_PROMPT;
    openCheck('d4', byId('homeRecent'), 'full');
  });
  byId('homeTry').addEventListener('click', function () { setView('marketplace'); });
  byId('settingsBack').addEventListener('click', function () { setView('home'); });
  byId('swOverlay').addEventListener('click', function () {
    state.perms.overlay = !state.perms.overlay;
    renderSettings();
  });
  byId('swScreen').addEventListener('click', function () {
    state.perms.screen = !state.perms.screen;
    renderSettings();
  });

  /* ======================================================================
     Overlay layer helpers
     ====================================================================== */
  let layerHideTimer = null;

  function openLayer() {
    const layer = byId('layer');
    clearTimeout(layerHideTimer);
    layer.hidden = false;
    requestAnimationFrame(function () { layer.classList.add('is-open'); });
  }

  function closeLayer() {
    clearPendingTimers();
    clearTimeout(layerHideTimer);
    const layer = byId('layer');
    layer.classList.remove('is-open');
    const finish = function () {
      layer.hidden = true;
      byId('checkSheet').hidden = true;
      state.sheet = null;
      state.step = null;
      state.pending = false;
      state.attach = false;
      chatInput.disabled = false;
      chatAttachRow.hidden = true;
      const retryNote = byId('d5RetryNote');
      if (retryNote) retryNote.hidden = true;
    };
    if (reduced) finish();
    else layerHideTimer = setTimeout(finish, 250);

    const target = state.focusReturn;
    requestAnimationFrame(function () {
      if (target && document.contains(target) && !target.closest('[hidden]') && target.offsetParent !== null) {
        target.focus();
      } else if (state.view === 'marketplace') {
        byId('bubble').focus();
      } else if (state.view === 'home') {
        byId('homeChat').focus();
      }
    });
  }

  /* ======================================================================
     Check chat: full-screen conversation, inline research, result, link cards
     ====================================================================== */
  function openCheck(step, trigger, mode) {
    clearPendingTimers();
    state.sheet = 'check';
    state.pending = false;
    state.checkMode = mode === 'full' ? 'full' : 'overlay';
    const sheet = byId('checkSheet');
    sheet.classList.toggle('sheet--full', state.checkMode === 'full');
    sheet.classList.toggle('sheet--overlay', state.checkMode === 'overlay');
    sheet.setAttribute('data-mode', state.checkMode);
    if (trigger) state.focusReturn = trigger;
    sheet.hidden = false;
    openLayer();
    setCheckStep(step);
  }

  function setCheckStep(step) {
    clearPendingTimers();
    state.step = step;
    state.pending = false;
    state.attach = false;
    chatInput.disabled = false;
    chatInput.value = '';
    chatInput.style.height = '44px';
    chatAttachRow.hidden = true;
    hideQuickReplies();
    chatThread.innerHTML = '';
    chatSub.textContent = productSub();
    if (step === 'new') renderChatBlank();
    else if (step === 'd1') renderChatStart();
    else if (step === 'd2') renderChatClarify();
    else if (step === 'd3') renderChatResearchThenResult();
    else if (step === 'd4' || step === 'done') { state.step = 'd4'; renderChatResult(); }
    else if (step === 'd5') renderChatInsufficient();
    updateChatComposer();
    focusChatSheet();
  }

  function focusChatSheet() {
    if (byId('layer').hidden || state.sheet !== 'check') return;
    const sheet = byId('checkSheet');
    try { sheet.focus({ preventScroll: true }); } catch (err) { sheet.focus(); }
  }

  function isCheckOpen() {
    return state.sheet === 'check' && !byId('checkSheet').hidden;
  }

  function productLine() {
    return state.product.name + ' · ' + state.product.price + ' di ' + state.product.source + '.';
  }

  function productSub() {
    return state.product ? state.product.name + ' · ' + state.product.source : 'Cek cocok sebelum beli';
  }

  function scrollChat() {
    chatThread.scrollTop = chatThread.scrollHeight;
  }

  function chatAvatar() {
    const avatar = document.createElement('span');
    avatar.className = 'msg-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.innerHTML = '<svg viewBox="0 0 1280 1280"><g transform="translate(18 -25)"><path fill="currentColor" fill-rule="evenodd" d="M378 401C378 267 485 160 623 160C761 160 868 267 868 401H880C981 401 1050 473 1060 585L1088 858C1101 992 1023 1076 887 1076H430C409 1076 397 1080 379 1091L258 1165C233 1180 209 1161 219 1133L247 1050C178 1016 147 955 156 858L184 585C194 473 263 401 364 401ZM473 401H773C773 315 709 249 623 249C537 249 473 315 473 401Z"/><path style="fill: var(--md-sys-color-on-primary)" d="M355 796C302 722 409 644 469 721C499 760 540 796 561 796C595 796 719 636 822 548C891 488 978 585 906 643C789 741 688 880 611 920C526 964 418 883 355 796Z"/></g></svg>';
    return avatar;
  }

  function appendAgentMessage(lines) {
    const row = document.createElement('div');
    row.className = 'msg-row msg-row--agent';
    row.appendChild(chatAvatar());
    const bubble = document.createElement('div');
    bubble.className = 'msg msg-agent';
    (Array.isArray(lines) ? lines : [lines]).forEach(function (part) {
      const p = document.createElement('p');
      if (typeof part === 'string') {
        p.textContent = part;
      } else {
        if (part.strong) {
          const strong = document.createElement('strong');
          strong.textContent = part.strong;
          p.appendChild(strong);
        }
        if (part.text) p.appendChild(document.createTextNode(part.text));
      }
      bubble.appendChild(p);
    });
    row.appendChild(bubble);
    chatThread.appendChild(row);
    scrollChat();
    return row;
  }

  function appendUserMessage(text, photo) {
    const row = document.createElement('div');
    row.className = 'msg-row msg-row--user';
    const bubble = document.createElement('div');
    bubble.className = 'msg msg-user';
    const p = document.createElement('p');
    p.textContent = text || (photo ? 'Foto label terkirim (simulasi demo).' : '');
    bubble.appendChild(p);
    if (photo && text) {
      const file = document.createElement('span');
      file.className = 'msg-photo';
      file.innerHTML = '<svg class="od-icon" viewBox="0 0 24 24" style="--od-icon-size:18px" aria-hidden="true"><use href="#i-photo"></use></svg>';
      const label = document.createElement('span');
      label.textContent = 'foto-label.jpg';
      file.appendChild(label);
      bubble.appendChild(file);
    }
    row.appendChild(bubble);
    chatThread.appendChild(row);
    scrollChat();
    return row;
  }

  function appendSuggestChip() {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.id = 'd1Example';
    chip.className = 'suggest-chip';
    chip.innerHTML = '<svg class="od-icon" viewBox="0 0 24 24" style="--od-icon-size:20px" aria-hidden="true"><use href="#i-bubble"></use></svg><span>Contoh: charger buat laptop &amp; HP, budget 350rb</span>';
    chip.addEventListener('click', function () {
      if (state.pending || chatInput.disabled) return;
      chip.hidden = true;
      chatInput.value = EXAMPLE_PROMPT;
      chatInput.style.height = '44px';
      updateChatComposer();
      sendChat();
    });
    chatThread.appendChild(chip);
    scrollChat();
  }

  function hideSuggestChip() {
    const chip = byId('d1Example');
    if (chip) chip.hidden = true;
  }

  function hideQuickReplies() {
    const wrap = byId('quickReplies');
    if (wrap) wrap.hidden = true;
  }

  function renderChatBlank() {
    chatInput.placeholder = 'Tempel link atau tulis pertanyaan…';
    appendAgentMessage('Tempel link produk Shopee atau Tokopedia, atau ceritakan produk yang mau kamu cek.');
  }

  function renderChatStart() {
    chatInput.placeholder = 'Ceritain kondisi kamu…';
    appendAgentMessage([
      productLine(),
      'Mau cek cocok buat apa? Ceritain kondisi atau barang kamu, atau kirim foto.'
    ]);
    if (state.enterD1Extra) appendAgentMessage('Boleh kirim foto label atau tulis info produknya? Aku cek lagi setelah itu.');
    else appendSuggestChip();
  }

  function renderChatClarify() {
    chatInput.placeholder = 'Ketik jawabanmu…';
    appendAgentMessage([
      productLine(),
      'Mau cek cocok buat apa? Ceritain kondisi atau barang kamu, atau kirim foto.'
    ]);
    appendUserMessage(state.userText || EXAMPLE_PROMPT, false);
    appendAgentMessage('Boleh tahu tipe laptop dan HP kamu? Foto label di bawah laptop juga boleh.');
  }

  function renderChatResearchThenResult() {
    chatInput.placeholder = 'Ketik jawabanmu…';
    appendAgentMessage([
      productLine(),
      'Mau cek cocok buat apa? Ceritain kondisi atau barang kamu, atau kirim foto.'
    ]);
    appendUserMessage(state.userText || EXAMPLE_PROMPT, false);
    appendAgentMessage('Boleh tahu tipe laptop dan HP kamu? Foto label di bawah laptop juga boleh.');
    appendUserMessage(EXAMPLE_ANSWER, false);
    startResearch();
  }

  function renderChatResult() {
    chatInput.placeholder = 'Tanya lagi soal charger ini…';
    appendAgentMessage([
      productLine(),
      'Mau cek cocok buat apa? Ceritain kondisi atau barang kamu, atau kirim foto.'
    ]);
    appendUserMessage(state.userText || EXAMPLE_PROMPT, false);
    appendAgentMessage('Boleh tahu tipe laptop dan HP kamu? Foto label di bawah laptop juga boleh.');
    appendUserMessage(EXAMPLE_ANSWER, false);
    appendCompletedSteps();
    appendFinalAnswer();
    appendAlternatives();
    state.step = 'd4';
  }

  function renderChatInsufficient() {
    chatInput.placeholder = 'Tambah info produk…';
    appendAgentMessage([
      'Aku belum bisa memastikan produk ini cocok.',
      'Ulasan pembeli belum bisa dibaca dan sebagian spesifikasi belum terbaca.'
    ]);
    const actions = document.createElement('div');
    actions.className = 'chat-actions';
    actions.innerHTML = `
      <div class="retry-note" id="d5RetryNote" role="status" hidden>
        <span class="work-spin" aria-hidden="true"></span>
        <span>Mencoba lagi membaca ulasan…</span>
      </div>
      <button class="btn btn-primary btn-block" id="d5InfoBtn" type="button">Kirim foto atau ketik info</button>
      <div class="d5-actions">
        <button class="btn btn-outline" id="d5PasteBtn" type="button">Tempel link lain</button>
        <button class="btn btn-text" id="d5RetryBtn" type="button">Coba lagi</button>
      </div>
    `;
    chatThread.appendChild(actions);
    scrollChat();

    byId('d5InfoBtn').addEventListener('click', function () {
      const btn = byId('d5InfoBtn');
      if (btn.disabled) return;
      btn.disabled = true;
      appendAgentMessage('Kirim foto label atau tulis info produknya. Aku cek lagi setelah itu.');
      chatInput.placeholder = 'Tulis info produk…';
      chatInput.focus();
    });
    byId('d5PasteBtn').addEventListener('click', function () { promptNewLink(); });
    byId('d5RetryBtn').addEventListener('click', function () {
      const retry = byId('d5RetryBtn');
      if (!retry || retry.disabled) return;
      setD5Busy(true);
      later(function () {
        if (!isCheckOpen() || state.step !== 'd5') return;
        const note = byId('d5RetryNote');
        if (note) note.hidden = true;
        ['d5InfoBtn', 'd5PasteBtn', 'd5RetryBtn'].forEach(function (id) {
          const el = byId(id);
          if (el) el.disabled = true;
        });
        startResearch();
      }, reduced ? 0 : 1500);
    });
  }

  /* ---------- chat helpers: send + composer ---------- */
  function updateChatComposer() {
    const hasText = chatInput.value.trim().length > 0;
    chatSend.disabled = state.pending || chatInput.disabled || !(hasText || state.attach);
    autosize(chatInput);
  }

  function autosize(el) {
    el.style.height = '44px';
    if (el.value) {
      el.style.height = 'auto';
      el.style.height = Math.min(Math.max(el.scrollHeight, 44), 88) + 'px';
    }
  }

  function setChatAttach(on) {
    state.attach = on;
    chatAttachRow.hidden = !on;
    updateChatComposer();
  }

  function sendChat() {
    if (state.pending || chatInput.disabled) return;
    const text = chatInput.value.trim();
    const photo = state.attach;
    if (!text && !photo) return;
    const shown = text || 'Foto label terkirim (simulasi demo).';
    chatInput.value = '';
    autosize(chatInput);
    setChatAttach(false);
    hideSuggestChip();
    hideQuickReplies();
    appendUserMessage(shown, photo);
    updateChatComposer();

    const linkKind = detectProductLink(text);
    if (state.step === 'new') {
      if (!linkKind) {
        state.pending = true;
        updateChatComposer();
        later(function () {
          if (!isCheckOpen() || state.step !== 'new') return;
          state.pending = false;
          appendAgentMessage('Aku perlu link produknya dulu. Tempel link Shopee atau Tokopedia, ya.');
          updateChatComposer();
          chatInput.focus();
        }, reduced ? 0 : 350);
        return;
      }
      state.product = linkKind === 'tokopedia' ? PRODUCT_TOKOPEDIA : PRODUCT_SHOPEE;
      state.enterD1Extra = false;
      state.userText = '';
      chatSub.textContent = productSub();
      if (linkKind === 'tokopedia') {
        state.step = 'd5';
        renderChatInsufficient();
        updateChatComposer();
        return;
      }
      state.pending = true;
      chatInput.placeholder = 'Sedang melihat produk…';
      updateChatComposer();
      later(function () {
        if (!isCheckOpen() || state.step !== 'new') return;
        state.pending = false;
        state.step = 'd1';
        chatInput.placeholder = 'Ceritain kondisi kamu…';
        appendAgentMessage([
          productLine(),
          'Mau cek cocok buat apa? Ceritain kondisi atau barang kamu, atau kirim foto.'
        ]);
        updateChatComposer();
        chatInput.focus();
      }, reduced ? 0 : 350);
      return;
    }
    if (state.step === 'd5' && linkKind) {
      state.product = linkKind === 'tokopedia' ? PRODUCT_TOKOPEDIA : PRODUCT_SHOPEE;
      state.enterD1Extra = false;
      state.userText = '';
      setCheckStep(linkKind === 'tokopedia' ? 'd5' : 'd1');
      return;
    }

    if (state.step === 'd1') {
      state.userText = shown;
      state.enterD1Extra = false;
      state.step = 'd2';
      state.pending = true;
      updateChatComposer();
      later(function () {
        if (!isCheckOpen()) return;
        state.pending = false;
        chatInput.placeholder = 'Ketik jawabanmu…';
        appendAgentMessage('Boleh tahu tipe laptop dan HP kamu? Foto label di bawah laptop juga boleh.');
        updateChatComposer();
        chatInput.focus();
      }, reduced ? 0 : 350);
      return;
    }
    if (state.step === 'd2') {
      startResearch();
      return;
    }
    if (state.step === 'd4') {
      state.pending = true;
      updateChatComposer();
      later(function () {
        if (!isCheckOpen()) return;
        state.pending = false;
        appendAgentMessage(followReply(shown));
        updateChatComposer();
      }, reduced ? 0 : 420);
      return;
    }
    if (state.step === 'd5') {
      startResearch();
    }
  }

  function appendChatSteps() {
    const list = document.createElement('ol');
    list.className = 'chat-steps';
    list.id = 'chatSteps';
    list.setAttribute('aria-label', 'Proses mengecek produk');
    chatThread.appendChild(list);
    scrollChat();
    return list;
  }

  function addResearchStep(list, label) {
    const li = document.createElement('li');
    li.className = 'chat-step is-running';
    const ind = document.createElement('span');
    ind.className = 'chat-step__ind';
    ind.setAttribute('aria-hidden', 'true');
    ind.innerHTML = '<span class="work-spin"></span>';
    const text = document.createElement('span');
    text.textContent = label;
    li.appendChild(ind);
    li.appendChild(text);
    list.appendChild(li);
    scrollChat();
    return li;
  }

  function completeResearchStep(li) {
    li.classList.remove('is-running');
    li.classList.add('is-done');
    const ind = li.querySelector('.chat-step__ind');
    if (ind) ind.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"></use></svg>';
    scrollChat();
  }

  function appendCompletedSteps() {
    const list = appendChatSteps();
    RESEARCH_STEPS.forEach(function (label) {
      const li = addResearchStep(list, label);
      completeResearchStep(li);
    });
  }

  function startResearch() {
    clearPendingTimers();
    state.step = 'd3';
    state.pending = true;
    chatInput.disabled = true;
    chatInput.placeholder = 'Sedang mengecek…';
    updateChatComposer();
    const list = appendChatSteps();
    if (reduced) {
      RESEARCH_STEPS.forEach(function (label) {
        const li = addResearchStep(list, label);
        completeResearchStep(li);
      });
      finishResearch();
      return;
    }
    let index = 0;
    function nextStep() {
      if (!isCheckOpen() || state.step !== 'd3') return;
      if (index >= RESEARCH_STEPS.length) { finishResearch(); return; }
      const li = addResearchStep(list, RESEARCH_STEPS[index]);
      later(function () {
        if (!isCheckOpen() || state.step !== 'd3') return;
        completeResearchStep(li);
        index += 1;
        later(nextStep, 120);
      }, 420);
    }
    later(nextStep, 120);
  }

  function finishResearch() {
    if (!isCheckOpen() || state.step !== 'd3') return;
    state.pending = false;
    state.step = 'd4';
    chatInput.disabled = false;
    chatInput.placeholder = 'Tanya lagi soal charger ini…';
    appendFinalAnswer();
    appendAlternatives();
    updateChatComposer();
    scrollChat();
  }

  function appendFinalAnswer() {
    appendAgentMessage([
      {
        strong: 'Cocok, tapi ada keterbatasan.',
        text: ' Charger ini memberi 65W saat dipakai sendirian, tapi turun ke 45W saat laptop & HP ikut dicolok bersamaan. Laptop berpotensi tetap berkurang baterainya saat kerja berat.'
      },
      'Aku cek dari 4 spek dan 128 ulasan. Asumsi: laptop diisi sambil dipakai kerja ringan. Data produk dan ulasan ini simulasi demo.',
      'Kalau mau yang lebih aman buat laptop dan HP sekaligus, ini 2 alternatif dalam budget Rp350rb:'
    ]);
  }

  function appendAlternatives() {
    const list = document.createElement('div');
    list.className = 'alt-list';
    list.id = 'altList';
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', 'Alternatif produk');
    [
      {
        name: 'UGREEN Nexode 100W 2C1A',
        price: 'Rp345.000',
        reason: 'Stabil 65W + 30W saat laptop & HP dicolok bersamaan.',
        source: 'Pilihan utama · Shopee',
        store: 'Shopee',
        img: 'assets/img/charger-ugreen-100w.svg',
        alt: 'Ilustrasi UGREEN Nexode 100W'
      },
      {
        name: 'Charger GaN 100W 2C1A',
        price: 'Rp319.000',
        reason: 'Daya 100W total dengan harga lebih murah.',
        source: 'Simulasi demo · Shopee',
        store: 'Shopee',
        img: 'assets/img/charger-gan-100w.svg',
        alt: 'Ilustrasi Charger GaN 100W'
      }
    ].forEach(function (item) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'alt-card';
      card.setAttribute('role', 'listitem');
      card.dataset.name = item.name;
      card.innerHTML = `
        <span class="alt-thumb"><img alt="" width="128" height="128" loading="lazy"></span>
        <span class="alt-body">
          <span class="alt-top">
            <span class="alt-name"></span>
            <span class="alt-price od-nowrap"></span>
          </span>
          <span class="alt-reason"></span>
          <span class="alt-foot">
            <span class="alt-source"></span>
            <span class="alt-open">
              <svg class="od-icon" viewBox="0 0 24 24" style="--od-icon-size:14px" aria-hidden="true"><use href="#i-external"></use></svg>
              <span>Buka di Shopee</span>
            </span>
          </span>
        </span>
      `;
      const img = card.querySelector('img');
      img.src = item.img;
      img.alt = item.alt;
      card.querySelector('.alt-name').textContent = item.name;
      card.querySelector('.alt-price').textContent = item.price;
      card.querySelector('.alt-reason').textContent = item.reason;
      card.querySelector('.alt-source').textContent = item.source;
      card.addEventListener('click', function () {
        showSnackbar('Di app asli, halaman ' + item.name + ' di ' + item.store + ' akan terbuka. Pembayaran tetap di ' + item.store + '. (Simulasi demo)');
      });
      list.appendChild(card);
    });
    chatThread.appendChild(list);
    scrollChat();
    appendQuickReplies();
  }

  function appendQuickReplies() {
    const wrap = byId('quickReplies');
    if (!wrap) return;
    wrap.innerHTML = '';
    QUICK_REPLIES.forEach(function (item) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-reply';
      btn.innerHTML = '<svg class="od-icon" viewBox="0 0 24 24" style="--od-icon-size:16px" aria-hidden="true"><use href="#' + item.icon + '"></use></svg><span></span>';
      btn.querySelector('span').textContent = item.text;
      btn.addEventListener('click', function () {
        if (state.pending || chatInput.disabled) return;
        hideQuickReplies();
        chatInput.value = item.text;
        chatInput.style.height = '44px';
        updateChatComposer();
        sendChat();
      });
      wrap.appendChild(btn);
    });
    wrap.hidden = false;
    wrap.scrollLeft = 0;
    scrollChat();
  }

  function followReply(text) {
    const t = text.toLowerCase();
    if (t.indexOf('murah') !== -1) {
      return 'Alternatif paling murah di daftar ini Rp319.000 (Charger GaN 100W). Charger asli Rp189.000 memang lebih murah, tapi dayanya turun ke 45W saat laptop + HP dicolok bersamaan. Aku belum menemukan alternatif 100W di bawah Rp319.000 (simulasi demo).';
    }
    if (t.indexOf('garansi') !== -1) {
      return 'Halaman produk ini belum mencantumkan info garansi (simulasi demo). Coba cek bagian deskripsi toko sebelum membeli.';
    }
    if (t.indexOf('berat') !== -1 || t.indexOf('lama') !== -1) {
      return 'Untuk kerja berat sambil diisi, batas 45W itu yang perlu diwaspadai. Kalau sering dipakai begini, alternatif 100W lebih aman.';
    }
    if (t.indexOf('hp') !== -1 || t.indexOf('laptop') !== -1) {
      return 'Untuk laptop + HP bersamaan, dayanya turun ke 45W. Alternatif 100W di atas bisa memberi 65W + 30W sekaligus.';
    }
    return 'Aku catat. Untuk skenario laptop + HP bersamaan, keterbatasan 45W tetap hal utama yang perlu dipertimbangkan.';
  }

  /* ---------- D5 helpers ---------- */
  function promptNewLink() {
    ['d5InfoBtn', 'd5PasteBtn', 'd5RetryBtn'].forEach(function (id) {
      const el = byId(id);
      if (el) el.disabled = true;
    });
    state.product = null;
    state.step = 'new';
    chatSub.textContent = productSub();
    chatInput.placeholder = 'Tempel link produk…';
    appendAgentMessage('Tempel link produk lain di kolom chat, ya.');
    updateChatComposer();
    chatInput.focus();
    scrollChat();
  }

  function setD5Busy(busy) {
    ['d5InfoBtn', 'd5PasteBtn', 'd5RetryBtn'].forEach(function (id) {
      const el = byId(id);
      if (el) el.disabled = busy;
    });
    const note = byId('d5RetryNote');
    if (note) note.hidden = !busy;
  }

  /* ---------- events: chat composer ---------- */
  chatInput.addEventListener('input', updateChatComposer);
  chatInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChat();
    }
  });
  chatSend.addEventListener('click', sendChat);
  byId('chatPhotoBtn').addEventListener('click', function () { setChatAttach(true); });
  $$('[data-remove-attach]').forEach(function (btn) {
    btn.addEventListener('click', function () { setChatAttach(false); });
  });

  /* ======================================================================
     Snackbar
     ====================================================================== */
  let snackTimer = null;
  function showSnackbar(text) {
    const el = byId('snackbar');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(snackTimer);
    snackTimer = setTimeout(function () { el.hidden = true; }, 3000);
  }

  /* ======================================================================
     Bubble overlay: drag + tap
     ====================================================================== */
  const BUBBLE = 56;
  const MARKET_BAR = 56;

  function screenMetrics() {
    const cs = getComputedStyle(phoneScreen);
    const safeTop = parseFloat(cs.getPropertyValue('--phone-safe-top')) || 52;
    const safeBottom = parseFloat(cs.getPropertyValue('--phone-safe-bottom')) || 28;
    const W = phoneScreen.clientWidth || 412;
    const H = phoneScreen.clientHeight || 915;
    return { W: W, H: H, safeTop: safeTop, safeBottom: safeBottom };
  }

  function clampBubble(x, y) {
    const m = screenMetrics();
    const reserve = MARKET_BAR + m.safeBottom + 10;
    const minX = 8;
    const maxX = m.W - BUBBLE - 8;
    const minY = m.safeTop + 8;
    const maxY = Math.max(minY, m.H - reserve - BUBBLE);
    return {
      x: Math.min(Math.max(x, minX), maxX),
      y: Math.min(Math.max(y, minY), maxY)
    };
  }

  function placeBubbleInitial() {
    const bubble = byId('bubble');
    if (bubble.hidden) return;
    const m = screenMetrics();
    const pos = clampBubble(m.W - BUBBLE - 12, Math.round(m.H * 0.56));
    bubble.style.left = pos.x + 'px';
    bubble.style.top = pos.y + 'px';
    bubble.style.right = 'auto';
  }

  let bubbleDrag = null;
  let bubbleMoved = false;

  byId('bubble').addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const bubble = byId('bubble');
    const m = screenMetrics();
    const currentX = parseFloat(bubble.style.left);
    const currentY = parseFloat(bubble.style.top);
    const pos = clampBubble(
      isNaN(currentX) ? m.W - BUBBLE - 12 : currentX,
      isNaN(currentY) ? Math.round(m.H * 0.56) : currentY
    );
    bubble.style.left = pos.x + 'px';
    bubble.style.top = pos.y + 'px';
    bubble.style.right = 'auto';
    bubbleDrag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y, moved: false };
    bubbleMoved = false;
    try { bubble.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });

  byId('bubble').addEventListener('pointermove', function (e) {
    if (!bubbleDrag || e.pointerId !== bubbleDrag.id) return;
    const rect = phoneScreen.getBoundingClientRect();
    const zoom = rect.width / (phoneScreen.offsetWidth || rect.width || 1);
    const dx = (e.clientX - bubbleDrag.startX) / zoom;
    const dy = (e.clientY - bubbleDrag.startY) / zoom;
    const bubble = byId('bubble');
    if (!bubbleDrag.moved && Math.sqrt(dx * dx + dy * dy) > 6) {
      bubbleDrag.moved = true;
      bubble.classList.add('is-dragging');
    }
    if (bubbleDrag.moved) {
      const pos = clampBubble(bubbleDrag.origX + dx, bubbleDrag.origY + dy);
      bubble.style.left = pos.x + 'px';
      bubble.style.top = pos.y + 'px';
      bubble.style.right = 'auto';
    }
  });

  function endBubbleDrag(e) {
    if (!bubbleDrag || (e && e.pointerId !== bubbleDrag.id)) return;
    const moved = bubbleDrag.moved;
    bubbleDrag = null;
    const bubble = byId('bubble');
    bubble.classList.remove('is-dragging');
    try { bubble.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (moved) {
      bubbleMoved = true;
      const m = screenMetrics();
      const x = parseFloat(bubble.style.left) || 0;
      const y = parseFloat(bubble.style.top) || 0;
      const snapped = x + BUBBLE / 2 < m.W / 2 ? 10 : m.W - BUBBLE - 10;
      const pos = clampBubble(snapped, y);
      bubble.style.left = pos.x + 'px';
      bubble.style.top = pos.y + 'px';
      setTimeout(function () { bubbleMoved = false; }, 90);
    }
  }
  byId('bubble').addEventListener('pointerup', endBubbleDrag);
  byId('bubble').addEventListener('pointercancel', endBubbleDrag);

  byId('bubble').addEventListener('click', function (e) {
    if (bubbleMoved) { e.preventDefault(); return; }
    state.product = PRODUCT_SHOPEE;
    state.enterD1Extra = false;
    openCheck('d1', byId('bubble'), 'overlay');
  });

  byId('marketBack').addEventListener('click', function () { setView('home'); });

  /* ======================================================================
     Dismiss + focus trap
     ====================================================================== */
  byId('scrim').addEventListener('click', function () {
    if (state.sheet === 'check') closeLayer();
  });

  document.addEventListener('click', function (e) {
    const target = e.target;
    if (!target || !target.closest) return;
    const closer = target.closest('[data-close-sheet]');
    if (!closer) return;
    if (state.sheet === 'check') { closeLayer(); }
  });

  function activeSheetEl() {
    if (state.sheet === 'check') return byId('checkSheet');
    return null;
  }

  function getFocusable(root) {
    return $$('button, a[href], input, textarea, select, [tabindex]', root).filter(function (el) {
      if (el.disabled) return false;
      if (el.getAttribute('tabindex') === '-1') return false;
      if (el.hidden) return false;
      if (el.closest('[hidden]')) return false;
      return el.offsetParent !== null;
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (state.sheet === 'check') { e.preventDefault(); closeLayer(); }
      return;
    }
    if (e.key !== 'Tab') return;
    const root = activeSheetEl();
    if (!root) return;
    const focusables = getFocusable(root);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (active === root || !root.contains(active)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
      return;
    }
    if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  });

  /* ======================================================================
     Boot
     Default entry opens the Beranda dashboard. Optional hashes deep-link
     other states without clicking through:
       #chat                chat baru tanpa produk (mode full-screen)
       #d1 #d2 #d3 #d4 #d5  chat states (#done is an alias for #d4)
       #marketplace         Shopee simulation with the bubble only
       #home                Beranda (dashboard)
       #settings            Pengaturan
       #start               full flow from onboarding step 1
     Add ?mode=full before the hash to preview the fallback full-screen chat.
     ====================================================================== */
  function resetLayerNow() {
    clearPendingTimers();
    clearTimeout(layerHideTimer);
    const layer = byId('layer');
    layer.classList.remove('is-open');
    layer.hidden = true;
    byId('checkSheet').hidden = true;
    state.sheet = null;
    state.step = null;
    state.pending = false;
    state.attach = false;
    chatInput.disabled = false;
    chatAttachRow.hidden = true;
    hideQuickReplies();
  }

  function bootFromLocation() {
    const hash = String(window.location.hash || '').replace('#', '').toLowerCase();
    const bootMode = new URLSearchParams(window.location.search).get('mode') === 'full' ? 'full' : 'overlay';
    resetLayerNow();
    state.perms.overlay = true;
    state.perms.screen = true;
    renderSettings();

    if (hash === 'start' || hash === 'onboarding') {
      state.perms.overlay = false;
      state.perms.screen = false;
      renderSettings();
      setView('onboarding');
      showObStep(1);
      return;
    }
    if (!hash || hash === 'home') { setView('home'); return; }
    if (hash === 'settings') { setView('settings'); return; }
    if (hash === 'market' || hash === 'marketplace') { setView('marketplace'); return; }
    if (hash === 'chat') {
      setView('home');
      state.product = null;
      state.enterD1Extra = false;
      state.userText = '';
      openCheck('new', byId('homeChat'), 'full');
      return;
    }

    state.enterD1Extra = false;
    state.userText = EXAMPLE_PROMPT;
    state.product = PRODUCT_SHOPEE;
    setView('marketplace');

    if (hash === 'd5') {
      state.product = PRODUCT_TOKOPEDIA;
      openCheck('d5', null, bootMode);
      return;
    }
    if (hash === 'd2') {
      openCheck('d2', null, bootMode);
      return;
    }
    if (hash === 'd3') {
      openCheck('d3', null, bootMode);
      return;
    }
    if (hash === 'd4' || hash === 'done') {
      openCheck('d4', null, bootMode);
      return;
    }
    openCheck('d1', null, bootMode);
  }

  window.addEventListener('hashchange', bootFromLocation);
  bootFromLocation();
})();
