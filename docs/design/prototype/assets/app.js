/* ==========================================================================
   SiPasti · Prototipe UI 1:1 (Kotlin/Compose origin/main @ 2c640d9)
   Tanpa build step, tanpa dependency, tanpa request jaringan saat dimuat.
   ========================================================================== */
(function () {
  'use strict';

  // =========================================================================
  // 1. Data contoh (SampleData.kt) dan konstanta UI Kotlin
  // =========================================================================
  const SAMPLE_PRODUCTS = {
    earphone: {
      title: 'Moondrop CHU 2 DSP In Ear Monitor Earphone With Mic & Type-C Plug - DSP',
      priceIdr: 565000,
      variant: 'DSP',
      marketplace: 'Tokopedia',
      shop: 'URBAN GEEKS',
      rating: 4.9,
      ratingCount: 584,
      url: 'https://www.tokopedia.com/contoh/earphone',
    },
    cheapEarphone: {
      title: 'Handsfree JB-12 Headset Gaming Earphone In-Ear Bass with Mic - Putih',
      priceIdr: 21999,
      variant: 'Putih',
      marketplace: 'Tokopedia',
      shop: 'LIGER OFFICIAL STORE',
      rating: 4.1,
      ratingCount: 96,
      url: 'https://www.tokopedia.com/contoh/handsfree',
    },
    shopeeEarphone: {
      title: 'SIMGOT EW300 1DD + 1Planar + 1PZT In Ear Monitor',
      marketplace: 'Shopee',
      shop: 'Saban Audio Official',
      url: 'https://shopee.co.id/contoh',
    },
  };

  const BASKET_ITEMS = {
    readyItem: { url: 'https://contoh/1', sharedText: '', preview: SAMPLE_PRODUCTS.earphone },
    cheapItem: { url: 'https://contoh/2', sharedText: '', preview: SAMPLE_PRODUCTS.cheapEarphone },
    shopeeItem: { url: 'https://contoh/3', sharedText: '', preview: SAMPLE_PRODUCTS.shopeeEarphone },
    loadingItem: { url: 'https://contoh/4', sharedText: '' },
    failedItem: {
      url: 'https://contoh/5',
      sharedText: '',
      errorMessage: 'Koneksi terputus. Cek internetmu, lalu coba lagi.',
    },
    goneItem: { url: 'https://contoh/6', sharedText: '', preview: { pageStatus: 'gone' } },
    namelessItem: {
      url: 'https://contoh/7',
      sharedText: '',
      preview: { nameFound: false, pageStatus: 'unreadable' },
    },
  };

  const SAMPLE = {
    suggestions: ['ada yang lebih murah?', 'mic-nya bagus buat game?', 'bedanya DSP sama NON DSP apa?'],
    markdown:
      'Mending **Moondrop CHU 2 DSP**, karena colokannya *USB-C*.\n\n' +
      '- **Moondrop**: 4,9 dari 584 penilaian.\n' +
      '- **JB-12**: colokannya tidak disebut.\n\n' +
      'Lihat juga [halaman ini](https://contoh).',
    halfWritten:
      'Mending **Moondrop CHU 2 DSP** kalau kamu mau yang langsung nyambung ke HP tanpa ja',
    answerTextOnly: 'Halo! Share barangnya, nanti aku bantu cek.',
    steps: [
      { id: 1, status: 'done', message: 'Membaca Handsfree JB-12 Headset Gaming' },
      { id: 2, status: 'running', message: 'Membaca ulasan pembeli' },
    ],
    sources: [{ title: 'Review Moondrop CHU 2', url: 'https://contoh/review' }],
  };

  const ONBOARDING_STEPS = [
    'Buka barang di Tokopedia atau Shopee',
    'Tekan Share, pilih SiPasti',
    'Tanya apa saja, bisa sampai tiga barang',
  ];
  const ONBOARDING_SUBTITLE = 'Cek dulu cocoknya, baru checkout.';
  const EMPTY_HISTORY_TEXT =
    'Belum ada riwayat cek. Share barang dari Tokopedia atau Shopee buat mulai.';
  const GREETING_TEXT =
    'Share barang dari Shopee atau Tokopedia, terus tanya apa aja. ' +
    'Bisa sampai tiga barang sekaligus kalau mau dibandingin.';
  const DISCLAIMER = 'Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout.';
  const ABOUT_1 = 'Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout.';
  const ABOUT_2 = 'SiPasti tidak menjual apa pun. Pembayaran tetap di Tokopedia atau Shopee.';
  const VERSION = '1.0.0';
  const HELP_TEXT =
    '1. Buka barang di Tokopedia atau Shopee.\n' +
    '2. Tekan Share, lalu pilih SiPasti.\n' +
    '3. Tanya apa saja, bisa sampai tiga barang sekaligus.';
  const DELETE_TEXT =
    'Chat ini hilang dari riwayat di HP ini dan tidak bisa dikembalikan.';
  const FEEDBACK_HELPER =
    'Masukanmu, juga tanya jawab yang kamu beri jempol, disimpan di server sampai dihapus.';
  const FEEDBACK_LABEL = 'Apa yang kurang, atau yang kamu suka?';
  const RENAME_LABEL = 'Nama chat';
  const NAMELESS_LABEL = 'Ketik nama barangnya';
  const CHAT_PLACEHOLDER = 'Tanya soal barangnya';

  const FULL_NOTICE = 'Maksimal tiga barang sekali tanya. Hapus salah satu dulu, ya.';
  const NO_LINK_NOTICE = 'Tidak ada link barang di teks itu.';
  const FEEDBACK_SENT_NOTICE = 'Masukan terkirim. Makasih, ya!';
  const RATING_FAILED_NOTICE = 'Penilaianmu belum terkirim. Coba lagi, ya.';
  const COPY_TOAST = 'Jawaban disalin';
  const DELETE_TOAST = 'Chat dihapus';

  // ChatViewModel companion
  const FIRST_SUGGESTIONS = ['Worth it gak?', 'Ada yang lebih murah?', 'Cocok buat aku?'];
  const COMPARE_SUGGESTIONS = ['Mending yang mana?', 'Bedanya apa?', 'Mana yang lebih worth it?'];

  // util/ErrorMessages.kt
  const ERROR_MESSAGES = {
    missing_key: 'Kunci API belum diisi. Isi SIPASTI_API_KEY di local.properties, lalu build ulang.',
    wrong_key: 'Kunci API salah. Cek SIPASTI_API_KEY di local.properties, lalu build ulang.',
    session_expired: 'Obrolan ini sudah kedaluwarsa. Mau mulai ulang dengan barang yang sama?',
    too_many: 'Kebanyakan pertanyaan. Coba lagi 60 detik lagi.',
    storage_down: 'Server sedang ada gangguan. Coba lagi sebentar lagi.',
    no_connection: 'Koneksi terputus. Cek internetmu, lalu coba lagi.',
    too_slow: 'Jawabannya kelamaan. Coba lagi ya.',
    server_error: 'Ada yang salah di server. Coba lagi ya.',
    interrupted: 'Pertanyaan ini belum sempat terjawab.',
  };
  const FEEDBACK_MESSAGES = {
    too_many: 'Terlalu sering mengirim. Coba lagi 60 detik lagi.',
    too_slow: 'Server kelamaan menjawab. Coba lagi ya.',
  };
  function feedbackMessageFor(kind) {
    return FEEDBACK_MESSAGES[kind] || ERROR_MESSAGES[kind] || ERROR_MESSAGES.server_error;
  }

  const MAX_TITLE_LENGTH = 100;
  const MAX_COMMENT_LENGTH = 2000;

  // =========================================================================
  // 2. Utilitas
  // =========================================================================
  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function intFormat(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function rupiah(value) {
    return 'Rp' + intFormat(value);
  }
  function ratingText(rating, count) {
    const stars = Number(rating).toFixed(1).replace('.', ',');
    return count == null ? stars : stars + ' (' + intFormat(count) + ')';
  }
  const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function timeText(date) {
    const d = date || new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return d.getDate() + ' ' + MONTHS_ID[d.getMonth()] + ', ' + hh + '.' + mm;
  }

  const LINK_RE = new RegExp('https?://[^\\s<>"{}|\\\\^`\\[\\]]+', 'i');
  function findLink(text) {
    const m = LINK_RE.exec(String(text || ''));
    return m ? m[0].replace(/[.,!?;:)]+$/, '') : null;
  }

  // util/Markdown.kt (persis)
  const MD_ITEM_RE = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/;
  const MD_STYLE_RE =
    /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(?<![\w*])[*_]([^*_\s](?:[^*_]*[^*_\s])?)[*_](?![\w*])/g;

  function spansOf(text, bold) {
    const spans = [];
    let at = 0;
    MD_STYLE_RE.lastIndex = 0;
    const matches = [];
    let m;
    while ((m = MD_STYLE_RE.exec(text)) !== null) {
      matches.push(m);
      if (m[0] === '') MD_STYLE_RE.lastIndex++;
    }
    for (const match of matches) {
      if (match.index > at) {
        spans.push({ text: text.substring(at, match.index), bold: !!bold, italic: false, url: null });
      }
      const strong = match[1] || '';
      const label = match[2] || '';
      const url = match[3] || '';
      const italic = match[4] || '';
      if (strong.length) {
        spans.push.apply(spans, spansOf(strong, true));
      } else if (label.length) {
        spans.push({ text: label, bold: !!bold, italic: false, url: url });
      } else {
        spans.push({ text: italic, bold: !!bold, italic: true, url: null });
      }
      at = match.index + match[0].length;
    }
    if (at < text.length) spans.push({ text: text.substring(at), bold: !!bold, italic: false, url: null });
    return spans;
  }

  function parseMarkdown(text) {
    const out = [];
    for (const line of String(text == null ? '' : text).split('\n')) {
      if (!line.trim().length) continue;
      const item = MD_ITEM_RE.exec(line);
      if (!item) {
        out.push({ spans: spansOf(line.trim(), false), marker: null });
      } else {
        const number = item[1] || '';
        out.push({ spans: spansOf(item[2], false), marker: number ? number + '.' : '•' });
      }
    }
    return out;
  }

  function plainText(markdown) {
    return String(markdown == null ? '' : markdown)
      .trim()
      .split(/\r\n|\r|\n/)
      .map((line) => {
        const parsed = parseMarkdown(line);
        return parsed
          .map((p) => {
            const text = p.spans
              .map((s) => (s.url == null || s.url === s.text ? s.text : s.text + ' (' + s.url + ')'))
              .join('');
            return p.marker == null ? text : p.marker + ' ' + text;
          })
          .join('');
      })
      .join('\n');
  }

  // =========================================================================
  // 3. Model data & helper state chat
  // =========================================================================
  function makeUser(text, products) {
    return {
      kind: 'user',
      text: text,
      products: clone(products || []),
      links: [],
    };
  }
  function makeSipasti(answer, cards, sources, rating, feedbackId) {
    return {
      kind: 'sipasti',
      answer: answer,
      cards: clone(cards || []),
      sources: clone(sources || []),
      rating: rating || 'NONE',
      serverRating: rating || 'NONE',
      feedbackId: feedbackId || null,
    };
  }
  function sampleAnswer(rating) {
    return makeSipasti(
      SAMPLE.markdown,
      [SAMPLE_PRODUCTS.earphone, SAMPLE_PRODUCTS.cheapEarphone, SAMPLE_PRODUCTS.shopeeEarphone],
      SAMPLE.sources,
      rating || 'NONE',
      null
    );
  }
  function sampleCompareQuestion() {
    return makeUser('mending mana?', [SAMPLE_PRODUCTS.earphone, SAMPLE_PRODUCTS.cheapEarphone]);
  }
  function sampleAnswerTextOnly() {
    return makeSipasti(SAMPLE.answerTextOnly, [], [], 'NONE', null);
  }
  function makeBasketItem(kind) {
    return clone(BASKET_ITEMS[kind]);
  }
  function basketIsGone(it) {
    return it && it.preview && it.preview.pageStatus === 'gone';
  }
  function basketIsReady(it) {
    return !!(it && it.preview && !basketIsGone(it));
  }
  function basketNeedsName(it) {
    return basketIsReady(it) && it.preview && it.preview.nameFound === false;
  }
  function basketName(it) {
    const typed = String(it.typedName || '').trim();
    if (typed) return typed;
    if (it.preview && it.preview.title != null) return it.preview.title;
    return 'Barang dari link';
  }
  function makeError(kind) {
    return {
      kind: kind,
      message: ERROR_MESSAGES[kind] || ERROR_MESSAGES.server_error,
      buttonText: kind === 'session_expired' ? 'Mulai ulang' : 'Coba lagi',
    };
  }
  function emptyChat(overrides) {
    const base = {
      id: null,
      sessionId: null,
      productName: null,
      customTitle: null,
      savedTitle: '',
      isPinned: false,
      messages: [],
      isWorking: false,
      steps: [],
      writing: '',
      error: null,
      suggestions: [],
      serverSuggestions: [],
      isKeyMissing: false,
      notice: null,
      isRatingFailed: false,
    };
    return Object.assign(base, overrides || {});
  }
  function defaultTitle(messages) {
    const first = (messages || []).find((m) => m && m.kind === 'user');
    if (!first) return '';
    const firstProduct = first.products && first.products[0];
    if (firstProduct && firstProduct.title != null) return firstProduct.title;
    return first.text || '';
  }
  function askedProducts(messages) {
    const out = [];
    (messages || []).forEach((m) => {
      if (m && m.kind === 'user' && Array.isArray(m.products)) out.push.apply(out, m.products);
    });
    return out;
  }
  function emptyFeedback() {
    return { draftId: 'draft-1', isOpen: false, isSending: false, errorMessage: null };
  }
  function makeDefaultApp() {
    return {
      hasSeenOnboarding: false,
      isKeyMissing: false,
      archive: { currentId: null, chats: [] },
      chat: emptyChat(),
      basket: [],
      input: '',
      feedback: emptyFeedback(),
      feedbackText: '',
      dialog: null,
      renameText: '',
      menuOpen: false,
      sourcesOpen: {},
      toast: null,
      onboardingFromSettings: false,
      following: true,
      pendingScrollQuestion: false,
      shareReturnRoute: null,
      shareOpenedLive: false,
      job: null,
      toastTimer: null,
      mainVm: null,
    };
  }
  function resetChatLocalUi(app) {
    if (!app) return;
    app.input = '';
    app.dialog = null;
    app.menuOpen = false;
    app.renameText = '';
    app.feedbackText = '';
    app.sourcesOpen = {};
  }
  function hasOpenPopup(app) {
    return !!(app && (app.dialog || (app.feedback && app.feedback.isOpen) || app.menuOpen));
  }
  function clearTopPopup(app) {
    if (!app) return false;
    if (app.dialog) {
      app.dialog = null;
      return true;
    }
    if (app.feedback && app.feedback.isOpen) {
      if (ACTIVE_FEEDBACK_TIMER) {
        clearTimeout(ACTIVE_FEEDBACK_TIMER);
        ACTIVE_FEEDBACK_TIMER = null;
      }
      app.feedback.isOpen = false;
      app.feedback.isSending = false;
      return true;
    }
    if (app.menuOpen) {
      app.menuOpen = false;
      return true;
    }
    return false;
  }
  function enterShareViewModel(app) {
    if (!app.mainVm) {
      const mainFb = clone(app.feedback);
      if (mainFb.isSending) {
        mainFb.isSending = false;
        mainFb.errorMessage = null;
      }
      app.mainVm = {
        notice: app.chat ? app.chat.notice : null,
        feedback: mainFb,
        feedbackText: app.feedbackText,
        input: app.input || '',
        dialog: app.dialog || null,
        menuOpen: !!app.menuOpen,
        renameText: app.renameText || '',
        sourcesOpen: clone(app.sourcesOpen || {}),
      };
    }
    if (ACTIVE_FEEDBACK_TIMER) {
      clearTimeout(ACTIVE_FEEDBACK_TIMER);
      ACTIVE_FEEDBACK_TIMER = null;
    }
    if (app.chat) app.chat.notice = null;
    app.feedback = emptyFeedback();
    app.feedbackText = '';
  }
  function restoreMainViewModel(app) {
    if (!app) return;
    if (ACTIVE_FEEDBACK_TIMER) {
      clearTimeout(ACTIVE_FEEDBACK_TIMER);
      ACTIVE_FEEDBACK_TIMER = null;
    }
    const vm = app.mainVm;
    if (app.chat) app.chat.notice = vm ? vm.notice : null;
    app.feedback = vm && vm.feedback ? vm.feedback : emptyFeedback();
    app.feedbackText = vm ? vm.feedbackText || '' : '';
    app.input = vm ? vm.input || '' : '';
    app.dialog = vm ? vm.dialog || null : null;
    app.menuOpen = vm ? !!vm.menuOpen : false;
    app.renameText = vm ? vm.renameText || '' : '';
    app.sourcesOpen = vm && vm.sourcesOpen ? clone(vm.sourcesOpen) : {};
    app.mainVm = null;
  }
  function makeSession(overrides) {
    const base = {
      screen: 'onboarding',
      font200: false,
      landscape: false,
      chatKey: 'empty',
      app: makeDefaultApp(),
      component: null,
      onboardingFromSettings: false,
      shareReturnRoute: null,
    };
    return Object.assign(base, overrides || {});
  }

  function syncDerivedChat(chat) {
    const products = askedProducts(chat.messages);
    if (products.length) {
      chat.productName = products[0].title != null ? products[0].title : null;
    } else if (chat.messages.length > 0) {
      chat.productName = null;
    }
    if (chat.customTitle != null) {
      chat.savedTitle = chat.customTitle;
    } else {
      const dt = defaultTitle(chat.messages);
      if (chat.messages.length > 0) chat.savedTitle = dt;
    }
    chat.messages.forEach((m) => {
      if (m.kind === 'sipasti' && m.serverRating == null) m.serverRating = m.rating || 'NONE';
    });
  }

  function seedArchiveWithChat(app, time) {
    const chat = app.chat;
    if (!chat.messages.length) return;
    if (!chat.id) chat.id = 'c1';
    if (!chat.sessionId) chat.sessionId = 'ses_contoh';
    syncDerivedChat(chat);
    const saved = {
      id: chat.id,
      sessionId: chat.sessionId,
      messages: clone(chat.messages),
      suggestions: clone(chat.suggestions),
      customTitle: chat.customTitle,
      isPinned: chat.isPinned,
      time: time || '28 Des, 14.05',
      titleOverride: null,
    };
    app.archive = { currentId: saved.id, chats: [saved] };
  }

  // =========================================================================
  // 4. Pembangun state dari SampleData (kunci chat / home / dll)
  // =========================================================================
  function chatBaseSnapshot(key) {
    let chat = emptyChat();
    let basket = [];
    let input = '';
    let seedTime = '28 Des, 14.05';
    switch (key) {
      case 'empty':
        break;
      case 'loading':
        basket = [makeBasketItem('loadingItem')];
        chat.suggestions = ['Worth it gak?'];
        break;
      case 'two-cards':
        basket = [makeBasketItem('readyItem'), makeBasketItem('cheapItem')];
        chat.suggestions = clone(COMPARE_SUGGESTIONS);
        input = 'mending mana?';
        break;
      case 'working':
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion()],
          isWorking: true,
          steps: clone(SAMPLE.steps),
        });
        break;
      case 'working-empty':
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion()],
          isWorking: true,
          steps: [],
        });
        break;
      case 'streaming':
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion()],
          isWorking: true,
          writing: SAMPLE.halfWritten,
        });
        break;
      case 'answer':
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          savedTitle: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion(), sampleAnswer('UP')],
          suggestions: clone(SAMPLE.suggestions),
          serverSuggestions: clone(SAMPLE.suggestions),
        });
        break;
      case 'answer-sources-only': {
        const ans = sampleAnswer('NONE');
        ans.cards = [];
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion(), ans],
          suggestions: clone(SAMPLE.suggestions),
          serverSuggestions: clone(SAMPLE.suggestions),
        });
        break;
      }
      case 'answer-rating-down': {
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion(), sampleAnswer('DOWN')],
          suggestions: clone(SAMPLE.suggestions),
          serverSuggestions: clone(SAMPLE.suggestions),
        });
        break;
      }
      case 'answer-rating-none': {
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion(), sampleAnswer('NONE')],
          suggestions: clone(SAMPLE.suggestions),
          serverSuggestions: clone(SAMPLE.suggestions),
        });
        break;
      }
      case 'error':
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion()],
          error: makeError('no_connection'),
        });
        break;
      case 'error-session':
      case 'error-too-many':
      case 'error-storage':
      case 'error-too-slow':
      case 'error-wrong-key':
      case 'error-missing-key':
      case 'error-server':
      case 'error-interrupted': {
        const kindMap = {
          'error-session': 'session_expired',
          'error-too-many': 'too_many',
          'error-storage': 'storage_down',
          'error-too-slow': 'too_slow',
          'error-wrong-key': 'wrong_key',
          'error-missing-key': 'missing_key',
          'error-server': 'server_error',
          'error-interrupted': 'interrupted',
        };
        chat = emptyChat({
          productName: SAMPLE_PRODUCTS.earphone.title,
          messages: [sampleCompareQuestion()],
          error: makeError(kindMap[key]),
        });
        break;
      }
      case 'key-missing':
        chat = emptyChat({ isKeyMissing: true });
        break;
      case 'basket-failed':
        basket = [makeBasketItem('failedItem')];
        chat.suggestions = clone(FIRST_SUGGESTIONS);
        break;
      case 'basket-gone':
        basket = [makeBasketItem('goneItem')];
        chat.suggestions = clone(FIRST_SUGGESTIONS);
        break;
      case 'basket-nameless':
        basket = [makeBasketItem('namelessItem')];
        chat.suggestions = clone(FIRST_SUGGESTIONS);
        break;
      case 'basket-problem':
        basket = [
          makeBasketItem('failedItem'),
          makeBasketItem('goneItem'),
          makeBasketItem('namelessItem'),
        ];
        chat.suggestions = clone(COMPARE_SUGGESTIONS);
        break;
      default:
        break;
    }
    syncDerivedChat(chat);
    return { chat: chat, basket: basket, input: input, seedTime: seedTime };
  }

  function applyChatOverlay(session, overlay) {
    const app = session.app;
    const chat = app.chat;
    if (!overlay) return;
    switch (overlay) {
      case 'menu':
        app.menuOpen = true;
        break;
      case 'menu-pinned':
        app.menuOpen = true;
        chat.isPinned = true;
        break;
      case 'sources-open': {
        let idx = -1;
        for (let i = chat.messages.length - 1; i >= 0; i--) {
          if (chat.messages[i].kind === 'sipasti') {
            idx = i;
            break;
          }
        }
        if (idx >= 0) app.sourcesOpen[idx] = true;
        break;
      }
      case 'notice-full': {
        chat.notice = FULL_NOTICE;
        app.basket = [
          makeBasketItem('readyItem'),
          makeBasketItem('cheapItem'),
          makeBasketItem('shopeeItem'),
        ];
        chat.suggestions = clone(COMPARE_SUGGESTIONS);
        break;
      }
      case 'notice-no-link':
        chat.notice = NO_LINK_NOTICE;
        break;
      case 'rating-down':
      case 'rating-none': {
        const target = overlay === 'rating-down' ? 'DOWN' : 'NONE';
        for (let i = chat.messages.length - 1; i >= 0; i--) {
          const m = chat.messages[i];
          if (m && m.kind === 'sipasti') {
            m.rating = target;
            m.serverRating = target;
            break;
          }
        }
        if (app.archive && app.archive.chats && app.archive.chats.length) updateSavedInPlace(app);
        break;
      }
      case 'notice-rating-failed':
        chat.isRatingFailed = true;
        break;
      case 'notice-feedback-sent':
        chat.notice = FEEDBACK_SENT_NOTICE;
        break;
      case 'toast-copied':
        app.toast = { text: COPY_TOAST, persistent: true };
        break;
      case 'toast-deleted':
        app.toast = { text: DELETE_TOAST, persistent: true };
        break;
      case 'help':
        app.dialog = 'help';
        app.menuOpen = false;
        break;
      case 'rename':
        app.dialog = 'rename';
        app.menuOpen = false;
        app.renameText = String(chat.savedTitle || '').slice(0, MAX_TITLE_LENGTH);
        break;
      case 'delete':
        app.dialog = 'delete';
        app.menuOpen = false;
        break;
      case 'feedback':
        app.menuOpen = false;
        app.feedback = { draftId: 'draft-1', isOpen: true, isSending: false, errorMessage: null };
        app.feedbackText = '';
        break;
      case 'feedback-sending':
        app.menuOpen = false;
        app.feedback = { draftId: 'draft-1', isOpen: true, isSending: true, errorMessage: null };
        app.feedbackText = 'Kartunya bagus, tapi jawabannya kepanjangan.';
        break;
      case 'feedback-error':
        app.menuOpen = false;
        app.feedback = {
          draftId: 'draft-1',
          isOpen: true,
          isSending: false,
          errorMessage: ERROR_MESSAGES.no_connection,
        };
        app.feedbackText = 'Kartunya bagus, tapi jawabannya kepanjangan.';
        break;
      default:
        break;
    }
  }

  const CHAT_BASE_NAMES = [
    'empty', 'loading', 'two-cards', 'working', 'working-empty', 'streaming',
    'answer', 'answer-sources-only', 'answer-rating-down', 'answer-rating-none',
    'error', 'error-session', 'error-too-many', 'error-storage', 'error-too-slow',
    'error-wrong-key', 'error-missing-key', 'error-server', 'error-interrupted',
    'key-missing', 'basket-failed', 'basket-gone', 'basket-nameless', 'basket-problem',
  ];
  const CHAT_BASE_SET = new Set(CHAT_BASE_NAMES);

  function makeSavedChatRow(id, title, time, isPinned, messages, suggestions, customTitle, titleOverride) {
    return {
      id: id,
      sessionId: 'ses_contoh',
      messages: clone(messages || []),
      suggestions: clone(suggestions || []),
      customTitle: customTitle == null ? null : customTitle,
      isPinned: !!isPinned,
      time: time,
      titleOverride: titleOverride == null ? null : titleOverride,
    };
  }

  function sampleHomeChats() {
    return [
      makeSavedChatRow(
        '1',
        SAMPLE_PRODUCTS.earphone.title,
        '28 Des, 14.05',
        true,
        [sampleCompareQuestion(), sampleAnswer('UP')],
        SAMPLE.suggestions,
        null,
        null
      ),
      makeSavedChatRow(
        '2',
        'rice cooker kecil buat kos budget 300rb',
        '27 Des, 20.31',
        false,
        [],
        [],
        null,
        'rice cooker kecil buat kos budget 300rb'
      ),
    ];
  }

  function previewHistoryChats() {
    return sampleHomeChats().concat([
      makeSavedChatRow(
        '3',
        SAMPLE_PRODUCTS.cheapEarphone.title,
        '26 Des, 09.12',
        false,
        [],
        [],
        null,
        SAMPLE_PRODUCTS.cheapEarphone.title
      ),
      makeSavedChatRow(
        '4',
        'Kado buat ibu',
        '25 Des, 18.40',
        false,
        [],
        [],
        null,
        'Kado buat ibu'
      ),
    ]);
  }

  function savedChatTitle(saved) {
    if (saved.customTitle != null) return saved.customTitle;
    const dt = defaultTitle(saved.messages);
    if (dt) return dt;
    if (saved.titleOverride != null) return saved.titleOverride;
    return '';
  }

  function openChatFromList(app, chatId) {
    const saved = app.archive.chats.find((c) => c.id === chatId);
    if (!saved) return app.chat;
    if (app.chat.id === chatId) return app.chat;
    clearJobTimers();
    app.job = null;
    let chat;
    if (saved.messages && saved.messages.length > 0) {
      chat = emptyChat({
        id: saved.id,
        sessionId: saved.sessionId,
        customTitle: saved.customTitle,
        isPinned: saved.isPinned,
        messages: clone(saved.messages),
        suggestions: clone(saved.suggestions),
        serverSuggestions: clone(saved.suggestions),
      });
      const products = askedProducts(chat.messages);
      if (products.length && products[0].title != null) chat.productName = products[0].title;
      else chat.productName = saved.titleOverride || null;
      chat.savedTitle = saved.customTitle != null ? saved.customTitle : defaultTitle(chat.messages) || saved.titleOverride || '';
      const last = chat.messages[chat.messages.length - 1];
      if (last && last.kind === 'user') chat.error = makeError('interrupted');
    } else {
      const title = saved.titleOverride || savedChatTitle(saved);
      chat = emptyChat({
        id: saved.id,
        sessionId: saved.sessionId,
        productName: title || null,
        savedTitle: title || '',
        customTitle: saved.customTitle,
        isPinned: saved.isPinned,
        messages: [],
        suggestions: [],
        serverSuggestions: [],
      });
    }
    app.chat = chat;
    app.archive.currentId = chatId;
    app.menuOpen = false;
    app.dialog = null;
    app.input = '';
    app.renameText = '';
    app.sourcesOpen = {};
    app.feedback = emptyFeedback();
    app.feedbackText = '';
    recalcSuggestions(app);
    return chat;
  }

  // =========================================================================
  // 5. Router: parse & bangun session
  // =========================================================================
  function parseRoute(route) {
    let raw = String(route || '').replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '');
    let parts = raw ? raw.split('/').filter(Boolean) : [];
    let font200 = false;
    let landscape = false;
    if (parts[0] === 'share') {
      const orientation = parts[1] === 'landscape' ? 'landscape' : 'portrait';
      let rest = parts.slice(2);
      if (rest[rest.length - 1] === 'font200') {
        font200 = true;
        rest.pop();
      }
      if (rest.length === 0) rest = [orientation === 'landscape' ? 'answer' : 'two-cards'];
      return {
        screen: 'share',
        orientation: orientation,
        parts: rest,
        baseParts: rest,
        font200: font200,
        landscape: orientation === 'landscape',
      };
    }
    let changed = true;
    while (changed && parts.length) {
      changed = false;
      const last = parts[parts.length - 1];
      if (last === 'font200') {
        font200 = true;
        parts.pop();
        changed = true;
      } else if (last === 'landscape') {
        landscape = true;
        parts.pop();
        changed = true;
      }
    }
    return {
      screen: parts[0] || 'onboarding',
      parts: parts,
      baseParts: parts,
      font200: font200,
      landscape: landscape,
    };
  }

  function parseShareChat(parts, font200, orientation) {
    const baseKey = parts[0] || 'two-cards';
    const overlay = parts[1] || null;
    const snap = chatBaseSnapshot(CHAT_BASE_SET.has(baseKey) ? baseKey : 'empty');
    const session = makeSession({
      screen: 'share',
      font200: font200,
      landscape: orientation === 'landscape',
      chatKey: CHAT_BASE_SET.has(baseKey) ? baseKey : 'empty',
    });
    session.app = makeDefaultApp();
    session.app.chat = snap.chat;
    session.app.chat.id = 'c1';
    session.app.basket = snap.basket;
    session.app.input = '';
    session.app.isKeyMissing = baseKey === 'key-missing';
    seedArchiveWithChat(session.app, snap.seedTime);
    applyChatOverlay(session, overlay);
    if (session.app.chat.isKeyMissing) session.app.isKeyMissing = true;
    syncDerivedChat(session.app.chat);
    return session;
  }

  function buildSessionFromRoute(route) {
    const parsed = parseRoute(route);
    const screen = parsed.screen;
    const parts = parsed.parts;
    let session = makeSession({
      screen: screen,
      font200: !!parsed.font200,
      landscape: !!parsed.landscape,
      chatKey: 'empty',
    });
    session.app = makeDefaultApp();

    if (screen === 'onboarding') {
      const fromSettings = parts.includes('from-settings');
      session.onboardingFromSettings = fromSettings;
      session.app.hasSeenOnboarding = fromSettings;
      session.app.onboardingFromSettings = fromSettings;
      return session;
    }

    if (screen === 'home') {
      session.app.hasSeenOnboarding = true;
      const sub = parts[1] || 'empty';
      if (sub === 'empty') {
        session.app.archive = { currentId: null, chats: [] };
        session.app.chat = emptyChat();
      } else if (sub === 'history' && parts[2] === 'no-open') {
        session.app.archive = { currentId: null, chats: previewHistoryChats() };
        session.app.chat = emptyChat();
      } else if (sub === 'sample' || sub === 'history') {
        const chats = sub === 'history' ? previewHistoryChats() : sampleHomeChats();
        const openChat = openChatFromList({ archive: { currentId: null, chats: chats }, chat: emptyChat() }, '1');
        session.app.archive = { currentId: '1', chats: chats };
        session.app.chat = openChat;
        session.app.chat.id = '1';
        session.app.chat.isPinned = true;
      } else if (sub === 'waiting') {
        const n = Math.max(1, Math.min(3, parseInt(parts[2] || '1', 10) || 1));
        session.app.archive = { currentId: null, chats: [] };
        session.app.chat = emptyChat();
        const kinds = ['readyItem', 'cheapItem', 'shopeeItem'];
        session.app.basket = kinds.slice(0, n).map(makeBasketItem);
        recalcSuggestions(session.app);
      } else {
        session.app.archive = { currentId: null, chats: [] };
        session.app.chat = emptyChat();
      }
      return session;
    }

    if (screen === 'settings') {
      session.app.hasSeenOnboarding = true;
      const mode = parts[1] || 'normal';
      session.app.isKeyMissing = mode === 'key-missing';
      return session;
    }

    if (screen === 'chat') {
      const baseKey = CHAT_BASE_SET.has(parts[1] || '') ? parts[1] : 'empty';
      const overlay = parts[2] || null;
      const snap = chatBaseSnapshot(baseKey);
      session.chatKey = baseKey;
      session.app.chat = snap.chat;
      session.app.chat.id = 'c1';
      session.app.basket = snap.basket;
      session.app.input = snap.input;
      session.app.isKeyMissing = baseKey === 'key-missing';
      if (baseKey === 'key-missing') session.app.chat.isKeyMissing = true;
      seedArchiveWithChat(session.app, snap.seedTime);
      applyChatOverlay(session, overlay);
      syncDerivedChat(session.app.chat);
      return session;
    }

    if (screen === 'share') {
      return parseShareChat(parts, parsed.font200, parsed.orientation);
    }

    if (screen === 'component') {
      session.component = { key: parts[1] || 'markdown', sourcesOpen: false };
      return session;
    }

    if (screen === 'dialog') {
      session.component = { key: parts[1] || 'help' };
      return session;
    }

    // Fallback
    return makeSession({ screen: 'onboarding' });
  }

  function homeRouteFor(app, options) {
    const waiting = app.basket ? app.basket.length : 0;
    let parts;
    if (waiting > 0) parts = ['home', 'waiting', String(waiting)];
    else if (app.archive.chats.length > 0) parts = ['home', 'history'];
    else parts = ['home', 'empty'];
    return finalizeRoute(parts, options || {});
  }

  function finalizeRoute(parts, options) {
    const out = parts.slice();
    if (options && options.font200) out.push('font200');
    if (options && options.landscape) out.push('landscape');
    return '/' + out.join('/');
  }

  function chatKeyForApp(app) {
    const chat = app.chat;
    if (chat.isWorking) return chat.writing ? 'streaming' : 'working';
    if (chat.error) return 'error';
    if (chat.messages.length > 0) {
      const last = chat.messages[chat.messages.length - 1];
      if (last.kind === 'user') return 'error-interrupted';
      return 'answer';
    }
    return 'empty';
  }

  function chatOverlayName(app) {
    if (!app) return null;
    if (app.dialog) return app.dialog;
    if (app.feedback && app.feedback.isOpen) {
      if (app.feedback.isSending) return 'feedback-sending';
      if (app.feedback.errorMessage) return 'feedback-error';
      return 'feedback';
    }
    if (app.menuOpen) return 'menu';
    if (Object.keys(app.sourcesOpen || {}).some((k) => app.sourcesOpen[k])) return 'sources-open';
    return null;
  }

  function routeForSession(session) {
    const opt = { font200: session.font200, landscape: session.landscape };
    const screen = session.screen;
    if (screen === 'share') {
      const parts = ['share', session.landscape ? 'landscape' : 'portrait', session.chatKey || 'empty'];
      const overlay = chatOverlayName(session.app);
      if (overlay) parts.push(overlay);
      if (opt.font200) parts.push('font200');
      return '/' + parts.join('/');
    }
    if (screen === 'onboarding') {
      const parts = ['onboarding'];
      if (session.onboardingFromSettings || session.app.onboardingFromSettings) parts.push('from-settings');
      return finalizeRoute(parts, opt);
    }
    if (screen === 'home') {
      return homeRouteFor(session.app, opt);
    }
    if (screen === 'settings') {
      const parts = session.app.isKeyMissing ? ['settings', 'key-missing'] : ['settings'];
      return finalizeRoute(parts, opt);
    }
    if (screen === 'chat') {
      const parts = ['chat', session.chatKey || chatKeyForApp(session.app)];
      const overlay = chatOverlayName(session.app);
      if (overlay) parts.push(overlay);
      return finalizeRoute(parts, opt);
    }
    if (screen === 'component') {
      const parts = ['component', (session.component && session.component.key) || 'markdown'];
      return finalizeRoute(parts, opt);
    }
    if (screen === 'dialog') {
      const parts = ['dialog', (session.component && session.component.key) || 'help'];
      return finalizeRoute(parts, opt);
    }
    return '/onboarding';
  }

  // =========================================================================
  // 6. Registry state untuk toolbar
  // =========================================================================
  const STATE_GROUPS = [
    {
      title: 'Onboarding (3 preview + runtime)',
      items: [
        { label: 'Onboarding · Default', route: '/onboarding' },
        { label: 'Onboarding · Font 200%', route: '/onboarding/font200' },
        { label: 'Onboarding · Landscape 740×360', route: '/onboarding/landscape' },
        { label: 'Onboarding · dari Pengaturan', route: '/onboarding/from-settings' },
        { label: 'Onboarding · dari Pengaturan · Font 200%', route: '/onboarding/from-settings/font200' },
      ],
    },
    {
      title: 'Home (5 preview + runtime)',
      items: [
        { label: 'Home · Kosong (empty)', route: '/home/empty' },
        { label: 'Home · Kosong · Font 200%', route: '/home/empty/font200' },
        { label: 'Home · History (PreviewHistory)', route: '/home/history' },
        { label: 'Home · History · Font 200%', route: '/home/history/font200' },
        { label: 'Home · History · Landscape 740×360', route: '/home/history/landscape' },
        { label: 'Home · SampleData.home (2 baris)', route: '/home/sample' },
        { label: 'Home · History tanpa chat terbuka', route: '/home/history/no-open' },
        { label: 'Home · Lanjut tanya 1 barang', route: '/home/waiting/1' },
        { label: 'Home · Lanjut tanya 2 barang', route: '/home/waiting/2' },
        { label: 'Home · Lanjut tanya 3 barang', route: '/home/waiting/3' },
      ],
    },
    {
      title: 'Pengaturan (4 preview)',
      items: [
        { label: 'Pengaturan · Default', route: '/settings' },
        { label: 'Pengaturan · Kunci API belum diisi', route: '/settings/key-missing' },
        { label: 'Pengaturan · Font 200% (kunci hilang)', route: '/settings/key-missing/font200' },
        { label: 'Pengaturan · Landscape 740×360', route: '/settings/landscape' },
      ],
    },
    {
      title: 'ChatScreen (9 preview)',
      items: [
        { label: 'Chat · Kosong', route: '/chat/empty' },
        { label: 'Chat · Kosong · Font 200%', route: '/chat/empty/font200' },
        { label: 'Chat · Kartu dimuat', route: '/chat/loading' },
        { label: 'Chat · Dua kartu', route: '/chat/two-cards' },
        { label: 'Chat · Sedang bekerja', route: '/chat/working' },
        { label: 'Chat · Menulis jawaban', route: '/chat/streaming' },
        { label: 'Chat · Jawaban', route: '/chat/answer' },
        { label: 'Chat · Gagal', route: '/chat/error' },
        { label: 'Chat · Kunci API belum diisi', route: '/chat/key-missing' },
      ],
    },
    {
      title: 'SharePanel (2 preview)',
      items: [
        { label: 'SharePanel · Portrait 411×891 (chatTwoCards)', route: '/share/portrait/two-cards' },
        { label: 'SharePanel · Landscape 891×411 (chatAnswer)', route: '/share/landscape/answer' },
        { label: 'SharePanel · Portrait · Jawaban', route: '/share/portrait/answer' },
        { label: 'SharePanel · Portrait · Sedang bekerja', route: '/share/portrait/working' },
        { label: 'SharePanel · Portrait · Gagal', route: '/share/portrait/error' },
        { label: 'SharePanel · Portrait · Kosong', route: '/share/portrait/empty' },
      ],
    },
    {
      title: 'Chat runtime: basket, notice, rating, menu, dialog, toast, error',
      items: [
        { label: 'Chat · Sedang bekerja (belum ada langkah)', route: '/chat/working-empty' },
        { label: 'Chat · Jawaban sumber saja (tanpa kartu)', route: '/chat/answer-sources-only' },
        { label: 'Chat · Kartu gagal', route: '/chat/basket-failed' },
        { label: 'Chat · Kartu hilang', route: '/chat/basket-gone' },
        { label: 'Chat · Kartu tanpa nama', route: '/chat/basket-nameless' },
        { label: 'Chat · Tiga kartu bermasalah', route: '/chat/basket-problem' },
        { label: 'Chat · Error: koneksi terputus', route: '/chat/error' },
        { label: 'Chat · Error: obrolan kedaluwarsa', route: '/chat/error-session' },
        { label: 'Chat · Error: kebanyakan pertanyaan', route: '/chat/error-too-many' },
        { label: 'Chat · Error: server gangguan', route: '/chat/error-storage' },
        { label: 'Chat · Error: jawaban kelamaan', route: '/chat/error-too-slow' },
        { label: 'Chat · Error: kunci API salah', route: '/chat/error-wrong-key' },
        { label: 'Chat · Error: kunci API kosong', route: '/chat/error-missing-key' },
        { label: 'Chat · Error: server error', route: '/chat/error-server' },
        { label: 'Chat · Error: terputus di tengah', route: '/chat/error-interrupted' },
        { label: 'Chat · Menu di chat kosong', route: '/chat/empty/menu' },
        { label: 'Chat · Menu (ada jawaban)', route: '/chat/answer/menu' },
        { label: 'Chat · Menu (disematkan → Lepas sematan)', route: '/chat/answer/menu-pinned' },
        { label: 'Chat · Menu (sudah bertanya, belum dijawab)', route: '/chat/error/menu' },
        { label: 'Chat · Sumber terbuka', route: '/chat/answer/sources-open' },
        { label: 'Chat · Jempol bawah', route: '/chat/answer/rating-down' },
        { label: 'Chat · Belum dinilai', route: '/chat/answer/rating-none' },
        { label: 'Chat · Notice penuh (maks. 3)', route: '/chat/answer/notice-full' },
        { label: 'Chat · Notice tanpa link', route: '/chat/empty/notice-no-link' },
        { label: 'Chat · Notice penilaian gagal', route: '/chat/answer/notice-rating-failed' },
        { label: 'Chat · Notice masukan terkirim', route: '/chat/answer/notice-feedback-sent' },
        { label: 'Chat · Dialog Cara pakai', route: '/chat/answer/help' },
        { label: 'Chat · Dialog Cara pakai (chat kosong)', route: '/chat/empty/help' },
        { label: 'Chat · Dialog Ganti nama', route: '/chat/answer/rename' },
        { label: 'Chat · Dialog Hapus chat', route: '/chat/answer/delete' },
        { label: 'Chat · Dialog Kirim masukan', route: '/chat/answer/feedback' },
        { label: 'Chat · Kirim masukan (Mengirim…)', route: '/chat/answer/feedback-sending' },
        { label: 'Chat · Kirim masukan gagal', route: '/chat/answer/feedback-error' },
        { label: 'Chat · Toast "Jawaban disalin"', route: '/chat/answer/toast-copied' },
        { label: 'Chat · Toast "Chat dihapus"', route: '/chat/empty/toast-deleted' },
      ],
    },
    {
      title: 'Komponen: preview @Preview (24 preview)',
      items: [
        { label: 'MarkdownText', route: '/component/markdown' },
        { label: 'MessageBox · Error + Coba lagi', route: '/component/messagebox-error' },
        { label: 'MessageBox · Error · Font 200%', route: '/component/messagebox-error/font200' },
        { label: 'MessageBox · Notice + Oke', route: '/component/messagebox-notice' },
        { label: 'ProductCardView · Earphone', route: '/component/product-card' },
        { label: 'ProductCardView · Font 200%', route: '/component/product-card/font200' },
        { label: 'ProductCardView · Tanpa harga (Shopee)', route: '/component/product-card-no-price' },
        { label: 'ProductImage (ic_tag fallback)', route: '/component/product-image' },
        { label: 'TopBar (2 sampel)', route: '/component/topbar' },
        { label: 'TopBar · Font 200%', route: '/component/topbar/font200' },
        { label: 'QuestionView', route: '/component/question' },
        { label: 'QuestionView · Font 200%', route: '/component/question/font200' },
        { label: 'AnswerView · Lengkap', route: '/component/answer' },
        { label: 'AnswerView · Teks saja', route: '/component/answer-text-only' },
        { label: 'AnswerView · Teks saja · Font 200%', route: '/component/answer-text-only/font200' },
        { label: 'WorkingView · Langkah', route: '/component/working-steps' },
        { label: 'WorkingView · Langkah · Font 200%', route: '/component/working-steps/font200' },
        { label: 'WorkingView · Menulis', route: '/component/working-writing' },
        { label: 'BasketCards · Siap (2 kartu)', route: '/component/basket-ready' },
        { label: 'BasketCards · Font 200% (1 kartu)', route: '/component/basket-ready-single/font200' },
        { label: 'BasketCards · Memuat', route: '/component/basket-loading' },
        { label: 'BasketCards · Bermasalah', route: '/component/basket-problem' },
        { label: 'ChatInput + Suggestions', route: '/component/chat-input' },
        { label: 'ChatInput + Suggestions · Font 200%', route: '/component/chat-input-largefont/font200' },
      ],
    },
    {
      title: 'Dialog preview @Preview (4 preview)',
      items: [
        { label: 'HelpDialog', route: '/dialog/help' },
        { label: 'RenameDialog', route: '/dialog/rename' },
        { label: 'DeleteDialog', route: '/dialog/delete' },
        { label: 'FeedbackDialog (error)', route: '/dialog/feedback-error' },
      ],
    },
  ];

  // =========================================================================
  // 7. State tooling & runtime
  // =========================================================================
  const TOOLS = {
    nextSendOutcome: 'success',
    answerShape: 'auto',
    ratingOutcome: 'success',
    feedbackOutcome: 'success',
    reloadOutcome: 'ready',
    shareFixture: 'readyItem',
  };

  let session = makeSession({ screen: 'onboarding' });
  let currentRoute = '/onboarding';
  let currentHistoryParent = null;
  let PLAY_ONBOARDING_ANIMATION = false;
  let PLAY_SHARE_OPEN_ANIMATION = false;
  let CURRENT_LIVE = false;
  let ACTIVE_TIMERS = [];
  let JOB_SERIAL = 0;
  let ACTIVE_JOB_TOKEN = 0;
  let ACTIVE_RATING_TIMER = null;
  let ACTIVE_FEEDBACK_TIMER = null;
  let ACTIVE_TOAST_TIMER = null;
  let ACTIVE_LOAD_TIMERS = {};
  let CLOSING_SHARE = false;
  let SUPPRESS_CLICK_UNTIL = 0;
  let LAST_MSG_VIEW = { screen: null, count: -1 };
  let LAST_SCROLL_BTN_HIDE = 0;

  function clearJobTimers() {
    ACTIVE_TIMERS.forEach((t) => clearTimeout(t));
    ACTIVE_TIMERS = [];
    ACTIVE_JOB_TOKEN++;
  }
  function clearAllSimTimers() {
    clearJobTimers();
    if (ACTIVE_RATING_TIMER) clearTimeout(ACTIVE_RATING_TIMER);
    if (ACTIVE_FEEDBACK_TIMER) clearTimeout(ACTIVE_FEEDBACK_TIMER);
    if (ACTIVE_TOAST_TIMER) clearTimeout(ACTIVE_TOAST_TIMER);
    ACTIVE_RATING_TIMER = null;
    ACTIVE_FEEDBACK_TIMER = null;
    ACTIVE_TOAST_TIMER = null;
    Object.keys(ACTIVE_LOAD_TIMERS).forEach((k) => clearTimeout(ACTIVE_LOAD_TIMERS[k]));
    ACTIVE_LOAD_TIMERS = {};
  }

  function resetMessageTracking() {
    LAST_MSG_VIEW = { screen: null, count: -1 };
  }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function activeViewport() {
    if (window.innerWidth <= 480) {
      return { w: window.innerWidth, h: window.innerHeight };
    }
    if (session.screen === 'share') {
      return session.landscape ? { w: 891, h: 411 } : { w: 411, h: 891 };
    }
    if (session.landscape) {
      if (session.screen === 'onboarding' || session.screen === 'home' || session.screen === 'settings') {
        return { w: 740, h: 360 };
      }
      return { w: 891, h: 411 };
    }
    return { w: 411, h: 891 };
  }

  function safeInsets() {
    return session.landscape ? { top: 24, bottom: 24 } : { top: 49, bottom: 24 };
  }

  function chatLayoutMetrics() {
    const vp = activeViewport();
    const insets = safeInsets();
    let maxH;
    if (session.screen === 'share') {
      const rootFrac = vp.h < 600 ? 1 : 0.9;
      const panelH = rootFrac * (vp.h - insets.top);
      maxH = panelH - 28 - insets.bottom;
    } else {
      maxH = vp.h - insets.top - insets.bottom;
    }
    const isVeryShort = maxH < 300;
    const basketHeight = Math.max(88, Math.min(240, (maxH - 300) / 2));
    return { maxH: maxH, isVeryShort: isVeryShort, basketHeight: basketHeight, topInset: isVeryShort ? 16 : 76 };
  }

  // =========================================================================
  // 8. Toolbar (tooling di luar layar)
  // =========================================================================
  const toolbarBody = document.getElementById('toolbar-body');

  function toolbarSelect(id, label, value, options) {
    const opts = options
      .map(
        (o) =>
          '<option value="' +
          esc(o[0]) +
          '"' +
          (o[0] === value ? ' selected' : '') +
          '>' +
          esc(o[1]) +
          '</option>'
      )
      .join('');
    return (
      '<label for="' +
      id +
      '">' +
      esc(label) +
      '</label>' +
      '<select id="' +
      id +
      '" data-tool-select="' +
      id +
      '">' +
      opts +
      '</select>'
    );
  }

  function renderToolbar() {
    if (!toolbarBody) return;
    let html = '';
    html += '<div class="toolbar-current">Hash: #' + esc(currentRoute) + '</div>';
    html += '<div class="toolbar-section">Tampilan</div>';
    html += '<div class="toolbar-row">';
    html +=
      '<button class="toolbar-btn ' +
      (session.font200 ? 'is-on' : '') +
      '" data-tool-action="toggle-font">Font 200%: ' +
      (session.font200 ? 'ON' : 'OFF') +
      '</button>';
    html +=
      '<button class="toolbar-btn ' +
      (session.landscape ? 'is-on' : '') +
      '" data-tool-action="toggle-landscape">Landscape: ' +
      (session.landscape ? 'ON' : 'OFF') +
      '</button>';
    html += '<button class="toolbar-btn" data-tool-action="reset">Reset & putar ulang</button>';
    html += '</div>';
    html +=
      '<p class="toolbar-note">Font 200% hanya membesarkan sp (ukuran & tinggi baris teks), dp tetap. ' +
      'Landscape memakai 740×360 (Onboarding/Home/Pengaturan) atau 891×411 (Share panel/komponen/chat).</p>';

    html += '<div class="toolbar-section">Simulasi server (deterministik, tanpa jaringan)</div>';
    html += toolbarSelect('tool-send-outcome', 'Hasil kirim berikutnya', TOOLS.nextSendOutcome, [
      ['success', 'Sukses (langkah → streaming → jawaban)'],
      ['no_connection', 'Koneksi terputus'],
      ['too_slow', 'Jawabannya kelamaan'],
      ['server_error', 'Server error'],
      ['session_expired', 'Obrolan kedaluwarsa (Mulai ulang)'],
      ['too_many', 'Kebanyakan pertanyaan (60 detik)'],
      ['storage_down', 'Server sedang gangguan'],
      ['wrong_key', 'Kunci API salah'],
      ['missing_key', 'Kunci API belum diisi'],
      ['interrupted', 'Pertanyaan belum sempat terjawab'],
    ]);
    html += toolbarSelect('tool-answer-shape', 'Bentuk jawaban sukses berikutnya', TOOLS.answerShape, [
      ['auto', 'Otomatis (produk → lengkap, tanpa produk → teks saja)'],
      ['full', 'Lengkap (markdown + kartu + sumber)'],
      ['text-only', 'Teks saja (answerTextOnly)'],
      ['sources-only', 'Sumber saja (tanpa kartu)'],
    ]);
    html += toolbarSelect('tool-rating-outcome', 'Hasil jempol berikutnya', TOOLS.ratingOutcome, [
      ['success', 'Berhasil'],
      ['fail', 'Gagal (kembalikan + notice)'],
    ]);
    html += toolbarSelect('tool-feedback-outcome', 'Hasil kirim masukan berikutnya', TOOLS.feedbackOutcome, [
      ['success', 'Berhasil (notice)'],
      ['no_connection', 'Gagal: koneksi terputus'],
      ['too_many', 'Gagal: terlalu sering (60 detik)'],
      ['too_slow', 'Gagal: server kelamaan'],
      ['storage_down', 'Gagal: server gangguan'],
      ['server_error', 'Gagal: server error'],
    ]);

    html += '<div class="toolbar-section">Simulasi Share (Android share sheet → ShareActivity)</div>';
    html += toolbarSelect('tool-share-fixture', 'Barang yang di-Share', TOOLS.shareFixture, [
      ['readyItem', 'Siap: Moondrop (url /1)'],
      ['cheapItem', 'Siap: Handsfree JB-12 (url /2)'],
      ['shopeeItem', 'Siap: SIMGOT Shopee (url /3)'],
      ['loadingItem', 'Memuat (url /4)'],
      ['failedItem', 'Gagal (url /5)'],
      ['goneItem', 'Hilang (url /6)'],
      ['namelessItem', 'Tanpa nama (url /7)'],
      ['noLink', 'Teks tanpa link'],
    ]);
    html += '<div class="toolbar-row">';
    html += '<button class="toolbar-btn" data-tool-action="simulate-share">Share barang ini</button>';
    html += '<button class="toolbar-btn" data-tool-action="open-share-panel">Buka panel Share</button>';
    html += '</div>';
    html += toolbarSelect('tool-reload-outcome', 'Hasil muat ulang preview', TOOLS.reloadOutcome, [
      ['ready', 'Siap (earphone)'],
      ['failed', 'Gagal (koneksi)'],
      ['gone', 'Hilang'],
      ['nameless', 'Tanpa nama'],
      ['loading', 'Tetap memuat'],
    ]);

    html += '<div class="toolbar-section">Daftar state & deep link</div>';
    html +=
      '<p class="toolbar-note">Klik untuk memuat state kanonik (settled, tanpa animasi masuk). ' +
      'Semua hash juga bisa dibuka langsung di address bar.</p>';
    STATE_GROUPS.forEach((group) => {
      html += '<div class="toolbar-section" style="margin-top:12px">' + esc(group.title) + '</div>';
      html += '<div class="toolbar-link-list">';
      group.items.forEach((item) => {
        const active = item.route === currentRoute;
        html +=
          '<button class="toolbar-link ' +
          (active ? 'is-active' : '') +
          '" data-state-route="' +
          esc(item.route) +
          '"><span>' +
          esc(item.label) +
          '</span><span class="route">#' +
          esc(item.route) +
          '</span></button>';
      });
      html += '</div>';
    });
    toolbarBody.innerHTML = html;
  }

  // =========================================================================
  // 9. Helper render (icon, komponen, layar)
  // =========================================================================
  function icon(name, size, extraClass, style, label) {
    const cls = 'icon i-' + name + (extraClass ? ' ' + extraClass : '');
    const st = '--icon-size:' + size + 'px;' + (style || '');
    if (label) {
      return (
        '<span class="' +
        cls +
        '" style="' +
        st +
        '" role="img" aria-label="' +
        esc(label) +
        '"></span>'
      );
    }
    return '<span class="' + cls + '" style="' + st + '" aria-hidden="true"></span>';
  }

  function logoImg(size, alt, extraClass) {
    return (
      '<img class="brand-logo ' +
      (extraClass || '') +
      '" src="assets/icons/ic_sipasti_logo.svg" alt="' +
      esc(alt || '') +
      '"' +
      (alt ? '' : ' aria-hidden="true"') +
      ' style="width:' +
      size +
      'px;height:' +
      size +
      'px">'
    );
  }

  function renderMarkdownLines(text, interactive) {
    const lines = parseMarkdown(text);
    return lines
      .map((line) => {
        const content = line.spans
          .map((span) => {
            const raw = esc(span.text);
            if (span.url != null) {
              if (interactive) {
                return (
                  '<a class="md-link" href="' +
                  esc(span.url) +
                  '" target="_blank" rel="noopener noreferrer">' +
                  raw +
                  '</a>'
                );
              }
              return '<span class="md-link">' + raw + '</span>';
            }
            let html = raw;
            if (span.italic) html = '<em class="md-italic">' + html + '</em>';
            if (span.bold) html = '<strong>' + html + '</strong>';
            return html;
          })
          .join('');
        return (
          '<div class="md-line">' +
          (line.marker != null ? '<span class="md-marker">' + esc(line.marker) + '</span>' : '') +
          '<span class="md-content">' +
          content +
          '</span></div>'
        );
      })
      .join('');
  }

  function renderMarkdownText(text, interactive, streamAttr) {
    return (
      '<div class="md-text"' +
      (streamAttr ? ' data-stream-md' : '') +
      '>' +
      renderMarkdownLines(text, interactive) +
      '</div>'
    );
  }

  function renderProductImage(product, size, interactive) {
    const iconSize = Math.max(16, Math.min(28, size * 0.4));
    return (
      '<div class="product-image" style="width:' +
      size +
      'px;height:' +
      size +
      'px">' +
      icon('tag', iconSize) +
      '</div>'
    );
  }

  function renderProductCard(product, interactive) {
    const p = product || {};
    const shopName = p.marketplace || 'toko';
    const actionLabel = p.priceIdr == null ? 'Lihat harga di ' + shopName : 'Buka di ' + shopName;
    let meta = '';
    if (p.shop != null || p.rating != null) {
      let inner = '';
      if (p.shop != null) {
        inner += '<span class="product-shop t-body-small cl-1">' + esc(p.shop) + '</span>';
      }
      if (p.shop != null && p.rating != null) {
        inner += '<span class="product-dot t-body-small">·</span>';
      }
      if (p.rating != null) {
        inner += icon('star_filled', 13, 'product-star', '', 'Rating');
        inner +=
          '<span class="product-rating t-body-small tnum">' +
          esc(ratingText(p.rating, p.ratingCount)) +
          '</span>';
      }
      meta = '<div class="product-meta">' + inner + '</div>';
    }
    let price = '';
    if (p.priceIdr != null) {
      price =
        '<div class="product-price t-body-large fw-bold tnum">' + esc(rupiah(p.priceIdr)) + '</div>';
    }
    let variant = '';
    if (p.variant != null) {
      variant =
        '<div class="product-variant t-body-small cl-1">Varian: ' + esc(p.variant) + '</div>';
    }
    return (
      '<button type="button" class="product-card pressable"' +
      (interactive
        ? ' data-action="open-link" data-url="' + esc(p.url || '') + '"'
        : '') +
      '>' +
      '<div class="product-card-top">' +
      renderProductImage(p, 64, interactive) +
      '<div class="product-info">' +
      '<div class="product-title t-title-small cl-2"><span class="cl-2-inner">' +
      esc(p.title || '') +
      '</span></div>' +
      price +
      variant +
      meta +
      '</div></div>' +
      '<div class="product-action">' +
      '<span class="product-action-label t-label-large cl-1">' +
      esc(actionLabel) +
      '</span>' +
      icon('external_link', 16, 'product-action-icon') +
      '</div></button>'
    );
  }

  function renderAnswerActions(rating, index, interactive) {
    const muted = 'color:var(--on-surface-muted)';
    const upSelected = rating === 'UP';
    const downSelected = rating === 'DOWN';
    return (
      '<div class="answer-actions">' +
      '<button type="button" class="icon-btn-48 pressable" style="' +
      muted +
      '" aria-label="Salin jawaban"' +
      (interactive ? ' data-action="copy-answer" data-index="' + index + '"' : '') +
      '>' +
      icon('copy', 20) +
      '</button>' +
      '<button type="button" class="icon-btn-48 pressable" style="' +
      muted +
      '" aria-label="Bagikan jawaban"' +
      (interactive ? ' data-action="share-answer" data-index="' + index + '"' : '') +
      '>' +
      icon('share', 20) +
      '</button>' +
      '<button type="button" class="icon-btn-48 pressable" style="color:' +
      (upSelected ? 'var(--primary)' : 'var(--on-surface-muted)') +
      '" aria-label="Jawaban membantu" aria-pressed="' +
      (upSelected ? 'true' : 'false') +
      '"' +
      (interactive
        ? ' data-action="rate" data-index="' + index + '" data-rating="UP"'
        : '') +
      '>' +
      icon(upSelected ? 'thumb_up_filled' : 'thumb_up', 20) +
      '</button>' +
      '<button type="button" class="icon-btn-48 pressable" style="color:' +
      (downSelected ? 'var(--error)' : 'var(--on-surface-muted)') +
      '" aria-label="Jawaban kurang membantu" aria-pressed="' +
      (downSelected ? 'true' : 'false') +
      '"' +
      (interactive
        ? ' data-action="rate" data-index="' + index + '" data-rating="DOWN"'
        : '') +
      '>' +
      icon(downSelected ? 'thumb_down_filled' : 'thumb_down', 20) +
      '</button>' +
      '</div>'
    );
  }

  function renderSources(label, sources, isOpen, index, interactive) {
    const rows = sources
      .map(
        (s) =>
          '<div class="sources-divider"></div>' +
          '<button type="button" class="source-row pressable"' +
          (interactive
            ? ' data-action="open-link" data-url="' + esc(s.url) + '"'
            : '') +
          '>' +
          '<span class="source-title t-body-small cl-2"><span class="cl-2-inner">' +
          esc(s.title) +
          '</span></span>' +
          icon('external_link', 16, 'source-icon') +
          '</button>'
      )
      .join('');
    return (
      '<div class="sources' +
      (isOpen ? ' is-open' : '') +
      '" data-sources-index="' +
      index +
      '">' +
      '<button type="button" class="sources-head pressable" data-action="toggle-sources" data-index="' +
      index +
      '" aria-expanded="' +
      (isOpen ? 'true' : 'false') +
      '">' +
      icon('link', 18, 'tint-muted') +
      '<span class="sources-label t-label-large">' +
      esc(label) +
      '</span>' +
      icon(
        'chevron_down',
        18,
        'sources-chevron' + (isOpen ? ' is-open' : ''),
        '',
        isOpen ? 'Tutup daftar sumber' : 'Buka daftar sumber'
      ) +
      '</button>' +
      '<div class="sources-body"><div class="sources-body-clip">' +
      rows +
      '</div></div></div>'
    );
  }

  function renderAnswer(msg, index, appLike, interactive) {
    const rating = msg.rating || 'NONE';
    let html = renderMarkdownText(msg.answer || '', interactive, false);
    (msg.cards || []).forEach((product) => {
      html += renderProductCard(product, interactive);
    });
    if (msg.sources && msg.sources.length > 0) {
      const label =
        (msg.cards || []).length === 0
          ? msg.sources.length + ' halaman dibuka'
          : msg.sources.length + ' halaman lain dibuka';
      const open = !!(appLike && appLike.sourcesOpen && appLike.sourcesOpen[index]);
      html += renderSources(label, msg.sources, open, index, interactive);
    }
    html += renderAnswerActions(rating, index, interactive);
    html += '<div class="answer-disclaimer t-body-small">' + esc(DISCLAIMER) + '</div>';
    return '<div class="answer-view">' + html + '</div>';
  }

  function renderQuestionCore(question, interactive) {
    const products = (question.products || [])
      .map(
        (p) =>
          '<div class="question-product">' +
          renderProductImage(p, 32, interactive) +
          '<div class="question-product-title t-body-small fw-semibold cl-1">' +
          esc(p.title || '') +
          '</div></div>'
      )
      .join('');
    return (
      '<div class="question-row"><div class="question-bubble">' +
      products +
      '<div class="question-text t-body-medium pre-wrap">' +
      esc(question.text || '') +
      '</div></div></div>'
    );
  }

  function renderGreeting() {
    return (
      '<div class="empty-greeting">' +
      logoImg(32, '', 'empty-greeting-logo') +
      '<div class="empty-greeting-bubble"><div class="empty-greeting-text t-body-medium">' +
      esc(GREETING_TEXT) +
      '</div></div></div>'
    );
  }

  function renderWorkingView(steps, writing, interactive) {
    if (writing && writing.length > 0) {
      return (
        '<div class="working-view">' +
        renderMarkdownText(writing, interactive, true) +
        '</div>'
      );
    }
    const done = (steps || []).filter((s) => s.status === 'done');
    let current = 'Sebentar ya…';
    for (let i = (steps || []).length - 1; i >= 0; i--) {
      if (steps[i].status !== 'done') {
        current = steps[i].message;
        break;
      }
    }
    let html = '<div class="working-view"><div class="working-steps">';
    done.forEach((step) => {
      html +=
        '<div class="working-row">' +
        icon('check', 16, 'working-check', '', 'Selesai') +
        '<span class="working-done-text t-body-small">' +
        esc(step.message) +
        '</span></div>';
    });
    html +=
      '<div class="working-row"><span class="spinner" role="progressbar" aria-label="Memuat"></span>' +
      '<span class="working-current-text t-body-medium">' +
      esc(current) +
      '</span></div>';
    html += '</div></div>';
    return html;
  }

  function renderMessageBox(message, opts) {
    const o = opts || {};
    const isError = !!o.isError;
    const hasButton = o.buttonText != null;
    return (
      '<div class="messagebox ' +
      (isError ? 'is-error' : 'is-notice') +
      (hasButton ? ' has-button' : '') +
      '">' +
      '<div class="messagebox-row">' +
      icon(isError ? 'alert_circle' : 'info', 20, 'messagebox-icon') +
      '<div class="messagebox-text t-body-medium">' +
      esc(message) +
      '</div></div>' +
      (hasButton
        ? '<div class="messagebox-actions"><button type="button" class="text-btn pressable"' +
          (o.interactive === false
            ? ''
            : ' data-action="' +
              esc(o.action || 'noop') +
              '"' +
              (o.dataIndex != null ? ' data-index="' + esc(o.dataIndex) + '"' : '')) +
          '>' +
          esc(o.buttonText) +
          '</button></div>'
        : '') +
      '</div>'
    );
  }

  function renderBasketCards(basket, maxHeight, interactive) {
    if (!basket || basket.length === 0) return '';
    const cards = basket
      .map((item) => {
        const isError = item.errorMessage != null;
        let content = '';
        if (item.errorMessage != null) {
          content =
            '<div class="basket-error">' +
            '<div class="basket-error-title t-title-small">Produk belum bisa dibuka</div>' +
            '<div class="basket-error-reason t-body-small cl-2"><span class="cl-2-inner">' +
            esc(item.errorMessage) +
            '</span></div>' +
            '<button type="button" class="text-btn pressable"' +
            (interactive
              ? ' data-action="reload-product" data-url="' + esc(item.url) + '"'
              : '') +
            '>Coba lagi</button></div>';
        } else if (item.preview == null) {
          content =
            '<div class="basket-loading">' +
            '<div class="basket-loading-box"><span class="spinner is-20" role="progressbar" aria-label="Memuat"></span></div>' +
            '<span class="basket-loading-text t-body-medium">Membuka produk…</span></div>';
        } else if (basketIsGone(item)) {
          content =
            '<div class="basket-gone">' +
            icon('alert_circle', 20) +
            '<span class="basket-gone-text t-body-small">Produk ini sudah tidak ada. Hapus, lalu coba link lain.</span></div>';
        } else if (basketNeedsName(item)) {
          content =
            '<div class="basket-nameless"><div class="outlined-field' +
            (String(item.typedName || '').length ? ' has-value' : '') +
            '">' +
            '<span class="outlined-field-label t-body-large">' +
            esc(NAMELESS_LABEL) +
            '</span>' +
            '<input class="outlined-field-input t-body-large" type="text" value="' +
            esc(item.typedName || '') +
            '" data-input="product-name" data-url="' +
            esc(item.url) +
            '" aria-label="' +
            esc(NAMELESS_LABEL) +
            '"' +
            (interactive ? '' : ' readonly') +
            '></div></div>';
        } else {
          const p = item.preview;
          let priceLine = '';
          if (p.priceIdr != null) {
            const pieces = [rupiah(p.priceIdr)];
            if (p.variant != null) pieces.push(p.variant);
            priceLine =
              '<div class="basket-sub t-body-small cl-1 tnum">' +
              esc(pieces.join(' · ')) +
              '</div>';
          }
          const metaPieces = [];
          if (p.marketplace != null) metaPieces.push(p.marketplace);
          if (p.shop != null) metaPieces.push(p.shop);
          content =
            '<div class="basket-ready">' +
            renderProductImage(p, 48, interactive) +
            '<div class="basket-ready-info">' +
            '<div class="basket-title t-title-small cl-1">' +
            esc(p.title || '') +
            '</div>' +
            priceLine +
            '<div class="basket-meta t-body-small cl-1">' +
            esc(metaPieces.join(' · ')) +
            '</div></div></div>';
        }
        return (
          '<div class="basket-card' +
          (isError ? ' is-error' : '') +
          '"><div class="basket-card-row"><div class="basket-card-content">' +
          content +
          '</div><button type="button" class="icon-btn-48 pressable" aria-label="Hapus"' +
          (interactive
            ? ' data-action="remove-product" data-url="' + esc(item.url) + '"'
            : '') +
          '>' +
          icon('close', 20) +
          '</button></div></div>'
        );
      })
      .join('');
    const style = maxHeight != null ? ' style="max-height:' + maxHeight + 'px"' : '';
    return '<div class="basket-cards"' + style + '><div class="basket-inner">' + cards + '</div></div>';
  }
  function renderSuggestions(list, enabled, interactive) {
    if (!list || list.length === 0) return '';
    const chips = list
      .map(
        (text) =>
          '<button type="button" class="suggestion-chip t-label-large' +
          (enabled ? ' pressable' : ' is-disabled') +
          '"' +
          (enabled ? '' : ' disabled') +
          (enabled && interactive
            ? ' data-action="suggestion" data-text="' + esc(text) + '"'
            : '') +
          '>' +
          esc(text) +
          '</button>'
      )
      .join('');
    return '<div class="suggestions">' + chips + '</div>';
  }

  function renderChatInput(opts) {
    const text = opts.text || '';
    const canSend = !!opts.canSend && text.trim().length > 0;
    const interactive = opts.interactive !== false;
    return (
      '<div class="chat-input-wrap"><div class="chat-input-surface"><div class="chat-input-row">' +
      '<div class="chat-input-box"><textarea class="chat-textarea t-body-large" data-input="' +
      (opts.inputName || 'chat') +
      '" data-focus-key="' +
      esc(opts.focusKey || 'chat-input') +
      '" rows="1" placeholder="' +
      esc(opts.placeholder || CHAT_PLACEHOLDER) +
      '" aria-label="' +
      esc(opts.placeholder || CHAT_PLACEHOLDER) +
      '"' +
      (interactive ? '' : ' readonly') +
      '>' +
      esc(text) +
      '</textarea></div>' +
      '<button type="button" class="send-btn-area pressable" aria-label="Kirim"' +
      (interactive ? ' data-action="' + (opts.action || 'send') + '"' : '') +
      (opts.allowDisabled === false ? '' : canSend ? '' : ' disabled') +
      '><span class="send-btn-inner">' +
      icon('send', 20) +
      '</span></button></div></div></div>'
    );
  }

  function renderMenuItem(label, iconName, action, isError) {
    const cls = 'menu-item pressable' + (isError ? ' is-error' : '');
    return (
      '<button type="button" class="' +
      cls +
      '" role="menuitem" data-action="' +
      action +
      '">' +
      '<span class="menu-icon-box">' +
      icon(iconName, 19) +
      '</span>' +
      '<span class="menu-item-text t-body-medium">' +
      esc(label) +
      '</span></button>'
    );
  }

  function renderChatMenu(chat) {
    const messages = chat.messages || [];
    const lastAnswer = [...messages].reverse().find((m) => m.kind === 'sipasti');
    const has = messages.length > 0;
    let items = '';
    if (has) {
      if (lastAnswer) items += renderMenuItem('Bagikan', 'share', 'menu-share', false);
      items += renderMenuItem(
        chat.isPinned ? 'Lepas sematan' : 'Sematkan',
        'pin',
        'menu-pin',
        false
      );
      items += renderMenuItem('Ganti nama', 'edit', 'menu-rename', false);
      items += '<div class="menu-divider"></div>';
    }
    items += renderMenuItem('Cara pakai', 'help', 'menu-help', false);
    items += renderMenuItem('Kirim masukan', 'chat_bubble', 'menu-feedback', false);
    if (has) {
      items += '<div class="menu-divider"></div>';
      items += renderMenuItem('Hapus chat', 'trash', 'menu-delete', true);
    }
    return '<div class="fch-menu" role="menu" aria-label="Menu chat">' + items + '</div>';
  }

  function renderFloatingHeader(title, subtitle, closeText, app) {
    return (
      '<header class="floating-chat-header"><div class="fch-inner">' +
      '<button type="button" class="circle-btn-area fch-back pressable" data-action="chat-close" aria-label="' +
      esc(closeText) +
      '"><span class="circle-btn is-translucent">' +
      icon('back', 20) +
      '</span></button>' +
      '<div class="fch-title-col"><div class="fch-title t-title-small fw-bold cl-1">' +
      esc(title) +
      '</div><div class="fch-subtitle t-label-small cl-1">' +
      esc(subtitle) +
      '</div></div>' +
      '<div class="fch-right-anchor"><div class="fch-pill">' +
      '<button type="button" class="fch-pill-btn pressable" data-action="new-chat" aria-label="Chat baru">' +
      icon('compose', 19) +
      '</button>' +
      '<button type="button" class="fch-pill-btn pressable" data-action="toggle-menu" aria-label="Menu chat" aria-expanded="' +
      (app.menuOpen ? 'true' : 'false') +
      '">' +
      icon('more_horiz', 20) +
      '</button></div></div></div></header>'
    );
  }

  function renderScrollButton() {
    return (
      '<button type="button" class="scroll-latest-btn pressable" data-action="scroll-latest" aria-label="Ke pesan terbaru">' +
      '<span class="scroll-latest-inner">' +
      icon('chevron_down', 18) +
      '</span></button>'
    );
  }

  function renderOutlinedField(opts) {
    const isMultiline = !!opts.multiline;
    const disabled = !!opts.disabled;
    const hasValue = String(opts.value || '').length > 0;
    const cls =
      'outlined-field' +
      (isMultiline ? ' is-multiline' : '') +
      (hasValue ? ' has-value' : '') +
      (disabled ? ' is-disabled' : '') +
      (opts.extraClass ? ' ' + opts.extraClass : '');
    let field;
    if (isMultiline) {
      field =
        '<textarea class="outlined-field-input t-body-large" data-input="' +
        esc(opts.inputName || 'feedback') +
        '" data-focus-key="' +
        esc(opts.focusKey || opts.inputName || 'field') +
        '" maxlength="' +
        (opts.maxLength || MAX_COMMENT_LENGTH) +
        '" aria-label="' +
        esc(opts.label || '') +
        '" autocapitalize="sentences"' +
        (opts.readonly ? ' readonly' : '') +
        (disabled ? ' disabled' : '') +
        '>' +
        esc(opts.value || '') +
        '</textarea>';
    } else {
      field =
        '<input class="outlined-field-input t-body-large" type="text" data-input="' +
        esc(opts.inputName || 'rename') +
        '" data-focus-key="' +
        esc(opts.focusKey || opts.inputName || 'field') +
        '" maxlength="' +
        (opts.maxLength || MAX_TITLE_LENGTH) +
        '" aria-label="' +
        esc(opts.label || '') +
        '" value="' +
        esc(opts.value || '') +
        '"' +
        (opts.readonly ? ' readonly' : '') +
        (disabled ? ' disabled' : '') +
        '>';
    }
    return (
      '<div class="' +
      cls +
      '" data-field-wrap="' +
      esc(opts.inputName || 'field') +
      '"><span class="outlined-field-label t-body-large">' +
      esc(opts.label) +
      '</span>' +
      field +
      '</div>'
    );
  }

  function renderDialogPanel(kind, opts) {
    const o = opts || {};
    const app = session.app;
    let title = '';
    let body = '';
    let confirmText = 'Oke';
    let canConfirm = true;
    let confirmAction = 'dialog-confirm';
    let confirmError = false;
    let dismissText = null;
    if (kind === 'help') {
      title = 'Cara pakai SiPasti';
      body =
        '<div class="t-body-medium pre-line">' + esc(HELP_TEXT) + '</div>';
      confirmText = 'Oke';
    } else if (kind === 'rename') {
      title = 'Ganti nama';
      const value = o.value != null ? o.value : app.renameText || '';
      canConfirm = value.trim().length > 0;
      confirmText = 'Simpan';
      dismissText = 'Batal';
      body =
        renderOutlinedField({
          inputName: 'rename',
          focusKey: 'rename-input',
          label: RENAME_LABEL,
          value: value,
          maxLength: MAX_TITLE_LENGTH,
          readonly: o.readonly,
        });
    } else if (kind === 'delete') {
      title = 'Hapus chat ini?';
      body = '<div class="t-body-medium">' + esc(DELETE_TEXT) + '</div>';
      confirmText = 'Hapus chat';
      confirmError = true;
      dismissText = 'Batal';
    } else if (kind === 'feedback') {
      title = 'Kirim masukan';
      const fb = o.feedback || app.feedback;
      const text = o.text != null ? o.text : app.feedbackText || '';
      confirmText = fb.isSending ? 'Mengirim…' : 'Kirim';
      canConfirm = text.trim().length > 0 && !fb.isSending;
      dismissText = 'Batal';
      let err = '';
      if (fb.errorMessage) {
        err =
          '<div class="dialog-feedback-error t-body-medium">Belum terkirim. ' +
          esc(fb.errorMessage) +
          '</div>';
      }
      body =
        err +
        renderOutlinedField({
          inputName: 'feedback',
          focusKey: 'feedback-input',
          label: FEEDBACK_LABEL,
          value: text,
          multiline: true,
          disabled: !!fb.isSending,
          readonly: o.readonly,
          maxLength: MAX_COMMENT_LENGTH,
          extraClass: 'dialog-feedback-textfield',
        }) +
        '<div class="dialog-feedback-helper t-body-small">' + esc(FEEDBACK_HELPER) + '</div>';
      body = '<div style="display:flex;flex-direction:column;gap:12px">' + body + '</div>';
    }
    const interactive = o.interactive !== false;
    let buttons = '';
    if (dismissText != null) {
      buttons +=
        '<button type="button" class="text-btn pressable"' +
        (interactive ? ' data-action="dialog-dismiss"' : '') +
        ' style="color:var(--on-surface-variant)">' +
        esc(dismissText) +
        '</button>';
    }
    buttons +=
      '<button type="button" class="text-btn pressable is-dialog-confirm' +
      (canConfirm ? '' : ' is-disabled-confirm') +
      '"' +
      (interactive ? ' data-action="' + confirmAction + '"' : '') +
      (canConfirm ? '' : ' disabled') +
      ' style="color:' +
      (!canConfirm
        ? 'rgba(234,243,255,0.38)'
        : confirmError
        ? 'var(--error)'
        : 'var(--primary)') +
      '">' +
      esc(confirmText) +
      '</button>';
    return (
      '<div class="dialog-overlay">' +
      '<div class="dialog-scrim"' +
      (interactive ? ' data-action="dialog-dismiss"' : '') +
      '></div>' +
      '<div class="dialog-panel" role="dialog" aria-modal="true" aria-label="' +
      esc(title) +
      '">' +
      '<div class="dialog-title t-title-medium">' +
      esc(title) +
      '</div>' +
      '<div class="dialog-text">' +
      body +
      '</div>' +
      '<div class="dialog-buttons">' +
      buttons +
      '</div></div></div>'
    );
  }

  function renderDialogOverlayRuntime() {
    const app = session.app;
    if (app.dialog) return renderDialogPanel(app.dialog, { interactive: true });
    if (app.feedback.isOpen) {
      return renderDialogPanel('feedback', {
        interactive: true,
        feedback: app.feedback,
        text: app.feedbackText,
      });
    }
    return '';
  }

  function renderChatScreen() {
    const app = session.app;
    const chat = app.chat;
    const metrics = chatLayoutMetrics();
    const isShare = session.screen === 'share';
    const closeText = isShare ? 'Tutup' : 'Kembali';
    const canSendState = !chat.isWorking && app.basket.every(basketIsReady);
    const title = chat.customTitle != null ? chat.customTitle : chat.productName;
    const headerTitle = title != null ? title : 'SiPasti';
    const subtitle = title != null ? 'SiPasti' : 'Cek cocok sebelum beli';

    let animateStart = chat.messages.length;
    if (
      LAST_MSG_VIEW.screen === session.screen &&
      LAST_MSG_VIEW.count >= 0 &&
      chat.messages.length > LAST_MSG_VIEW.count
    ) {
      animateStart = LAST_MSG_VIEW.count;
    }
    LAST_MSG_VIEW = { screen: session.screen, count: chat.messages.length };
    let itemsHtml = '';
    chat.messages.forEach((m, i) => {
      const enterClass =
        i >= animateStart && !prefersReducedMotion() ? ' msg-enter' : '';
      if (m.kind === 'user') {
        itemsHtml +=
          '<div class="msg-row' +
          enterClass +
          '" data-msg-index="' +
          i +
          '" data-msg-kind="user">' +
          renderQuestionCore(m, true) +
          '</div>';
      } else {
        itemsHtml +=
          '<div class="msg-row' +
          enterClass +
          '" data-msg-index="' +
          i +
          '" data-msg-kind="sipasti">' +
          renderAnswer(m, i, app, true) +
          '</div>';
      }
    });
    if (chat.messages.length === 0) {
      itemsHtml += '<div class="msg-row-empty">' + renderGreeting() + '</div>';
    }
    if (chat.isWorking) {
      itemsHtml +=
        '<div class="msg-row">' +
        renderWorkingView(chat.steps || [], chat.writing || '', true) +
        '</div>';
    }
    if (chat.error) {
      itemsHtml +=
        '<div class="msg-row">' +
        renderMessageBox(chat.error.message, {
          isError: true,
          buttonText: chat.error.buttonText,
          action: 'retry',
        }) +
        '</div>';
    }
    if ((app.isKeyMissing || chat.isKeyMissing) && !chat.error) {
      itemsHtml +=
        '<div class="msg-row">' +
        renderMessageBox(ERROR_MESSAGES.missing_key, { isError: true }) +
        '</div>';
    }
    const noticeText = chat.notice || (chat.isRatingFailed ? RATING_FAILED_NOTICE : null);
    const noticeHtml = noticeText
      ? '<div class="chat-notice">' +
        renderMessageBox(noticeText, {
          isError: false,
          buttonText: 'Oke',
          action: 'dismiss-notice',
        }) +
        '</div>'
      : '';
    const basketHtml =
      !metrics.isVeryShort && app.basket.length > 0
        ? renderBasketCards(app.basket, metrics.basketHeight, true)
        : '';
    const suggestionsHtml =
      !metrics.isVeryShort && chat.suggestions && chat.suggestions.length > 0
        ? renderSuggestions(chat.suggestions, canSendState, true)
        : '';
    const inputHtml = renderChatInput({
      text: app.input,
      canSend: canSendState,
      interactive: true,
      focusKey: 'chat-input',
      placeholder: CHAT_PLACEHOLDER,
    });
    const headerHtml = !metrics.isVeryShort
      ? renderFloatingHeader(headerTitle, subtitle, closeText, app)
      : '';
    const menuHtml = !metrics.isVeryShort && app.menuOpen ? renderChatMenu(chat) : '';
    const menuBackdrop = !metrics.isVeryShort && app.menuOpen
      ? '<div class="menu-backdrop" data-action="close-menu"></div>'
      : '';
    const contentStyle =
      'padding-top:' + metrics.topInset + 'px;padding-bottom:24px;';
    return (
      '<div class="app-screen chat-screen" data-screen="chat">' +
      '<div class="chat-body"><div class="chat-column">' +
      '<div class="message-area">' +
      '<div class="message-list" data-scroll-key="messages"><div class="message-list-inner" style="' +
      contentStyle +
      '">' +
      itemsHtml +
      '</div></div>' +
      '<div class="message-bottom-fade"></div>' +
      '<div data-scroll-latest-slot></div>' +
      headerHtml +
      '</div>' +
      noticeHtml +
      basketHtml +
      suggestionsHtml +
      inputHtml +
      '</div></div>' +
      menuBackdrop +
      menuHtml +
      (session.screen === 'share' ? '' : renderDialogOverlayRuntime()) +
      '</div>'
    );
  }

  function renderTopBar(opts) {
    let html = '<header class="top-bar">';
    if (opts.leftButton) {
      html +=
        '<button type="button" class="circle-btn-area pressable" aria-label="' +
        esc(opts.leftButton.label) +
        '"' +
        (opts.interactive === false
          ? ''
          : ' data-action="' + opts.leftButton.action + '"') +
        '><span class="circle-btn">' +
        icon(opts.leftButton.icon, 20) +
        '</span></button>';
    }
    if (opts.showLogo) {
      html += '<span class="top-bar-logo-wrap">' + logoImg(36, '', 'top-bar-logo') + '</span>';
    }
    html += '<h1 class="top-bar-title t-title-large">' + esc(opts.title) + '</h1>';
    if (opts.rightButton) {
      html +=
        '<button type="button" class="circle-btn-area pressable" aria-label="' +
        esc(opts.rightButton.label) +
        '"' +
        (opts.interactive === false
          ? ''
          : ' data-action="' + opts.rightButton.action + '"') +
        '><span class="circle-btn">' +
        icon(opts.rightButton.icon, 20) +
        '</span></button>';
    }
    html += '</header>';
    return html;
  }

  function renderOnboarding() {
    const animate = PLAY_ONBOARDING_ANIMATION && !prefersReducedMotion();
    const headerCls = animate ? ' ob-anim-header' : '';
    const buttonCls = animate ? ' ob-anim-button' : '';
    const logoCls = animate ? ' ob-anim-logo' : '';
    let stepsHtml = '';
    ONBOARDING_STEPS.forEach((text, index) => {
      const stepCls = animate ? ' ob-anim-step-' + index : '';
      stepsHtml +=
        '<div class="ob-step' +
        stepCls +
        '" role="group"><div class="ob-step-left"><div class="ob-step-num t-label-large">' +
        (index + 1) +
        '</div>' +
        (index < ONBOARDING_STEPS.length - 1 ? '<div class="ob-step-line"></div>' : '') +
        '</div><div class="ob-step-text t-body-large">' +
        esc(text) +
        '</div></div>';
    });
    return (
      '<div class="app-screen onboarding-screen" data-screen="onboarding"><div class="scaffold-inner">' +
      '<div class="onboarding-scroll" data-scroll-key="onboarding"><div class="onboarding-inner">' +
      '<div class="ob-spacer-8"></div>' +
      '<div class="onboarding-middle">' +
      '<div class="ob-header' +
      headerCls +
      '">' +
      logoImg(76, 'Logo SiPasti', 'ob-logo' + logoCls) +
      '<div class="ob-spacer-20"></div>' +
      '<div class="ob-title t-headline-medium">SiPasti</div>' +
      '<div class="ob-spacer-8b"></div>' +
      '<div class="ob-subtitle t-body-large tint-variant">' +
      esc(ONBOARDING_SUBTITLE) +
      '</div></div>' +
      '<div class="ob-spacer-32"></div>' +
      '<div class="ob-card"><div class="ob-steps">' +
      stepsHtml +
      '</div></div></div>' +
      '<div class="ob-button-wrap' +
      buttonCls +
      '"><button type="button" class="btn-filled" data-action="onboarding-done">Mulai</button></div>' +
      '</div></div></div></div>'
    );
  }

  function renderHome() {
    const app = session.app;
    const chats = app.archive.chats.slice().sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
    let content = '';
    if (chats.length === 0) {
      content =
        '<div class="empty-history-wrap"><div class="empty-history-scroll" data-scroll-key="home">' +
        '<div class="history-title t-title-medium">Riwayat cek</div>' +
        '<div class="empty-history-body">' +
        '<div class="empty-history-icon">' +
        icon('share', 28) +
        '</div>' +
        '<div class="t-body-large tint-variant text-center">' +
        esc(EMPTY_HISTORY_TEXT) +
        '</div></div>' +
        '<div class="empty-history-spacer"></div>' +
        '</div></div>';
    } else {
      const rows = chats
        .map((c) => {
          const title = savedChatTitle(c);
          return (
            '<button type="button" class="history-row pressable" data-action="home-open-chat" data-id="' +
            esc(c.id) +
            '"><div class="history-row-text">' +
            '<div class="history-row-title t-title-small cl-2"><span class="cl-2-inner">' +
            esc(title) +
            '</span></div>' +
            '<div class="history-row-time t-body-small">' +
            esc(c.time) +
            '</div></div>' +
            (c.isPinned ? icon('pin', 20, 'history-pin', '', 'Disematkan') : '') +
            '</button>'
          );
        })
        .join('');
      content =
        '<div class="history-list" data-scroll-key="home">' +
        '<div class="history-title t-title-medium">Riwayat cek</div>' +
        rows +
        '</div>';
    }
    const waiting = app.basket.length;
    let buttonText;
    if (waiting > 0) buttonText = 'Lanjut tanya ' + waiting + ' barang';
    else if (app.archive.currentId != null) buttonText = 'Lanjutkan chat';
    else buttonText = 'Chat dengan SiPasti';
    return (
      '<div class="app-screen home-screen" data-screen="home"><div class="scaffold-inner">' +
      renderTopBar({
        title: 'SiPasti',
        showLogo: true,
        rightButton: { icon: 'settings', label: 'Pengaturan', action: 'open-settings' },
        interactive: true,
      }) +
      '<div class="home-content">' +
      content +
      '</div>' +
      '<div class="home-cta"><button type="button" class="btn-filled" data-action="home-ask">' +
      esc(buttonText) +
      '</button></div>' +
      '</div></div>'
    );
  }

  function renderSettings() {
    const app = session.app;
    let keyMissing = '';
    if (app.isKeyMissing) {
      keyMissing =
        '<div style="padding-bottom:16px">' +
        renderMessageBox(ERROR_MESSAGES.missing_key, { isError: true, interactive: false }) +
        '</div>';
    }
    return (
      '<div class="app-screen settings-screen" data-screen="settings"><div class="scaffold-inner">' +
      renderTopBar({
        title: 'Pengaturan',
        leftButton: { icon: 'back', label: 'Kembali', action: 'settings-back' },
        interactive: true,
      }) +
      '<div class="settings-scroll" data-scroll-key="settings">' +
      keyMissing +
      '<button type="button" class="guide-row pressable" data-action="open-guide">' +
      icon('help', 20, 'tint-primary') +
      '<span class="guide-row-label t-body-large">Cara pakai Share</span>' +
      icon('chevron_right', 20, 'tint-muted') +
      '</button>' +
      '<div class="settings-section-title t-title-medium">Tentang</div>' +
      '<div class="about-card">' +
      '<div class="t-body-medium">' +
      esc(ABOUT_1) +
      '</div>' +
      '<div class="t-body-medium">' +
      esc(ABOUT_2) +
      '</div>' +
      '<div class="about-version t-body-small">Versi ' +
      esc(VERSION) +
      '</div></div></div></div></div>'
    );
  }

  function renderShareScreen() {
    const vp = activeViewport();
    const frac = vp.h < 600 ? 1 : 0.9;
    const animate = PLAY_SHARE_OPEN_ANIMATION && !prefersReducedMotion();
    const cls = animate ? ' is-opening' : '';
    return (
      '<div class="app-screen share-screen" data-screen="share" style="--panel-frac:' +
      frac +
      '">' +
      '<div class="share-backdrop"></div>' +
      '<div class="share-dimming' +
      cls +
      '" data-share-dimming data-action="close-share-scrim"></div>' +
      '<div class="share-panel-wrap"><div class="share-panel' +
      cls +
      '" role="region" aria-label="SiPasti" data-share-panel>' +
      '<div class="share-handle-wrap"><button type="button" class="share-handle-btn" data-action="close-share" aria-label="Tutup panel"><span class="share-handle"></span></button></div>' +
      '<div class="share-content">' +
      renderChatScreen() +
      '</div></div></div>' +
      renderDialogOverlayRuntime() +
      '</div>'
    );
  }

  function renderComponentScreen() {
    const key = (session.component && session.component.key) || 'markdown';
    const font = !!session.font200;
    let inner = '';
    if (key === 'markdown') {
      inner = renderMarkdownText(SAMPLE.markdown, false, false);
    } else if (key === 'messagebox-error') {
      inner =
        '<div style="padding:16px">' +
        renderMessageBox(ERROR_MESSAGES.no_connection, {
          isError: true,
          buttonText: 'Coba lagi',
          interactive: false,
        }) +
        '</div>';
    } else if (key === 'messagebox-notice') {
      inner =
        '<div style="padding:16px">' +
        renderMessageBox(NO_LINK_NOTICE, {
          isError: false,
          buttonText: 'Oke',
          interactive: false,
        }) +
        '</div>';
    } else if (key === 'product-card') {
      inner =
        '<div style="padding:16px">' +
        renderProductCard(SAMPLE_PRODUCTS.earphone, false) +
        '</div>';
    } else if (key === 'product-card-no-price') {
      inner =
        '<div style="padding:16px">' +
        renderProductCard(SAMPLE_PRODUCTS.shopeeEarphone, false) +
        '</div>';
    } else if (key === 'product-image') {
      inner = renderProductImage(null, 64, false);
    } else if (key === 'topbar') {
      inner =
        '<div class="component-topbar-samples">' +
        renderTopBar({
          title: 'SiPasti',
          showLogo: true,
          rightButton: { icon: 'settings', label: 'Pengaturan', action: '' },
          interactive: false,
        }) +
        renderTopBar({
          title: 'Pengaturan',
          leftButton: { icon: 'back', label: 'Kembali', action: '' },
          interactive: false,
        }) +
        '</div>';
    } else if (key === 'question') {
      inner =
        '<div style="padding:16px">' +
        renderQuestionCore(sampleCompareQuestion(), false) +
        '</div>';
    } else if (key === 'answer') {
      const appLike = { sourcesOpen: { 0: !!(session.component && session.component.sourcesOpen) } };
      inner =
        '<div style="padding:20px">' +
        renderAnswer(sampleAnswer('NONE'), 0, appLike, false) +
        '</div>';
    } else if (key === 'answer-text-only') {
      const appLike = { sourcesOpen: {} };
      inner =
        '<div style="padding:20px">' +
        renderAnswer(sampleAnswerTextOnly(), 0, appLike, false) +
        '</div>';
    } else if (key === 'working-steps') {
      inner =
        '<div style="padding:20px">' +
        renderWorkingView(SAMPLE.steps, '', false) +
        '</div>';
    } else if (key === 'working-writing') {
      inner =
        '<div style="padding:20px">' +
        renderWorkingView(SAMPLE.steps, SAMPLE.halfWritten, false) +
        '</div>';
    } else if (key === 'basket-ready') {
      inner = renderBasketCards(
        [makeBasketItem('readyItem'), makeBasketItem('shopeeItem')],
        null,
        false
      );
    } else if (key === 'basket-ready-single') {
      inner = renderBasketCards([makeBasketItem('readyItem')], null, false);
    } else if (key === 'basket-loading') {
      inner = renderBasketCards([makeBasketItem('loadingItem')], null, false);
    } else if (key === 'basket-problem') {
      inner = renderBasketCards(
        [makeBasketItem('failedItem'), makeBasketItem('goneItem'), makeBasketItem('namelessItem')],
        null,
        false
      );
    } else if (key === 'chat-input') {
      inner =
        '<div style="display:flex;flex-direction:column;gap:8px">' +
        renderSuggestions(SAMPLE.suggestions, true, false) +
        renderChatInput({
          text: '',
          canSend: false,
          interactive: false,
          focusKey: 'comp-chat-input-empty',
          placeholder: CHAT_PLACEHOLDER,
        }) +
        renderChatInput({
          text: 'mending mana?',
          canSend: true,
          interactive: false,
          focusKey: 'comp-chat-input-filled',
          placeholder: CHAT_PLACEHOLDER,
        }) +
        '</div>';
    } else if (key === 'chat-input-largefont') {
      inner =
        '<div style="display:flex;flex-direction:column">' +
        renderSuggestions(SAMPLE.suggestions, true, false) +
        renderChatInput({
          text: 'mending mana?',
          canSend: true,
          interactive: false,
          focusKey: 'comp-chat-input-large',
          placeholder: CHAT_PLACEHOLDER,
        }) +
        '</div>';
    } else {
      inner = renderMarkdownText(SAMPLE.markdown, false, false);
    }
    return (
      '<div class="app-screen component-screen" data-screen="component">' +
      '<div class="component-surface">' +
      inner +
      '</div></div>'
    );
  }

  function renderDialogPreviewScreen() {
    const key = (session.component && session.component.key) || 'help';
    let panel = '';
    if (key === 'help') {
      panel = renderDialogPanel('help', { interactive: false });
    } else if (key === 'rename') {
      panel = renderDialogPanel('rename', {
        interactive: false,
        value: SAMPLE_PRODUCTS.earphone.title,
        readonly: true,
      });
    } else if (key === 'delete') {
      panel = renderDialogPanel('delete', { interactive: false });
    } else if (key === 'feedback-error') {
      panel = renderDialogPanel('feedback', {
        interactive: false,
        readonly: true,
        feedback: {
          draftId: 'draft-1',
          isOpen: true,
          isSending: false,
          errorMessage: ERROR_MESSAGES.no_connection,
        },
        text: 'Kartunya bagus, tapi jawabannya kepanjangan.',
      });
    }
    return (
      '<div class="app-screen component-screen dialog-preview-screen" data-screen="dialog">' +
      panel +
      '</div>'
    );
  }

  function renderToastHtml() {
    const toast = session.app && session.app.toast;
    if (!toast) return '';
    return (
      '<div class="android-toast-layer" data-toast-layer><div class="android-toast">' +
      esc(toast.text) +
      '</div></div>'
    );
  }

  function renderPhone() {
    const phoneApp = document.getElementById('phone-app');
    const phoneScreen = document.getElementById('phone-screen');
    if (!phoneApp || !phoneScreen) return;
    const vp = activeViewport();
    phoneScreen.style.setProperty('--phone-screen-width', vp.w + 'px');
    phoneScreen.style.setProperty('--phone-screen-height', vp.h + 'px');
    phoneScreen.setAttribute('data-landscape', session.landscape ? 'true' : 'false');
    phoneScreen.setAttribute('data-font200', session.font200 ? 'true' : 'false');
    let html = '';
    if (session.screen === 'onboarding') html = renderOnboarding();
    else if (session.screen === 'home') html = renderHome();
    else if (session.screen === 'settings') html = renderSettings();
    else if (session.screen === 'chat') html = renderChatScreen();
    else if (session.screen === 'share') html = renderShareScreen();
    else if (session.screen === 'component') html = renderComponentScreen();
    else if (session.screen === 'dialog') html = renderDialogPreviewScreen();
    else html = renderOnboarding();
    html += renderToastHtml();
    phoneApp.innerHTML = html;
    PLAY_ONBOARDING_ANIMATION = false;
    PLAY_SHARE_OPEN_ANIMATION = false;
    // Layout frame width/height update for shell zoom/size
    const frame = document.getElementById('phone-frame');
    if (frame) {
      frame.style.setProperty('--phone-screen-width', vp.w + 'px');
      frame.style.setProperty('--phone-screen-height', vp.h + 'px');
      frame.setAttribute('data-landscape', session.landscape ? 'true' : 'false');
    }
  }

  // =========================================================================
  // 10. Siklus render, fokus, scroll, toast
  // =========================================================================
  const phoneApp = document.getElementById('phone-app');
  const phoneScreenEl = document.getElementById('phone-screen');
  let PROG_SCROLL_UNTIL = 0;
  let FEEDBACK_DRAFT_SEQ = 1;

  function captureFocus() {
    const el = document.activeElement;
    if (!el || !el.closest || !el.closest('#phone-app')) return null;
    const key = el.getAttribute('data-focus-key');
    if (!key) return null;
    return {
      key: key,
      start: typeof el.selectionStart === 'number' ? el.selectionStart : null,
      end: typeof el.selectionEnd === 'number' ? el.selectionEnd : null,
      scrollTop: el.scrollTop,
    };
  }
  function restoreFocus(focus) {
    if (!focus) return;
    const el = document.querySelector(
      '#phone-app [data-focus-key="' + (window.CSS && CSS.escape ? CSS.escape(focus.key) : focus.key) + '"]'
    );
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
      if (focus.start != null && typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(focus.start, focus.end != null ? focus.end : focus.start);
      }
      if (focus.scrollTop) el.scrollTop = focus.scrollTop;
    } catch (e) {
      /* noop */
    }
  }
  function captureScrolls() {
    const map = {};
    phoneApp.querySelectorAll('[data-scroll-key]').forEach((el) => {
      map[el.getAttribute('data-scroll-key')] = { top: el.scrollTop, left: el.scrollLeft };
    });
    return map;
  }
  function restoreScrolls(map) {
    if (!map) return;
    Object.keys(map).forEach((key) => {
      const sel =
        '#phone-app [data-scroll-key="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]';
      const el = document.querySelector(sel);
      if (el) {
        el.scrollTop = map[key].top;
        el.scrollLeft = map[key].left;
      }
    });
  }
  let MEASURE_CANVAS_CTX = null;
  function measureTextWidth(text, fontPx) {
    if (!MEASURE_CANVAS_CTX) {
      const c = document.createElement('canvas');
      MEASURE_CANVAS_CTX = c.getContext('2d');
    }
    MEASURE_CANVAS_CTX.font = '400 ' + fontPx + 'px Figtree, sans-serif';
    return MEASURE_CANVAS_CTX.measureText(text).width;
  }
  function autoResizeTextarea(el) {
    if (!el) return;
    const scale = parseFloat(getComputedStyle(el).getPropertyValue('--font-scale')) || 1;
    const value = el.value || '';
    const shown = value || el.getAttribute('placeholder') || '';
    const avail = el.clientWidth || 0;
    const single =
      shown.indexOf('\n') === -1 &&
      avail > 0 &&
      measureTextWidth(shown, 16 * scale) <= avail + 0.5;
    el.classList.toggle('is-single-line', single);
    el.style.height = 'auto';
    const h = el.scrollHeight;
    el.style.height = Math.max(h, 0) + 'px';
  }
  function autoResizeFeedback(el) {
    if (!el) return;
    el.style.height = 'auto';
    const h = el.scrollHeight;
    const max = 212;
    el.style.height = Math.min(h, max) + 'px';
    el.style.overflowY = h > max ? 'auto' : 'hidden';
  }
  function onMessageListScroll() {
    const now = performance.now();
    if (now >= PROG_SCROLL_UNTIL) {
      if (session.app) session.app.following = false;
    }
    updateScrollLatestButton();
  }
  function updateScrollLatestButton() {
    const list = phoneApp.querySelector('.message-list');
    const slot = phoneApp.querySelector('[data-scroll-latest-slot]');
    if (!list || !slot) return;
    const canForward = list.scrollHeight - list.scrollTop - list.clientHeight > 1;
    if (canForward) {
      LAST_SCROLL_BTN_HIDE = 0;
      const existing = slot.querySelector('.scroll-latest-btn');
      if (!existing || existing.classList.contains('is-leaving')) {
        slot.innerHTML = renderScrollButton();
      }
    } else if (slot.firstChild) {
      const btn = slot.querySelector('.scroll-latest-btn');
      if (btn && !btn.classList.contains('is-leaving') && !prefersReducedMotion()) {
        btn.classList.add('is-leaving');
        LAST_SCROLL_BTN_HIDE = performance.now();
        setTimeout(() => {
          if (slot.firstChild && performance.now() - LAST_SCROLL_BTN_HIDE >= 120) {
            slot.innerHTML = '';
          }
        }, 140);
      } else if (!btn || prefersReducedMotion()) {
        slot.innerHTML = '';
      }
    }
  }
  function updateStreamingDom(text) {
    const md = phoneApp.querySelector('[data-stream-md]');
    if (!md) return false;
    md.innerHTML = renderMarkdownLines(text, true);
    updateScrollLatestButton();
    return true;
  }
  function postRender() {
    phoneApp.querySelectorAll('.chat-textarea').forEach(autoResizeTextarea);
    phoneApp
      .querySelectorAll('.outlined-field-input[data-input="feedback"]')
      .forEach(autoResizeFeedback);
    const list = phoneApp.querySelector('.message-list');
    if (list) {
      list.addEventListener('scroll', onMessageListScroll, { passive: true });
      const app = session.app;
      if (app && app.pendingScrollQuestion) {
        app.pendingScrollQuestion = false;
        if (app.following) {
          const metrics = chatLayoutMetrics();
          const questions = list.querySelectorAll('[data-msg-kind="user"]');
          const lastQ = questions[questions.length - 1];
          if (lastQ) {
            const listRect = list.getBoundingClientRect();
            const rowRect = lastQ.getBoundingClientRect();
            const target = list.scrollTop + (rowRect.top - listRect.top) - metrics.topInset;
            PROG_SCROLL_UNTIL = performance.now() + 400;
            list.scrollTop = Math.max(0, target);
          }
        }
      }
      updateScrollLatestButton();
    }
  }

  function render() {
    const focus = captureFocus();
    const scrolls = captureScrolls();
    const toolbarScroll = toolbarBody ? toolbarBody.scrollTop : 0;
    renderPhone();
    renderToolbar();
    if (toolbarBody) toolbarBody.scrollTop = toolbarScroll;
    restoreFocus(focus);
    restoreScrolls(scrolls);
    postRender();
  }

  function showToast(text) {
    const app = session.app;
    if (!app) return;
    app.toast = { text: text, persistent: false };
    if (ACTIVE_TOAST_TIMER) clearTimeout(ACTIVE_TOAST_TIMER);
    const old = phoneApp.querySelector('[data-toast-layer]');
    if (old) old.remove();
    const layer = document.createElement('div');
    layer.className = 'android-toast-layer';
    layer.setAttribute('data-toast-layer', '');
    layer.innerHTML = '<div class="android-toast">' + esc(text) + '</div>';
    phoneApp.appendChild(layer);
    try {
      syncCurrentHistoryKeepRoute();
    } catch (e) {
      /* noop */
    }
    scheduleToastHide(2000);
  }
  function scheduleToastHide(ms) {
    if (ACTIVE_TOAST_TIMER) clearTimeout(ACTIVE_TOAST_TIMER);
    ACTIVE_TOAST_TIMER = setTimeout(() => {
      ACTIVE_TOAST_TIMER = null;
      const app2 = session.app;
      if (app2 && app2.toast && !app2.toast.persistent) {
        app2.toast = null;
        const cur = phoneApp.querySelector('[data-toast-layer]');
        if (cur) cur.remove();
        try {
          syncCurrentHistoryKeepRoute();
        } catch (e) {
          /* noop */
        }
      }
    }, ms);
  }

  // =========================================================================
  // 11. Riwayat browser, routing, aksi layar
  // =========================================================================
  function historyStateFor(route, parentRoute, live) {
    const st = window.history.state;
    const isLive = live != null ? !!live : CURRENT_LIVE || !!(st && st.live);
    return {
      route: route,
      snapshot: clone(session),
      parentRoute: parentRoute == null ? null : parentRoute,
      live: isLive,
    };
  }
  function syncCurrentHistoryKeepRoute() {
    const st = window.history.state;
    const parent = st && st.parentRoute != null ? st.parentRoute : null;
    window.history.replaceState(historyStateFor(currentRoute, parent, CURRENT_LIVE), '', '#' + currentRoute);
  }
  function syncCurrentHistoryWithRoute(route) {
    const st = window.history.state;
    const parent = st && st.parentRoute != null ? st.parentRoute : null;
    currentRoute = route;
    window.history.replaceState(historyStateFor(route, parent, CURRENT_LIVE), '', '#' + route);
  }
  function navigateSession(route, opts) {
    const o = opts || {};
    const prev = currentRoute;
    CURRENT_LIVE = true;
    resetMessageTracking();
    currentRoute = route;
    if (o.replace) {
      const st = window.history.state;
      const parent = st && st.parentRoute != null ? st.parentRoute : null;
      window.history.replaceState(historyStateFor(route, parent, true), '', '#' + route);
    } else {
      window.history.pushState(historyStateFor(route, prev, true), '', '#' + route);
    }
    render();
  }
  function goCanonicalRoute(route) {
    clearAllSimTimers();
    CLOSING_SHARE = false;
    CURRENT_LIVE = false;
    resetMessageTracking();
    session = buildSessionFromRoute(route);
    currentRoute = route;
    const st = window.history.state;
    const parent = st && st.route ? st.route : null;
    if (route === (st && st.route)) {
      window.history.replaceState(historyStateFor(route, st.parentRoute, false), '', '#' + route);
    } else {
      window.history.pushState(historyStateFor(route, parent, false), '', '#' + route);
    }
    render();
  }
  function loadFromLocation(opts) {
    const fromPopstate = !!(opts && opts.fromPopstate);
    const before = session;
    const st = window.history.state;
    // Di Compose, Back menutup AlertDialog/DropdownMenu lebih dulu sebelum pindah layar.
    if (
      fromPopstate &&
      before &&
      (before.screen === 'chat' || before.screen === 'share') &&
      hasOpenPopup(before.app)
    ) {
      clearTopPopup(before.app);
      const route = routeForSession(before);
      const parent = st && st.route ? st.route : st && st.parentRoute != null ? st.parentRoute : null;
      CURRENT_LIVE = true;
      currentRoute = route;
      window.history.pushState(historyStateFor(route, parent, true), '', '#' + route);
      render();
      return;
    }
    clearAllSimTimers();
    CLOSING_SHARE = false;
    const wasLive = CURRENT_LIVE;
    if (st && st.route && st.snapshot) {
      const target = clone(st.snapshot);
      const appScreens = ['onboarding', 'home', 'settings', 'chat', 'share'];
      if (
        (st.live || wasLive) &&
        before &&
        before.app &&
        appScreens.includes(before.screen) &&
        ['onboarding', 'home', 'settings', 'chat'].includes(target.screen)
      ) {
        const sharedApp = before.app;
        if (before.screen === 'share' && target.screen !== 'share') {
          resetChatLocalUi(sharedApp);
          restoreMainViewModel(sharedApp);
        } else if (before.screen === 'chat' && target.screen !== 'chat' && target.screen !== 'share') {
          resetChatLocalUi(sharedApp);
        } else if (target.screen === 'chat' && before.screen !== 'chat' && before.screen !== 'share') {
          resetChatLocalUi(sharedApp);
        }
        target.app = sharedApp;
        if (target.screen === 'chat' && target.app.chat) {
          target.chatKey = chatKeyForApp(target.app);
        }
        // snapshot layar target memakai data aplikasi terkini (repository bersama)
        session = target;
        CURRENT_LIVE = true;
        if (target.screen === 'home') {
          currentRoute = homeRouteFor(target.app, { font200: target.font200, landscape: target.landscape });
        } else {
          currentRoute = routeForSession(target);
        }
        const parent = st.parentRoute != null ? st.parentRoute : null;
        window.history.replaceState(historyStateFor(currentRoute, parent, true), '', '#' + currentRoute);
      } else {
        session = target;
        CURRENT_LIVE = !!st.live;
        currentRoute = st.route;
      }
    } else {
      let route = (location.hash || '').replace(/^#/, '');
      if (!route) route = '/onboarding';
      session = buildSessionFromRoute(route);
      CURRENT_LIVE = false;
      currentRoute = route;
      window.history.replaceState(historyStateFor(route, null, false), '', '#' + route);
    }
    PLAY_ONBOARDING_ANIMATION = false;
    PLAY_SHARE_OPEN_ANIMATION = false;
    resetMessageTracking();
    render();
    if (session.app && session.app.toast && !session.app.toast.persistent) {
      scheduleToastHide(2000);
    }
    resumeJobIfNeeded();
  }

  function optionsOfSession() {
    return { font200: session.font200, landscape: session.landscape };
  }

  function onboardingDone() {
    const app = session.app;
    const fromSettings = session.onboardingFromSettings || app.onboardingFromSettings;
    app.hasSeenOnboarding = true;
    app.onboardingFromSettings = false;
    session.onboardingFromSettings = false;
    session.screen = fromSettings ? 'settings' : 'home';
    navigateSession(routeForSession(session), {});
  }
  function openSettings() {
    session.screen = 'settings';
    navigateSession(routeForSession(session), {});
  }
  function settingsBack() {
    session.screen = 'home';
    navigateSession(homeRouteFor(session.app, optionsOfSession()), {});
  }
  function openGuide() {
    const app = session.app;
    app.hasSeenOnboarding = true;
    app.onboardingFromSettings = true;
    session.onboardingFromSettings = true;
    session.screen = 'onboarding';
    PLAY_ONBOARDING_ANIMATION = !prefersReducedMotion();
    navigateSession(routeForSession(session), {});
  }
  function homeAsk() {
    const app = session.app;
    resetChatLocalUi(app);
    app.feedback.isOpen = false;
    recalcSuggestions(app);
    session.screen = 'chat';
    session.chatKey = chatKeyForApp(app);
    app.pendingScrollQuestion = true;
    app.following = true;
    navigateSession(routeForSession(session), {});
  }
  function homeOpenChat(id) {
    const app = session.app;
    openChatFromList(app, id);
    session.screen = 'chat';
    session.chatKey = chatKeyForApp(app);
    app.pendingScrollQuestion = true;
    app.following = true;
    navigateSession(routeForSession(session), {});
  }
  function chatClose() {
    if (session.screen === 'share') {
      closeSharePanel();
      return;
    }
    const app = session.app;
    resetChatLocalUi(app);
    app.feedback.isOpen = false;
    app.feedback.isSending = false;
    session.screen = 'home';
    navigateSession(homeRouteFor(app, optionsOfSession()), {});
  }

  function effectiveSendOutcome() {
    const app = session.app;
    return app && app.isKeyMissing ? 'missing_key' : TOOLS.nextSendOutcome;
  }
  function effectiveFeedbackOutcome() {
    const app = session.app;
    return app && app.isKeyMissing ? 'missing_key' : TOOLS.feedbackOutcome;
  }
  function effectiveRatingFail() {
    const app = session.app;
    return !!(app && app.isKeyMissing) || TOOLS.ratingOutcome === 'fail';
  }
  function canSendNow() {
    const app = session.app;
    return !!app && !app.chat.isWorking && app.basket.every(basketIsReady);
  }
  function recalcSuggestions(app) {
    const chat = app.chat;
    if (chat.isWorking) {
      chat.suggestions = [];
      return;
    }
    if (!app.basket || app.basket.length === 0) {
      chat.suggestions = clone(chat.serverSuggestions || []);
      return;
    }
    const asked = askedProducts(chat.messages).length;
    chat.suggestions =
      app.basket.length + asked > 1 ? clone(COMPARE_SUGGESTIONS) : clone(FIRST_SUGGESTIONS);
  }
  function genChatId(app) {
    let n = 1;
    while (
      app.archive.chats.some((c) => c.id === 'c' + n) ||
      (app.chat && app.chat.id === 'c' + n)
    ) {
      n++;
    }
    return 'c' + n;
  }
  function saveCurrentChat(app) {
    const chat = app.chat;
    if (!chat.messages || chat.messages.length === 0) return;
    if (!chat.id) chat.id = genChatId(app);
    if (!chat.sessionId) chat.sessionId = 'ses_contoh';
    syncDerivedChat(chat);
    const saved = {
      id: chat.id,
      sessionId: chat.sessionId,
      messages: clone(chat.messages),
      suggestions: clone(chat.suggestions),
      customTitle: chat.customTitle,
      isPinned: chat.isPinned,
      time: timeText(new Date()),
      titleOverride: null,
    };
    const others = app.archive.chats.filter((c) => c.id !== saved.id);
    let unpinned = 0;
    const all = [saved].concat(others).filter((c) => c.isPinned || unpinned++ < 20);
    app.archive = { currentId: saved.id, chats: all };
  }
  function updateSavedInPlace(app) {
    const chat = app.chat;
    if (!chat.id) return;
    const idx = app.archive.chats.findIndex((c) => c.id === chat.id);
    if (idx === -1) {
      saveCurrentChat(app);
      return;
    }
    const saved = app.archive.chats[idx];
    saved.messages = clone(chat.messages);
    saved.suggestions = clone(chat.suggestions);
    saved.customTitle = chat.customTitle;
    saved.isPinned = chat.isPinned;
    if (chat.sessionId) saved.sessionId = chat.sessionId;
  }

  function startJobTimers(app, outcomeKind) {
    clearJobTimers();
    const token = ++JOB_SERIAL;
    ACTIVE_JOB_TOKEN = token;
    const chat = app.chat;
    const sched = (ms, fn) => {
      const t = setTimeout(() => {
        if (token !== ACTIVE_JOB_TOKEN) return;
        fn();
      }, ms);
      ACTIVE_TIMERS.push(t);
    };
    const markScroll = () => {
      if (app.following) app.pendingScrollQuestion = true;
    };
    const finishSuccess = () => {
      if (token !== ACTIVE_JOB_TOKEN) return;
      const hasProducts = askedProducts(chat.messages).length > 0;
      let ans;
      let nextSuggestions;
      if (TOOLS.answerShape === 'sources-only') {
        ans = sampleAnswer('NONE');
        ans.cards = [];
        nextSuggestions = clone(SAMPLE.suggestions);
      } else if (TOOLS.answerShape === 'text-only' || (TOOLS.answerShape === 'auto' && !hasProducts)) {
        ans = sampleAnswerTextOnly();
        nextSuggestions = [];
      } else if (TOOLS.answerShape === 'full' || TOOLS.answerShape === 'auto') {
        ans = sampleAnswer('NONE');
        nextSuggestions = clone(SAMPLE.suggestions);
      } else {
        ans = hasProducts ? sampleAnswer('NONE') : sampleAnswerTextOnly();
        nextSuggestions = hasProducts ? clone(SAMPLE.suggestions) : [];
      }
      chat.messages.push(ans);
      chat.isWorking = false;
      chat.steps = [];
      chat.writing = '';
      chat.error = null;
      chat.serverSuggestions = nextSuggestions;
      recalcSuggestions(app);
      app.job = null;
      markScroll();
      saveCurrentChat(app);
      session.chatKey = chatKeyForApp(app);
      currentRoute = routeForSession(session);
      render();
      syncCurrentHistoryWithRoute(currentRoute);
    };
    const finishError = () => {
      if (token !== ACTIVE_JOB_TOKEN) return;
      chat.isWorking = false;
      chat.steps = [];
      chat.writing = '';
      chat.error = makeError(outcomeKind);
      app.job = null;
      saveCurrentChat(app);
      session.chatKey = chatKeyForApp(app);
      currentRoute = routeForSession(session);
      render();
      syncCurrentHistoryWithRoute(currentRoute);
    };
    const beginStreaming = () => {
      if (token !== ACTIVE_JOB_TOKEN) return;
      app.job = { kind: outcomeKind, stage: 'streaming' };
      chat.steps = [];
      const target = SAMPLE.halfWritten;
      let i = 1;
      chat.writing = target.slice(0, i);
      markScroll();
      session.chatKey = 'streaming';
      currentRoute = routeForSession(session);
      render();
      syncCurrentHistoryWithRoute(currentRoute);
      const reveal = () => {
        const t = setTimeout(() => {
          if (token !== ACTIVE_JOB_TOKEN) return;
          i = Math.min(target.length, i + 2);
          chat.writing = target.slice(0, i);
          if (!updateStreamingDom(chat.writing)) {
            if (session.screen === 'chat' || session.screen === 'share') render();
          }
          if (i < target.length) reveal();
        }, 45);
        ACTIVE_TIMERS.push(t);
      };
      reveal();
    };

    if (chat.writing && chat.writing.length > 0) {
      if (outcomeKind === 'success') sched(900, finishSuccess);
      else sched(600, finishError);
      return;
    }

    if (outcomeKind === 'success') {
      sched(150, () => {
        if (!chat.steps || chat.steps.length === 0) chat.steps = clone(SAMPLE.steps);
        app.job = { kind: outcomeKind, stage: 'working' };
        markScroll();
        if (session.screen === 'chat' || session.screen === 'share') render();
        syncCurrentHistoryKeepRoute();
      });
      sched(1500, beginStreaming);
      sched(3150, finishSuccess);
    } else {
      sched(150, () => {
        if (!chat.steps || chat.steps.length === 0) chat.steps = clone(SAMPLE.steps);
        if (session.screen === 'chat' || session.screen === 'share') render();
        syncCurrentHistoryKeepRoute();
      });
      sched(1500, finishError);
    }
  }
  function resumeJobIfNeeded() {
    const app = session.app;
    if (!app || !app.job || !app.chat.isWorking) return;
    startJobTimers(app, app.job.kind);
  }

  function liveSend(rawText) {
    const app = session.app;
    const chat = app.chat;
    const text = String(rawText == null ? '' : rawText).trim().slice(0, 4000);
    if (!text || !canSendNow()) return false;
    chat.notice = null;
    app.sourcesOpen = {};
    app.menuOpen = false;
    app.dialog = null;
    app.feedback.isOpen = false;
    const items = app.basket.slice();
    app.basket = [];
    const products = [];
    items.forEach((it) => {
      if (it.preview) {
        const p = clone(it.preview);
        p.title = basketName(it);
        products.push(p);
      }
    });
    chat.messages.push(makeUser(text, products));
    chat.isWorking = true;
    chat.steps = [];
    chat.writing = '';
    chat.error = null;
    chat.suggestions = [];
    chat.isRatingFailed = false;
    if (chat.customTitle == null) {
      const dt = defaultTitle(chat.messages);
      if (dt) chat.savedTitle = dt;
    }
    if (products.length && products[0].title != null) chat.productName = products[0].title;
    if (!chat.id) chat.id = genChatId(app);
    if (!chat.sessionId) chat.sessionId = 'ses_contoh';
    const outcome = effectiveSendOutcome();
    app.job = { kind: outcome, stage: 'working' };
    app.following = true;
    app.pendingScrollQuestion = true;
    session.chatKey = 'working';
    currentRoute = routeForSession(session);
    saveCurrentChat(app);
    startJobTimers(app, outcome);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
    return true;
  }

  function retryAsk() {
    const app = session.app;
    const chat = app.chat;
    if (chat.isWorking) return;
    const last = chat.messages[chat.messages.length - 1];
    if (!last || last.kind !== 'user') return;
    chat.isWorking = true;
    chat.steps = [];
    chat.writing = '';
    chat.error = null;
    chat.suggestions = [];
    chat.isRatingFailed = false;
    app.sourcesOpen = {};
    app.menuOpen = false;
    app.dialog = null;
    app.feedback.isOpen = false;
    const outcome = effectiveSendOutcome();
    app.job = { kind: outcome, stage: 'working' };
    app.following = true;
    app.pendingScrollQuestion = true;
    session.chatKey = 'working';
    currentRoute = routeForSession(session);
    saveCurrentChat(app);
    startJobTimers(app, outcome);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }

  function newChat() {
    clearJobTimers();
    const app = session.app;
    const keepNotice = app.chat.notice;
    app.chat = emptyChat({ notice: keepNotice });
    app.archive.currentId = null;
    app.menuOpen = false;
    app.dialog = null;
    app.sourcesOpen = {};
    app.job = null;
    app.pendingScrollQuestion = false;
    app.following = true;
    recalcSuggestions(app);
    session.chatKey = 'empty';
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }
  function deleteCurrentChat() {
    clearJobTimers();
    const app = session.app;
    const id = app.chat.id;
    const keepNotice = app.chat.notice;
    app.chat = emptyChat({ notice: keepNotice });
    app.archive.currentId = null;
    if (id) app.archive.chats = app.archive.chats.filter((c) => c.id !== id);
    app.dialog = null;
    app.menuOpen = false;
    app.sourcesOpen = {};
    app.job = null;
    app.pendingScrollQuestion = false;
    app.following = true;
    recalcSuggestions(app);
    session.chatKey = 'empty';
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
    showToast(DELETE_TOAST);
  }
  function renameCurrent() {
    const app = session.app;
    const raw = app.renameText || '';
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH).trimEnd();
    if (!name) return;
    app.chat.customTitle = name;
    syncDerivedChat(app.chat);
    updateSavedInPlace(app);
    app.dialog = null;
    app.renameText = '';
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }
  function pinCurrent() {
    const app = session.app;
    app.chat.isPinned = !app.chat.isPinned;
    updateSavedInPlace(app);
    app.menuOpen = false;
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }
  function openFeedbackDialog() {
    const app = session.app;
    app.menuOpen = false;
    app.feedback = {
      draftId: app.feedback.draftId || 'draft-1',
      isOpen: true,
      isSending: false,
      errorMessage: null,
    };
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }
  function closeFeedbackDialog() {
    if (ACTIVE_FEEDBACK_TIMER) {
      clearTimeout(ACTIVE_FEEDBACK_TIMER);
      ACTIVE_FEEDBACK_TIMER = null;
    }
    const app = session.app;
    app.feedback.isOpen = false;
    app.feedback.isSending = false;
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }
  function sendFeedbackNow() {
    const app = session.app;
    const comment = String(app.feedbackText || '').trim();
    if (!comment || app.feedback.isSending) return;
    app.feedback.isSending = true;
    app.feedback.errorMessage = null;
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
    if (ACTIVE_FEEDBACK_TIMER) clearTimeout(ACTIVE_FEEDBACK_TIMER);
    ACTIVE_FEEDBACK_TIMER = setTimeout(() => {
      ACTIVE_FEEDBACK_TIMER = null;
      const app2 = session.app;
      const fbOutcome = effectiveFeedbackOutcome();
      if (fbOutcome === 'success') {
        app2.feedback = {
          draftId: 'draft-' + ++FEEDBACK_DRAFT_SEQ,
          isOpen: false,
          isSending: false,
          errorMessage: null,
        };
        app2.feedbackText = '';
        app2.chat.notice = FEEDBACK_SENT_NOTICE;
      } else {
        app2.feedback.isSending = false;
        app2.feedback.errorMessage = feedbackMessageFor(fbOutcome);
      }
      currentRoute = routeForSession(session);
      render();
      syncCurrentHistoryWithRoute(currentRoute);
    }, 700);
  }
  function rateAnswer(index, clickedRating) {
    const app = session.app;
    const chat = app.chat;
    const msg = chat.messages[index];
    if (!msg || msg.kind !== 'sipasti') return;
    const current = msg.rating || 'NONE';
    const target = current === clickedRating ? 'NONE' : clickedRating;
    msg.rating = target;
    chat.isRatingFailed = false;
    if (ACTIVE_RATING_TIMER) clearTimeout(ACTIVE_RATING_TIMER);
    render();
    syncCurrentHistoryKeepRoute();
    const fail = effectiveRatingFail();
    ACTIVE_RATING_TIMER = setTimeout(() => {
      ACTIVE_RATING_TIMER = null;
      const app2 = session.app;
      const msg2 = app2.chat.messages[index];
      if (!msg2 || msg2.kind !== 'sipasti') return;
      if (fail) {
        msg2.rating = msg2.serverRating || 'NONE';
        app2.chat.isRatingFailed = true;
      } else {
        msg2.serverRating = target;
        updateSavedInPlace(app2);
      }
      currentRoute = routeForSession(session);
      render();
      syncCurrentHistoryWithRoute(currentRoute);
    }, 650);
  }
  function dismissNotice() {
    const app = session.app;
    app.chat.notice = null;
    app.chat.isRatingFailed = false;
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }
  function reloadProduct(url) {
    const app = session.app;
    const item = app.basket.find((i) => i.url === url);
    if (!item) return;
    item.preview = null;
    item.errorMessage = null;
    recalcSuggestions(app);
    render();
    syncCurrentHistoryKeepRoute();
    if (ACTIVE_LOAD_TIMERS[url]) clearTimeout(ACTIVE_LOAD_TIMERS[url]);
    ACTIVE_LOAD_TIMERS[url] = setTimeout(() => {
      delete ACTIVE_LOAD_TIMERS[url];
      const app2 = session.app;
      const it = app2.basket.find((i) => i.url === url);
      if (!it) return;
      const outcome = app2.isKeyMissing ? 'missing_key' : TOOLS.reloadOutcome;
      if (outcome === 'missing_key') {
        it.preview = null;
        it.errorMessage = ERROR_MESSAGES.missing_key;
      } else if (outcome === 'ready') {
        let p;
        if (url === 'https://contoh/2') p = clone(SAMPLE_PRODUCTS.cheapEarphone);
        else if (url === 'https://contoh/3') p = clone(SAMPLE_PRODUCTS.shopeeEarphone);
        else p = clone(SAMPLE_PRODUCTS.earphone);
        it.preview = p;
        it.errorMessage = null;
      } else if (outcome === 'failed') {
        it.preview = null;
        it.errorMessage = ERROR_MESSAGES.no_connection;
      } else if (outcome === 'gone') {
        it.preview = { pageStatus: 'gone' };
        it.errorMessage = null;
      } else if (outcome === 'nameless') {
        it.preview = { nameFound: false, pageStatus: 'unreadable' };
        it.errorMessage = null;
      }
      recalcSuggestions(app2);
      render();
      syncCurrentHistoryKeepRoute();
    }, 800);
  }
  function removeProduct(url) {
    const app = session.app;
    app.basket = app.basket.filter((i) => i.url !== url);
    recalcSuggestions(app);
    render();
    syncCurrentHistoryKeepRoute();
  }
  function shareRouteKey(app) {
    if (app.chat.messages.length || app.chat.isWorking || app.chat.error) return chatKeyForApp(app);
    const b = app.basket;
    if (b.length === 1) {
      if (b[0].errorMessage) return 'basket-failed';
      if (b[0].preview == null) return 'loading';
      if (basketIsGone(b[0])) return 'basket-gone';
      if (basketNeedsName(b[0])) return 'basket-nameless';
    }
    if (b.length === 2 && b.every(basketIsReady)) return 'two-cards';
    return 'empty';
  }
  function openSharePanel() {
    if (session.screen === 'share') return;
    const app = session.app;
    const prev = currentRoute;
    const fromMainScreen =
      session.screen === 'onboarding' ||
      session.screen === 'home' ||
      session.screen === 'settings' ||
      session.screen === 'chat';
    enterShareViewModel(app);
    resetChatLocalUi(app);
    app.shareReturnRoute = fromMainScreen ? prev : null;
    session.screen = 'share';
    session.chatKey = shareRouteKey(app);
    const route = routeForSession(session);
    currentRoute = route;
    PLAY_SHARE_OPEN_ANIMATION = !prefersReducedMotion();
    CURRENT_LIVE = true;
    window.history.pushState(historyStateFor(route, prev, true), '', '#' + route);
    render();
  }
  function finishCloseShare() {
    if (session.screen !== 'share') {
      CLOSING_SHARE = false;
      return;
    }
    CLOSING_SHARE = false;
    const app = session.app;
    resetChatLocalUi(app);
    restoreMainViewModel(app);
    const target = app.shareReturnRoute;
    const options = optionsOfSession();
    let targetScreen = 'home';
    let chatKey = null;
    let onboardingFromSettings = false;
    if (target) {
      const p = parseRoute(target);
      if (p.screen === 'chat') {
        targetScreen = 'chat';
        chatKey =
          p.parts[1] && CHAT_BASE_SET.has(p.parts[1]) ? p.parts[1] : chatKeyForApp(app);
      } else if (p.screen === 'home') targetScreen = 'home';
      else if (p.screen === 'settings') targetScreen = 'settings';
      else if (p.screen === 'onboarding') {
        targetScreen = 'onboarding';
        onboardingFromSettings = p.parts.includes('from-settings');
      }
    }
    app.shareReturnRoute = null;
    session.screen = targetScreen;
    if (targetScreen === 'onboarding') session.onboardingFromSettings = onboardingFromSettings;
    if (targetScreen === 'chat') session.chatKey = chatKeyForApp(app);
    const route =
      targetScreen === 'home' ? homeRouteFor(app, options) : routeForSession(session);
    const st = window.history.state;
    const parent = st && st.parentRoute != null ? st.parentRoute : null;
    CURRENT_LIVE = true;
    currentRoute = route;
    window.history.replaceState(historyStateFor(route, parent, true), '', '#' + route);
    render();
  }
  function closeSharePanel() {
    if (CLOSING_SHARE) return;
    const panel = phoneApp.querySelector('[data-share-panel]');
    const dim = phoneApp.querySelector('[data-share-dimming]');
    if (!panel || !dim || prefersReducedMotion()) {
      finishCloseShare();
      return;
    }
    CLOSING_SHARE = true;
    const panelHeight = panel.getBoundingClientRect().height || 1;
    panel.style.transition = 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1)';
    dim.style.transition = 'opacity 300ms cubic-bezier(0.4, 0, 0.2, 1)';
    try {
      const m = /translateY\(([-0-9.]+)px\)/.exec(panel.style.transform || '');
      const currentHidden = m ? Math.max(0, Math.min(1, parseFloat(m[1]) / panelHeight)) : 0;
      dim.style.opacity = String(1 - currentHidden);
    } catch (e) {
      /* noop */
    }
    requestAnimationFrame(() => {
      panel.style.transform = 'translateY(100%)';
      dim.style.opacity = '0';
    });
    setTimeout(finishCloseShare, 300);
  }
  function simulateShare() {
    const wasShare = session.screen === 'share';
    if (!wasShare) openSharePanel();
    const app = session.app;
    const fixture = TOOLS.shareFixture;
    if (fixture === 'noLink') {
      app.chat.notice = NO_LINK_NOTICE;
    } else {
      const item = makeBasketItem(fixture);
      if (app.basket.some((i) => i.url === item.url)) {
        app.chat.notice = null;
      } else if (app.basket.length >= 3) {
        app.chat.notice = FULL_NOTICE;
      } else {
        if (app.isKeyMissing) {
          item.preview = null;
          item.errorMessage = ERROR_MESSAGES.missing_key;
        }
        app.basket.push(item);
        app.chat.notice = null;
        recalcSuggestions(app);
      }
    }
    session.chatKey = shareRouteKey(app);
    currentRoute = routeForSession(session);
    if (!wasShare) PLAY_SHARE_OPEN_ANIMATION = !prefersReducedMotion();
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }
  function resetCurrent() {
    clearAllSimTimers();
    const p = parseRoute(currentRoute);
    let baseRoute;
    if (p.screen === 'share') {
      baseRoute = '/share/portrait/' + (p.parts[0] || 'two-cards');
    } else {
      const parts = p.parts.slice();
      baseRoute = parts.length ? '/' + parts.join('/') : '/onboarding';
    }
    session = buildSessionFromRoute(baseRoute);
    currentRoute = baseRoute;
    resetMessageTracking();
    PLAY_ONBOARDING_ANIMATION = session.screen === 'onboarding' && !prefersReducedMotion();
    PLAY_SHARE_OPEN_ANIMATION = session.screen === 'share' && !prefersReducedMotion();
    const st = window.history.state;
    const parent = st && st.parentRoute != null ? st.parentRoute : null;
    CURRENT_LIVE = false;
    window.history.replaceState(historyStateFor(baseRoute, parent, false), '', '#' + baseRoute);
    render();
  }
  function toggleFont() {
    session.font200 = !session.font200;
    currentRoute = routeForSession(session);
    syncCurrentHistoryWithRoute(currentRoute);
    render();
  }
  function toggleLandscape() {
    session.landscape = !session.landscape;
    currentRoute = routeForSession(session);
    syncCurrentHistoryWithRoute(currentRoute);
    render();
  }
  function toggleSources(index, el) {
    if (session.screen === 'component') {
      session.component.sourcesOpen = !session.component.sourcesOpen;
      const box = el.closest('.sources');
      if (box) {
        box.classList.toggle('is-open', session.component.sourcesOpen);
        const btn = box.querySelector('.sources-head');
        if (btn) btn.setAttribute('aria-expanded', String(session.component.sourcesOpen));
        const chev = box.querySelector('.sources-chevron');
        if (chev) {
          chev.classList.toggle('is-open', session.component.sourcesOpen);
          chev.setAttribute('aria-label', session.component.sourcesOpen ? 'Tutup daftar sumber' : 'Buka daftar sumber');
        }
      }
      return;
    }
    const app = session.app;
    app.sourcesOpen[index] = !app.sourcesOpen[index];
    const box = el.closest('.sources');
    if (box) {
      const open = !!app.sourcesOpen[index];
      box.classList.toggle('is-open', open);
      const btn = box.querySelector('.sources-head');
      if (btn) btn.setAttribute('aria-expanded', String(open));
      const chev = box.querySelector('.sources-chevron');
      if (chev) {
        chev.classList.toggle('is-open', open);
        chev.setAttribute('aria-label', open ? 'Tutup daftar sumber' : 'Buka daftar sumber');
      }
    }
    currentRoute = routeForSession(session);
    syncCurrentHistoryWithRoute(currentRoute);
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        const p = navigator.clipboard.writeText(text);
        if (p && p.catch) p.catch(() => {});
        return;
      }
    } catch (e) {
      /* fallback below */
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    } catch (e) {
      /* noop */
    }
  }
  function shareAnswerText(text) {
    if (typeof navigator.share === 'function') {
      try {
        const p = navigator.share({ text: text });
        if (p && p.catch) p.catch(() => {});
        return;
      } catch (e) {
        return;
      }
    }
    copyText(text);
    showToast(COPY_TOAST);
  }
  function openLink(url) {
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  // =========================================================================
  // 12. Event handling
  // =========================================================================
  function closeOverlayThenRender() {
    const app = session.app;
    if (app.dialog) app.dialog = null;
    else if (app.feedback.isOpen) {
      closeFeedbackDialog();
      return;
    } else if (app.menuOpen) app.menuOpen = false;
    else return;
    currentRoute = routeForSession(session);
    render();
    syncCurrentHistoryWithRoute(currentRoute);
  }

  function handleClick(event) {
    const target = event.target;
    if (!target || !target.closest) return;
    const el = target.closest('[data-action]');
    if (!el || !phoneApp.contains(el)) return;
    const action = el.getAttribute('data-action');
    if (!action || action === 'noop') return;
    if (
      performance.now() < SUPPRESS_CLICK_UNTIL &&
      (action === 'close-share' || action === 'close-share-scrim')
    ) {
      return;
    }
    const app = session.app;
    event.preventDefault();
    switch (action) {
      case 'onboarding-done':
        onboardingDone();
        break;
      case 'open-settings':
        openSettings();
        break;
      case 'settings-back':
        settingsBack();
        break;
      case 'open-guide':
        openGuide();
        break;
      case 'home-ask':
        homeAsk();
        break;
      case 'home-open-chat':
        homeOpenChat(el.getAttribute('data-id'));
        break;
      case 'chat-close':
        chatClose();
        break;
      case 'new-chat':
        newChat();
        break;
      case 'toggle-menu':
        app.menuOpen = !app.menuOpen;
        currentRoute = routeForSession(session);
        render();
        syncCurrentHistoryWithRoute(currentRoute);
        break;
      case 'close-menu':
        app.menuOpen = false;
        currentRoute = routeForSession(session);
        render();
        syncCurrentHistoryWithRoute(currentRoute);
        break;
      case 'menu-share': {
        const last = [...app.chat.messages].reverse().find((m) => m.kind === 'sipasti');
        app.menuOpen = false;
        currentRoute = routeForSession(session);
        render();
        syncCurrentHistoryWithRoute(currentRoute);
        if (last) shareAnswerText(plainText(last.answer));
        break;
      }
      case 'menu-pin':
        pinCurrent();
        break;
      case 'menu-rename':
        app.menuOpen = false;
        app.dialog = 'rename';
        app.renameText = String(app.chat.savedTitle || '').slice(0, MAX_TITLE_LENGTH);
        currentRoute = routeForSession(session);
        render();
        syncCurrentHistoryWithRoute(currentRoute);
        break;
      case 'menu-help':
        app.menuOpen = false;
        app.dialog = 'help';
        currentRoute = routeForSession(session);
        render();
        syncCurrentHistoryWithRoute(currentRoute);
        break;
      case 'menu-feedback':
        openFeedbackDialog();
        break;
      case 'menu-delete':
        app.menuOpen = false;
        app.dialog = 'delete';
        currentRoute = routeForSession(session);
        render();
        syncCurrentHistoryWithRoute(currentRoute);
        break;
      case 'dialog-dismiss':
        closeOverlayThenRender();
        break;
      case 'dialog-confirm':
        if (app.dialog === 'help') {
          app.dialog = null;
          currentRoute = routeForSession(session);
          render();
          syncCurrentHistoryWithRoute(currentRoute);
        } else if (app.dialog === 'rename') {
          renameCurrent();
        } else if (app.dialog === 'delete') {
          deleteCurrentChat();
        } else if (app.feedback.isOpen) {
          sendFeedbackNow();
        }
        break;
      case 'send': {
        const text = app.input;
        if (canSendNow() && text.trim().length > 0) {
          if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
          app.input = '';
          liveSend(text);
        }
        break;
      }
      case 'suggestion': {
        const text = el.getAttribute('data-text') || '';
        if (canSendNow()) liveSend(text);
        break;
      }
      case 'retry':
        retryAsk();
        break;
      case 'scroll-latest': {
        const list = phoneApp.querySelector('.message-list');
        if (list) {
          PROG_SCROLL_UNTIL = performance.now() + 700;
          if (prefersReducedMotion()) list.scrollTop = list.scrollHeight;
          else list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
          setTimeout(updateScrollLatestButton, 360);
        }
        break;
      }
      case 'dismiss-notice':
        dismissNotice();
        break;
      case 'remove-product':
        removeProduct(el.getAttribute('data-url'));
        break;
      case 'reload-product':
        reloadProduct(el.getAttribute('data-url'));
        break;
      case 'toggle-sources':
        toggleSources(parseInt(el.getAttribute('data-index') || '0', 10), el);
        break;
      case 'copy-answer': {
        const idx = parseInt(el.getAttribute('data-index') || '0', 10);
        const msg = app.chat.messages[idx];
        if (msg && msg.kind === 'sipasti') {
          copyText(plainText(msg.answer));
          showToast(COPY_TOAST);
        }
        break;
      }
      case 'share-answer': {
        const idx = parseInt(el.getAttribute('data-index') || '0', 10);
        const msg = app.chat.messages[idx];
        if (msg && msg.kind === 'sipasti') shareAnswerText(plainText(msg.answer));
        break;
      }
      case 'rate': {
        const idx = parseInt(el.getAttribute('data-index') || '0', 10);
        const rating = el.getAttribute('data-rating') || 'UP';
        rateAnswer(idx, rating);
        break;
      }
      case 'open-link':
        openLink(el.getAttribute('data-url'));
        break;
      case 'close-share':
        closeSharePanel();
        break;
      case 'close-share-scrim':
        closeSharePanel();
        break;
      default:
        break;
    }
  }

  function updateConfirmButton() {
    const panel = phoneApp.querySelector('.dialog-panel');
    if (!panel) return;
    const app = session.app;
    const confirm = panel.querySelector('[data-action="dialog-confirm"]');
    if (!confirm) return;
    let can = true;
    if (app.dialog === 'rename') {
      can = String(app.renameText || '').trim().length > 0;
    } else if (app.feedback.isOpen) {
      can = String(app.feedbackText || '').trim().length > 0 && !app.feedback.isSending;
    }
    confirm.disabled = !can;
    if (app.dialog === 'delete') confirm.style.color = can ? 'var(--error)' : 'rgba(234,243,255,0.38)';
    else confirm.style.color = can ? 'var(--primary)' : 'rgba(234,243,255,0.38)';
  }

  function handleInput(event) {
    const el = event.target;
    if (!el || !el.getAttribute) return;
    const input = el.getAttribute('data-input');
    if (!input) return;
    const app = session.app;
    if (input === 'chat') {
      app.input = el.value;
      autoResizeTextarea(el);
      const send = phoneApp.querySelector('.send-btn-area');
      if (send) send.disabled = !(canSendNow() && app.input.trim().length > 0);
    } else if (input === 'product-name') {
      const url = el.getAttribute('data-url');
      const item = app.basket.find((i) => i.url === url);
      if (item) item.typedName = el.value;
      const wrap = el.closest('.outlined-field');
      if (wrap) wrap.classList.toggle('has-value', el.value.length > 0);
    } else if (input === 'rename') {
      app.renameText = String(el.value || '').slice(0, MAX_TITLE_LENGTH);
      const wrap = el.closest('.outlined-field');
      if (wrap) wrap.classList.toggle('has-value', el.value.length > 0);
      updateConfirmButton();
    } else if (input === 'feedback') {
      app.feedbackText = String(el.value || '').slice(0, MAX_COMMENT_LENGTH);
      const wrap = el.closest('.outlined-field');
      if (wrap) wrap.classList.toggle('has-value', el.value.length > 0);
      autoResizeFeedback(el);
      updateConfirmButton();
    }
  }
  function handleChange(event) {
    const el = event.target;
    if (!el || !el.getAttribute) return;
    const id = el.getAttribute('data-tool-select');
    if (!id) return;
    const val = el.value;
    if (id === 'tool-send-outcome') TOOLS.nextSendOutcome = val;
    else if (id === 'tool-answer-shape') TOOLS.answerShape = val;
    else if (id === 'tool-rating-outcome') TOOLS.ratingOutcome = val;
    else if (id === 'tool-feedback-outcome') TOOLS.feedbackOutcome = val;
    else if (id === 'tool-share-fixture') TOOLS.shareFixture = val;
    else if (id === 'tool-reload-outcome') TOOLS.reloadOutcome = val;
  }
  function handleKeydown(event) {
    if (event.key !== 'Escape') return;
    if (!phoneApp) return;
    if (hasOpenPopup(session.app)) {
      closeOverlayThenRender();
      return;
    }
    if (session.screen === 'share') {
      closeSharePanel();
    }
  }

  function handleToolbarClick(event) {
    const target = event.target;
    if (!target || !target.closest) return;
    const stateBtn = target.closest('[data-state-route]');
    if (stateBtn) {
      goCanonicalRoute(stateBtn.getAttribute('data-state-route'));
      if (window.innerWidth <= 900) document.body.classList.remove('toolbar-open');
      return;
    }
    const btn = target.closest('[data-tool-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-tool-action');
    if (action === 'toggle-font') toggleFont();
    else if (action === 'toggle-landscape') toggleLandscape();
    else if (action === 'reset') resetCurrent();
    else if (action === 'simulate-share') simulateShare();
    else if (action === 'open-share-panel') openSharePanel();
  }

  // Drag panel Share (handle atau area panel non-interaktif)
  function bindShareDrag() {
    phoneApp.addEventListener('pointerdown', (event) => {
      if (session.screen !== 'share' || CLOSING_SHARE) return;
      if (event.button != null && event.button !== 0) return;
      const target = event.target;
      if (!target || !target.closest) return;
      const panel = phoneApp.querySelector('[data-share-panel]');
      const dim = phoneApp.querySelector('[data-share-dimming]');
      if (!panel || !dim) return;
      if (!panel.contains(target) && !target.closest('.share-dimming')) return;
      if (target.closest('[data-action="close-share-scrim"]')) return;
      const interactive = target.closest('button, input, textarea, a, select, .fch-menu');
      if (interactive && !target.closest('.share-handle-btn')) return;
      if (target.closest('.message-list')) {
        const lst = target.closest('.message-list');
        if (lst.scrollTop > 0) return;
      }
      const startY = event.clientY;
      const startTime = performance.now();
      const panelHeight = panel.getBoundingClientRect().height || 1;
      let moved = false;
      let hiddenPart = 0;
      const onMove = (ev) => {
        const dy = ev.clientY - startY;
        if (Math.abs(dy) > 3) moved = true;
        hiddenPart = Math.max(0, Math.min(1, dy / panelHeight));
        panel.style.transition = 'none';
        dim.style.transition = 'none';
        panel.style.transform = 'translateY(' + hiddenPart * panelHeight + 'px)';
        dim.style.opacity = String(1 - hiddenPart);
        if (moved) ev.preventDefault();
      };
      const onUp = (ev) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        const elapsed = Math.max(1, performance.now() - startTime);
        const dy = hiddenPart * panelHeight;
        const velocity = dy / (elapsed / 1000);
        if (!moved) return;
        SUPPRESS_CLICK_UNTIL = performance.now() + 350;
        if (velocity > 800 || (velocity > -800 && hiddenPart > 0.25)) {
          panel.style.transition = 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1)';
          dim.style.transition = 'opacity 300ms cubic-bezier(0.4, 0, 0.2, 1)';
          CLOSING_SHARE = true;
          requestAnimationFrame(() => {
            panel.style.transform = 'translateY(100%)';
            dim.style.opacity = '0';
          });
          setTimeout(finishCloseShare, 300);
        } else {
          panel.style.transition = 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1)';
          dim.style.transition = 'opacity 300ms cubic-bezier(0.4, 0, 0.2, 1)';
          panel.style.transform = 'translateY(0px)';
          dim.style.opacity = '1';
        }
      };
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  // =========================================================================
  // 13. Init
  // =========================================================================
  function init() {
    const toolbar = document.getElementById('toolbar');
    const toolbarToggle = document.getElementById('toolbar-toggle');
    if (toolbarToggle && toolbar) {
      toolbarToggle.addEventListener('click', () => {
        const open = document.body.classList.toggle('toolbar-open');
        toolbarToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
    if (toolbarBody) {
      toolbarBody.addEventListener('click', handleToolbarClick);
      toolbarBody.addEventListener('change', handleChange);
    }
    phoneApp.addEventListener('click', handleClick);
    phoneApp.addEventListener('input', handleInput);
    window.addEventListener('keydown', handleKeydown);
    bindShareDrag();
    window.addEventListener('popstate', () => loadFromLocation({ fromPopstate: true }));
    window.addEventListener('hashchange', () => {
      const hashRoute = (location.hash || '').replace(/^#/, '') || '/onboarding';
      if (hashRoute !== currentRoute) loadFromLocation();
    });
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        render();
      }, 120);
    });

    const rawHash = location.hash ? location.hash.replace(/^#/, '') : '';
    clearAllSimTimers();
    if (!rawHash) {
      session = buildSessionFromRoute('/onboarding');
      currentRoute = '/onboarding';
      PLAY_ONBOARDING_ANIMATION = !prefersReducedMotion();
    } else {
      session = buildSessionFromRoute(rawHash);
      currentRoute = rawHash;
    }
    CURRENT_LIVE = false;
    window.history.replaceState(historyStateFor(currentRoute, null, false), '', '#' + currentRoute);
    render();
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(() => {
        if (session) {
          postRender();
          if (session.screen === 'onboarding') {
            // pastikan animasi masuk tetap berjalan sesuai jadwal setelah font siap
          }
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
