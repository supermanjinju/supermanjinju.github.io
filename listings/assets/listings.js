/* 슈퍼맨 매물판 · 손님용 화면 동작
   🔒 관리자 전용 비공개 5필드는 이 화면에서 절대 참조·렌더링하지 않는다.
   공개 API(action=list)와 공개 캐시(superman_listings_v1)에도 내려오지 않으며,
   sanitize()가 공개 15필드만 남긴다. */
(function () {
  'use strict';

  var S = window.SupermanStore;
  var state = { filter: 'all', sort: 'new', query: '', page: 1 };
  /* 2026-12-31 대표님 지시: 모든 탭/필터·검색·정렬 결과에 동일하게 한 페이지 25건 */
  var PAGE_SIZE = 25;
  /* 필터 칩 정의 (2026-12-30 개편: 전체 · 원·투룸 · 상가 · 건물·토지 · 경매)
     - cats: null이면 전체, 배열이면 해당 분류들을 함께 보여 준다.
     - 'building'/'land'는 예전 2x2 타일 바로가기에서 쓰던 단일 분류 필터(칩은 'building_land'로 묶임).
       2027-01-02 타일 섹션 삭제 후에도 주소·호출에서 이 분류 값이 들어올 수 있어 정의는 남겨 둔다. */
  var FILTERS = {
    all: { short: '전체', cats: null },
    room: { short: '원·투룸', cats: ['room'] },
    shop: { short: '상가', cats: ['shop'] },
    building_land: { short: '건물·토지', cats: ['building', 'land'] },
    auction: { short: '경매', cats: ['auction'] }
  };
  var listings = [];
  var lastFocus = null;
  /* v4: 상세 모달 사진 갤러리 상태 (사진 1~5장 · 가로 스와이프) */
  var galleryState = null;
  var galleryScrollRaf = 0;
  var galleryProgUntil = 0;
  var CAMERA_SVG = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 8.5h3l1.5-2h7L17 8.5h3a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.1"/></svg>';
  var CHEV_PREV = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 5.5 8.5 12l6.5 6.5"/></svg>';
  var CHEV_NEXT = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 5.5 15.5 12 9 18.5"/></svg>';

  var els = {};

  function $(id) { return document.getElementById(id); }

  function init() {
    els = {
      q: $('q'),
      searchForm: $('searchForm'),
      searchStatus: $('searchStatus'),
      grid: $('grid'),
      empty: $('empty'),
      listSummary: $('listSummary'),
      sort: $('sort'),
      filterRow: $('filterRow'),
      pagination: $('pagination'),
      sampleNote: $('sampleNote'),
      tiles: $('tiles'),
      modal: $('modal'),
      panel: $('modalPanel'),
      closeBtn: $('modalClose'),
      mMedia: $('mMedia'),
      mBadges: $('mBadges'),
      mTitle: $('mTitle'),
      mRegion: $('mRegion'),
      mPrice: $('mPrice'),
      mSpec: $('mSpec'),
      mDesc: $('mDesc'),
      mSample: $('mSample')
    };

    // 필터 칩
    els.filterRow.addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      state.filter = btn.getAttribute('data-filter') || 'all';
      state.query = '';
      state.page = 1;
      els.q.value = '';
      render();
    });

    // 2×2 타일 → 해당 카테고리 필터 + 목록으로 스크롤
    // (2027-01-02 대표님 지시로 타일 섹션 삭제 — #tiles가 없어도 오류가 나지 않게 null-safe)
    if (els.tiles) {
      els.tiles.addEventListener('click', function (e) {
        var tile = e.target.closest('.tile');
        if (!tile) return;
        var cat = tile.getAttribute('data-cat');
        if (!S.CATS[cat]) return;
        state.filter = cat;
        state.query = '';
        state.page = 1;
        els.q.value = '';
        render();
        scrollToList();
      });
    }

    // 정렬
    els.sort.addEventListener('change', function () {
      state.sort = els.sort.value;
      state.page = 1;
      renderGrid();
    });

    // 실시간 검색
    els.q.addEventListener('input', function () {
      state.query = els.q.value;
      if (state.query.trim() && state.filter !== 'all') state.filter = 'all';
      state.page = 1;
      render();
    });

    // 엔터 / 검색 버튼
    els.searchForm.addEventListener('submit', function (e) {
      e.preventDefault();
      state.query = els.q.value;
      if (state.query.trim()) state.filter = 'all';
      state.page = 1;
      render();
      els.q.blur();
      scrollToList();
    });

    // 페이지 번호(< 1 2 3 >) 클릭 → 해당 페이지 그리기 + 목록 상단으로 부드럽게 스크롤
    if (els.pagination) {
      els.pagination.addEventListener('click', function (e) {
        var btn = e.target.closest('.pg-btn');
        if (!btn || btn.disabled) return;
        if (btn.classList.contains('is-active')) return;
        var p = parseInt(btn.getAttribute('data-page'), 10);
        if (!p || p === state.page) return;
        state.page = p;
        render();
        scrollToList();
      });
    }

    // 검색어 지우기
    els.searchStatus.addEventListener('click', function (e) {
      if (e.target.closest('.clear-q')) clearQuery();
    });

    // 빈 결과 안내 버튼
    els.empty.addEventListener('click', function (e) {
      var b = e.target.closest('[data-empty-act]');
      if (!b) return;
      var act = b.getAttribute('data-empty-act');
      if (act === 'clear-q') clearQuery();
      else if (act === 'show-all') {
        state.filter = 'all';
        state.query = '';
        state.page = 1;
        els.q.value = '';
        render();
      }
    });

    // 카드 클릭 → 상세 모달
    els.grid.addEventListener('click', function (e) {
      var hit = e.target.closest('[data-open]');
      if (!hit) return;
      openModal(hit.getAttribute('data-open'));
    });

    // 모달 닫기
    els.modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (els.modal.hidden) return;
      if (e.key === 'Escape') {
        closeModal();
        return;
      }
      if (e.key === 'ArrowLeft') { galleryGo(-1); return; }
      if (e.key === 'ArrowRight') { galleryGo(1); return; }
      if (e.key === 'Tab') trapFocus(e);
    });

    // 다른 탭에서 관리자 등록/수정 시 즉시 반영
    window.addEventListener('storage', function (e) {
      if (e.key === S.KEY) refresh();
    });
    // 뒤로 가기(bfcache) · 탭 복귀 시 최신 저장본 반영
    window.addEventListener('pageshow', function (e) {
      if (e.persisted) refresh();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refresh();
    });

    initDbCopy();
    refresh();

    // 헤더 검색 드로어 · 다른 페이지에서 넘어온 검색어 (index.html?q=검색어) → 간편검색에 바로 반영
    var params = null;
    try { params = new URLSearchParams(window.location.search); } catch (e) { params = null; }
    var initQ = params ? (params.get('q') || '') : '';
    if (initQ) {
      els.q.value = initQ;
      state.query = initQ;
      state.filter = 'all';
      state.page = 1;
      render();
      scrollToList();
    }

    // 관리 화면의 "매물판에서 보기" → index.html?open=ID
    var openId = params ? (params.get('open') || '') : '';
    if (openId && listings.some(function (l) { return l.id === openId; })) {
      openModal(openId);
    }
  }

  /* 구글 시트 DB가 연결되면(SUPERMAN_DB_URL 입력) 안내 문구를 그에 맞게 교체
     (2027-01-02: 히어로 아래 '구글 시트 실시간 연동' 배너 삭제 — 푸터 문구만 갱신) */
  function initDbCopy() {
    if (!(S.dbEnabled && S.dbEnabled())) return;
    var foot = document.querySelector('.foot-note');
    if (foot) foot.textContent = '이 매물판은 대표님의 구글 시트와 실시간으로 연동됩니다.';
  }

  function scrollToList() {
    var el = $('listings');
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearQuery() {
    state.query = '';
    state.page = 1;
    els.q.value = '';
    render();
    if (els.q.focus) els.q.focus();
  }

  function refresh() {
    listings = S.load();
    render();
    // 구글 시트 DB가 연결돼 있으면 최신 매물을 받아 다시 그린다. 실패하면 이 기기 저장본 유지.
    if (S.dbEnabled && S.dbEnabled()) {
      S.syncListings().then(function (arr) {
        if (arr === null) return;
        listings = S.load();
        render();
      }).catch(function () { /* 오프라인 · 일시 오류: 기존 목록 유지 */ });
    }
  }

  function render() {
    renderSampleNote();
    renderChips();
    renderSearchStatus();
    renderGrid();
  }

  function renderSampleNote() {
    var n = listings.filter(function (l) { return l.sample; }).length;
    if (n > 0) {
      els.sampleNote.hidden = false;
      els.sampleNote.textContent = '지금 보이는 [예시] 매물 ' + n + '건은 실제 매물이 아닌 디자인 확인용 샘플입니다. 대표님이 새로 등록한 매물에는 [예시] 표시가 붙지 않습니다.';
    } else {
      els.sampleNote.hidden = true;
    }
  }

  function renderChips() {
    var active = chipFor(state.filter);
    var chips = els.filterRow.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute('data-filter') === active;
      chips[i].classList.toggle('is-active', on);
      chips[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function filterMeta(f) {
    if (FILTERS[f]) return FILTERS[f];
    if (S.CATS[f]) return { short: S.CATS[f].short, cats: [f] };
    return FILTERS.all;
  }

  function chipFor(f) {
    if (f === 'building' || f === 'land') return 'building_land';
    return FILTERS[f] ? f : 'all';
  }

  /* 상태 배지 문구 — 경매(auction)는 hot→'유찰', new→'신건'. 일반 매물은 기존 그대로(신규·급매·거래완료). */
  function statusLabel(l) {
    if (l && l.category === 'auction') {
      if (l.status === 'hot') return '유찰';
      if (l.status === 'new') return '신건';
    }
    return S.statusMeta(l && l.status).label;
  }

  /* 상세 모달 표 라벨 — 경매(auction)만 경매 용어로 바꾸고 일반 매물은 기존 라벨 유지
     · 법원 경매: '층수 · 매각기일'
     · 온비드 공매: 층수 대신 입찰기간을 보여 주므로 '입찰일' */
  function specLabels(l) {
    if (l && l.category === 'auction') {
      var isPublic = S.auctionKind(l) === 'public';
      return {
        top: '최저가',
        sub: '유찰 · 감정가',
        area: '면적',
        floor: isPublic ? '입찰일' : '층수 · 매각기일'
      };
    }
    return {
      top: '보증금 · 매매가',
      sub: '월세 · 관리비',
      area: '전용면적',
      floor: '층수 · 방향'
    };
  }

  function matchesQuery(l, q) {
    if (!q) return true;
    var hay = [
      l.id, l.title, l.region, l.priceTop, l.priceSub, l.area, l.floorDir, l.desc,
      S.catMeta(l.category).label, S.catMeta(l.category).short, statusLabel(l)
    ].join(' ').toLowerCase();
    var terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    for (var i = 0; i < terms.length; i++) {
      if (hay.indexOf(terms[i]) === -1) return false;
    }
    return true;
  }

  function visible() {
    var q = state.query.trim();
    var cats = filterMeta(state.filter).cats;
    /* 2026-12-31 대표님 지시: '전체' 탭(검색어 없음)에서는 법원경매·온비드공매(auction)를 제외하고
       일반 매물만 보여 준다. 경매·공매는 '경매' 탭에서만(또는 검색어로 찾을 때만) 노출한다. */
    var hideAuction = state.filter === 'all' && !q;
    var arr = listings.filter(function (l) {
      if (hideAuction && l.category === 'auction') return false;
      return !cats || cats.indexOf(l.category) !== -1;
    }).filter(function (l) {
      return matchesQuery(l, q);
    });
    if (state.sort === 'low') {
      arr.sort(function (a, b) {
        return S.priceKey(a) - S.priceKey(b) || S.byNewest(a, b);
      });
    } else {
      arr.sort(S.byNewest);
    }
    return arr;
  }

  function renderSearchStatus() {
    var q = state.query.trim();
    if (!q) {
      els.searchStatus.hidden = true;
      els.searchStatus.innerHTML = '';
      return;
    }
    var n = visible().length;
    els.searchStatus.hidden = false;
    els.searchStatus.innerHTML =
      '<span>‘<b>' + S.esc(q) + '</b>’ 검색 결과 <b>' + n + '건</b></span>' +
      '<button type="button" class="clear-q">검색어 지우기</button>';
  }

  function cardHTML(l) {
    var c = S.catMeta(l.category);
    /* 경매(auction)는 법원 경매 / 온비드 공매를 나눠 타일 글씨·분류 배지·타일 색을 바꾼다. */
    var am = (l.category === 'auction') ? S.auctionMeta(l) : null;
    var st = S.statusMeta(l.status);
    /* v4: 사진 최대 5장 — 대표 사진(첫 번째) 1장만 보여 주고, 2장 이상이면 썸네일 우하단에 사진 개수 배지 */
    var photos = (l.photos && l.photos.length) ? l.photos : (S.safePhotoSrc(l.photo) ? [S.safePhotoSrc(l.photo)] : []);
    var photo = photos[0] || (l.sample ? S.safeImage(l.image) : '');
    var photoCountBadge = photos.length > 1
      ? '<span class="card-photocount" aria-label="사진 ' + photos.length + '장">' + CAMERA_SVG + '<b>' + photos.length + '</b></span>'
      : '';
    var title = S.esc(l.title || '제목 없음');
    var region = S.esc(l.region || '');
    var catLabel = S.esc(am ? am.label : c.label);
    var c1 = am ? am.c1 : c.c1;
    var c2 = am ? am.c2 : c.c2;

    var meta = '';
    if (region) meta += '<li class="m-region">' + region + '</li>';
    meta += '<li class="m-cat' + (am ? ' m-cat-ak m-cat-ak-' + am.key : '') + '">' + catLabel + '</li>';
    // 매물번호(id) — 카드 태그 줄 오른쪽 끝에 표시 (2026-12-29 대표님 요청). 공개 필드만 사용.
    if (l.id) meta += '<li class="m-id"><span class="m-id-k">매물번호</span><span class="m-id-v">' + S.esc(l.id) + '</span></li>';

    var area = '';
    if (l.area) area = /^전용/.test(l.area) ? l.area : '전용 ' + l.area;
    var specParts = [];
    if (area) specParts.push(S.esc(area));
    if (l.floorDir) specParts.push(S.esc(l.floorDir));

    var price = '';
    if (l.priceTop) price += '<span class="price-top">' + S.esc(l.priceTop) + '</span>';
    if (l.priceSub) price += '<span class="price-sub">' + S.esc(l.priceSub) + '</span>';
    if (!price) price = '<span class="price-top">가격 문의</span>';

    return '' +
      '<article class="card' + (l.status === 'done' ? ' is-done' : '') + '" data-id="' + S.esc(l.id) + '">' +
        '<div class="card-media cat-' + c.key + (am ? ' is-ak-' + am.key : '') + '" style="--c1:' + c1 + ';--c2:' + c2 + '">' +
          (photo
            ? '<img src="' + photo + '" alt="" loading="lazy">'
            : '<span class="card-icon">' + S.tileIcon(c.icon, am ? am.key : '') + '</span>') +
          photoCountBadge +
          '<div class="card-scrim"></div>' +
          '<div class="card-badges">' +
            '<span class="badge ' + st.cls + '">' + S.esc(statusLabel(l)) + '</span>' +
            (l.sample ? '<span class="badge bd-sample">[예시]</span>' : '') +
          '</div>' +
          '<h3 class="card-title">' + title + '</h3>' +
        '</div>' +
        '<div class="card-body">' +
          '<ul class="card-meta">' + meta + '</ul>' +
          (specParts.length ? '<p class="card-area">' + specParts.join(' · ') + '</p>' : '') +
          '<div class="card-price">' + price + '</div>' +
        '</div>' +
        '<button type="button" class="card-hit" data-open="' + S.esc(l.id) + '" aria-label="' + title + ' 상세 보기"></button>' +
      '</article>';
  }

  function renderGrid() {
    var arr = visible();
    var q = state.query.trim();
    var fm = filterMeta(state.filter);

    var summary = '총 ' + arr.length + '건';
    if (state.filter !== 'all') summary += ' · ' + fm.short;
    if (q) summary += ' · ‘' + q + '’ 검색';
    els.listSummary.textContent = summary;

    if (!arr.length) {
      state.page = 1;
      els.grid.innerHTML = '';
      renderPagination(0);
      els.empty.hidden = false;
      if (q) {
        els.empty.innerHTML =
          '<strong>‘' + S.esc(q) + '’에 맞는 매물이 없어요</strong>' +
          '<p>다른 키워드로 검색하거나 검색어를 지워 보세요.<br>예) 가좌동, SM-2026, 원룸, 상가, 월세</p>' +
          '<button type="button" data-empty-act="clear-q">검색어 지우기</button>';
      } else if (state.filter !== 'all') {
        var isAuction = state.filter === 'auction';
        els.empty.innerHTML =
          '<strong>등록된 ' + (isAuction ? '경매 물건' : fm.short + ' 매물') + '이 아직 없어요</strong>' +
          '<p>' + (isAuction ? '법원 경매·공매 물건이 등록되면 이곳에 바로 보입니다.' : '새 매물이 등록되면 이곳에 바로 보입니다.') + '</p>' +
          '<button type="button" data-empty-act="show-all">전체 매물 보기</button>';
      } else {
        els.empty.innerHTML =
          '<strong>등록된 매물이 아직 없어요</strong>' +
          '<p>새 매물이 등록되면 이 매물판에 바로 보입니다.<br>궁금한 매물은 전화·문자로 문의해 주세요.</p>';
      }
      return;
    }

    els.empty.hidden = true;

    // 페이지네이션 — 모든 탭/필터·검색·정렬 결과에 동일하게 25건 단위
    var totalPages = Math.max(1, Math.ceil(arr.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * PAGE_SIZE;
    var pageArr = arr.slice(start, start + PAGE_SIZE);

    els.grid.innerHTML = pageArr.map(cardHTML).join('');
    renderPagination(totalPages);
  }

  /* 페이지 번호 목록: 현재 페이지 주변 ±2 + 첫/끝 + '…' 축약.
     7페이지 이하이면 모두 표시(예: 30건 → 2페이지 → 1, 2). 12페이지 이상 모바일에서도 가로 넘침 없음. */
  function pageItems(cur, total) {
    if (total <= 7) {
      var all = [];
      for (var i = 1; i <= total; i++) all.push(i);
      return all;
    }
    var set = {};
    set[1] = true;
    set[total] = true;
    for (var j = cur - 2; j <= cur + 2; j++) {
      if (j >= 1 && j <= total) set[j] = true;
    }
    var nums = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
    var out = [];
    for (var k = 0; k < nums.length; k++) {
      if (k > 0 && nums[k] - nums[k - 1] > 1) out.push('gap');
      out.push(nums[k]);
    }
    return out;
  }

  function renderPagination(totalPages) {
    var el = els.pagination;
    if (!el) return;
    // 페이지가 1개뿐이면 숨김
    if (totalPages <= 1) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    var cur = state.page;
    var icPrev = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 6l-6 6 6 6"/></svg>';
    var icNext = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6"/></svg>';
    var html = '<button type="button" class="pg-btn pg-nav" data-page="' + (cur - 1) + '" aria-label="이전 페이지"' + (cur <= 1 ? ' disabled' : '') + '>' + icPrev + '</button>';
    var items = pageItems(cur, totalPages);
    for (var i = 0; i < items.length; i++) {
      if (items[i] === 'gap') {
        html += '<span class="pg-gap" aria-hidden="true">…</span>';
      } else {
        var n = items[i];
        var on = n === cur;
        html += '<button type="button" class="pg-btn' + (on ? ' is-active' : '') + '" data-page="' + n + '" aria-label="' + n + '페이지"' + (on ? ' aria-current="page"' : '') + '>' + n + '</button>';
      }
    }
    html += '<button type="button" class="pg-btn pg-nav" data-page="' + (cur + 1) + '" aria-label="다음 페이지"' + (cur >= totalPages ? ' disabled' : '') + '>' + icNext + '</button>';
    el.innerHTML = html;
  }

  function openModal(id) {
    var l = null;
    for (var i = 0; i < listings.length; i++) {
      if (listings[i].id === id) { l = listings[i]; break; }
    }
    if (!l) return;

    lastFocus = document.activeElement;
    var c = S.catMeta(l.category);
    var am = (l.category === 'auction') ? S.auctionMeta(l) : null;
    var st = S.statusMeta(l.status);
    /* v4: 사진 목록(최대 5장). 사진이 없으면 기존처럼 분류별 컬러 아이콘 썸네일. */
    var photos = (l.photos || []).filter(function (u) { return !!S.safePhotoSrc(u); }).slice(0, S.MAX_PHOTOS || 5);
    if (!photos.length) {
      var one = S.safePhotoSrc(l.photo) || (l.sample ? S.safeImage(l.image) : '');
      if (one) photos = [one];
    }
    var catLabel = am ? am.label : c.label;

    els.mMedia.classList.remove('cat-room', 'cat-shop', 'cat-building', 'cat-land', 'cat-auction');
    els.mMedia.classList.remove('is-ak-court', 'is-ak-public');
    els.mMedia.classList.add('cat-' + c.key);
    if (am) els.mMedia.classList.add('is-ak-' + am.key);
    els.mMedia.style.setProperty('--c1', am ? am.c1 : c.c1);
    els.mMedia.style.setProperty('--c2', am ? am.c2 : c.c2);
    els.mMedia.classList.toggle('has-gallery', photos.length > 0);
    buildGallery(l, photos);

    els.mBadges.innerHTML =
      '<span class="badge ' + st.cls + '">' + S.esc(statusLabel(l)) + '</span>' +
      (l.sample ? '<span class="badge bd-sample">[예시]</span>' : '');

    els.mTitle.textContent = l.title || '제목 없음';
    els.mRegion.textContent = [catLabel, l.region, l.id].filter(Boolean).join(' · ');

    var priceHTML = '';
    if (l.priceTop) priceHTML += '<span class="price-top">' + S.esc(l.priceTop) + '</span>';
    if (l.priceSub) priceHTML += '<span class="price-sub">' + S.esc(l.priceSub) + '</span>';
    if (!priceHTML) priceHTML = '<span class="price-top">가격 문의</span>';
    els.mPrice.innerHTML = priceHTML;

    var lb = specLabels(l);
    var rows = [
      ['매물번호', l.id],
      ['분류', catLabel],
      ['지역', l.region || '—'],
      [lb.top, l.priceTop || '—'],
      [lb.sub, l.priceSub || '—'],
      [lb.area, l.area || '—'],
      [lb.floor, l.floorDir || '—'],
      ['상태', statusLabel(l) + (l.sample ? ' · [예시]' : '')]
    ];
    els.mSpec.innerHTML = rows.map(function (r) {
      return '<tr><th scope="row">' + r[0] + '</th><td>' + S.esc(r[1]) + '</td></tr>';
    }).join('');

    if (l.desc) {
      els.mDesc.hidden = false;
      els.mDesc.textContent = l.desc;
    } else {
      els.mDesc.hidden = true;
      els.mDesc.textContent = '';
    }
    els.mSample.hidden = !l.sample;

    els.modal.hidden = false;
    document.body.classList.add('modal-open');
    els.panel.scrollTop = 0;
    try { els.closeBtn.focus({ preventScroll: true }); } catch (e) { els.closeBtn.focus(); }
  }

  function closeModal() {
    if (els.modal.hidden) return;
    els.modal.hidden = true;
    document.body.classList.remove('modal-open');
    galleryState = null;
    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { lastFocus.focus(); }
    }
    lastFocus = null;
  }

  /* ================= v4: 상세 모달 큰 사진 갤러리 (당근 스타일) =================
     · 가로 100% 큰 사진 · 좌우 스와이프(가로 스크롤 스냅) · < > 화살표 · 우하단 반투명 '1 / 5' 캡슐
     · 사진이 1장뿐이면 화살표·배지 없이 사진만 · 사진이 없으면 기존 분류별 컬러 아이콘 */
  function buildGallery(l, photos) {
    if (!photos.length) {
      var c = S.catMeta(l.category);
      var am = (l.category === 'auction') ? S.auctionMeta(l) : null;
      els.mMedia.innerHTML = '<span class="m-icon">' + S.tileIcon(c.icon, am ? am.key : '') + '</span>' +
        '<div class="card-scrim"></div>';
      galleryState = null;
      return;
    }
    var n = photos.length;
    var multi = n > 1;
    var title = l.title || '매물 사진';
    var slides = photos.map(function (u, i) {
      return '<div class="m-slide"><img src="' + S.esc(u) + '" alt="' + S.esc(title + ' 사진 ' + (i + 1)) + '" draggable="false"' + (i === 0 ? '' : ' loading="lazy"') + '></div>';
    }).join('');
    els.mMedia.innerHTML =
      '<div class="m-gallery" id="mGallery">' + slides + '</div>' +
      (multi ? '<button type="button" class="m-nav m-prev" id="mPrev" aria-label="이전 사진">' + CHEV_PREV + '</button>' +
               '<button type="button" class="m-nav m-next" id="mNext" aria-label="다음 사진">' + CHEV_NEXT + '</button>' +
               '<span class="m-counter" id="mCounter" aria-live="polite">1 / ' + n + '</span>' : '');
    galleryState = { index: 0, total: n };
    galleryProgUntil = 0;

    var gal = $('mGallery');
    var counter = $('mCounter');
    if (!gal) return;
    gal.scrollLeft = 0;

    var sync = function () {
      if (!galleryState || Date.now() < galleryProgUntil) return;
      var w = gal.clientWidth || 1;
      var idx = Math.round(gal.scrollLeft / w);
      idx = Math.max(0, Math.min(galleryState.total - 1, idx));
      galleryState.index = idx;
      if (counter) counter.textContent = (idx + 1) + ' / ' + galleryState.total;
    };
    gal.addEventListener('scroll', function () {
      if (galleryScrollRaf) cancelAnimationFrame(galleryScrollRaf);
      galleryScrollRaf = requestAnimationFrame(sync);
    }, { passive: true });
    galleryState.sync = sync;
    var prev = $('mPrev'), next = $('mNext');
    if (prev) prev.addEventListener('click', function () { galleryGo(-1); });
    if (next) next.addEventListener('click', function () { galleryGo(1); });
  }

  function galleryGo(delta) {
    if (!galleryState || galleryState.total < 2) return;
    var gal = $('mGallery');
    if (!gal) return;
    var n = galleryState.total;
    var idx = ((galleryState.index + delta) % n + n) % n;
    galleryState.index = idx;
    galleryState.goSeq = (galleryState.goSeq || 0) + 1;
    var seq = galleryState.goSeq;
    galleryProgUntil = Date.now() + 600;   // 부드러운 스크롤 중간값으로 배지가 깜박이지 않게
    var counter = $('mCounter');
    if (counter) counter.textContent = (idx + 1) + ' / ' + n;
    try {
      gal.scrollTo({ left: idx * gal.clientWidth, behavior: 'smooth' });
    } catch (e) {
      gal.scrollLeft = idx * gal.clientWidth;
    }
    var finish = function () {
      if (!galleryState || galleryState.goSeq !== seq) return;
      galleryProgUntil = 0;
      if (galleryState.sync) galleryState.sync();
    };
    try {
      if ('onscrollend' in gal) gal.addEventListener('scrollend', finish, { once: true });
    } catch (e) { /* ignore */ }
    setTimeout(finish, 1400);
  }

  function trapFocus(e) {
    var focusables = els.panel.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    var first = focusables[0];
    var last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
