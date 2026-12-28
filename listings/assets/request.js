/* 슈퍼맨 매물판 · 매물 의뢰(팝니다 / 삽니다) 페이지 동작 (request.html)
   - 1차 시범 버전: localStorage('superman_requests_v1')에 접수 내역 저장 (이 기기 저장)
   - 추후 구글 시트/메일 실시간 연동으로 바꿀 때 saveReqs()만 교체하면 됩니다. */
(function () {
  'use strict';

  var KEY = 'superman_requests_v1';
  var S = window.SupermanStore || {};
  var PHONE = S.PHONE || '01035963787';
  var PHONE_TEXT = S.PHONE_TEXT || '010-3596-3787';

  var state = { kind: 'sell' };

  function $(id) { return document.getElementById(id); }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function digits(v) { return String(v || '').replace(/[^0-9]/g, ''); }

  function clean(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

  /* ---------- 저장소 ---------- */
  function loadReqs() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (r) {
        return r && typeof r === 'object' && (r.kind === 'sell' || r.kind === 'buy');
      });
    } catch (e) {
      return [];
    }
  }

  function saveReqs(arr) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(arr));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- 폼 읽기 ---------- */
  function val(form, id) {
    var el = form.querySelector('#' + id);
    return el ? clean(el.value) : '';
  }

  function radioVal(form, name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }

  function isChecked(form, id) {
    var el = form.querySelector('#' + id);
    return !!(el && el.checked);
  }

  function readSell() {
    var f = $('formSell');
    return {
      kind: 'sell',
      deal: radioVal(f, 'sellDeal'),
      name: val(f, 'sellName'),
      phone: val(f, 'sellPhone'),
      email: val(f, 'sellEmail'),
      type: radioVal(f, 'sellType'),
      place: val(f, 'sellPlace'),
      floor: val(f, 'sellFloor'),
      premium: val(f, 'sellPremium'),
      priceTop: val(f, 'sellPriceTop'),
      priceSub: val(f, 'sellPriceSub'),
      memo: val(f, 'sellMemo'),
      consent: isChecked(f, 'sellConsent')
    };
  }

  function readBuy() {
    var f = $('formBuy');
    return {
      kind: 'buy',
      deal: radioVal(f, 'buyDeal'),
      name: val(f, 'buyName'),
      phone: val(f, 'buyPhone'),
      type: radioVal(f, 'buyType'),
      place: val(f, 'buyPlace'),
      budgetTop: val(f, 'buyBudgetTop'),
      budgetSub: val(f, 'buyBudgetSub'),
      area: val(f, 'buyArea'),
      moveIn: val(f, 'buyMoveIn'),
      memo: val(f, 'buyMemo'),
      consent: isChecked(f, 'buyConsent')
    };
  }

  /* ---------- 검증 ---------- */
  function phoneMsg(v) {
    if (!v) return '연락처를 입력해 주세요.';
    var d = digits(v);
    if (d.length < 9 || d.length > 11) return '연락처를 정확히 입력해 주세요. (예: 010-1234-5678)';
    return '';
  }

  function validateSell(d, f) {
    var errs = [];
    if (!d.deal) errs.push({ key: 'sellDeal', msg: '구분(임대 / 매매)을 선택해 주세요.', focus: f.querySelector('input[name="sellDeal"]') });
    if (!d.name) errs.push({ key: 'sellName', msg: '의뢰인명을 입력해 주세요.', focus: $('sellName') });
    var pm = phoneMsg(d.phone);
    if (pm) errs.push({ key: 'sellPhone', msg: pm, focus: $('sellPhone') });
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) errs.push({ key: 'sellEmail', msg: '이메일 형식을 확인해 주세요.', focus: $('sellEmail') });
    if (!d.type) errs.push({ key: 'sellType', msg: '매물 종류를 선택해 주세요.', focus: f.querySelector('input[name="sellType"]') });
    if (!d.place) errs.push({ key: 'sellPlace', msg: '소재지/동을 입력해 주세요.', focus: $('sellPlace') });
    if (!d.priceTop) errs.push({ key: 'sellPriceTop', msg: '보증금 / 매매가를 입력해 주세요.', focus: $('sellPriceTop') });
    if (!d.consent) errs.push({ key: 'sellConsent', msg: '개인정보 수집·이용에 동의해 주세요.', focus: $('sellConsent') });
    return errs;
  }

  function validateBuy(d, f) {
    var errs = [];
    if (!d.deal) errs.push({ key: 'buyDeal', msg: '희망 거래(임차 / 매매)를 선택해 주세요.', focus: f.querySelector('input[name="buyDeal"]') });
    if (!d.name) errs.push({ key: 'buyName', msg: '의뢰인명을 입력해 주세요.', focus: $('buyName') });
    var pm = phoneMsg(d.phone);
    if (pm) errs.push({ key: 'buyPhone', msg: pm, focus: $('buyPhone') });
    if (!d.type) errs.push({ key: 'buyType', msg: '희망 종류를 선택해 주세요.', focus: f.querySelector('input[name="buyType"]') });
    if (!d.place) errs.push({ key: 'buyPlace', msg: '희망 지역/동을 입력해 주세요.', focus: $('buyPlace') });
    if (!d.budgetTop) errs.push({ key: 'buyBudgetTop', msg: '희망 보증금 / 매매가를 입력해 주세요.', focus: $('buyBudgetTop') });
    if (!d.consent) errs.push({ key: 'buyConsent', msg: '개인정보 수집·이용에 동의해 주세요.', focus: $('buyConsent') });
    return errs;
  }

  function clearErrors(form) {
    var errs = form.querySelectorAll('.rf-err');
    for (var i = 0; i < errs.length; i++) {
      errs[i].hidden = true;
      errs[i].textContent = '';
    }
    var bad = form.querySelectorAll('.has-error');
    for (var j = 0; j < bad.length; j++) bad[j].classList.remove('has-error');
    var invalid = form.querySelectorAll('[aria-invalid="true"]');
    for (var k = 0; k < invalid.length; k++) invalid[k].removeAttribute('aria-invalid');
    var checks = form.querySelectorAll('input[type="checkbox"]');
    for (var c = 0; c < checks.length; c++) checks[c].removeAttribute('aria-invalid');
  }

  function showErrors(form, errs) {
    clearErrors(form);
    errs.forEach(function (er) {
      var p = $('err-' + er.key);
      if (p) {
        p.textContent = er.msg;
        p.hidden = false;
        var wrap = p.closest('.rf, .rf-group');
        if (wrap) wrap.classList.add('has-error');
      }
      if (er.focus) {
        try { er.focus.setAttribute('aria-invalid', 'true'); } catch (e) { /* ignore */ }
      }
    });
    var first = errs[0] && errs[0].focus;
    if (first && first.focus) {
      try { first.focus({ preventScroll: false }); } catch (e) { first.focus(); }
    }
  }

  /* ---------- 요약 · 문자 본문 ---------- */
  function summaryRows(rec) {
    if (rec.kind === 'sell') {
      return [
        ['구분', rec.deal],
        ['의뢰인명', rec.name],
        ['연락처', rec.phone],
        ['이메일', rec.email],
        ['매물 종류', rec.type],
        ['소재지/동', rec.place],
        ['층수', rec.floor],
        ['보증금/매매가', rec.priceTop],
        ['월세/관리비', rec.priceSub],
        ['권리금', rec.premium],
        ['기타 요청사항', rec.memo]
      ].filter(function (r) { return r[1]; });
    }
    return [
      ['희망 거래', rec.deal],
      ['의뢰인명', rec.name],
      ['연락처', rec.phone],
      ['희망 종류', rec.type],
      ['희망 지역/동', rec.place],
      ['희망 보증금/매매가', rec.budgetTop],
      ['희망 월세/관리비', rec.budgetSub],
      ['희망 면적', rec.area],
      ['입주 시기', rec.moveIn],
      ['기타 조건', rec.memo]
    ].filter(function (r) { return r[1]; });
  }

  function buildSms(rec) {
    var head = rec.kind === 'sell' ? '[슈퍼맨부동산] 매물의뢰 · 팝니다(내놓기)' : '[슈퍼맨부동산] 매물의뢰 · 삽니다(구하기)';
    var lines = [head].concat(summaryRows(rec).map(function (r) { return r[0] + ': ' + r[1]; }));
    return lines.join('\n');
  }

  /* ---------- 완료 카드 ---------- */
  function renderDone(rec, saved) {
    var isSell = rec.kind === 'sell';
    $('doneKicker').textContent = (isSell ? '팝니다 · 내놓기' : '삽니다 · 구하기') + ' 접수 완료';
    $('doneTitle').textContent = isSell ? '팝니다 의뢰가 접수되었습니다' : '삽니다 의뢰가 접수되었습니다';
    $('doneSub').textContent = (saved
      ? '접수 내용을 이 기기에 저장했습니다.'
      : '이 브라우저에는 저장하지 못했지만 접수 내용은 아래와 같습니다.') +
      ' 지금 바로 대표님께 전화·문자로 연결해 보세요.';

    $('doneSummary').innerHTML = summaryRows(rec).map(function (r) {
      return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>';
    }).join('');

    $('doneCall').setAttribute('href', 'tel:' + PHONE);
    $('doneSms').setAttribute('href', 'sms:' + PHONE + '?body=' + encodeURIComponent(buildSms(rec)));
    $('doneSms').setAttribute('aria-label', '문자 보내기 — 입력하신 내용이 문자에 자동으로 채워집니다 (' + PHONE_TEXT + ')');
  }

  /* ---------- 최근 접수 내역 ---------- */
  function itemHTML(r) {
    var isSell = r.kind === 'sell';
    var title = [r.name, r.deal, r.type].filter(Boolean).join(' · ') || '이름 없는 의뢰';
    var detail = isSell
      ? [r.place, r.priceTop, r.priceSub].filter(Boolean).join(' · ')
      : [r.place, r.budgetTop, r.budgetSub].filter(Boolean).join(' · ');
    return '<article class="recent-item" data-id="' + esc(r.id) + '">' +
      '<div class="recent-top">' +
        '<span class="recent-kind ' + (isSell ? 'is-sell' : 'is-buy') + '">' + (isSell ? '팝니다' : '삽니다') + '</span>' +
        '<span class="recent-time">' + esc(fmtTime(r.createdAt)) + '</span>' +
      '</div>' +
      '<h3>' + esc(title) + '</h3>' +
      (detail ? '<p class="recent-detail">' + esc(detail) + '</p>' : '') +
      '<button type="button" class="recent-del" data-del="' + esc(r.id) + '" aria-label="' + esc(title) + ' 접수 내역 삭제">삭제</button>' +
    '</article>';
  }

  function renderRecent() {
    var arr = loadReqs();
    var list = $('recentList');
    if (!list) return;
    $('recentCount').textContent = arr.length + '건';
    if (!arr.length) {
      list.innerHTML = '<p class="recent-empty">아직 접수된 내역이 없어요. 위에서 첫 의뢰를 접수해 보세요.</p>';
      return;
    }
    list.innerHTML = arr.map(itemHTML).join('');
  }

  /* ---------- 탭 · 화면 전환 ---------- */
  function setKind(kind) {
    state.kind = kind === 'buy' ? 'buy' : 'sell';
    var tabs = document.querySelectorAll('.req-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-kind') === state.kind;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].tabIndex = on ? 0 : -1;
    }
    $('doneCard').hidden = true;
    $('formSell').hidden = state.kind !== 'sell';
    $('formBuy').hidden = state.kind !== 'buy';
  }

  function showDone(rec, saved) {
    renderDone(rec, saved);
    $('formSell').hidden = true;
    $('formBuy').hidden = true;
    var done = $('doneCard');
    done.hidden = false;
    renderRecent();
    if (done.scrollIntoView) done.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try { done.focus({ preventScroll: true }); } catch (e) { done.focus(); }
  }

  /* ---------- 접수 제출 ---------- */
  var lastDoneId = null;

  function setDoneSub(text) {
    var el = $('doneSub');
    if (el) el.textContent = text;
  }

  function submitRec(rec, saved) {
    var arr = loadReqs();
    arr.unshift(rec);
    saved = saveReqs(arr) && saved !== false;
    lastDoneId = rec.id;
    showDone(rec, saved);
    // 구글 시트 DB가 연결돼 있으면 대표님 시트로도 접수한다. (공개 접수 · db-config.js)
    if (S.dbEnabled && S.dbEnabled()) {
      setDoneSub('접수 내용을 대표님께 보내는 중입니다…');
      S.dbSubmitRequest(rec).then(function () {
        if (lastDoneId === rec.id) setDoneSub('접수 내용을 대표님께 전달했습니다. 지금 바로 전화·문자로도 연결해 보세요.');
      }).catch(function (err) {
        if (lastDoneId === rec.id) {
          setDoneSub('온라인 전달에 실패해 이 기기에만 저장했습니다. 아래 전화·문자로 꼭 보내 주세요.');
        }
      });
    }
  }

  function onSubmitSell(e) {
    e.preventDefault();
    var f = $('formSell');
    var d = readSell();
    var errs = validateSell(d, f);
    if (errs.length) { showErrors(f, errs); return; }
    clearErrors(f);
    delete d.consent;
    d.id = 'REQ-' + Date.now().toString(36).toUpperCase();
    d.createdAt = new Date().toISOString();
    f.reset();
    submitRec(d, true);
  }

  function onSubmitBuy(e) {
    e.preventDefault();
    var f = $('formBuy');
    var d = readBuy();
    var errs = validateBuy(d, f);
    if (errs.length) { showErrors(f, errs); return; }
    clearErrors(f);
    delete d.consent;
    d.id = 'REQ-' + Date.now().toString(36).toUpperCase();
    d.createdAt = new Date().toISOString();
    f.reset();
    submitRec(d, true);
  }

  /* ---------- 초기화 ---------- */
  function init() {
    var tabs = document.querySelectorAll('.req-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        setKind(this.getAttribute('data-kind'));
        var panel = state.kind === 'buy' ? $('formBuy') : $('formSell');
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      tabs[i].addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        var next = state.kind === 'sell' ? 'buy' : 'sell';
        setKind(next);
        var btn = document.querySelector('.req-tab[data-kind="' + next + '"]');
        if (btn) btn.focus();
      });
    }

    // 값이 바뀌면 해당 필드의 오류 표시를 지운다
    ['formSell', 'formBuy'].forEach(function (fid) {
      var f = $(fid);
      if (!f) return;
      function clearField(e) {
        var t = e.target;
        if (!t) return;
        if (t.type === 'radio') {
          var group = t.closest('.rf-group');
          if (group) group.classList.remove('has-error');
          var errP = group && group.querySelector('.rf-err');
          if (errP) { errP.hidden = true; errP.textContent = ''; }
          return;
        }
        var wrap = t.closest('.rf');
        if (!wrap) return;
        wrap.classList.remove('has-error');
        var p = wrap.querySelector('.rf-err');
        if (p) { p.hidden = true; p.textContent = ''; }
        t.removeAttribute('aria-invalid');
      }
      f.addEventListener('input', clearField);
      f.addEventListener('change', clearField);
    });

    $('formSell').addEventListener('submit', onSubmitSell);
    $('formBuy').addEventListener('submit', onSubmitBuy);

    // 취소 → 현재 폼 초기화
    document.addEventListener('click', function (e) {
      var resetBtn = e.target.closest('[data-reset]');
      if (resetBtn) {
        var form = $(resetBtn.getAttribute('data-reset'));
        if (form) { form.reset(); clearErrors(form); }
        return;
      }
      var del = e.target.closest('[data-del]');
      if (del) {
        var id = del.getAttribute('data-del');
        var arr = loadReqs().filter(function (r) { return r.id !== id; });
        saveReqs(arr);
        renderRecent();
        return;
      }
      if (e.target.closest('#doneAgain')) {
        $('doneCard').hidden = true;
        var panel = state.kind === 'buy' ? $('formBuy') : $('formSell');
        panel.hidden = false;
        var first = panel.querySelector('input[name="' + (state.kind === 'sell' ? 'sellDeal' : 'buyDeal') + '"]');
        if (first) {
          try { first.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { /* ignore */ }
        }
      }
    });

    // 다른 탭에서 접수/삭제 시 목록 동기화
    window.addEventListener('storage', function (e) {
      if (e.key === KEY) renderRecent();
    });
    window.addEventListener('pageshow', function (e) {
      if (e.persisted) renderRecent();
    });

    setKind('sell');
    applyDbCopy();
    renderRecent();
  }

  /* 구글 시트 DB가 연결되면(SUPERMAN_DB_URL 입력) 안내·동의 문구의 저장 위치 설명을 바로잡는다. */
  function applyDbCopy() {
    if (!(S.dbEnabled && S.dbEnabled())) return;
    var note = document.querySelector('.req-wrap .preview-note');
    if (note) {
      note.innerHTML = '<strong>구글 시트 실시간 연동</strong> <span>접수 내용은 대표님의 구글 시트로 바로 전달되며, 전화·문자로도 연결할 수 있습니다.</span>';
    }
    var foot = document.querySelector('.foot-note');
    if (foot) foot.textContent = '접수 내용은 대표님의 구글 시트로 전달되어 상담에만 사용됩니다.';
    var smalls = document.querySelectorAll('.rf-consent-text small');
    for (var i = 0; i < smalls.length; i++) {
      if (smalls[i].textContent.indexOf('구글 시트') === -1) {
        smalls[i].textContent = smalls[i].textContent + ' · 전달·보관: 사무소 구글 스프레드시트';
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
