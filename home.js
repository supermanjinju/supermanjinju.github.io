/* 슈퍼맨 공인중개사 사무소 — 메인 홈페이지 전용 스크립트 (0원 정적)
   ----------------------------------------------------------------------
   1. 실시간 매물 · 경공매 미리보기  : listings/assets/db-config.js 의 SUPERMAN_DB_URL (?action=list)
   2. 찜하기 · 최근 본 매물          : localStorage (superman_home_fav_v1 / superman_home_recent_v1)
   3. 중개보수 계산기 · 전월세 전환 계산기 : 공인중개사법 시행규칙 별표 1·3 요율 기준
   4. 중개 절차 체크리스트           : localStorage (superman_home_checks_v1)
   ----------------------------------------------------------------------
   · 비공개 관리자 필드(ownerName 등)는 공개 API 응답에 없고, 이 스크립트도 다루지 않습니다.
   · /listings/ 화면 코드는 수정하지 않으며, 상세 링크는 ./listings/?open=매물번호 를 사용합니다. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function won(n) {
    return Math.round(n).toLocaleString('ko-KR');
  }

  /* ======================================================================
     저장소 (localStorage · 실패해도 화면 동작에는 지장 없음)
     ====================================================================== */
  var KEY_FAV = 'superman_home_fav_v1';
  var KEY_RECENT = 'superman_home_recent_v1';
  var KEY_CHECKS = 'superman_home_checks_v1';
  var KEY_CACHE = 'superman_home_listings_v1';

  function readLS(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw == null) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }

  function writeLS(key, val) {
    try { window.localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }

  /* ======================================================================
     1. 실시간 매물 · 경공매 미리보기
     ====================================================================== */
  var CATS = {
    room: { key: 'room', label: '경상대 원룸', short: '원룸', c1: '#0B2545', c2: '#1B3A66', icon: 'room' },
    shop: { key: 'shop', label: '상가 · 점포', short: '상가', c1: '#0F4C81', c2: '#1D6BAA', icon: 'shop' },
    building: { key: 'building', label: '건물 · 다가구', short: '건물', c1: '#16697A', c2: '#2A93A6', icon: 'building' },
    land: { key: 'land', label: '토지 · 공장', short: '토지', c1: '#B5892E', c2: '#D2A446', icon: 'land' },
    auction: { key: 'auction', label: '경매 · 공매', short: '경매', c1: '#0F294D', c2: '#1F4E8C', icon: 'auction' }
  };

  /* 경매(auction) 구분 — /listings/ store.js 와 같은 규칙
     · 법원 경매: 타경·법원경매·대법원 → '법원경매'  · 온비드 공매: 온비드·공매·물건관리번호 → '온비드공매' */
  var AUCTION_KINDS = {
    court: { key: 'court', label: '법원경매', tile: '경매', c1: '#0F294D', c2: '#1F4E8C' },
    'public': { key: 'public', label: '온비드공매', tile: '공매', c1: '#0F3A4D', c2: '#1F6E8C' }
  };

  var ICON_PATHS = {
    room: '<path d="M3 11.2 12 3.8l9 7.4"/><path d="M5.4 9.8v9.7h13.2V9.8"/><path d="M9.8 19.5v-5.2h4.4v5.2"/>',
    shop: '<path d="M4 9.8 5.3 4.3h13.4L20 9.8"/><path d="M4 9.8c0 1.5 1.2 2.7 2.7 2.7s2.7-1.2 2.7-2.7c0 1.5 1.2 2.7 2.7 2.7s2.7-1.2 2.7-2.7c0 1.5 1.2 2.7 2.7 2.7S20 11.3 20 9.8"/><path d="M5.4 13.2v6.3h13.2v-6.3"/><path d="M9.6 19.5v-4h4.8v4"/>',
    building: '<rect x="5" y="3.4" width="14" height="17.1" rx="1.4"/><path d="M8.8 7.4h2.2M13 7.4h2.2M8.8 11.2h2.2M13 11.2h2.2M8.8 15h2.2M13 15h2.2"/><path d="M10.4 20.5v-3h3.2v3"/>',
    land: '<path d="M2.8 19.6 8.6 12.8l4.2 3.8L16.6 11l4.6 8.6Z"/><path d="M17 3.8v6.4"/><path d="M14.3 6.3 17 3.8l2.7 2.5"/>'
  };

  /* 골드 법원 건물 아이콘 (경매·공매 타일) */
  var COURT_SVG =
    '<svg class="hp-court-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">' +
      '<polygon points="32,8 8,22 56,22" fill="#FFD43B"/>' +
      '<circle cx="32" cy="17" r="2.2" fill="#0F294D"/>' +
      '<rect x="11" y="23" width="42" height="3.5" rx="1" fill="#F0B429"/>' +
      '<rect x="15" y="28" width="5.5" height="17" rx="1.5" fill="#FFD43B"/>' +
      '<rect x="25" y="28" width="5.5" height="17" rx="1.5" fill="#FFD43B"/>' +
      '<rect x="34" y="28" width="5.5" height="17" rx="1.5" fill="#FFD43B"/>' +
      '<rect x="44" y="28" width="5.5" height="17" rx="1.5" fill="#FFD43B"/>' +
      '<rect x="9" y="45" width="46" height="4" rx="1.5" fill="#F0B429"/>' +
      '<rect x="6" y="50" width="52" height="4.5" rx="1.5" fill="#FFD43B"/>' +
    '</svg>';

  function safePhoto(p) {
    return (typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)) ? p : '';
  }

  /* [예시] 샘플 사진은 listings/assets/sample/ 에 있으므로 메인 기준 경로로 바꿔 줍니다. */
  function safeSampleImage(p) {
    if (typeof p !== 'string') return '';
    var m = /^\.\/assets\/sample\/([a-z0-9._-]+\.(?:jpe?g|png|webp))$/i.exec(p);
    return m ? './listings/assets/sample/' + m[1] : '';
  }

  function sanitize(l) {
    if (!l || typeof l !== 'object') return null;
    var id = String(l.id || '').trim();
    if (!id) return null;
    return {
      id: id,
      category: CATS[l.category] ? l.category : 'room',
      title: String(l.title || ''),
      region: String(l.region || ''),
      priceTop: String(l.priceTop || ''),
      priceSub: String(l.priceSub || ''),
      area: String(l.area || ''),
      floorDir: String(l.floorDir || ''),
      status: (l.status === 'hot' || l.status === 'done') ? l.status : 'new',
      desc: String(l.desc || ''),
      photo: safePhoto(l.photo),
      image: l.sample ? safeSampleImage(l.image) : '',
      sample: !!l.sample,
      createdAt: String(l.createdAt || ''),
      updatedAt: String(l.updatedAt || l.createdAt || '')
    };
  }

  function auctionKind(l) {
    if (!l || l.category !== 'auction') return '';
    var text = [l.title, l.region, l.desc].join(' ');
    var low = text.toLowerCase();
    if (/타경|courtauction|법원\s*경매|대법원/.test(low)) return 'court';
    if (/온비드|onbid|공매|물건관리번호/.test(low) || /\b20\d{2}-\d{4}-\d{3,}\b/.test(text)) return 'public';
    return 'court';
  }

  function statusLabel(l) {
    if (l.category === 'auction') {
      if (l.status === 'hot') return '유찰';
      if (l.status === 'done') return '종결';
      return '신건';
    }
    if (l.status === 'hot') return '급매';
    if (l.status === 'done') return '거래완료';
    return '신규';
  }

  function byNewest(a, b) {
    if (a.createdAt === b.createdAt) return 0;
    return a.createdAt < b.createdAt ? 1 : -1;
  }

  var state = { all: [], loaded: false, tab: 'all', saved: null };
  var fav = readLS(KEY_FAV, []);
  if (!Array.isArray(fav)) fav = [];
  fav = fav.filter(function (x) { return typeof x === 'string' && x; });
  var recent = readLS(KEY_RECENT, []);
  if (!Array.isArray(recent)) recent = [];
  recent = recent.filter(function (x) { return typeof x === 'string' && x; });

  var pv = {};

  function findListing(id) {
    for (var i = 0; i < state.all.length; i++) {
      if (state.all[i].id === id) return state.all[i];
    }
    return null;
  }

  function pickPreview() {
    if (state.saved === 'fav') {
      var favItems = [];
      fav.forEach(function (id) { var it = findListing(id); if (it) favItems.push(it); });
      return favItems.slice(0, 6);
    }
    if (state.saved === 'recent') {
      var recItems = [];
      recent.forEach(function (id) { var it = findListing(id); if (it && recItems.indexOf(it) === -1) recItems.push(it); });
      return recItems.slice(0, 6);
    }
    if (state.tab === 'auction') {
      return state.all.filter(function (l) { return l.category === 'auction'; }).sort(byNewest).slice(0, 6);
    }
    if (state.tab === 'general') {
      return state.all.filter(function (l) { return l.category !== 'auction'; }).sort(byNewest).slice(0, 6);
    }
    /* 전체 탭: 법원경매 → 온비드공매 → 일반 매물을 번갈아 섞어 최신 6건 */
    var court = state.all.filter(function (l) { return l.category === 'auction' && auctionKind(l) === 'court'; }).sort(byNewest);
    var pub = state.all.filter(function (l) { return l.category === 'auction' && auctionKind(l) === 'public'; }).sort(byNewest);
    var gen = state.all.filter(function (l) { return l.category !== 'auction'; }).sort(byNewest);
    var out = [];
    var i = 0;
    while (out.length < 6 && (i < court.length || i < pub.length || i < gen.length)) {
      if (i < court.length && out.length < 6) out.push(court[i]);
      if (i < pub.length && out.length < 6) out.push(pub[i]);
      if (i < gen.length && out.length < 6) out.push(gen[i]);
      i++;
    }
    return out;
  }

  function cardHTML(l) {
    var c = CATS[l.category] || CATS.room;
    var am = l.category === 'auction' ? AUCTION_KINDS[auctionKind(l)] : null;
    var c1 = am ? am.c1 : c.c1;
    var c2 = am ? am.c2 : c.c2;
    var catLabel = am ? am.label : c.label;
    var tileLabel = am ? am.tile : c.short;
    var st = statusLabel(l);
    var isFav = fav.indexOf(l.id) !== -1;
    var img = l.photo || l.image;

    var media;
    if (img) {
      media = '<img class="hp-card-photo" src="' + esc(img) + '" alt="" loading="lazy">';
    } else if (am) {
      media = COURT_SVG + '<span class="hp-card-tile-label">' + esc(tileLabel) + '</span>';
    } else {
      media = '<svg class="hp-card-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        ICON_PATHS[c.icon] + '</svg><span class="hp-card-tile-label">' + esc(tileLabel) + '</span>';
    }

    var meta = [l.region, l.id].filter(Boolean).join(' · ');
    var area = l.area ? (/^전용/.test(l.area) ? l.area : '전용 ' + l.area) : '';
    var spec = [area, l.floorDir].filter(Boolean).join(' · ');

    return '<article class="hp-card' + (l.status === 'done' ? ' is-done' : '') + '" data-id="' + esc(l.id) + '">' +
      '<a class="hp-card-link" href="./listings/?open=' + encodeURIComponent(l.id) + '" data-open-id="' + esc(l.id) + '" aria-label="' + esc((l.title || '매물') + ' 상세 보기') + '">' +
        '<div class="hp-card-media' + (am ? ' is-ak-' + am.key : ' cat-' + c.key) + '" style="--c1:' + c1 + ';--c2:' + c2 + '">' + media + '</div>' +
        '<div class="hp-card-body">' +
          '<div class="hp-card-tags">' +
            '<span class="hp-badge hp-badge-cat' + (am ? ' is-ak-' + am.key : '') + '">' + esc(catLabel) + '</span>' +
            '<span class="hp-badge hp-badge-st' + (l.status === 'hot' ? ' is-hot' : l.status === 'done' ? ' is-done' : '') + '">' + esc(st) + '</span>' +
            (l.sample ? '<span class="hp-badge hp-badge-sample">[예시]</span>' : '') +
          '</div>' +
          '<h3 class="hp-card-title">' + esc(l.title || '제목 없음') + '</h3>' +
          (meta ? '<p class="hp-card-meta">' + esc(meta) + '</p>' : '') +
          '<p class="hp-card-price">' +
            (l.priceTop ? '<strong>' + esc(l.priceTop) + '</strong>' : '<strong>가격 문의</strong>') +
            (l.priceSub ? '<span>' + esc(l.priceSub) + '</span>' : '') +
          '</p>' +
          (spec ? '<p class="hp-card-spec">' + esc(spec) + '</p>' : '') +
        '</div>' +
      '</a>' +
      '<button type="button" class="hp-fav" data-fav-id="' + esc(l.id) + '" aria-pressed="' + (isFav ? 'true' : 'false') + '" aria-label="' + esc((isFav ? '찜 해제: ' : '찜하기: ') + (l.title || l.id)) + '" title="' + (isFav ? '찜 해제' : '찜하기') + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 10.55 19.7C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.2L12 21Z"/></svg>' +
      '</button>' +
    '</article>';
  }

  function setPvStatus(text) {
    if (pv.status) pv.status.textContent = text;
  }

  function showEmpty(html) {
    if (!pv.empty) return;
    if (!html) { pv.empty.hidden = true; pv.empty.innerHTML = ''; return; }
    pv.empty.innerHTML = html;
    pv.empty.hidden = false;
  }

  function renderListings() {
    if (!pv.grid) return;

    var total = state.all.length;
    var auctionCount = state.all.filter(function (l) { return l.category === 'auction'; }).length;
    var generalCount = total - auctionCount;

    if ($('hero-live-count')) $('hero-live-count').textContent = total;
    if ($('hero-live-auction')) $('hero-live-auction').textContent = auctionCount;
    if (pv.total) pv.total.textContent = total;
    if (pv.favCount) pv.favCount.textContent = fav.length;

    /* 탭·저장 필터 상태 표시 */
    var tabs = document.querySelectorAll('[data-pv-tab]');
    for (var t = 0; t < tabs.length; t++) {
      var onTab = state.saved === null && tabs[t].getAttribute('data-pv-tab') === state.tab;
      tabs[t].classList.toggle('is-active', onTab);
      tabs[t].setAttribute('aria-selected', onTab ? 'true' : 'false');
    }
    var savedBtns = document.querySelectorAll('[data-saved]');
    for (var s = 0; s < savedBtns.length; s++) {
      var onSaved = state.saved === savedBtns[s].getAttribute('data-saved');
      savedBtns[s].classList.toggle('is-active', onSaved);
      savedBtns[s].setAttribute('aria-pressed', onSaved ? 'true' : 'false');
    }

    if (!state.loaded) {
      /* 로딩 중이거나 오류 상태 — 오류 문구는 load() 에서 따로 표시 */
      return;
    }

    var items = pickPreview();
    pv.grid.innerHTML = items.map(cardHTML).join('');

    if (state.saved === 'fav' && fav.length === 0) {
      setPvStatus('내 찜 목록 0건');
      showEmpty('아직 찜한 매물이 없어요. 카드 오른쪽 <b>♥</b> 버튼을 누르면 이곳에 모아 볼 수 있습니다.');
      return;
    }
    if (state.saved === 'recent' && recent.length === 0) {
      setPvStatus('최근 본 매물 0건');
      showEmpty('최근 본 매물이 없어요. 매물 카드를 누르고 다시 돌아오면 이곳에 표시됩니다.');
      return;
    }
    if (total === 0) {
      setPvStatus('등록된 매물 0건');
      showEmpty('매물판에 아직 등록된 매물이 없어요. 새 매물이 등록되면 이곳에 바로 보입니다.');
      return;
    }
    if (!items.length) {
      setPvStatus('표시할 매물 0건');
      showEmpty('표시할 매물이 없어요. 다른 탭을 눌러 보거나 매물판에서 전체 매물을 확인해 주세요.');
      return;
    }

    showEmpty('');
    if (state.saved === 'fav') {
      setPvStatus('내 찜 목록 ' + fav.length + '건');
    } else if (state.saved === 'recent') {
      setPvStatus('최근 본 매물 ' + recent.length + '건');
    } else if (state.tab === 'auction') {
      setPvStatus('경매·공매 ' + auctionCount + '건 중 최신 ' + items.length + '건');
    } else if (state.tab === 'general') {
      setPvStatus('원·투룸·상가 ' + generalCount + '건' + (items.length < generalCount ? ' 중 최신 ' + items.length + '건' : ''));
    } else {
      setPvStatus('전체 ' + total + '건 중 최신 ' + items.length + '건 · 법원경매·온비드공매·일반 매물');
    }
  }

  function toggleFav(id) {
    if (!id) return;
    var i = fav.indexOf(id);
    if (i === -1) fav.unshift(id); else fav.splice(i, 1);
    writeLS(KEY_FAV, fav);
    renderListings();
  }

  function recordRecent(id) {
    if (!id) return;
    var i = recent.indexOf(id);
    if (i !== -1) recent.splice(i, 1);
    recent.unshift(id);
    if (recent.length > 12) recent = recent.slice(0, 12);
    writeLS(KEY_RECENT, recent);
  }

  function apiUrl() {
    var u = (typeof window.SUPERMAN_DB_URL === 'string') ? window.SUPERMAN_DB_URL.trim() : '';
    return /^https?:\/\/[^\s]+$/.test(u) ? u : '';
  }

  function loadListings() {
    setPvStatus('최신 매물을 불러오는 중…');

    var base = apiUrl();
    if (!base) { fallbackFromCache(); return; }

    var url = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'action=list';
    var opts = { method: 'GET', redirect: 'follow', cache: 'no-store' };
    var timer = null;
    if (window.AbortController) {
      var ctrl = new AbortController();
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, 12000);
    }

    fetch(url, opts)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP_' + res.status);
        return res.text();
      })
      .then(function (text) {
        if (timer) clearTimeout(timer);
        var data = JSON.parse(text);
        if (!data || data.ok !== true || !Array.isArray(data.listings)) throw new Error('BAD_RESPONSE');
        state.all = data.listings.map(sanitize).filter(Boolean);
        state.loaded = true;
        writeLS(KEY_CACHE, state.all);
        renderListings();
      })
      .catch(function () {
        if (timer) clearTimeout(timer);
        fallbackFromCache();
      });
  }

  function fallbackFromCache() {
    var cached = readLS(KEY_CACHE, null);
    if (Array.isArray(cached) && cached.length) {
      state.all = cached.map(sanitize).filter(Boolean);
      state.loaded = true;
      renderListings();
      return;
    }
    state.loaded = false;
    if (pv.grid) pv.grid.innerHTML = '';
    setPvStatus('매물을 불러오지 못했어요');
    showEmpty('지금 매물을 불러오지 못했어요. 잠시 후 다시 시도하거나 <a href="./listings/">매물판에서 바로 확인</a>해 주세요.<br><button type="button" class="hp-retry" data-pv-retry>다시 불러오기</button>');
  }

  function initPreview() {
    pv = {
      grid: $('pv-grid'), empty: $('pv-empty'), status: $('pv-status'), total: $('pv-total'),
      favCount: $('pv-fav-count'), favBtn: $('pv-fav-btn'), recentBtn: $('pv-recent-btn')
    };
    if (!pv.grid) return;

    renderListings();

    document.addEventListener('click', function (e) {
      var tab = e.target.closest ? e.target.closest('[data-pv-tab]') : null;
      if (tab) {
        state.tab = tab.getAttribute('data-pv-tab') || 'all';
        state.saved = null;
        renderListings();
        return;
      }
      var savedBtn = e.target.closest ? e.target.closest('[data-saved]') : null;
      if (savedBtn) {
        var key = savedBtn.getAttribute('data-saved');
        state.saved = (state.saved === key) ? null : key;
        renderListings();
        return;
      }
      var retry = e.target.closest ? e.target.closest('[data-pv-retry]') : null;
      if (retry) { loadListings(); return; }
    });

    pv.grid.addEventListener('click', function (e) {
      var favBtn = e.target.closest ? e.target.closest('.hp-fav') : null;
      if (favBtn) {
        e.preventDefault();
        toggleFav(favBtn.getAttribute('data-fav-id'));
        return;
      }
      var link = e.target.closest ? e.target.closest('.hp-card-link') : null;
      if (link) recordRecent(link.getAttribute('data-open-id'));
    });

    window.addEventListener('pageshow', function () {
      fav = readLS(KEY_FAV, []); if (!Array.isArray(fav)) fav = [];
      recent = readLS(KEY_RECENT, []); if (!Array.isArray(recent)) recent = [];
      renderListings();
    });
    window.addEventListener('storage', function (e) {
      if (e.key === KEY_FAV || e.key === KEY_RECENT) {
        fav = readLS(KEY_FAV, []); if (!Array.isArray(fav)) fav = [];
        recent = readLS(KEY_RECENT, []); if (!Array.isArray(recent)) recent = [];
        renderListings();
      }
    });

    loadListings();
  }

  /* ======================================================================
     2. 중개보수 계산기 (공인중개사법 시행규칙 별표 1·3 · 2021.10.19 시행)
        · 주택: 매매·교환 / 임대차 상한요율 + 한도액
        · 오피스텔(전용 85㎡ 이하 주거용): 매매 0.5% / 임대차 0.4%
        · 상가·토지·건물 등 주택 외: 0.9% 이내 협의
        · 월세 거래금액 = 보증금 + (월세 × 100), 5,000만 원 미만이면 보증금 + (월세 × 70)
     ====================================================================== */
  var FEE_HOUSE_SALE = [
    { max: 5000, rate: 0.006, cap: 250000, label: '5천만 원 미만' },
    { max: 20000, rate: 0.005, cap: 800000, label: '5천만 원 이상 ~ 2억 원 미만' },
    { max: 90000, rate: 0.004, cap: null, label: '2억 원 이상 ~ 9억 원 미만' },
    { max: 120000, rate: 0.005, cap: null, label: '9억 원 이상 ~ 12억 원 미만' },
    { max: 150000, rate: 0.006, cap: null, label: '12억 원 이상 ~ 15억 원 미만' },
    { max: Infinity, rate: 0.007, cap: null, label: '15억 원 이상' }
  ];
  var FEE_HOUSE_LEASE = [
    { max: 5000, rate: 0.005, cap: 200000, label: '5천만 원 미만' },
    { max: 10000, rate: 0.004, cap: 300000, label: '5천만 원 이상 ~ 1억 원 미만' },
    { max: 60000, rate: 0.003, cap: null, label: '1억 원 이상 ~ 6억 원 미만' },
    { max: 120000, rate: 0.004, cap: null, label: '6억 원 이상 ~ 12억 원 미만' },
    { max: 150000, rate: 0.005, cap: null, label: '12억 원 이상 ~ 15억 원 미만' },
    { max: Infinity, rate: 0.006, cap: null, label: '15억 원 이상' }
  ];

  function formatMan(m) {
    m = Math.round(m);
    var eok = Math.floor(m / 10000);
    var man = m % 10000;
    var out = '';
    if (eok) out += eok + '억';
    if (man) out += (out ? ' ' : '') + won(man) + '만';
    if (!out) out = '0';
    return out + ' 원';
  }

  function numVal(id) {
    var el = $(id);
    if (!el) return NaN;
    var raw = String(el.value == null ? '' : el.value).replace(/,/g, '').trim();
    if (!raw) return NaN;
    var v = parseFloat(raw);
    return isFinite(v) && v >= 0 ? v : NaN;
  }

  function feeChoice() {
    var a = document.querySelector('input[name="fee-asset"]:checked');
    var d = document.querySelector('input[name="fee-deal"]:checked');
    return { asset: a ? a.value : 'house', deal: d ? d.value : 'sale' };
  }

  function syncFeeFields() {
    var d = feeChoice();
    var monthly = d.deal === 'monthly';
    var priceField = $('fee-field-price');
    var monthlyField = $('fee-field-monthly');
    if (priceField) priceField.hidden = monthly;
    if (monthlyField) monthlyField.hidden = !monthly;
    updateFeeHints();
  }

  function updateFeeHints() {
    var hint = $('fee-price-hint');
    var price = numVal('fee-price');
    if (hint) {
      hint.textContent = (!isNaN(price) && price > 0)
        ? formatMan(price) + ' (' + won(price) + '만 원)'
        : '예: 3억 원 = 30,000만 원';
    }
    var mHint = $('fee-monthly-hint');
    if (mHint) {
      var dep = numVal('fee-deposit');
      var mon = numVal('fee-monthly');
      if (!isNaN(dep) || !isNaN(mon)) {
        dep = isNaN(dep) ? 0 : dep;
        mon = isNaN(mon) ? 0 : mon;
        var base100 = dep + mon * 100;
        var amount = base100 < 5000 ? dep + mon * 70 : base100;
        mHint.textContent = '환산보증금 ' + formatMan(amount) + (base100 < 5000
          ? ' (보증금 ' + won(dep) + ' + 월세 ' + won(mon) + ' × 70)'
          : ' (보증금 ' + won(dep) + ' + 월세 ' + won(mon) + ' × 100)');
      } else {
        mHint.textContent = '환산보증금 = 보증금 + (월세 × 100). 5,000만 원 미만이면 보증금 + (월세 × 70)으로 다시 계산합니다.';
      }
    }
  }

  function computeFee() {
    var d = feeChoice();
    var amount = NaN;
    var converted = false;

    if (d.deal === 'monthly') {
      var dep = numVal('fee-deposit');
      var mon = numVal('fee-monthly');
      if (isNaN(dep) && isNaN(mon)) return null;
      dep = isNaN(dep) ? 0 : dep;
      mon = isNaN(mon) ? 0 : mon;
      if (dep === 0 && mon === 0) return null;
      amount = dep + mon * 100;
      if (amount < 5000) amount = dep + mon * 70;
      converted = true;
    } else {
      amount = numVal('fee-price');
      if (isNaN(amount) || amount <= 0) return null;
    }

    var rate = 0;
    var cap = null;
    var bracket = '';

    if (d.asset === 'commercial') {
      rate = 0.009;
      bracket = '주택 외 중개대상물 (상한 0.9% 이내 협의)';
    } else if (d.asset === 'officetel') {
      rate = d.deal === 'sale' ? 0.005 : 0.004;
      bracket = d.deal === 'sale'
        ? '오피스텔 매매·교환 (전용 85㎡ 이하 주거용)'
        : '오피스텔 임대차 (전용 85㎡ 이하 주거용)';
    } else {
      var table = d.deal === 'sale' ? FEE_HOUSE_SALE : FEE_HOUSE_LEASE;
      for (var i = 0; i < table.length; i++) {
        if (amount < table[i].max) {
          rate = table[i].rate;
          cap = table[i].cap;
          bracket = table[i].label;
          break;
        }
      }
    }

    var fee = amount * 10000 * rate;
    var capped = false;
    if (cap && fee > cap) { fee = cap; capped = true; }
    fee = Math.round(fee);

    return {
      amount: amount, rate: rate, cap: cap, capped: capped, fee: fee,
      converted: converted, asset: d.asset, deal: d.deal, bracket: bracket
    };
  }

  function renderFee() {
    var box = $('fee-result');
    if (!box) return;
    var r = computeFee();
    if (!r) {
      box.innerHTML =
        '<p class="hp-result-kicker">예상 중개보수 (상한)</p>' +
        '<p class="hp-result-value">—</p>' +
        '<p class="hp-result-hint">물건·거래 종류를 고르고 금액을 입력하면 법정 상한요율 기준으로 계산해 드립니다.</p>';
      return;
    }

    var ratePct = (r.rate * 100).toFixed(1).replace(/\.0$/, '') + '%';
    var rows = [];
    rows.push('<li><span>' + (r.converted ? '월세 환산보증금' : '거래금액') + '</span><strong>' + formatMan(r.amount) + '</strong></li>');
    rows.push('<li><span>적용 상한요율</span><strong>' + ratePct + (r.asset === 'commercial' ? ' 이내 협의' : '') + '</strong></li>');
    if (r.cap) {
      rows.push('<li><span>한도액</span><strong>' + won(r.cap) + '원' + (r.capped ? ' (한도 적용)' : ' (한도 이내)') + '</strong></li>');
    }
    rows.push('<li><span>적용 구간</span><strong>' + esc(r.bracket) + '</strong></li>');

    var sub = r.fee >= 10000 ? '약 ' + (Math.round(r.fee / 100) / 100).toLocaleString('ko-KR') + '만 원' : '';
    box.innerHTML =
      '<p class="hp-result-kicker">' + (r.asset === 'commercial' ? '예상 중개보수 상한 (협의)' : '예상 중개보수 상한') + '</p>' +
      '<p class="hp-result-value">' + won(r.fee) + '<small>원</small></p>' +
      (sub ? '<p class="hp-result-amount">' + sub + '</p>' : '') +
      '<ul class="hp-result-rows">' + rows.join('') + '</ul>' +
      '<p class="hp-result-note">부가세(VAT) 별도 · 참고용이며 실제 중개보수는 법정 상한 이내에서 의뢰인과 공인중개사가 협의해 결정합니다. 중개보수는 원칙적으로 의뢰인 쌍방이 각각 부담합니다.</p>';
  }

  function initFee() {
    var form = $('fee-form');
    if (!form) return;
    renderFee();
    form.addEventListener('input', function () { updateFeeHints(); renderFee(); });
    form.addEventListener('change', function () { syncFeeFields(); renderFee(); });
    syncFeeFields();
  }

  /* ======================================================================
     3. 전월세 전환 계산기
        월세 = 보증금 차액 × 전환율 ÷ 12   (전환율 기본 5.0%)
     ====================================================================== */
  function renderConv() {
    var box = $('conv-result');
    if (!box) return;
    var from = numVal('conv-from');
    var to = numVal('conv-to');
    var rate = numVal('conv-rate');

    var placeholder =
      '<p class="hp-result-kicker">보증금 → 월세 전환</p>' +
      '<p class="hp-result-value">—</p>' +
      '<p class="hp-result-hint">기존 보증금과 조정 후 보증금을 입력하면 월세 환산액을 계산해 드립니다. 전환율 기본값은 5.0%입니다.</p>';

    if (isNaN(from) || isNaN(to)) { box.innerHTML = placeholder; return; }
    if (isNaN(rate) || rate <= 0) {
      box.innerHTML =
        '<p class="hp-result-kicker">보증금 → 월세 전환</p>' +
        '<p class="hp-result-value">—</p>' +
        '<p class="hp-result-hint">전환율(%)을 0보다 큰 숫자로 입력해 주세요.</p>';
      return;
    }

    var diff = from - to;
    if (Math.abs(diff) < 0.0001) {
      box.innerHTML =
        '<p class="hp-result-kicker">보증금 → 월세 전환</p>' +
        '<p class="hp-result-value">—</p>' +
        '<p class="hp-result-hint">보증금 변동이 없습니다. 기존 보증금과 조정 후 보증금을 다르게 입력해 주세요.</p>';
      return;
    }

    var absDiff = Math.abs(diff);
    var monthlyMan = absDiff * (rate / 100) / 12; /* 만원 */
    var monthlyWon = Math.round(monthlyMan * 10000);
    var loweredDeposit = diff > 0; /* 보증금을 낮추면 월세로 전환 */

    var value = monthlyMan >= 1
      ? (Math.round(monthlyMan * 100) / 100).toLocaleString('ko-KR') + '<small>만 원 / 월</small>'
      : won(monthlyWon) + '<small>원 / 월</small>';
    var sub = monthlyMan >= 1 ? '월 ' + won(monthlyWon) + '원' : '';

    box.innerHTML =
      '<p class="hp-result-kicker">' + (loweredDeposit ? '월세로 환산한 금액' : '월세 감소 환산액') + '</p>' +
      '<p class="hp-result-value">' + value + '</p>' +
      (sub ? '<p class="hp-result-amount">' + sub + '</p>' : '') +
      '<ul class="hp-result-rows">' +
        '<li><span>보증금 차액</span><strong>' + formatMan(absDiff) + '</strong></li>' +
        '<li><span>전환율</span><strong>연 ' + rate.toFixed(1) + '%</strong></li>' +
        '<li><span>계산식</span><strong>' + formatMan(absDiff) + ' × ' + rate + '% ÷ 12</strong></li>' +
      '</ul>' +
      '<p class="hp-result-note">' + (loweredDeposit
        ? '보증금을 낮추고 그 차액을 월세로 바꾼 경우입니다. '
        : '보증금을 올리고 그 차액만큼 월세를 낮춘 경우입니다. ') +
        '법정 전월세전환율 상한(한국은행 기준금리 + 2%p, 최대 10%) 이내인지 확인하세요. 실제 적용은 임대인·임차인 협의에 따릅니다.</p>';
  }

  function initConv() {
    var form = $('conv-form');
    if (!form) return;
    renderConv();
    form.addEventListener('input', renderConv);
    form.addEventListener('change', renderConv);
  }

  /* ======================================================================
     4. 계산기 탭 전환
     ====================================================================== */
  function initCalcTabs() {
    var tabs = document.querySelectorAll('[data-calc]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        var key = this.getAttribute('data-calc');
        for (var j = 0; j < tabs.length; j++) {
          var on = tabs[j] === this;
          tabs[j].classList.toggle('is-active', on);
          tabs[j].setAttribute('aria-selected', on ? 'true' : 'false');
        }
        var fee = $('calc-fee');
        var conv = $('calc-conv');
        if (fee) fee.hidden = key !== 'fee';
        if (conv) conv.hidden = key !== 'conv';
      });
    }
  }

  /* ======================================================================
     5. 중개 절차 체크리스트 (탭 + 체크 상태 저장)
     ====================================================================== */
  function initChecklist() {
    var checks = readLS(KEY_CHECKS, {});
    if (!checks || typeof checks !== 'object' || Array.isArray(checks)) checks = {};

    var boxes = document.querySelectorAll('.hp-check input[type="checkbox"]');

    function updateProgress() {
      ['room', 'shop'].forEach(function (panel) {
        var inputs = document.querySelectorAll('#check-' + panel + ' input[type="checkbox"]');
        var on = 0;
        for (var i = 0; i < inputs.length; i++) { if (inputs[i].checked) on++; }
        var p = $('check-' + panel + '-progress');
        if (p) p.textContent = on + ' / ' + inputs.length + ' 선택';
      });
    }

    for (var i = 0; i < boxes.length; i++) {
      (function (cb) {
        var key = cb.getAttribute('data-check-key');
        if (checks[key]) cb.checked = true;
        cb.addEventListener('change', function () {
          if (cb.checked) checks[key] = true; else delete checks[key];
          writeLS(KEY_CHECKS, checks);
          updateProgress();
        });
      })(boxes[i]);
    }
    updateProgress();

    var tabs = document.querySelectorAll('[data-check-tab]');
    for (var t = 0; t < tabs.length; t++) {
      tabs[t].addEventListener('click', function () {
        var key = this.getAttribute('data-check-tab');
        for (var j = 0; j < tabs.length; j++) {
          var on = tabs[j] === this;
          tabs[j].classList.toggle('is-active', on);
          tabs[j].setAttribute('aria-selected', on ? 'true' : 'false');
        }
        var room = $('check-room');
        var shop = $('check-shop');
        if (room) room.hidden = key !== 'room';
        if (shop) shop.hidden = key !== 'shop';
      });
    }
  }

  /* ======================================================================
     오늘의 생활꿀팁 — FAQ형 접이식 아코디언
     · 서버 HTML(DAILY-BRIEF 마커 안)은 건드리지 않고, 화면에서만 감싸서 접습니다.
     · 본문 텍스트·링크는 DOM에 그대로 남겨 두어 검색·AI 크롤링에 노출됩니다.
     · 기본 상태: 전부 접힘. 버튼을 누르면 펼침/접힘.
     ====================================================================== */
  function setupBriefCard(card, idx) {
    if (card.classList.contains('brief-acc')) return;
    var h3 = card.querySelector('h3');
    if (!h3) return;

    var top = card.querySelector('.brief-card-top');
    var cat = top ? top.querySelector('.brief-cat') : null;
    var when = top ? top.querySelector('.brief-when') : null;

    var body = document.createElement('div');
    body.className = 'brief-acc-body';
    body.id = 'brief-acc-body-' + idx;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'brief-acc-toggle';
    btn.id = 'brief-acc-btn-' + idx;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', body.id);

    var row = document.createElement('span');
    row.className = 'brief-acc-row';
    if (cat) row.appendChild(cat);
    var icon = document.createElement('span');
    icon.className = 'brief-acc-icon';
    icon.setAttribute('aria-hidden', 'true');
    row.appendChild(icon);
    btn.appendChild(row);

    var title = document.createElement('span');
    title.className = 'brief-acc-title';
    while (h3.firstChild) title.appendChild(h3.firstChild);
    btn.appendChild(title);

    h3.classList.add('brief-acc-h');
    h3.appendChild(btn);

    body.setAttribute('role', 'region');
    body.setAttribute('aria-labelledby', btn.id);

    /* 제목 뒤의 본문(문단·목록·출처)을 전부 본문 상자로 옮깁니다 (노드 그대로 이동 → 텍스트·링크 보존). */
    var node = h3.nextSibling;
    while (node) {
      var next = node.nextSibling;
      body.appendChild(node);
      node = next;
    }
    if (when) body.insertBefore(when, body.firstChild);
    if (top && !top.children.length) card.removeChild(top);

    card.appendChild(body);
    card.classList.add('brief-acc');

    btn.addEventListener('click', function () {
      var open = card.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  function initBriefAccordion() {
    var root = $('jinju-brief');
    if (!root) return;
    var cards = root.querySelectorAll('.brief-card');
    for (var i = 0; i < cards.length; i++) setupBriefCard(cards[i], i + 1);
  }

  /* ======================================================================
     초기화
     ====================================================================== */
  function init() {
    initPreview();
    initPreview();
    initBriefAccordion();
    initCalcTabs();
    initFee();
    initConv();
    initChecklist();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* QA·디버그용 읽기 전용 도우미 */
  window.SupermanHome = {
    computeFee: computeFee,
    sanitize: sanitize,
    state: state,
    initBriefAccordion: initBriefAccordion
  };
})();
