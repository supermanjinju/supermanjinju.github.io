/* 슈퍼맨 가맹점주 모집 게시판 · 손님용 화면 동작 (/franchise/)
   - 구글 시트 DB(action=franchise_list)가 있으면 실시간 목록을 받고, 없거나 실패하면 이 기기 저장목록/빈 목록으로 안전하게 동작한다.
   - 🔒 브랜드 측 담당자 연락처·협의 메모(비공개 3필드)는 이 화면에서 절대 참조·렌더링하지 않는다.
   - 문의 폼은 공개 접수(action=submit_franchise_request)로 구글 시트 franchise_requests 탭에 저장된다. */
(function () {
  'use strict';

  var S = window.SupermanStore;
  var state = { filter: 'all', query: '', dbOk: null };
  var franchises = [];
  var lastFocus = null;

  var els = {};

  function $(id) { return document.getElementById(id); }

  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  function clean(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

  function init() {
    els = {
      q: $('q'),
      searchForm: $('searchForm'),
      searchStatus: $('searchStatus'),
      filterRow: $('filterRow'),
      grid: $('grid'),
      empty: $('empty'),
      listSummary: $('listSummary'),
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
      mCall: $('mCall'),
      mSms: $('mSms'),
      mInqBtn: $('mInqBtn'),
      form: $('inquiryForm'),
      inqBrand: $('inqBrand'),
      inqName: $('inqName'),
      inqPhone: $('inqPhone'),
      inqRegion: $('inqRegion'),
      inqMemo: $('inqMemo'),
      inqConsent: $('inqConsent'),
      inqError: $('inqError'),
      inqSubmit: $('inqSubmit'),
      inqDone: $('inqDone'),
      inqCallLink: $('inqCallLink'),
      inqSmsLink: $('inqSmsLink'),
      notice: $('frNotice'),
      noticeText: $('frNoticeText'),
      footNote: $('frFootNote')
    };

    // 모집 상태 필터 칩
    if (els.filterRow) {
      els.filterRow.addEventListener('click', function (e) {
        var btn = e.target.closest('.chip');
        if (!btn) return;
        state.filter = btn.getAttribute('data-filter') || 'all';
        render();
      });
    }

    // 실시간 검색 — 인라인 '가맹 브랜드 간편검색' 섹션이 없는 화면(2026-12-29 삭제)에서는 건너뛴다.
    if (els.q) {
      els.q.addEventListener('input', function () {
        state.query = els.q.value;
        render();
      });
    }
    if (els.searchForm) {
      els.searchForm.addEventListener('submit', function (e) {
        e.preventDefault();
        state.query = els.q ? els.q.value : '';
        render();
        scrollToId('franchises');
      });
    }

    // 검색어 지우기
    if (els.searchStatus) {
      els.searchStatus.addEventListener('click', function (e) {
        if (e.target.closest('.clear-q')) clearQuery();
      });
    }

    // 카드 · 빈 화면 버튼 (위임)
    els.grid.addEventListener('click', function (e) {
      var inq = e.target.closest('[data-inq]');
      if (inq) {
        openInquiry(inq.getAttribute('data-inq'));
        return;
      }
      var hit = e.target.closest('[data-open]');
      if (hit) openModal(hit.getAttribute('data-open'));
    });

    els.empty.addEventListener('click', function (e) {
      var b = e.target.closest('[data-empty-act]');
      if (!b) return;
      var act = b.getAttribute('data-empty-act');
      if (act === 'clear-q') clearQuery();
      else if (act === 'show-all') {
        state.filter = 'all';
        state.query = '';
        if (els.q) els.q.value = '';
        syncUrlQuery();
        render();
      } else if (act === 'go-inquiry') {
        openInquiry('');
      }
    });

    // 모달 닫기 · 모달 안 버튼
    els.modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) closeModal();
    });
    els.mInqBtn.addEventListener('click', function () {
      var id = state.modalId || '';
      closeModal(false);
      openInquiry(id);
    });

    document.addEventListener('keydown', function (e) {
      if (els.modal.hidden) return;
      if (e.key === 'Escape') { closeModal(); return; }
      if (e.key === 'Tab') trapFocus(e);
    });

    // 문의 폼
    els.form.addEventListener('submit', onInquirySubmit);
    [els.inqBrand, els.inqName, els.inqPhone, els.inqRegion, els.inqMemo, els.inqConsent].forEach(function (el) {
      el.addEventListener('input', function () {
        el.classList.remove('is-error');
        var c = el.closest('.fr-consent');
        if (c) c.classList.remove('is-error');
        if (els.inqError) { els.inqError.hidden = true; els.inqError.textContent = ''; }
      });
      el.addEventListener('change', function () {
        el.classList.remove('is-error');
        var c = el.closest('.fr-consent');
        if (c) c.classList.remove('is-error');
      });
    });

    // 다른 탭/화면에서 등록·수정 시 반영
    window.addEventListener('storage', function (e) {
      if (e.key === S.FR_KEY) refresh();
    });
    window.addEventListener('pageshow', function (e) {
      if (e.persisted) refresh();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refresh();
    });

    refresh();
    updateQuickLinks('');

    var params = null;
    try { params = new URLSearchParams(window.location.search); } catch (e) { params = null; }
    var initQ = params ? (params.get('q') || '') : '';
    if (initQ) {
      // 헤더 돋보기 검색 등에서 ?q=검색어 로 들어온 경우 — 인라인 검색창이 없어도 바로 필터링한다.
      if (els.q) els.q.value = initQ;
      state.query = initQ;
      render();
      scrollToId('franchises');
    }
    var openId = params ? (params.get('open') || '') : '';
    if (openId) {
      window.setTimeout(function () {
        if (franchises.some(function (f) { return f.id === openId; })) openModal(openId);
      }, 400);
    }
  }

  function scrollToId(id) {
    var el = $(id);
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearQuery() {
    state.query = '';
    if (els.q) {
      els.q.value = '';
      if (els.q.focus) els.q.focus();
    }
    syncUrlQuery();
    render();
  }

  // 인라인 검색창이 없는 화면에서 ?q= 로 들어온 검색어를 지우면 주소에서도 q 를 뺀다.
  function syncUrlQuery() {
    if (els.q || !window.history || !window.history.replaceState) return;
    try {
      var u = new URL(window.location.href);
      if (u.searchParams.has('q')) {
        u.searchParams.delete('q');
        window.history.replaceState(null, '', u.pathname + u.search + u.hash);
      }
    } catch (e) { /* 주소 정리 실패는 무시 */ }
  }

  function refresh() {
    franchises = S.loadFranchise();
    render();
    // 구글 시트 DB가 연결돼 있으면 최신 가맹 목록을 받아 다시 그린다.
    // action=franchise_list 가 아직 서버에 없거나 실패해도 조용히 이 기기 목록/빈 목록 유지(콘솔 오류 없음).
    if (S.dbEnabled && S.dbEnabled()) {
      S.dbFetchFranchiseList().then(function (arr) {
        state.dbOk = true;
        franchises = Array.isArray(arr) ? arr : S.loadFranchise();
        applyDbCopy();
        render();
      }).catch(function () {
        state.dbOk = false;
        applyDbCopy();
      });
    } else {
      applyDbCopy();
    }
  }

  function applyDbCopy() {
    var dbOn = !!(S.dbEnabled && S.dbEnabled());
    if (els.notice && els.noticeText) {
      if (dbOn && state.dbOk === true) {
        els.notice.querySelector('strong').textContent = '구글 시트 실시간 연동';
        els.noticeText.textContent = '이 가맹 모집 게시판은 대표님의 구글 시트와 실시간으로 연동됩니다.';
      } else if (dbOn && state.dbOk === false) {
        els.notice.querySelector('strong').textContent = '모집 준비 중';
        els.noticeText.textContent = '새 가맹 모집 글이 올라오면 이곳에 바로 보입니다. 관심 있으시면 아래로 문의 남겨 주세요.';
      } else if (!dbOn) {
        els.notice.querySelector('strong').textContent = '모집 준비 중';
        els.noticeText.textContent = '새 가맹 모집 글이 올라오면 이곳에 바로 보입니다. 관심 있으시면 아래로 문의 남겨 주세요.';
      } else {
        els.notice.querySelector('strong').textContent = '가맹점주 모집';
        els.noticeText.textContent = '브랜드 가맹 모집 소식을 확인하고 문의해 보세요.';
      }
    }
    if (els.footNote) {
      els.footNote.textContent = (dbOn && state.dbOk === true)
        ? '가맹점주 모집 · 구글 시트 실시간 연동'
        : '가맹점주 모집 · 슈퍼맨 공인중개사 사무소';
    }
  }

  function render() {
    renderChips();
    renderSearchStatus();
    renderBrandOptions();
    renderGrid();
  }

  function renderChips() {
    var chips = els.filterRow.querySelectorAll('.chip');
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute('data-filter') === state.filter;
      chips[i].classList.toggle('is-active', on);
      chips[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function matchesQuery(f, q) {
    if (!q) return true;
    var hay = [
      f.id, f.brandName, f.industry, f.region, f.fee, f.totalCost, f.condition, f.recruit, f.desc,
      S.frStatusMeta(f.status).label
    ].join(' ').toLowerCase();
    var terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    for (var i = 0; i < terms.length; i++) {
      if (hay.indexOf(terms[i]) === -1) return false;
    }
    return true;
  }

  function visible() {
    var q = state.query.trim();
    var arr = franchises.filter(function (f) {
      return state.filter === 'all' || f.status === state.filter;
    }).filter(function (f) {
      return matchesQuery(f, q);
    });
    arr.sort(function (a, b) {
      if (a.createdAt === b.createdAt) return 0;
      return a.createdAt < b.createdAt ? 1 : -1;
    });
    return arr;
  }

  function renderSearchStatus() {
    if (!els.searchStatus) return;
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

  function renderBrandOptions() {
    if (!els.inqBrand) return;
    var cur = els.inqBrand.value;
    var html = '<option value="">아직 정하지 못했어요 (일반 문의)</option>';
    franchises.forEach(function (f) {
      var label = (f.brandName || '브랜드') + (f.industry ? ' · ' + f.industry : '') + (f.status === 'closed' ? ' (마감)' : '');
      html += '<option value="' + S.esc(f.id) + '">' + S.esc(label) + '</option>';
    });
    els.inqBrand.innerHTML = html;
    var still = false;
    for (var i = 0; i < els.inqBrand.options.length; i++) {
      if (els.inqBrand.options[i].value === cur) { still = true; break; }
    }
    els.inqBrand.value = still ? cur : '';
  }

  function priceHTML(f) {
    var fee = f.fee
      ? '<span class="price-top"><span class="fr-fee-k">가맹비</span>' + S.esc(f.fee) + '</span>'
      : '<span class="price-top"><span class="fr-fee-k">가맹비</span>문의</span>';
    var sub = f.totalCost ? '<span class="price-sub">총 창업비 ' + S.esc(f.totalCost) + '</span>' : '';
    return fee + sub;
  }

  function cardHTML(f) {
    var st = S.frStatusMeta(f.status);
    var photo = S.safePhoto(f.photo);
    var title = S.esc(f.brandName || '브랜드명 없음');
    var meta = '';
    if (f.industry) meta += '<li class="m-industry">' + S.esc(f.industry) + '</li>';
    if (f.region) meta += '<li class="m-region">' + S.esc(f.region) + '</li>';
    var cond = f.condition ? '<p class="fr-card-cond">' + S.esc(f.condition) + '</p>' : '';

    return '' +
      '<article class="card fr-card' + (f.status === 'closed' ? ' is-closed' : '') + '" data-id="' + S.esc(f.id) + '">' +
        '<div class="card-media" style="--c1:#0B2545;--c2:#16508f">' +
          (photo
            ? '<img src="' + photo + '" alt="" loading="lazy">'
            : '<span class="card-icon">' + S.icon('shop') + '</span>') +
          '<div class="card-scrim"></div>' +
          '<div class="card-badges">' +
            '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
            '<span class="badge bd-fr">가맹 모집</span>' +
          '</div>' +
          '<h3 class="card-title">' + title + '</h3>' +
        '</div>' +
        '<div class="card-body">' +
          '<ul class="card-meta">' + meta + '</ul>' +
          cond +
          '<div class="card-price">' + priceHTML(f) + '</div>' +
          '<div class="fr-card-cta-row">' +
            '<button type="button" class="fr-card-btn" data-inq="' + S.esc(f.id) + '" aria-label="' + title + ' 가맹 문의하기">' +
              S.icon('sms') + '<span>문의하기</span>' +
            '</button>' +
            '<a class="fr-card-tel" href="tel:' + S.PHONE + '" aria-label="' + title + ' 전화 문의 ' + S.PHONE_TEXT + '">' +
              S.icon('phone') +
            '</a>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="card-hit" data-open="' + S.esc(f.id) + '" aria-label="' + title + ' 상세 보기"></button>' +
      '</article>';
  }

  function renderGrid() {
    var arr = visible();
    var q = state.query.trim();
    var stLabel = { all: '', open: '모집중', soon: '준비중', closed: '마감' }[state.filter] || '';

    var summary = '총 ' + arr.length + '건';
    if (stLabel) summary += ' · ' + stLabel;
    if (q) summary += ' · ‘' + q + '’ 검색';
    els.listSummary.textContent = summary;

    if (!arr.length) {
      els.grid.innerHTML = '';
      els.empty.hidden = false;
      if (q) {
        if (els.q) {
          els.empty.innerHTML =
            '<strong>‘' + S.esc(q) + '’에 맞는 모집 브랜드가 없어요</strong>' +
            '<p>다른 키워드로 검색하거나 검색어를 지워 보세요.<br>예) 필라테스, 카페, 가좌동, FR-2026</p>' +
            '<button type="button" data-empty-act="clear-q">검색어 지우기</button>';
        } else {
          els.empty.innerHTML =
            '<strong>‘' + S.esc(q) + '’에 맞는 모집 브랜드가 없어요</strong>' +
            '<p>다른 키워드로 검색하거나 전체 목록을 확인해 보세요.<br>예) 필라테스, 카페, 가좌동, FR-2026</p>' +
            '<button type="button" data-empty-act="show-all">전체 브랜드 보기</button>';
        }
      } else if (state.filter !== 'all') {
        els.empty.innerHTML =
          '<strong>‘' + S.esc(stLabel) + '’ 상태인 모집 브랜드가 아직 없어요</strong>' +
          '<p>새 가맹 모집 글이 올라오면 이곳에 바로 보입니다.</p>' +
          '<button type="button" data-empty-act="show-all">전체 보기</button>';
      } else {
        els.empty.innerHTML =
          '<strong>모집 준비 중입니다</strong>' +
          '<p>곧 좋은 브랜드의 가맹점주 모집 소식을 올려 드릴게요.<br>관심 있으시면 문의를 남겨 주세요. 남겨 주신 연락처로 대표님이 직접 연락드립니다.</p>' +
          '<button type="button" data-empty-act="go-inquiry">관심 문의 남기기</button>' +
          '<a class="fr-empty-tel" href="tel:' + S.PHONE + '">전화 상담 ' + S.PHONE_TEXT + '</a>';
      }
      return;
    }

    els.empty.hidden = true;
    els.grid.innerHTML = arr.map(cardHTML).join('');
  }

  /* ---------- 상세 모달 ---------- */
  function smsBodyFor(f, rec) {
    var lines = ['[슈퍼맨부동산] 가맹 문의' + (f && f.brandName ? ' · ' + f.brandName : '')];
    if (rec) {
      if (rec.name) lines.push('이름: ' + rec.name);
      if (rec.phone) lines.push('연락처: ' + rec.phone);
      if (rec.region) lines.push('지역: ' + rec.region);
      if (rec.memo) lines.push('하고 싶은 말: ' + rec.memo);
    } else {
      lines.push('안녕하세요, ' + (f && f.brandName ? f.brandName + ' 가맹' : '가맹점주 모집') + '에 관심이 있어 문의드립니다.');
    }
    return lines.join('\n');
  }

  function smsHref(body) {
    return 'sms:' + S.PHONE + '?body=' + encodeURIComponent(body);
  }

  function openModal(id) {
    var f = null;
    for (var i = 0; i < franchises.length; i++) {
      if (franchises[i].id === id) { f = franchises[i]; break; }
    }
    if (!f) return;

    lastFocus = document.activeElement;
    state.modalId = f.id;
    var st = S.frStatusMeta(f.status);
    var photo = S.safePhoto(f.photo);

    els.mMedia.style.setProperty('--c1', '#0B2545');
    els.mMedia.style.setProperty('--c2', '#16508f');
    els.mMedia.innerHTML = (photo
      ? '<img src="' + photo + '" alt="' + S.esc(f.brandName || '브랜드 사진') + '">'
      : '<span class="m-icon">' + S.icon('shop') + '</span>') +
      '<div class="card-scrim"></div>';

    els.mBadges.innerHTML =
      '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
      '<span class="badge bd-fr">가맹 모집</span>';

    els.mTitle.textContent = f.brandName || '브랜드명 없음';
    els.mRegion.textContent = [f.industry, f.region, f.id].filter(Boolean).join(' · ');
    els.mPrice.innerHTML = priceHTML(f);

    var rows = [
      ['모집번호', f.id],
      ['브랜드', f.brandName || '—'],
      ['업종', f.industry || '—'],
      ['모집 지역', f.region || '—'],
      ['가맹비', f.fee || '문의'],
      ['총 창업비', f.totalCost || '—'],
      ['모집 조건', f.condition || '—'],
      ['모집 인원 · 기간', f.recruit || '—'],
      ['상태', st.label]
    ];
    els.mSpec.innerHTML = rows.map(function (r) {
      return '<tr><th scope="row">' + r[0] + '</th><td>' + S.esc(r[1]) + '</td></tr>';
    }).join('');

    if (f.desc) {
      els.mDesc.hidden = false;
      els.mDesc.textContent = f.desc;
    } else {
      els.mDesc.hidden = true;
      els.mDesc.textContent = '';
    }

    els.mCall.href = 'tel:' + S.PHONE;
    els.mCall.setAttribute('aria-label', (f.brandName || '가맹') + ' 전화 문의 ' + S.PHONE_TEXT);
    els.mSms.href = smsHref(smsBodyFor(f, null));
    els.mSms.setAttribute('aria-label', (f.brandName || '가맹') + ' 문자 문의 — 브랜드명이 문자에 자동으로 채워집니다');
    els.mInqBtn.textContent = '‘' + (f.brandName || '이 브랜드') + '’ 문의 폼 작성하기';

    els.modal.hidden = false;
    document.body.classList.add('modal-open');
    els.panel.scrollTop = 0;
    try { els.closeBtn.focus({ preventScroll: true }); } catch (e) { els.closeBtn.focus(); }
  }

  function closeModal(refocus) {
    if (els.modal.hidden) return;
    els.modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (refocus !== false && lastFocus && lastFocus.focus) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { lastFocus.focus(); }
    }
    lastFocus = null;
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

  /* ---------- 문의 폼 ---------- */
  function findFranchise(id) {
    for (var i = 0; i < franchises.length; i++) {
      if (franchises[i].id === id) return franchises[i];
    }
    return null;
  }

  function updateQuickLinks(brandId) {
    var f = brandId ? findFranchise(brandId) : null;
    if (els.inqSmsLink) {
      els.inqSmsLink.href = smsHref(smsBodyFor(f, null));
      els.inqSmsLink.setAttribute('aria-label', '문자로 가맹 문의하기 — 브랜드명이 문자에 자동으로 채워집니다');
    }
    if (els.inqCallLink) {
      els.inqCallLink.href = 'tel:' + S.PHONE;
    }
  }

  function openInquiry(brandId) {
    var id = brandId || '';
    if (els.inqBrand) {
      els.inqBrand.value = id && findFranchise(id) ? id : '';
    }
    updateQuickLinks(id);
    if (els.inqDone) { els.inqDone.hidden = true; els.inqDone.innerHTML = ''; }
    if (els.inqError) { els.inqError.hidden = true; els.inqError.textContent = ''; }
    scrollToId('inquiry');
    window.setTimeout(function () {
      try { els.inqName.focus({ preventScroll: true }); } catch (e) { els.inqName.focus(); }
    }, 350);
  }

  function showInqError(msg, el) {
    if (els.inqError) {
      els.inqError.textContent = msg;
      els.inqError.hidden = false;
    }
    if (el) {
      if (el.closest('.fr-consent')) el.closest('.fr-consent').classList.add('is-error');
      else el.classList.add('is-error');
      try { el.focus({ preventScroll: false }); } catch (e) { /* ignore */ }
    }
  }

  function onInquirySubmit(e) {
    e.preventDefault();
    if (!els.inqError) return;
    els.inqError.hidden = true;
    els.inqError.textContent = '';

    var brandId = els.inqBrand ? els.inqBrand.value : '';
    var brand = brandId ? findFranchise(brandId) : null;
    var name = clean(els.inqName.value);
    var phone = clean(els.inqPhone.value);
    var region = clean(els.inqRegion.value);
    var memo = String(els.inqMemo.value || '').trim();
    var pd = digits(phone);

    if (!name) { showInqError('이름을 입력해 주세요.', els.inqName); return; }
    if (pd.length < 9 || pd.length > 11) { showInqError('연락처를 정확히 입력해 주세요. (예: 010-1234-5678)', els.inqPhone); return; }
    if (!region) { showInqError('지역을 입력해 주세요. (예: 진주시 가좌동)', els.inqRegion); return; }
    if (!els.inqConsent.checked) { showInqError('개인정보 수집·이용에 동의해 주세요.', els.inqConsent); return; }

    var rec = {
      id: 'FRQ-' + Date.now().toString(36).toUpperCase() + String(Math.floor(Math.random() * 90) + 10),
      franchiseId: brand ? brand.id : '',
      brandName: brand ? brand.brandName : '',
      name: name,
      phone: phone,
      region: region,
      memo: memo
    };

    // 이 기기에 먼저 저장 (DB 미연결·오프라인 대비)
    try {
      var arr = S.loadFranchiseRequests();
      arr.unshift(rec);
      S.saveFranchiseRequests(arr);
    } catch (err) { /* 저장 실패해도 아래 전달은 계속 */ }

    var body = smsBodyFor(brand, rec);
    var dbOn = !!(S.dbEnabled && S.dbEnabled());

    function showDone(msg, ok) {
      els.inqDone.hidden = false;
      els.inqDone.innerHTML =
        '<strong>' + (ok ? '가맹 문의가 접수되었습니다' : '문의를 전달하지 못했습니다') + '</strong>' +
        '<p>' + S.esc(msg) + '</p>' +
        '<div class="fr-done-actions">' +
          '<a class="fr-done-call" href="tel:' + S.PHONE + '">전화 연결</a>' +
          '<a class="fr-done-sms" href="' + smsHref(body) + '">문자 보내기</a>' +
        '</div>';
    }

    if (!dbOn) {
      els.form.reset();
      if (els.inqBrand) els.inqBrand.value = '';
      updateQuickLinks('');
      showDone('문의 내용을 이 기기에 저장했습니다. 지금 바로 대표님께 전화·문자로도 연결해 보세요.', true);
      return;
    }

    els.inqSubmit.disabled = true;
    els.inqSubmit.textContent = '보내는 중…';
    S.dbSubmitFranchiseRequest(rec).then(function () {
      els.form.reset();
      if (els.inqBrand) els.inqBrand.value = '';
      updateQuickLinks('');
      showDone('접수 내용을 대표님께 전달했습니다. 남겨 주신 연락처로 대표님이 직접 연락드립니다.', true);
    }).catch(function () {
      showDone('온라인 전달에 실패해 이 기기에만 저장했습니다. 아래 전화·문자로 꼭 보내 주세요.', false);
    }).then(function () {
      els.inqSubmit.disabled = false;
      els.inqSubmit.textContent = '문의 보내기';
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
