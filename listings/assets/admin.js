/* 슈퍼맨 매물 등록 창 · 대표님 전용 (admin.html) */
(function () {
  'use strict';

  var S = window.SupermanStore;

  /* 🔒 2단계 하이브리드 잠금
     - 최초 기기 등록: 관리자 키(ADMIN_KEY) → Apps Script admin_list 검증 성공 시 기기에만 저장
     - 재방문: 4자리 간편 PIN (Web Crypto SHA-256 해시만 localStorage에 저장 · 평문 PIN은 저장하지 않음)
     - PIN 5회 연속 실패 시 기기 인증(키·PIN) 초기화 후 관리자 키 재입력 요구 */
  var PIN_HASH_LS = 'superman_admin_pin_hash_v1';
  var PIN_FAILS_LS = 'superman_admin_pin_fails_v1';
  var PIN_MAX_FAILS = 5;
  var PIN_SALT = 'superman-admin-pin-v1:';

  var state = {
    category: 'room', status: 'new', photos: [], editingId: null,
    privateMap: {}, unlocked: false, uiReady: false, privateFresh: false
  };
  /* v4: 매물 사진 최대 5장 — state.photos 배열(첫 번째가 대표 썸네일)
     · DB 모드: 고른 사진은 줄여서 압축한 data URL 로 들고 있다가, 저장할 때 한 장씩 Drive(upload_photo)에 올려 URL 로 바꿉니다.
     · 이 기기 저장 모드: data URL 그대로 저장됩니다. */
  var MAX_PHOTOS = S.MAX_PHOTOS || 5;
  var photoBusy = false;
  /* 가맹 모집 탭 상태 (franchise) — 매물 탭의 state 와 분리 */
  var fstate = {
    status: 'open', photo: null, editingId: null, privateMap: {}, list: [], tab: 'listings',
    dbFrOk: null, dbRequests: [], reqDbOk: null, reqLoading: false
  };
  var els = {};
  var toastTimer = null;
  var pendingUnlock = null;

  function $(id) { return document.getElementById(id); }

  function lsGet(k) { try { return window.localStorage.getItem(k) || ''; } catch (e) { return ''; } }

  function lsSet(k, v) {
    try {
      if (v == null || v === '') window.localStorage.removeItem(k);
      else window.localStorage.setItem(k, String(v));
      return true;
    } catch (e) { return false; }
  }

  /* Web Crypto SHA-256 → 16진수 문자열 (평문 PIN은 저장하지 않는다) */
  function sha256Hex(text) {
    return new Promise(function (resolve, reject) {
      if (!(window.crypto && window.crypto.subtle && window.TextEncoder)) {
        reject(new Error('이 브라우저에서는 PIN을 안전하게 저장할 수 없어요.'));
        return;
      }
      var bytes = new window.TextEncoder().encode(text);
      window.crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
        var arr = new Uint8Array(buf);
        var hex = '';
        for (var i = 0; i < arr.length; i++) hex += ('0' + arr[i].toString(16)).slice(-2);
        resolve(hex);
      }).catch(function () {
        reject(new Error('PIN을 처리하지 못했어요. 다시 시도해 주세요.'));
      });
    });
  }

  function hashPin(pin) { return sha256Hex(PIN_SALT + pin); }
  function getPinHash() { return lsGet(PIN_HASH_LS); }
  function hasPinAuth() { return !!(S.getAdminKey() && getPinHash()); }
  function getPinFails() { return parseInt(lsGet(PIN_FAILS_LS), 10) || 0; }
  function setPinFails(n) { lsSet(PIN_FAILS_LS, n > 0 ? String(n) : null); }
  function isFourDigits(v) { return /^[0-9]{4}$/.test(String(v || '')); }
  function digitsOnly(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }

  /* 8. 전용면적 — ㎡ 입력을 평수로 환산 (1평 = 3.305785㎡ · 소수점 첫째 자리 반올림) */
  var SQM_PER_PYEONG = 3.305785;

  function parseAreaSqm(raw) {
    var s = String(raw == null ? '' : raw).replace(/\u3000/g, ' ').trim();
    if (!s) return null;
    // '㎡' 표기가 있으면 그 앞의 숫자를 먼저 사용 (예: "23㎡ (약 7평)", "토지 330㎡")
    var m = s.match(/(\d+(?:\.\d+)?)\s*(?:㎡|m²|m2)/i);
    if (m) return parseFloat(m[1]);
    // 순수 숫자만 적은 경우 (예: "23", "23.1")
    if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s);
    return null;
  }

  function areaDisplay(sqm) {
    var sqmText = String(Math.round(sqm * 100) / 100);
    var pyeong = (Math.round((sqm / SQM_PER_PYEONG) * 10) / 10).toFixed(1);
    return sqmText + '㎡ (약 ' + pyeong + '평)';
  }

  function updateAreaConv() {
    if (!els.fAreaConv) return;
    var sqm = parseAreaSqm(els.fArea ? els.fArea.value : '');
    if (sqm == null || !isFinite(sqm) || sqm <= 0) {
      els.fAreaConv.textContent = '';
      els.fAreaConv.hidden = true;
      return;
    }
    els.fAreaConv.textContent = '→ ' + areaDisplay(sqm);
    els.fAreaConv.hidden = false;
  }

  /* 저장 시: 순수 숫자만 적은 경우에만 ㎡·평 공식으로 바꿔 저장한다.
     이미 ㎡·평이 적힌 기존 값·수동 입력 값은 그대로 둔다(중복 방지). */
  function formatAreaForSave(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!/^\d+(?:\.\d+)?$/.test(s)) return s;
    var sqm = parseFloat(s);
    if (!isFinite(sqm) || sqm <= 0) return s;
    return areaDisplay(sqm);
  }

  function init() {
    els = {
      form: $('listingForm'),
      editBanner: $('editBanner'),
      editIdText: $('editIdText'),
      photoInput: $('photoInput'),
      photoGrid: $('photoGrid'),
      photoCount: $('photoCount'),
      photoHint: $('photoHint'),
      catChips: $('catChips'),
      statusChips: $('statusChips'),
      fTitle: $('fTitle'),
      fRegion: $('fRegion'),
      fId: $('fId'),
      fPriceTop: $('fPriceTop'),
      fPriceSub: $('fPriceSub'),
      fArea: $('fArea'),
      fAreaConv: $('fAreaConv'),
      fFloor: $('fFloor'),
      fDesc: $('fDesc'),
      fOwnerName: $('fOwnerName'),
      fOwnerPhone: $('fOwnerPhone'),
      fUnitNo: $('fUnitNo'),
      fAddressDetail: $('fAddressDetail'),
      fOwnerMemo: $('fOwnerMemo'),
      privateSyncBtn: $('privateSyncBtn'),
      privateSyncStatus: $('privateSyncStatus'),
      submitBtn: $('submitBtn'),
      cancelWrap: $('cancelWrap'),
      cancelEditBtn: $('cancelEditBtn'),
      myList: $('myList'),
      myCount: $('myCount'),
      adminList: $('adminList'),
      resetBtn: $('resetBtn'),
      countPill: $('countPill'),
      toast: $('toast'),
      dbBox: $('dbBox'),
      adminKeyInput: $('adminKeyInput'),
      adminKeySave: $('adminKeySave'),

      /* 가맹 모집 탭 (franchise) */
      adminH1: $('adminH1'),
      panelListings: $('panelListings'),
      panelFranchise: $('panelFranchise'),
      franchiseForm: $('franchiseForm'),
      frEditBanner: $('frEditBanner'),
      frEditIdText: $('frEditIdText'),
      frPhotoInput: $('frPhotoInput'),
      frPhotoAddBtn: $('frPhotoAddBtn'),
      frPhotoPreview: $('frPhotoPreview'),
      frPhotoImg: $('frPhotoImg'),
      frPhotoChange: $('frPhotoChange'),
      frPhotoRemove: $('frPhotoRemove'),
      frPhotoHint: $('frPhotoHint'),
      frBrandName: $('frBrandName'),
      frIndustry: $('frIndustry'),
      frRegion: $('frRegion'),
      frFee: $('frFee'),
      frTotalCost: $('frTotalCost'),
      frCondition: $('frCondition'),
      frRecruit: $('frRecruit'),
      frDesc: $('frDesc'),
      frStatusChips: $('frStatusChips'),
      frManagerName: $('frManagerName'),
      frManagerPhone: $('frManagerPhone'),
      frMemo: $('frMemo'),
      frSubmitBtn: $('frSubmitBtn'),
      frCancelWrap: $('frCancelWrap'),
      frCancelEditBtn: $('frCancelEditBtn'),
      frMyList: $('frMyList'),
      frCount: $('frCount'),
      frAdminList: $('frAdminList'),
      frDbBox: $('frDbBox'),
      frDbSub: $('frDbSub'),
      frAdminFoot: $('frAdminFoot'),
      frReqCount: $('frReqCount'),
      frReqRefreshBtn: $('frReqRefreshBtn'),
      frReqStatus: $('frReqStatus'),
      frReqList: $('frReqList'),

      /* 🔒 잠금 화면 · 잠금 메뉴 */
      gate: $('adminGate'),
      gateKeyStep: $('gateKeyStep'),
      gateForm: $('gateForm'),
      gateKey: $('gateKey'),
      gateError: $('gateError'),
      gateNote: $('gateNote'),
      gateSubmit: $('gateSubmit'),
      gatePinStep: $('gatePinStep'),
      gatePinForm: $('gatePinForm'),
      gatePin: $('gatePin'),
      gatePinError: $('gatePinError'),
      gatePinSubmit: $('gatePinSubmit'),
      gatePinReset: $('gatePinReset'),
      gatePinSetStep: $('gatePinSetStep'),
      gatePinSetForm: $('gatePinSetForm'),
      gatePinNew: $('gatePinNew'),
      gatePinConfirm: $('gatePinConfirm'),
      gatePinSetError: $('gatePinSetError'),
      gatePinSetSubmit: $('gatePinSetSubmit'),
      gatePinSkip: $('gatePinSkip'),
      header: $('siteHead'),
      main: $('adminApp'),
      footer: $('siteFoot'),
      lockBtn: $('adminLockBtn'),
      lockSheet: $('lockSheet'),
      lockPinBtn: $('lockPinBtn'),
      lockPinSetBtn: $('lockPinSetBtn'),
      lockOutBtn: $('lockOutBtn'),
      lockCancelBtn: $('lockCancelBtn'),
      navDrawer: $('navDrawer')
    };

    bindGate();

    if (hasPinAuth()) showGate('pin');
    else showGate('key', S.getAdminKey());

    if (!(S.dbEnabled && S.dbEnabled())) {
      setGateNote('로컬 저장 모드(DB 미연결)에서는 서버 인증 없이 열립니다.');
    }
  }

  function bindGate() {
    if (els.gateForm) els.gateForm.addEventListener('submit', function (e) { e.preventDefault(); onKeySubmit(); });
    if (els.gateKey) els.gateKey.addEventListener('input', function () { setGateError('gateError', ''); });

    if (els.gatePinForm) els.gatePinForm.addEventListener('submit', function (e) { e.preventDefault(); onPinSubmit(); });
    if (els.gatePin) els.gatePin.addEventListener('input', function () {
      var v = digitsOnly(els.gatePin.value).slice(0, 4);
      if (els.gatePin.value !== v) els.gatePin.value = v;
      setGateError('gatePinError', '');
      if (v.length === 4) onPinSubmit();   // 4자리를 다 채우면 바로 확인
    });

    if (els.gatePinSetForm) els.gatePinSetForm.addEventListener('submit', function (e) { e.preventDefault(); onPinSetSubmit(); });
    [els.gatePinNew, els.gatePinConfirm].forEach(function (inp) {
      if (!inp) return;
      inp.addEventListener('input', function () {
        var v = digitsOnly(inp.value).slice(0, 4);
        if (inp.value !== v) inp.value = v;
        setGateError('gatePinSetError', '');
      });
    });
    if (els.gatePinSkip) els.gatePinSkip.addEventListener('click', function () { skipPinSetup(); });
    if (els.gatePinReset) els.gatePinReset.addEventListener('click', function () {
      resetDeviceAuth();
      pendingUnlock = null;
      showGate('key');
      setGateNote('이 기기에서 로그아웃했습니다. 관리자 키를 다시 입력해 주세요.');
    });

    if (els.lockBtn) els.lockBtn.addEventListener('click', openLockSheet);
    if (els.lockCancelBtn) els.lockCancelBtn.addEventListener('click', closeLockSheet);
    if (els.lockSheet) els.lockSheet.addEventListener('click', function (e) {
      if (e.target.closest('[data-lock-close]')) closeLockSheet();
    });
    if (els.lockPinBtn) els.lockPinBtn.addEventListener('click', function () { closeLockSheet(); lockAdmin('pin'); });
    if (els.lockOutBtn) els.lockOutBtn.addEventListener('click', function () { closeLockSheet(); lockAdmin('logout'); });
    if (els.lockPinSetBtn) els.lockPinSetBtn.addEventListener('click', function () {
      closeLockSheet();
      pendingUnlock = null;
      showGate('pin-set');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.lockSheet && !els.lockSheet.hidden) closeLockSheet();
    });
  }

  /* ---------- 잠금 화면 표시/숨김 ---------- */
  function showGate(mode, prefillKey) {
    state.unlocked = false;
    if (els.gate) els.gate.hidden = false;
    if (els.header) els.header.hidden = true;
    if (els.main) els.main.hidden = true;
    if (els.footer) els.footer.hidden = true;
    if (els.navDrawer) els.navDrawer.hidden = true;
    if (els.lockSheet) els.lockSheet.hidden = true;
    document.documentElement.classList.remove('nav-open', 'lock-sheet-open');
    document.body.classList.add('is-admin-locked');

    if (els.gateKeyStep) els.gateKeyStep.hidden = mode !== 'key';
    if (els.gatePinStep) els.gatePinStep.hidden = mode !== 'pin';
    if (els.gatePinSetStep) els.gatePinSetStep.hidden = mode !== 'pin-set';

    clearAllGateErrors();
    if (els.gateNote) { els.gateNote.textContent = ''; els.gateNote.hidden = true; }

    if (mode === 'key') {
      if (els.gateKey) { els.gateKey.value = prefillKey || ''; els.gateKey.disabled = false; }
      if (els.gateSubmit) { els.gateSubmit.disabled = false; els.gateSubmit.textContent = '잠금 해제'; }
      focusEl(els.gateKey);
    } else if (mode === 'pin') {
      if (els.gatePin) { els.gatePin.value = ''; els.gatePin.disabled = false; }
      if (els.gatePinSubmit) { els.gatePinSubmit.disabled = false; els.gatePinSubmit.textContent = '잠금 해제'; }
      focusEl(els.gatePin);
    } else if (mode === 'pin-set') {
      if (els.gatePinNew) { els.gatePinNew.value = ''; els.gatePinNew.disabled = false; }
      if (els.gatePinConfirm) { els.gatePinConfirm.value = ''; els.gatePinConfirm.disabled = false; }
      if (els.gatePinSetSubmit) { els.gatePinSetSubmit.disabled = false; els.gatePinSetSubmit.textContent = 'PIN 저장하고 시작'; }
      focusEl(els.gatePinNew);
    }
  }

  function hideGate() {
    state.unlocked = true;
    if (els.gate) els.gate.hidden = true;
    if (els.header) els.header.hidden = false;
    if (els.main) els.main.hidden = false;
    if (els.footer) els.footer.hidden = false;
    document.body.classList.remove('is-admin-locked');
    clearAllGateErrors();
  }

  function focusEl(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
  }

  function setGateError(id, msg) {
    var el = $(id);
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
    if (id === 'gateError' && els.gateKey) {
      els.gateKey.classList.toggle('is-error', !!msg);
      if (msg) els.gateKey.setAttribute('aria-invalid', 'true'); else els.gateKey.removeAttribute('aria-invalid');
    }
    if (id === 'gatePinError' && els.gatePin) {
      els.gatePin.classList.toggle('is-error', !!msg);
      if (msg) els.gatePin.setAttribute('aria-invalid', 'true'); else els.gatePin.removeAttribute('aria-invalid');
    }
  }

  function setGateNote(text) {
    if (!els.gateNote) return;
    els.gateNote.textContent = text || '';
    els.gateNote.hidden = !text;
  }

  function clearAllGateErrors() {
    setGateError('gateError', '');
    setGateError('gatePinError', '');
    setGateError('gatePinSetError', '');
  }

  /* ---------- 1단계: 관리자 키(ADMIN_KEY) 인증 ---------- */
  function onKeySubmit() {
    var key = els.gateKey ? els.gateKey.value.trim() : '';
    setGateError('gateError', '');
    setGateNote('');

    if (!(S.dbEnabled && S.dbEnabled())) {
      // 로컬 저장 모드(DB 미연결)에서만 서버 인증 없이 열기
      if (key) S.setAdminKey(key);
      pendingUnlock = null;
      unlockUi();
      return;
    }

    if (!key) { setGateError('gateError', '관리자 키를 입력해 주세요.'); focusEl(els.gateKey); return; }

    els.gateSubmit.disabled = true;
    if (els.gateKey) els.gateKey.disabled = true;
    els.gateSubmit.textContent = '확인 중…';

    S.dbFetchAdminListings(key).then(function (arr) {
      S.setAdminKey(key);
      setPinFails(0);
      pendingUnlock = { arr: arr };
      if (getPinHash()) {
        // 이 기기에 이미 PIN 해시가 있으면 PIN 단계 없이 바로 연다.
        applyPrivateList(arr);
        state.privateFresh = true;
        pendingUnlock = null;
        unlockUi();
      } else {
        // 최초 기기 등록 → 4자리 간편 PIN 설정 단계로
        showGate('pin-set');
        setGateNote('관리자 키 인증 성공 · 앞으로 이 기기에서 쓸 4자리 PIN을 정해 주세요.');
      }
    }).catch(function (err) {
      var code = err && err.code;
      if (code === 'ADMIN_DENIED' || code === 'ADMIN_REQUIRED') {
        S.setAdminKey('');
        setGateError('gateError', '관리자 키가 맞지 않습니다. 다시 확인해 주세요.');
      } else {
        setGateError('gateError', S.dbErrorText(err));
      }
      if (els.gateSubmit) { els.gateSubmit.disabled = false; els.gateSubmit.textContent = '잠금 해제'; }
      if (els.gateKey) els.gateKey.disabled = false;
      focusEl(els.gateKey);
    });
  }

  /* ---------- 2단계: 4자리 간편 PIN 확인 ---------- */
  function onPinSubmit() {
    if (state.unlocked || !els.gatePin || els.gatePin.disabled) return;
    var pin = digitsOnly(els.gatePin.value).slice(0, 4);
    els.gatePin.value = pin;
    setGateError('gatePinError', '');
    if (!isFourDigits(pin)) { setGateError('gatePinError', '4자리 숫자 PIN을 입력해 주세요.'); focusEl(els.gatePin); return; }

    var expected = getPinHash();
    var key = S.getAdminKey();
    if (!expected || !key) { showGate('key'); setGateError('gateError', '관리자 키를 다시 인증해 주세요.'); return; }

    els.gatePinSubmit.disabled = true;
    els.gatePin.disabled = true;
    els.gatePinSubmit.textContent = '확인 중…';

    hashPin(pin).then(function (hex) {
      if (hex !== expected) {
        var fails = getPinFails() + 1;
        setPinFails(fails);
        var left = PIN_MAX_FAILS - fails;
        if (left <= 0) {
          // 5회 연속 실패 → 기기 키·PIN 초기화 후 관리자 키 재입력 요구
          resetDeviceAuth();
          pendingUnlock = null;
          showGate('key');
          setGateError('gateError', 'PIN을 5회 연속 틀렸습니다. 보안을 위해 기기 인증을 초기화했습니다. 관리자 키를 다시 입력해 주세요.');
          return;
        }
        showGate('pin');
        setGateError('gatePinError', 'PIN이 맞지 않습니다. ' + left + '번 더 틀리면 기기 인증이 초기화됩니다.');
        return;
      }
      // PIN 일치 → 즉시 잠금 해제 → 백엔드 admin_list(비공개 5필드 포함) 호출은 refreshAdmin → refreshPrivate 이 담당
      setPinFails(0);
      pendingUnlock = null;
      unlockUi();
    }).catch(function (err) {
      showGate('pin');
      setGateError('gatePinError', (err && err.message) || 'PIN을 확인하지 못했어요. 다시 시도해 주세요.');
    });
  }

  /* ---------- 2단계 설정: 4자리 간편 PIN 등록 ---------- */
  function onPinSetSubmit() {
    var p1 = els.gatePinNew ? digitsOnly(els.gatePinNew.value).slice(0, 4) : '';
    var p2 = els.gatePinConfirm ? digitsOnly(els.gatePinConfirm.value).slice(0, 4) : '';
    if (els.gatePinNew) els.gatePinNew.value = p1;
    if (els.gatePinConfirm) els.gatePinConfirm.value = p2;
    setGateError('gatePinSetError', '');

    if (!isFourDigits(p1)) { setGateError('gatePinSetError', '4자리 숫자 PIN을 입력해 주세요.'); focusEl(els.gatePinNew); return; }
    if (p1 !== p2) { setGateError('gatePinSetError', 'PIN이 서로 달라요. 두 칸에 같은 4자리를 입력해 주세요.'); focusEl(els.gatePinConfirm); return; }

    els.gatePinSetSubmit.disabled = true;
    if (els.gatePinNew) els.gatePinNew.disabled = true;
    if (els.gatePinConfirm) els.gatePinConfirm.disabled = true;
    els.gatePinSetSubmit.textContent = '저장 중…';

    hashPin(p1).then(function (hex) {
      lsSet(PIN_HASH_LS, hex);
      setPinFails(0);
      finishPinSetup();
    }).catch(function (err) {
      setGateError('gatePinSetError', (err && err.message) || 'PIN을 저장하지 못했어요. 다시 시도해 주세요.');
      if (els.gatePinSetSubmit) { els.gatePinSetSubmit.disabled = false; els.gatePinSetSubmit.textContent = 'PIN 저장하고 시작'; }
      if (els.gatePinNew) els.gatePinNew.disabled = false;
      if (els.gatePinConfirm) els.gatePinConfirm.disabled = false;
    });
  }

  function skipPinSetup() {
    // 건너뛰기: PIN 해시 없이 지금 바로 관리자 화면 열기 (다음 방문 시 관리자 키 인증)
    finishPinSetup();
  }

  function finishPinSetup() {
    if (pendingUnlock && pendingUnlock.arr) {
      applyPrivateList(pendingUnlock.arr);
      state.privateFresh = true;
    }
    pendingUnlock = null;
    unlockUi();
  }

  /* ---------- 잠금 해제 / 잠금 / 로그아웃 ---------- */
  function unlockUi() {
    hideGate();
    state.privateMap = (S.loadAdminPrivate && S.loadAdminPrivate()) || {};
    fstate.privateMap = (S.loadFranchisePrivate && S.loadFranchisePrivate()) || {};
    fstate.list = S.loadFranchise();
    if (state.uiReady) { try { renderFranchiseList(); } catch (e) { /* ignore */ } }
    if (!state.uiReady) {
      state.uiReady = true;
      setupAdminUi();
      resetForm();
    }
    refreshAdmin();
  }

  function clearPrivateCache() {
    state.privateMap = {};
    state.privateFresh = false;
    try { S.saveAdminPrivate({}); } catch (e) { /* ignore */ }
    try { window.localStorage.removeItem(S.PRIVATE_KEY); } catch (e) { /* ignore */ }
    // 🔒 가맹 비공개 3필드 캐시도 함께 비운다
    fstate.privateMap = {};
    try { S.saveFranchisePrivate({}); } catch (e) { /* ignore */ }
    try { window.localStorage.removeItem(S.FR_PRIVATE_KEY); } catch (e) { /* ignore */ }
  }

  function resetDeviceAuth() {
    try { S.setAdminKey(''); } catch (e) { /* ignore */ }
    lsSet(PIN_HASH_LS, null);
    lsSet(PIN_FAILS_LS, null);
    clearPrivateCache();
  }

  function applyPrivateList(arr) {
    var priv = {};
    (arr || []).forEach(function (it) {
      if (!it) return;
      var id = String(it.id || '').trim();
      if (id) priv[id] = S.sanitizePrivate(it);
    });
    state.privateMap = priv;
    S.saveAdminPrivate(priv);
  }

  function lockAdmin(kind) {
    if (kind === 'logout') {
      resetDeviceAuth();          // 기기 로그아웃: 관리자 키 · PIN 해시 모두 삭제
    } else {
      clearPrivateCache();        // PIN 잠금: 관리자 키 · PIN 해시는 유지, 비공개 캐시만 비움
    }
    pendingUnlock = null;
    state.editingId = null;
    state.photos = [];
    if (els.toast) els.toast.hidden = true;
    if (els.navDrawer) els.navDrawer.hidden = true;
    document.documentElement.classList.remove('nav-open', 'lock-sheet-open');
    if (state.uiReady) {
      try { resetForm(); } catch (e) { /* ignore */ }
      try { resetFrForm(); } catch (e) { /* ignore */ }
      try { switchAdminTab('listings'); } catch (e) { /* ignore */ }
    }
    if (kind === 'logout') {
      showGate('key');
      setGateNote('이 기기에서 로그아웃했습니다. 관리자 키와 PIN을 모두 삭제했어요.');
    } else if (hasPinAuth()) {
      showGate('pin');
    } else {
      showGate('key', '');
      setGateNote('간편 PIN이 설정되지 않아 관리자 키로 다시 인증해 주세요.');
    }
  }

  function openLockSheet() {
    if (!els.lockSheet) return;
    var pinOk = hasPinAuth();
    if (els.lockPinBtn) els.lockPinBtn.hidden = !pinOk;
    if (els.lockPinSetBtn) els.lockPinSetBtn.hidden = pinOk;
    els.lockSheet.hidden = false;
    document.documentElement.classList.add('lock-sheet-open');
    focusEl(pinOk ? els.lockPinBtn : els.lockOutBtn);
  }

  function closeLockSheet() {
    if (!els.lockSheet || els.lockSheet.hidden) return;
    els.lockSheet.hidden = true;
    document.documentElement.classList.remove('lock-sheet-open');
    focusEl(els.lockBtn);
  }

  function setupAdminUi() {
    state.privateMap = (S.loadAdminPrivate && S.loadAdminPrivate()) || {};

    initDbUi();
    initFranchiseUi();

    // 분류 칩
    els.catChips.addEventListener('click', function (e) {
      var b = e.target.closest('.pick');
      if (!b) return;
      state.category = b.getAttribute('data-cat');
      syncPicks(els.catChips, 'data-cat', state.category);
    });

    // 상태 칩
    els.statusChips.addEventListener('click', function (e) {
      var b = e.target.closest('.pick');
      if (!b) return;
      state.status = b.getAttribute('data-status');
      syncPicks(els.statusChips, 'data-status', state.status);
    });

    // 사진 선택 (v4: 최대 5장 · 빈 [ + ] 칸 5개 상시 노출 · 앨범 여러 장 선택 → 누적 → 개별 삭제)
    if (els.photoGrid) {
      els.photoGrid.addEventListener('click', function (e) {
        var rm = e.target.closest('.photo-remove');
        if (rm) {
          var ri = parseInt(rm.getAttribute('data-idx'), 10);
          if (!isNaN(ri) && ri >= 0 && ri < state.photos.length) {
            state.photos.splice(ri, 1);
            renderPhoto();
          }
          return;
        }
        if (e.target.closest('.photo-slot')) els.photoInput.click();
      });
    }
    els.photoInput.addEventListener('change', function () {
      var picked = Array.prototype.slice.call(els.photoInput.files || []);
      els.photoInput.value = '';   // 같은 사진을 지우고 다시 골라도 change 가 다시 오게 항상 비운다
      if (!picked.length || photoBusy) return;
      var imageFiles = picked.filter(function (f) {
        return f && ((f.type && f.type.indexOf('image/') === 0) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name || ''));
      });
      var skipped = picked.length - imageFiles.length;
      var remaining = Math.max(0, MAX_PHOTOS - state.photos.length);
      var use = imageFiles.slice(0, remaining);
      var over = imageFiles.length - use.length;
      if (!use.length) {
        if (over > 0) showToast('사진은 최대 ' + MAX_PHOTOS + '장까지예요. 이미 ' + MAX_PHOTOS + '장이 선택되어 있어요.');
        return;
      }
      photoBusy = true;
      var chain = Promise.resolve();
      use.forEach(function (file) {
        chain = chain.then(function () {
          return compressPhoto(file).then(function (dataUrl) {
            if (dataUrl && state.photos.length < MAX_PHOTOS) {
              state.photos.push(dataUrl);
              renderPhoto();
            }
          });
        });
      });
      chain.catch(function (err) {
        showToast(err && err.message ? err.message : '사진을 불러오지 못했어요. 다른 사진으로 다시 시도해 주세요.');
      }).then(function () {
        photoBusy = false;
        var notes = [];
        if (over > 0) notes.push(remaining > 0
          ? '사진은 최대 ' + MAX_PHOTOS + '장까지예요. ' + MAX_PHOTOS + '장까지만 반영했어요.'
          : '사진은 최대 ' + MAX_PHOTOS + '장까지예요. 이미 ' + MAX_PHOTOS + '장이 선택되어 있어요.');
        if (skipped > 0) notes.push('이미지가 아닌 항목 ' + skipped + '개는 제외했어요.');
        if (notes.length) showToast(notes.join(' '));
      });
    });

    // 입력 중 오류 표시 해제
    ['fTitle', 'fRegion', 'fPriceTop', 'fPriceSub', 'fArea', 'fFloor'].forEach(function (id) {
      els[id].addEventListener('input', function () {
        els[id].classList.remove('is-error');
      });
    });

    // 8. 전용면적 실시간 평수 환산
    if (els.fArea) els.fArea.addEventListener('input', updateAreaConv);
    updateAreaConv();

    // 저장
    els.form.addEventListener('submit', function (e) {
      e.preventDefault();
      onSubmit();
    });

    // 수정 취소
    els.cancelEditBtn.addEventListener('click', function () {
      resetForm();
      showToast('수정을 취소했어요.');
      scrollToForm();
    });

    // 목록 버튼 (위임)
    els.adminList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var item = btn.closest('.a-item');
      var id = item && item.getAttribute('data-id');
      if (!id) return;
      var act = btn.getAttribute('data-act');
      if (act === 'edit') startEdit(id);
      else if (act === 'toggle-done') toggleDone(id);
      else if (act === 'delete') removeListing(id);
    });

    // 예시 초기화
    els.resetBtn.addEventListener('click', function () {
      if (S.dbEnabled && S.dbEnabled()) {
        showToast('구글 시트 DB 연결 중에는 ‘예시 초기화’를 쓸 수 없어요. 매물은 아래 목록이나 구글 시트에서 직접 지워 주세요.');
        return;
      }
      if (!window.confirm('등록한 매물을 모두 지우고 예시 6건으로 되돌릴까요?\n이 작업은 되돌릴 수 없어요.')) return;
      try {
        S.resetSamples();
      } catch (err) {
        showToast(quotaText(err));
        return;
      }
      state.privateMap = {};
      S.saveAdminPrivate(state.privateMap);
      resetForm();
      refreshAdmin();
      showToast('예시 6건으로 초기화했어요.');
    });

    // 다른 탭에서 바뀐 내용 반영
    window.addEventListener('storage', function (e) {
      if (e.key === S.KEY) refreshAdmin();
      if (e.key === S.PRIVATE_KEY) {
        state.privateMap = S.loadAdminPrivate();
        renderList();
      }
      if (e.key === S.FR_KEY) { fstate.list = S.loadFranchise(); renderFranchiseList(); }
      if (e.key === S.FR_PRIVATE_KEY) { fstate.privateMap = S.loadFranchisePrivate(); renderFranchiseList(); }
      if (e.key === S.FR_REQ_KEY) renderFranchiseRequests();
      // 다른 탭에서 기기 로그아웃(PIN 해시 삭제)하면 이 탭도 즉시 잠근다.
      if (e.key === PIN_HASH_LS && !e.newValue && state.unlocked) lockAdmin('logout');
    });
    // 뒤로가기로 bfcache 에서 복원되면 관리자 화면을 다시 잠근다 (PIN 잠금)
    window.addEventListener('pageshow', function (e) {
      if (e.persisted && state.unlocked) lockAdmin('pin');
    });
  }

  function quotaText(err) {
    if (err && err.code === 'STORAGE_FULL') {
      return '이 기기 저장 공간이 가득 찼어요. 사진이 큰 매물을 줄이거나 예시 초기화 후 다시 시도해 주세요.';
    }
    return '저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.';
  }

  /* 구글 시트 DB가 연결됐을 때만 나타나는 관리자 키 칸 (db-config.js) */
  function initDbUi() {
    if (!els.dbBox) return;
    if (!S.dbEnabled || !S.dbEnabled()) { els.dbBox.hidden = true; return; }
    els.dbBox.hidden = false;
    if (els.adminKeyInput) els.adminKeyInput.value = S.getAdminKey();
    if (els.adminKeySave) {
      els.adminKeySave.addEventListener('click', function () {
        var k = els.adminKeyInput ? els.adminKeyInput.value.trim() : '';
        if (!k) { showToast('관리자 키를 입력해 주세요.'); return; }
        S.setAdminKey(k);
        showToast('관리자 키를 이 기기에 저장했어요.');
        // 키가 맞으면 관리자 연락처·층·호실·비밀 메모까지 바로 불러온다(틀리면 오류 안내).
        refreshPrivate(true);
      });
    }
    if (els.privateSyncBtn) {
      els.privateSyncBtn.addEventListener('click', function () {
        if (!S.getAdminKey()) {
          showToast('관리자 인증이 필요합니다. 잠금 화면에서 다시 인증해 주세요.');
          return;
        }
        refreshPrivate(true);
      });
    }
    updatePrivateStatus('관리자 인증됨 · 버튼을 누르면 관리자 연락처·층·호실·비밀 메모를 다시 불러와요.');
    var hint = $('photoHint');
    if (hint) hint.textContent = '사진은 최대 5장까지 · 첫 번째 사진이 대표 썸네일입니다. 올린 사진은 폰에서 줄여 압축되어 구글 드라이브에 저장됩니다.';
    var foot = $('adminFoot');
    if (foot) foot.innerHTML = '등록 즉시 홈페이지 매물판에 반영 · 구글 시트 DB 연결됨 <small>모든 고객 폰에 실시간 연동됩니다.</small>';
    var footNote = $('footNote');
    if (footNote) footNote.textContent = '구글 시트 DB 연결됨 · 등록한 매물은 모든 고객에게 실시간으로 보입니다.';
  }

  /* 🔒 비공개 관리 5필드(관리자 성함·연락처·층·호실·상세·비밀 메모) — DB 모드에서는 admin_list 로만 불러온다.
     공개 목록(action=list)·공개 캐시(superman_listings_v1)에는 절대 넣지 않는다. */
  function updatePrivateStatus(text) {
    if (els.privateSyncStatus) els.privateSyncStatus.textContent = text;
  }

  function countPrivateEntries() {
    return Object.keys(state.privateMap).filter(function (id) { return S.hasPrivateInfo(state.privateMap[id]); }).length;
  }

  function refreshPrivate(announce) {
    if (!(S.dbEnabled && S.dbEnabled())) return Promise.resolve();
    var key = S.getAdminKey();
    if (!key) {
      updatePrivateStatus('관리자 인증이 필요합니다.');
      return Promise.resolve();
    }
    updatePrivateStatus('🔒 비공개 목록 불러오는 중…');
    if (els.privateSyncBtn) els.privateSyncBtn.disabled = true;
    return S.dbFetchAdminListings(key).then(function (arr) {
      var priv = {};
      arr.forEach(function (it) {
        if (!it) return;
        var id = String(it.id || '').trim();
        if (id) priv[id] = S.sanitizePrivate(it);
      });
      state.privateMap = priv;
      S.saveAdminPrivate(priv);
      renderList();
      updatePrivateStatus('🔒 비공개 목록 ' + countPrivateEntries() + '건 불러옴 · 관리자 연락처·층·호실·비밀 메모 표시 중');
      if (announce) showToast('🔒 비공개 관리 정보를 ' + countPrivateEntries() + '건 불러왔어요.');
    }).catch(function (err) {
      if (err && (err.code === 'ADMIN_DENIED' || err.code === 'ADMIN_REQUIRED')) {
        // 서버에서 관리자 키가 더 이상 유효하지 않으면 기기 인증을 초기화하고 잠금 화면으로 되돌린다.
        resetDeviceAuth();
        pendingUnlock = null;
        if (state.uiReady) { try { resetForm(); } catch (e) { /* ignore */ } }
        showGate('key');
        setGateError('gateError', '관리자 키가 더 이상 유효하지 않습니다. 기기 인증을 초기화했습니다. 관리자 키를 다시 입력해 주세요.');
        return;
      }
      updatePrivateStatus('🔒 비공개 목록을 불러오지 못했어요: ' + S.dbErrorText(err));
      if (announce) showToast(S.esc(S.dbErrorText(err)));
    }).then(function () {
      if (els.privateSyncBtn) els.privateSyncBtn.disabled = false;
    });
  }

  function collectPrivate() {
    return S.sanitizePrivate({
      ownerName: els.fOwnerName ? els.fOwnerName.value : '',
      ownerPhone: els.fOwnerPhone ? els.fOwnerPhone.value : '',
      unitNo: els.fUnitNo ? els.fUnitNo.value : '',
      addressDetail: els.fAddressDetail ? els.fAddressDetail.value : '',
      ownerMemo: els.fOwnerMemo ? els.fOwnerMemo.value : ''
    });
  }

  /* tel: · sms: 링크에는 숫자만 남긴다(앞의 + 허용) */
  function phoneHref(p) {
    var s = String(p == null ? '' : p).trim();
    if (!s) return '';
    var plus = s.charAt(0) === '+' ? '+' : '';
    var d = s.replace(/[^0-9]/g, '');
    return d.length >= 7 ? plus + d : '';
  }

  function scrollToForm() {
    var el = document.querySelector('.form-card');
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try { els.fTitle.focus({ preventScroll: true }); } catch (e) { els.fTitle.focus(); }
  }

  function syncPicks(group, attr, value) {
    var btns = group.querySelectorAll('.pick');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute(attr) === value;
      btns[i].classList.toggle('is-active', on);
      btns[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
  }

  /* v4: 매물 사진 칸 — 올린 사진(작게 · object-fit: cover · 우상단 × 삭제) + 빈 [ + ] 칸을 항상 5개까지 */
  function renderPhoto() {
    if (!els.photoGrid) return;
    var n = state.photos.length;
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<div class="photo-item">' +
        '<img src="' + state.photos[i] + '" alt="매물 사진 ' + (i + 1) + '">' +
        (i === 0 ? '<span class="photo-lead">대표</span>' : '') +
        '<button type="button" class="photo-remove" data-idx="' + i + '" aria-label="사진 ' + (i + 1) + ' 삭제">×</button>' +
      '</div>';
    }
    for (var k = n; k < MAX_PHOTOS; k++) {
      html += '<button type="button" class="photo-slot" aria-label="사진 추가 (' + n + '/' + MAX_PHOTOS + ')">' +
        '<span class="photo-slot-plus" aria-hidden="true">+</span>' +
      '</button>';
    }
    els.photoGrid.innerHTML = html;
    if (els.photoCount) els.photoCount.textContent = n + '/' + MAX_PHOTOS;
  }

  /* v4: 매물 사진 1장 리사이즈·압축 → DataURL (장변 1024px · JPEG 0.80부터, 파일이 크면 품질을 낮춰 약 380,000자 이하로)
     — Drive에 한 장씩 올리므로 시트 셀 한도(44,000자)에 맞출 필요가 없어졌다. */
  function compressPhoto(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) {
        reject(new Error('이미지 파일만 올릴 수 있어요. 앨범에서 사진을 골라 주세요.'));
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var data = encodePhoto(img, 1024, 380000);
          URL.revokeObjectURL(url);
          resolve(data);
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('사진을 불러오지 못했어요. 다른 사진으로 다시 시도해 주세요.'));
      };
      img.src = url;
    });
  }

  function encodePhoto(img, maxDim, charLimit) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('사진 크기를 읽지 못했어요.');
    var scale = Math.min(1, maxDim / w, maxDim / h);
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    var q = 0.80;
    var data = canvas.toDataURL('image/jpeg', q);
    while (data.length > charLimit && q > 0.56) {
      q -= 0.06;
      data = canvas.toDataURL('image/jpeg', q);
    }
    while (data.length > charLimit && cw > 360 && ch > 360) {
      cw = Math.max(360, Math.round(cw * 0.8));
      ch = Math.max(360, Math.round(ch * 0.8));
      canvas.width = cw;
      canvas.height = ch;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      data = canvas.toDataURL('image/jpeg', 0.72);
    }
    return data;
  }

  /* 사진 리사이즈·압축 → DataURL
     - localStorage 모드: 최대 1000px, JPEG, 약 260KB 이하로 반복 압축
     - 구글 시트 DB 모드: 시트 셀 한도(50,000자)에 맞춰 44,000자 이하가 될 때까지 해상도·품질을 줄임 */
  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) {
        reject(new Error('이미지 파일만 올릴 수 있어요. 앨범에서 사진을 골라 주세요.'));
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var dbMode = !!(S.dbEnabled && S.dbEnabled());
          var limit = dbMode ? 44000 : 260000;
          var maxDim = 1000;
          var data = encodeImage(img, maxDim, limit);
          while (dbMode && data.length > limit && maxDim > 320) {
            maxDim = Math.max(320, Math.round(maxDim * 0.82));
            data = encodeImage(img, maxDim, limit);
          }
          URL.revokeObjectURL(url);
          resolve(data);
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('사진을 불러오지 못했어요. 다른 사진으로 다시 시도해 주세요.'));
      };
      img.src = url;
    });
  }

  function encodeImage(img, maxDim, limit) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('사진 크기를 읽지 못했어요.');
    var scale = Math.min(1, maxDim / w, maxDim / h);
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    var q = 0.78;
    var data = canvas.toDataURL('image/jpeg', q);
    while (data.length > limit && q > 0.42) {
      q -= 0.08;
      data = canvas.toDataURL('image/jpeg', q);
    }
    return data;
  }

  function fieldError(el, msg) {
    el.classList.add('is-error');
    showToast(msg);
    try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ }
    try { el.focus({ preventScroll: true }); } catch (e2) { el.focus(); }
  }

  function onSubmit() {
    var title = els.fTitle.value.trim();
    var region = els.fRegion.value.trim();
    var priceTop = els.fPriceTop.value.trim();
    var priceSub = els.fPriceSub.value.trim();

    if (!title) { fieldError(els.fTitle, '3. 매물 제목을 적어 주세요.'); return; }
    if (!region) { fieldError(els.fRegion, '4. 지역 / 동을 적어 주세요. 예) 진주시 가좌동'); return; }
    if (!priceTop && !priceSub) { fieldError(els.fPriceTop, '6. 보증금·매매가 또는 7. 월세를 적어 주세요.'); return; }

    var data = S.load();
    var now = new Date().toISOString();
    var payload = {
      category: state.category,
      title: title,
      region: region,
      priceTop: priceTop,
      priceSub: priceSub,
      area: formatAreaForSave(els.fArea.value),
      floorDir: els.fFloor.value.trim(),
      status: state.status,
      desc: els.fDesc.value.trim(),
      photos: state.photos.slice(),   // v4: 최대 5장 · 첫 번째가 대표 썸네일
      updatedAt: now
    };
    // 🔒 비공개 관리 5필드 — 공개 payload(listing)에는 섞지 않고 따로 전달·보관한다.
    var privPayload = collectPrivate();

    var savedId = '';
    var savedPriv = {};
    var editing = !!state.editingId;
    var prevItem = null;
    if (editing) {
      var idx = -1;
      for (var i = 0; i < data.length; i++) {
        if (data[i].id === state.editingId) { idx = i; break; }
      }
      if (idx === -1) {
        showToast('수정할 매물을 찾지 못했어요. 목록을 새로 불러올게요.');
        resetForm();
        refreshAdmin();
        return;
      }
      prevItem = data[idx];
    }

    /* 구글 시트 DB 모드: 시트에 저장 → 성공하면 이 기기 캐시도 갱신 */
    if (S.dbEnabled && S.dbEnabled()) {
      var key = S.getAdminKey();
      if (!key) {
        showToast('관리자 인증이 필요합니다. 잠금 화면에서 다시 인증해 주세요.');
        lockAdmin('pin');
        return;
      }
      var dbItem = editing
        ? Object.assign({}, prevItem, payload, privPayload, { id: prevItem.id })
        : Object.assign({ id: S.nextId(data), sample: false, createdAt: now }, payload, privPayload);
      delete dbItem.photo;   // v4: 옛 단일 사진 칸은 photos 로 대체(서버가 정리)
      els.submitBtn.disabled = true;
      var submitLabel = els.submitBtn.textContent;
      // v4: 고른 사진 중 아직 Drive에 안 올라간 data URL 만 한 장씩 순서대로 upload_photo → URL 로 바꿔 저장
      uploadPendingPhotos(function (done, total) {
        els.submitBtn.textContent = '사진 올리는 중… (' + done + '/' + total + ')';
      }).then(function (urls) {
        dbItem.photos = urls;
        els.submitBtn.textContent = editing ? '수정 내용 저장하는 중…' : '등록하는 중…';
        return S.dbSaveListing(dbItem, key);
      }).then(function (res) {
        var saved = res && res.listing ? res.listing : res;
        var list = S.load();
        var at = -1;
        for (var k = 0; k < list.length; k++) { if (list[k].id === saved.id) { at = k; break; } }
        // 공개 캐시에는 공개 필드만 저장(sanitize) — 비공개 5필드는 별도 키에만 넣는다.
        var pubSaved = S.sanitize(saved);
        if (at === -1) list.push(pubSaved); else list[at] = pubSaved;
        try { S.save(list); } catch (e) { /* 캐시 저장 실패해도 시트에는 저장됨 */ }
        state.privateMap[pubSaved.id] = S.sanitizePrivate((res && res.private) || privPayload);
        S.saveAdminPrivate(state.privateMap);
        resetForm();
        refreshAdmin();
        showToast(S.esc(pubSaved.id) + (editing ? ' 매물 수정 내용을 구글 시트에 저장했어요.' : ' 매물을 구글 시트에 등록했어요!') +
          ' <a href="index.html?open=' + encodeURIComponent(pubSaved.id) + '">매물판에서 보기 →</a>', true);
        scrollToList();
      }).catch(function (err) {
        showToast(S.esc(S.dbErrorText(err)));
      }).then(function () {
        els.submitBtn.disabled = false;
        els.submitBtn.textContent = submitLabel;
      });
      return;
    }

    if (editing) {
      var merged = Object.assign({}, prevItem, payload);
      merged.photo = payload.photos.length ? payload.photos[0] : null;
      data[idx] = S.sanitize(merged);
      try {
        S.save(data);
      } catch (err) {
        data[idx] = prevItem;
        showToast(quotaText(err));
        return;
      }
      savedId = merged.id;
      savedPriv = privPayload;
      state.privateMap[savedId] = S.sanitizePrivate(savedPriv);
      S.saveAdminPrivate(state.privateMap);
      resetForm();
      refreshAdmin();
      showToast('수정 내용을 저장했어요. 매물판에 바로 반영됩니다. <a href="index.html?open=' + encodeURIComponent(savedId) + '">매물판에서 보기 →</a>', true);
      scrollToList();
    } else {
      var id = S.nextId(data);
      var item = Object.assign({
        id: id,
        sample: false,
        createdAt: now
      }, payload);
      item.photo = payload.photos.length ? payload.photos[0] : null;
      data.push(S.sanitize(item));
      try {
        S.save(data);
      } catch (err) {
        showToast(quotaText(err));
        return;
      }
      savedId = id;
      savedPriv = privPayload;
      state.privateMap[savedId] = S.sanitizePrivate(savedPriv);
      S.saveAdminPrivate(state.privateMap);
      resetForm();
      refreshAdmin();
      showToast(S.esc(id) + ' 매물을 등록했어요! <a href="index.html?open=' + encodeURIComponent(savedId) + '">매물판에서 보기 →</a>', true);
      scrollToList();
    }
  }

  /* v4: state.photos 중 아직 Drive에 올라가지 않은 data URL 사진만 한 장씩 upload_photo 로 올린다.
     성공하면 state.photos[idx] 를 URL 로 바꿔둔다 — 저장이 실패해 다시 눌러도 이미 올라간 사진을 또 올리지 않는다. */
  function uploadPendingPhotos(onProgress) {
    var urls = state.photos.slice();
    var pending = [];
    for (var i = 0; i < urls.length; i++) if (/^data:/.test(urls[i])) pending.push(i);
    var done = 0;
    if (onProgress) onProgress(0, pending.length);
    function next(k) {
      if (k >= pending.length) return Promise.resolve(urls);
      var idx = pending[k];
      var old = urls[idx];
      return S.dbUploadPhoto(old, state.editingId || '').then(function (res) {
        urls[idx] = res.url;
        if (state.photos[idx] === old) state.photos[idx] = res.url;
        done++;
        if (onProgress) onProgress(done, pending.length);
        return next(k + 1);
      });
    }
    return next(0);
  }

  function scrollToList() {
    if (els.myList && els.myList.scrollIntoView) {
      els.myList.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function resetForm() {
    state.editingId = null;
    state.category = 'room';
    state.status = 'new';
    state.photos = [];

    els.form.reset();
    ['fTitle', 'fRegion', 'fPriceTop', 'fPriceSub', 'fArea', 'fFloor', 'fDesc'].forEach(function (id) {
      els[id].classList.remove('is-error');
    });
    els.fId.value = S.nextId(S.load());
    updateAreaConv();
    syncPicks(els.catChips, 'data-cat', state.category);
    syncPicks(els.statusChips, 'data-status', state.status);
    renderPhoto();

    els.editBanner.hidden = true;
    els.editIdText.textContent = '';
    els.cancelWrap.hidden = true;
    els.submitBtn.textContent = '홈페이지에 바로 등록하기';
    renderList();
  }

  function startEdit(id) {
    var data = S.load();
    var item = null;
    for (var i = 0; i < data.length; i++) {
      if (data[i].id === id) { item = data[i]; break; }
    }
    if (!item) {
      showToast('매물을 찾지 못했어요. 목록을 새로 불러올게요.');
      refreshAdmin();
      return;
    }
    state.editingId = item.id;
    state.category = item.category;
    state.status = item.status;
    state.photos = (item.photos && item.photos.length ? item.photos.slice() : []).slice(0, S.MAX_PHOTOS || 5);

    els.fTitle.value = item.title;
    els.fRegion.value = item.region;
    els.fId.value = item.id;
    els.fPriceTop.value = item.priceTop;
    els.fPriceSub.value = item.priceSub;
    els.fArea.value = item.area;
    updateAreaConv();
    els.fFloor.value = item.floorDir;
    els.fDesc.value = item.desc;

    // 🔒 비공개 관리 정보는 공개 캐시가 아닌 별도 키(state.privateMap)에서 폼에 채운다.
    var p = state.privateMap[item.id] || S.sanitizePrivate(null);
    els.fOwnerName.value = p.ownerName;
    els.fOwnerPhone.value = p.ownerPhone;
    els.fUnitNo.value = p.unitNo;
    els.fAddressDetail.value = p.addressDetail;
    els.fOwnerMemo.value = p.ownerMemo;

    syncPicks(els.catChips, 'data-cat', state.category);
    syncPicks(els.statusChips, 'data-status', state.status);
    renderPhoto();

    els.editBanner.hidden = false;
    els.editIdText.textContent = item.id;
    els.cancelWrap.hidden = false;
    els.submitBtn.textContent = '수정 내용 저장하기';
    renderList();
    scrollToForm();
  }

  function toggleDone(id) {
    var data = S.load();
    var item = null;
    for (var i = 0; i < data.length; i++) {
      if (data[i].id === id) { item = data[i]; break; }
    }
    if (!item) return;
    var next = item.status === 'done' ? 'new' : 'done';

    if (S.dbEnabled && S.dbEnabled()) {
      // item 은 공개 캐시이므로 비공개 5필드는 보내지 않는다(서버가 기존 값 유지).
      var copy = Object.assign({}, item, { status: next, updatedAt: new Date().toISOString() });
      S.dbSaveListing(copy).then(function (res) {
        var saved = res && res.listing ? res.listing : res;
        var list = S.load();
        for (var k = 0; k < list.length; k++) { if (list[k].id === id) { list[k] = S.sanitize(saved); break; } }
        try { S.save(list); } catch (e) { /* ignore */ }
        if (res && res.private) {
          state.privateMap[id] = S.sanitizePrivate(res.private);
          S.saveAdminPrivate(state.privateMap);
        }
        if (state.editingId === id) {
          state.status = next;
          syncPicks(els.statusChips, 'data-status', state.status);
        }
        refreshAdmin();
        showToast(next === 'done' ? '거래완료로 표시했어요. 매물판에도 바로 반영됩니다.' : '거래중(신규)으로 되돌렸어요.');
      }).catch(function (err) {
        showToast(S.esc(S.dbErrorText(err)));
      });
      return;
    }

    var prev = item.status;
    item.status = next;
    item.updatedAt = new Date().toISOString();
    try {
      S.save(data);
    } catch (err) {
      item.status = prev;
      showToast(quotaText(err));
      return;
    }
    if (state.editingId === id) {
      state.status = next;
      syncPicks(els.statusChips, 'data-status', state.status);
    }
    refreshAdmin();
    showToast(next === 'done' ? '거래완료로 표시했어요. 매물판에도 바로 반영됩니다.' : '거래중(신규)으로 되돌렸어요.');
  }

  function removeListing(id) {
    var data = S.load();
    var item = null;
    for (var i = 0; i < data.length; i++) {
      if (data[i].id === id) { item = data[i]; break; }
    }
    if (!item) return;
    if (!window.confirm('‘' + item.title + '’ 매물을 삭제할까요?\n삭제한 매물은 되돌릴 수 없어요.')) return;

    if (S.dbEnabled && S.dbEnabled()) {
      S.dbDeleteListing(id).then(function () {
        var list = S.load().filter(function (l) { return l.id !== id; });
        try { S.save(list); } catch (e) { /* ignore */ }
        delete state.privateMap[id];
        S.saveAdminPrivate(state.privateMap);
        if (state.editingId === id) resetForm();
        refreshAdmin();
        showToast('매물을 삭제했어요.');
      }).catch(function (err) {
        showToast(S.esc(S.dbErrorText(err)));
      });
      return;
    }

    var next = data.filter(function (l) { return l.id !== id; });
    try {
      S.save(next);
    } catch (err) {
      showToast(quotaText(err));
      return;
    }
    delete state.privateMap[id];
    S.saveAdminPrivate(state.privateMap);
    if (state.editingId === id) resetForm();
    refreshAdmin();
    showToast('매물을 삭제했어요.');
  }

  function refreshAdmin() {
    renderList();
    if (!state.unlocked) return;
    if (!state.editingId) els.fId.value = S.nextId(S.load());
    // 구글 시트 DB가 연결돼 있으면 최신 매물을 받아 다시 그린다. 실패하면 이 기기 저장본 유지.
    if (S.dbEnabled && S.dbEnabled()) {
      S.syncListings().then(function (arr) {
        if (arr === null || !state.unlocked) return;
        renderList();
        if (!state.editingId) els.fId.value = S.nextId(S.load());
      }).catch(function () { /* ignore */ });
      // 🔒 관리자 키가 이 기기에 있으면 비공개 목록(admin_list)도 자동으로 불러 다시 그린다.
      //    방금 admin_list 로 받아 둔 직후(privateFresh)에는 중복 호출하지 않는다.
      if (S.getAdminKey() && !state.privateFresh) refreshPrivate(false);
      state.privateFresh = false;
    }
  }

  /* 🔒 관리자 목록 카드의 비공개 요약 블록 — 비공개 정보가 있을 때만 그린다. */
  function privCardHTML(id) {
    var p = state.privateMap[id];
    if (!p || !S.hasPrivateInfo(p)) return '';
    var rows = [];
    if (p.unitNo) rows.push('<li class="pv-row pv-row-unit"><span class="pv-k">층·호실</span><strong class="pv-unitno">' + S.esc(p.unitNo) + '</strong></li>');
    if (p.ownerName) rows.push('<li class="pv-row"><span class="pv-k">관리자</span><span class="pv-v">' + S.esc(p.ownerName) + '</span></li>');
    if (p.ownerPhone) rows.push('<li class="pv-row"><span class="pv-k">관리자 연락처</span><span class="pv-v">' + S.esc(p.ownerPhone) + '</span></li>');
    if (p.addressDetail) rows.push('<li class="pv-row"><span class="pv-k">상세·비번</span><span class="pv-v">' + S.esc(p.addressDetail) + '</span></li>');
    if (p.ownerMemo) rows.push('<li class="pv-row"><span class="pv-k">메모</span><span class="pv-v pv-memo">' + S.esc(p.ownerMemo) + '</span></li>');
    var tel = phoneHref(p.ownerPhone);
    var links = tel ? (
      '<div class="pv-links">' +
        '<a class="pv-link pv-tel" href="tel:' + tel + '" aria-label="' + S.esc((p.ownerName || '관리자') + ' 전화 걸기') + '">' + S.icon('phone') + '<span>관리자 전화</span></a>' +
        '<a class="pv-link pv-sms" href="sms:' + tel + '" aria-label="' + S.esc((p.ownerName || '관리자') + '에게 문자 보내기') + '">' + S.icon('sms') + '<span>관리자 문자</span></a>' +
      '</div>') : '';
    return '' +
      '<div class="a-priv">' +
        '<div class="a-priv-head"><span class="a-lock">🔒 비공개</span><span class="a-lock-sub">손님 화면 비노출</span></div>' +
        '<ul class="pv-list">' + rows.join('') + '</ul>' +
        links +
      '</div>';
  }

  function itemHTML(l) {
    var c = S.catMeta(l.category);
    /* 경매·공매 타일 — 매물판(/listings/)·메인과 동일: 법원경매=골드 법원 건물+‘경매’(딥 네이비),
       온비드공매=골드 법봉+‘공매’(딥 틸네이비). S.tileIcon 이 store.js 의 같은 SVG를 돌려준다. */
    var am = (l.category === 'auction') ? S.auctionMeta(l) : null;
    var tileC1 = am ? am.c1 : c.c1;
    var tileC2 = am ? am.c2 : c.c2;
    var st = S.statusMeta(l.status);
    var photos = l.photos || [];
    var photo = photos[0] || S.safePhotoSrc(l.photo) || (l.sample ? S.safeImage(l.image) : '');
    var title = S.esc(l.title || '제목 없음');
    var meta = [c.label, l.region, l.id].filter(Boolean).map(S.esc).join(' · ');
    var price = [l.priceTop, l.priceSub].filter(Boolean).map(S.esc).join(' · ') || '가격 문의';
    var isDone = l.status === 'done';
    var priv = state.privateMap[l.id];
    var unitNo = priv && priv.unitNo ? priv.unitNo : '';

    return '' +
      '<article class="a-item' + (state.editingId === l.id ? ' is-editing' : '') + '" data-id="' + S.esc(l.id) + '">' +
        '<div class="a-thumb cat-' + c.key + (am ? ' is-ak-' + am.key : '') + '" style="--c1:' + tileC1 + ';--c2:' + tileC2 + '">' +
          (photo ? '<img src="' + photo + '" alt="">' : '<span class="a-icon">' + S.tileIcon(c.icon, am ? am.key : '') + '</span>') +
        '</div>' +
        '<div class="a-info">' +
          '<div class="a-badges">' +
            '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
            (l.sample ? '<span class="badge bd-sample">[예시]</span>' : '') +
            (unitNo ? '<span class="badge bd-unit">📍 ' + S.esc(unitNo) + '</span>' : '') +
          '</div>' +
          '<h3 class="a-title">' + title + '</h3>' +
          '<p class="a-meta">' + meta + '</p>' +
          '<p class="a-price">' + price + '</p>' +
        '</div>' +
        privCardHTML(l.id) +
        '<div class="a-actions">' +
          '<button type="button" data-act="edit">수정</button>' +
          '<button type="button" data-act="toggle-done" class="' + (isDone ? 'act-unhide' : '') + '">' + (isDone ? '거래중으로 되돌리기' : '거래완료 표시') + '</button>' +
          '<a class="act-view" href="index.html?open=' + encodeURIComponent(l.id) + '" target="_blank" rel="noopener">매물판에서 보기</a>' +
          '<button type="button" data-act="delete" class="act-del">삭제</button>' +
        '</div>' +
      '</article>';
  }

  function renderList() {
    var data = S.load().slice().sort(S.byNewest);
    if (fstate.tab !== 'franchise') els.countPill.textContent = '매물 ' + data.length + '건';
    els.myCount.textContent = '(' + data.length + '건)';

    if (!data.length) {
      els.adminList.innerHTML = '<p class="a-empty">아직 등록된 매물이 없어요.<br>위에서 첫 매물을 등록해 보세요. ‘예시 초기화’로 예시 6건을 되살릴 수도 있어요.</p>';
      return;
    }
    els.adminList.innerHTML = data.map(itemHTML).join('');
  }

  /* ==========================================================================
     가맹점주 모집 탭 (franchise) — 매물 탭과 같은 2단계 잠금 뒤에서만 보인다.
     🔒 브랜드 측 담당자·협의 메모(비공개 3필드)는 state.privateMap 과 분리된
        fstate.privateMap(별도 키 superman_franchise_admin_private_v1)에만 보관한다.
     ========================================================================== */

  function initFranchiseUi() {
    if (!els.panelFranchise) return;
    fstate.privateMap = S.loadFranchisePrivate();
    fstate.list = S.loadFranchise();
    fstate.tab = 'listings';

    // 탭 버튼
    var tabs = document.querySelectorAll('.admin-tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (tab) {
        tab.addEventListener('click', function () { switchAdminTab(tab.getAttribute('data-admin-tab')); });
        tab.addEventListener('keydown', function (e) {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          var next = fstate.tab === 'listings' ? 'franchise' : 'listings';
          switchAdminTab(next);
          var btn = document.querySelector('.admin-tab[data-admin-tab="' + next + '"]');
          if (btn) btn.focus();
        });
      })(tabs[i]);
    }

    // 상태 칩
    if (els.frStatusChips) {
      els.frStatusChips.addEventListener('click', function (e) {
        var b = e.target.closest('.pick');
        if (!b) return;
        fstate.status = b.getAttribute('data-frstatus');
        syncPicks(els.frStatusChips, 'data-frstatus', fstate.status);
      });
    }

    // 사진 선택 (매물 탭과 같은 compressImage 재사용 — DB 모드 44,000자 이하 자동 압축)
    if (els.frPhotoAddBtn) els.frPhotoAddBtn.addEventListener('click', function () { els.frPhotoInput.click(); });
    if (els.frPhotoChange) els.frPhotoChange.addEventListener('click', function () { els.frPhotoInput.click(); });
    if (els.frPhotoRemove) els.frPhotoRemove.addEventListener('click', function () { fstate.photo = null; renderFrPhoto(); });
    if (els.frPhotoInput) els.frPhotoInput.addEventListener('change', function () {
      var file = els.frPhotoInput.files && els.frPhotoInput.files[0];
      if (!file) return;
      els.frPhotoAddBtn.disabled = true;
      compressImage(file).then(function (data) {
        fstate.photo = data;
        renderFrPhoto();
      }).catch(function (err) {
        showToast(err && err.message ? err.message : '사진을 불러오지 못했어요. 다른 사진으로 다시 시도해 주세요.');
      }).then(function () {
        els.frPhotoAddBtn.disabled = false;
        els.frPhotoInput.value = '';
      });
    });

    ['frBrandName', 'frIndustry', 'frRegion'].forEach(function (id) {
      if (els[id]) els[id].addEventListener('input', function () { els[id].classList.remove('is-error'); });
    });

    // 저장
    if (els.franchiseForm) els.franchiseForm.addEventListener('submit', function (e) { e.preventDefault(); onFranchiseSubmit(); });
    if (els.frCancelEditBtn) els.frCancelEditBtn.addEventListener('click', function () {
      resetFrForm(); showToast('수정을 취소했어요.'); scrollToFrForm();
    });

    // 등록된 가맹 모집 글 목록 버튼 (위임)
    if (els.frAdminList) els.frAdminList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-fact]');
      if (!btn) return;
      var item = btn.closest('.a-item');
      var id = item && item.getAttribute('data-id');
      if (!id) return;
      var act = btn.getAttribute('data-fact');
      if (act === 'edit') startFrEdit(id);
      else if (act === 'toggle') toggleFrStatus(id);
      else if (act === 'delete') removeFranchise(id);
    });

    // 가맹 문의 새로고침
    if (els.frReqRefreshBtn) els.frReqRefreshBtn.addEventListener('click', function () { loadFranchiseRequests(true); });

    // 안내 문구 (DB 모드 전환)
    var dbOn = !!(S.dbEnabled && S.dbEnabled());
    if (els.frDbBox) els.frDbBox.hidden = !dbOn;
    if (!dbOn) {
      if (els.frPhotoHint) els.frPhotoHint.textContent = '올린 사진은 폰에서 자동으로 줄여 압축 저장됩니다. (이 기기 저장 · DB 미연결)';
      if (els.frAdminFoot) els.frAdminFoot.innerHTML = '등록 즉시 /franchise/ 가맹 모집 게시판에 반영 · 1차 시범 버전(이 기기 저장) <small>가맹 문의는 이 기기에서 들어온 문의만 보입니다.</small>';
    } else {
      if (els.frPhotoHint) els.frPhotoHint.textContent = '올린 사진은 폰에서 자동으로 줄여 압축되어 구글 시트에 저장됩니다.';
    }

    resetFrForm();
    renderFranchiseRequests();
  }

  function switchAdminTab(name) {
    var tab = name === 'franchise' ? 'franchise' : 'listings';
    fstate.tab = tab;
    var tabs = document.querySelectorAll('.admin-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-admin-tab') === tab;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].tabIndex = on ? 0 : -1;
    }
    if (els.panelListings) els.panelListings.hidden = tab !== 'listings';
    if (els.panelFranchise) els.panelFranchise.hidden = tab !== 'franchise';
    if (els.adminH1) els.adminH1.textContent = tab === 'franchise' ? '가맹 모집' : '매물 등록';
    if (els.countPill) {
      els.countPill.textContent = tab === 'franchise'
        ? ('가맹 ' + (fstate.list || []).length + '건')
        : ('매물 ' + S.load().length + '건');
    }
    if (tab === 'franchise') refreshFranchiseAdmin();
  }

  function setFrDbSub(text) {
    if (els.frDbSub) els.frDbSub.textContent = text;
  }

  function countFrPrivate() {
    return Object.keys(fstate.privateMap).filter(function (id) { return S.hasFranchisePrivateInfo(fstate.privateMap[id]); }).length;
  }

  function refreshFranchiseAdmin() {
    fstate.list = S.loadFranchise();
    renderFranchiseList();
    if (S.dbEnabled && S.dbEnabled() && S.getAdminKey()) {
      var key = S.getAdminKey();
      if (fstate.dbFrOk !== false) setFrDbSub('가맹 목록 불러오는 중…');
      S.dbFetchAdminFranchise(key).then(function (arr) {
        fstate.dbFrOk = true;
        var pub = [];
        var priv = {};
        (arr || []).forEach(function (it) {
          if (!it) return;
          var id = String(it.id || '').trim();
          if (!id) return;
          priv[id] = S.sanitizeFranchisePrivate(it);
          var clean = S.sanitizeFranchise(it);
          if (clean) pub.push(clean);
        });
        fstate.list = pub;
        fstate.privateMap = priv;
        try { S.saveFranchise(pub); } catch (e) { /* ignore */ }
        S.saveFranchisePrivate(priv);
        renderFranchiseList();
        setFrDbSub('구글 시트에서 ' + pub.length + '건 불러옴 · 🔒 비공개 정보 ' + countFrPrivate() + '건 표시 중');
        loadFranchiseRequests(false);
      }).catch(function (err) {
        var code = err && err.code;
        if (code === 'UNKNOWN_ACTION') {
          fstate.dbFrOk = false;
          setFrDbSub('가맹 모집 DB(새 버전) 배포 전입니다 · 지금은 이 기기 저장 모드로 동작합니다.');
          loadFranchiseRequests(false);
          return;
        }
        if (code === 'ADMIN_DENIED' || code === 'ADMIN_REQUIRED') {
          setFrDbSub('관리자 인증이 필요합니다. 잠금 화면에서 다시 인증해 주세요.');
          return;
        }
        setFrDbSub('가맹 목록을 불러오지 못했어요: ' + S.dbErrorText(err));
        loadFranchiseRequests(false);
      });
    } else {
      loadFranchiseRequests(false);
    }
  }

  function renderFrPhoto() {
    if (!els.frPhotoAddBtn) return;
    if (fstate.photo) {
      els.frPhotoAddBtn.hidden = true;
      els.frPhotoPreview.hidden = false;
      els.frPhotoImg.src = fstate.photo;
    } else {
      els.frPhotoAddBtn.hidden = false;
      els.frPhotoPreview.hidden = true;
      els.frPhotoImg.removeAttribute('src');
    }
  }

  function collectFrPrivate() {
    return S.sanitizeFranchisePrivate({
      managerName: els.frManagerName ? els.frManagerName.value : '',
      managerPhone: els.frManagerPhone ? els.frManagerPhone.value : '',
      memo: els.frMemo ? els.frMemo.value : ''
    });
  }

  function scrollToFrForm() {
    var el = $('franchiseForm');
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try { els.frBrandName.focus({ preventScroll: true }); } catch (e) { els.frBrandName.focus(); }
  }

  function scrollToFrList() {
    if (els.frMyList && els.frMyList.scrollIntoView) els.frMyList.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function resetFrForm() {
    fstate.editingId = null;
    fstate.status = 'open';
    fstate.photo = null;
    if (!els.franchiseForm) return;
    els.franchiseForm.reset();
    ['frBrandName', 'frIndustry', 'frRegion', 'frFee', 'frTotalCost', 'frCondition', 'frRecruit', 'frDesc'].forEach(function (id) {
      if (els[id]) els[id].classList.remove('is-error');
    });
    if (els.frEditBanner) els.frEditBanner.hidden = true;
    if (els.frEditIdText) els.frEditIdText.textContent = '';
    if (els.frCancelWrap) els.frCancelWrap.hidden = true;
    if (els.frSubmitBtn) els.frSubmitBtn.textContent = '가맹 모집 게시판에 바로 올리기';
    if (els.frStatusChips) syncPicks(els.frStatusChips, 'data-frstatus', fstate.status);
    renderFrPhoto();
    renderFranchiseList();
  }

  function startFrEdit(id) {
    var f = null;
    for (var i = 0; i < fstate.list.length; i++) {
      if (fstate.list[i].id === id) { f = fstate.list[i]; break; }
    }
    if (!f) {
      showToast('가맹 모집 글을 찾지 못했어요. 목록을 새로 불러올게요.');
      refreshFranchiseAdmin();
      return;
    }
    fstate.editingId = f.id;
    fstate.status = f.status;
    fstate.photo = S.safePhoto(f.photo);

    els.frBrandName.value = f.brandName;
    els.frIndustry.value = f.industry;
    els.frRegion.value = f.region;
    els.frFee.value = f.fee;
    els.frTotalCost.value = f.totalCost;
    els.frCondition.value = f.condition;
    els.frRecruit.value = f.recruit;
    els.frDesc.value = f.desc;

    // 🔒 비공개 3필드는 공개 캐시가 아닌 별도 키(fstate.privateMap)에서 폼에 채운다.
    var p = fstate.privateMap[f.id] || S.sanitizeFranchisePrivate(null);
    els.frManagerName.value = p.managerName;
    els.frManagerPhone.value = p.managerPhone;
    els.frMemo.value = p.memo;

    syncPicks(els.frStatusChips, 'data-frstatus', fstate.status);
    renderFrPhoto();

    els.frEditBanner.hidden = false;
    els.frEditIdText.textContent = f.id;
    els.frCancelWrap.hidden = false;
    els.frSubmitBtn.textContent = '수정 내용 저장하기';
    renderFranchiseList();
    scrollToFrForm();
  }

  function onFranchiseSubmit() {
    var brandName = els.frBrandName.value.trim();
    var industry = els.frIndustry.value.trim();
    var region = els.frRegion.value.trim();
    if (!brandName) { fieldError(els.frBrandName, '2. 브랜드명을 적어 주세요.'); return; }
    if (!industry) { fieldError(els.frIndustry, '3. 업종을 적어 주세요. 예) 필라테스 · 카페'); return; }
    if (!region) { fieldError(els.frRegion, '4. 모집 지역을 적어 주세요. 예) 진주시 가좌동'); return; }

    var now = new Date().toISOString();
    var payload = {
      brandName: brandName,
      industry: industry,
      region: region,
      fee: els.frFee.value.trim(),
      totalCost: els.frTotalCost.value.trim(),
      condition: els.frCondition.value.trim(),
      recruit: els.frRecruit.value.trim(),
      status: fstate.status,
      desc: els.frDesc.value.trim(),
      photo: fstate.photo,
      updatedAt: now
    };
    // 🔒 비공개 3필드 — 공개 payload(franchise)에는 섞지 않고 따로 전달·보관한다.
    var privPayload = collectFrPrivate();
    var editing = !!fstate.editingId;
    var prevItem = null;
    if (editing) {
      for (var i = 0; i < fstate.list.length; i++) {
        if (fstate.list[i].id === fstate.editingId) { prevItem = fstate.list[i]; break; }
      }
      if (!prevItem) {
        showToast('수정할 가맹 모집 글을 찾지 못했어요. 목록을 새로 불러올게요.');
        resetFrForm();
        refreshFranchiseAdmin();
        return;
      }
    }

    var afterSave = function (savedPub, savedPriv) {
      var list = fstate.list.slice();
      var at = -1;
      for (var k = 0; k < list.length; k++) { if (list[k].id === savedPub.id) { at = k; break; } }
      if (at === -1) list.push(savedPub); else list[at] = savedPub;
      fstate.list = list;
      try { S.saveFranchise(list); } catch (e) { /* ignore */ }
      fstate.privateMap[savedPub.id] = S.sanitizeFranchisePrivate(savedPriv);
      S.saveFranchisePrivate(fstate.privateMap);
      resetFrForm();
      refreshFranchiseAdmin();
      showToast(S.esc(savedPub.id) + (editing ? ' 가맹 모집글 수정 내용을 저장했어요.' : ' 가맹 모집글을 등록했어요!') +
        ' <a href="../franchise/?open=' + encodeURIComponent(savedPub.id) + '" target="_blank" rel="noopener">가맹 게시판에서 보기 →</a>', true);
      scrollToFrList();
    };

    var dbOn = !!(S.dbEnabled && S.dbEnabled());
    var key = S.getAdminKey();

    if (dbOn && key) {
      var dbItem = editing
        ? Object.assign({}, prevItem, payload, privPayload, { id: prevItem.id })
        : Object.assign({ id: S.nextFranchiseId(fstate.list), createdAt: now }, payload, privPayload);
      els.frSubmitBtn.disabled = true;
      S.dbSaveFranchise(dbItem, key).then(function (res) {
        var saved = res && res.franchise ? res.franchise : null;
        if (!saved) {
          var e = new Error('저장 결과를 읽지 못했습니다.');
          e.code = 'BAD_RESPONSE';
          throw e;
        }
        afterSave(saved, (res && res.private) || privPayload);
        setFrDbSub('구글 시트에 저장됨 · ' + fstate.list.length + '건');
      }).catch(function (err) {
        if (err && err.code === 'UNKNOWN_ACTION') {
          // 아직 새 버전 배포 전 → 이 기기에만 저장하고 안내
          var pub = S.sanitizeFranchise(Object.assign({}, dbItem, privPayload));
          if (pub) {
            afterSave(pub, privPayload);
          } else {
            showToast('저장하지 못했어요. 입력 내용을 확인해 주세요.');
          }
          setFrDbSub('가맹 모집 DB(새 버전) 배포 전이라 이 기기에만 저장했어요.');
          return;
        }
        showToast(S.esc(S.dbErrorText(err)));
      }).then(function () {
        els.frSubmitBtn.disabled = false;
      });
      return;
    }

    // 로컬 저장 모드
    var id = editing ? prevItem.id : S.nextFranchiseId(fstate.list);
    var item = Object.assign(
      editing ? { id: id, createdAt: prevItem.createdAt } : { id: id, createdAt: now },
      payload, privPayload
    );
    var pubSaved = S.sanitizeFranchise(item);
    afterSave(pubSaved, privPayload);
  }

  function toggleFrStatus(id) {
    var f = null;
    for (var i = 0; i < fstate.list.length; i++) {
      if (fstate.list[i].id === id) { f = fstate.list[i]; break; }
    }
    if (!f) return;
    var next = f.status === 'closed' ? 'open' : 'closed';
    var done = function (msg) {
      if (fstate.editingId === id) { fstate.status = next; syncPicks(els.frStatusChips, 'data-frstatus', next); }
      renderFranchiseList();
      showToast(msg);
    };
    var dbOn = !!(S.dbEnabled && S.dbEnabled());
    var key = S.getAdminKey();

    if (dbOn && key) {
      // 공개 필드만 보내 부분 수정 → 서버가 사진·비공개 3필드 등 기존 값 유지
      S.dbSaveFranchise({ id: f.id, status: next, updatedAt: new Date().toISOString() }, key).then(function (res) {
        var saved = (res && res.franchise) || S.sanitizeFranchise(Object.assign({}, f, { status: next }));
        for (var k = 0; k < fstate.list.length; k++) { if (fstate.list[k].id === id) { fstate.list[k] = saved; break; } }
        try { S.saveFranchise(fstate.list); } catch (e) { /* ignore */ }
        if (res && res.private) { fstate.privateMap[id] = S.sanitizeFranchisePrivate(res.private); S.saveFranchisePrivate(fstate.privateMap); }
        done(next === 'closed' ? '마감으로 내렸어요. 가맹 게시판에도 바로 반영됩니다.' : '모집중으로 되돌렸어요. 가맹 게시판에도 바로 반영됩니다.');
      }).catch(function (err) {
        if (err && err.code === 'UNKNOWN_ACTION') {
          f.status = next;
          f.updatedAt = new Date().toISOString();
          try { S.saveFranchise(fstate.list); } catch (e) { /* ignore */ }
          done(next === 'closed' ? '마감으로 내렸어요. (이 기기 저장)' : '모집중으로 되돌렸어요. (이 기기 저장)');
          return;
        }
        showToast(S.esc(S.dbErrorText(err)));
      });
      return;
    }

    f.status = next;
    f.updatedAt = new Date().toISOString();
    try { S.saveFranchise(fstate.list); } catch (e) { showToast(quotaText(e)); return; }
    done(next === 'closed' ? '마감으로 내렸어요. 가맹 게시판에도 바로 반영됩니다.' : '모집중으로 되돌렸어요. 가맹 게시판에도 바로 반영됩니다.');
  }

  function removeFranchise(id) {
    var f = null;
    for (var i = 0; i < fstate.list.length; i++) {
      if (fstate.list[i].id === id) { f = fstate.list[i]; break; }
    }
    if (!f) return;
    if (!window.confirm('‘' + (f.brandName || '가맹 모집 글') + '’ 가맹 모집 글을 삭제할까요?\n삭제한 글은 되돌릴 수 없어요.')) return;

    var afterDelete = function () {
      fstate.list = fstate.list.filter(function (x) { return x.id !== id; });
      try { S.saveFranchise(fstate.list); } catch (e) { /* ignore */ }
      delete fstate.privateMap[id];
      S.saveFranchisePrivate(fstate.privateMap);
      if (fstate.editingId === id) resetFrForm();
      renderFranchiseList();
      if (fstate.tab === 'franchise' && els.countPill) els.countPill.textContent = '가맹 ' + fstate.list.length + '건';
      showToast('가맹 모집 글을 삭제했어요.');
    };

    var dbOn = !!(S.dbEnabled && S.dbEnabled());
    var key = S.getAdminKey();
    if (dbOn && key) {
      S.dbDeleteFranchise(id, key).then(afterDelete).catch(function (err) {
        if (err && err.code === 'UNKNOWN_ACTION') {
          afterDelete();
          showToast('가맹 모집 DB(새 버전) 배포 전이라 이 기기에서만 삭제했어요.');
          return;
        }
        showToast(S.esc(S.dbErrorText(err)));
      });
      return;
    }
    afterDelete();
  }

  function frItemHTML(f) {
    var st = S.frStatusMeta(f.status);
    var photo = S.safePhoto(f.photo);
    var title = S.esc(f.brandName || '브랜드명 없음');
    var meta = [f.industry, f.region, f.id].filter(Boolean).map(S.esc).join(' · ');
    var price = [f.fee, f.totalCost].filter(Boolean).map(S.esc).join(' · ') || '가맹비 문의';
    var p = fstate.privateMap[f.id];
    var pRows = [];
    if (p) {
      if (p.managerName) pRows.push('<li class="pv-row"><span class="pv-k">담당자</span><span class="pv-v">' + S.esc(p.managerName) + '</span></li>');
      if (p.managerPhone) pRows.push('<li class="pv-row"><span class="pv-k">담당자 연락처</span><span class="pv-v">' + S.esc(p.managerPhone) + '</span></li>');
      if (p.memo) pRows.push('<li class="pv-row"><span class="pv-k">협의 메모</span><span class="pv-v pv-memo">' + S.esc(p.memo) + '</span></li>');
    }
    var tel = p ? phoneHref(p.managerPhone) : '';
    var priv = p && S.hasFranchisePrivateInfo(p) ? (
      '<div class="a-priv">' +
        '<div class="a-priv-head"><span class="a-lock">🔒 비공개</span><span class="a-lock-sub">손님 화면 비노출</span></div>' +
        '<ul class="pv-list">' + pRows.join('') + '</ul>' +
        (tel ? '<div class="pv-links">' +
          '<a class="pv-link pv-tel" href="tel:' + tel + '">' + S.icon('phone') + '<span>담당자 전화</span></a>' +
          '<a class="pv-link pv-sms" href="sms:' + tel + '">' + S.icon('sms') + '<span>담당자 문자</span></a>' +
        '</div>' : '') +
      '</div>') : '';
    var isClosed = f.status === 'closed';

    return '' +
      '<article class="a-item' + (fstate.editingId === f.id ? ' is-editing' : '') + '" data-id="' + S.esc(f.id) + '">' +
        '<div class="a-thumb" style="--c1:#0B2545;--c2:#16508f">' +
          (photo ? '<img src="' + photo + '" alt="">' : S.icon('shop')) +
        '</div>' +
        '<div class="a-info">' +
          '<div class="a-badges">' +
            '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
            '<span class="badge bd-fr">가맹 모집</span>' +
          '</div>' +
          '<h3 class="a-title">' + title + '</h3>' +
          '<p class="a-meta">' + meta + '</p>' +
          '<p class="a-price">' + price + '</p>' +
        '</div>' +
        priv +
        '<div class="a-actions">' +
          '<button type="button" data-fact="edit">수정</button>' +
          '<button type="button" data-fact="toggle" class="' + (isClosed ? 'act-unhide' : '') + '">' + (isClosed ? '모집중으로 되돌리기' : '마감으로 내리기') + '</button>' +
          '<a class="act-view" href="../franchise/?open=' + encodeURIComponent(f.id) + '" target="_blank" rel="noopener">가맹 게시판에서 보기</a>' +
          '<button type="button" data-fact="delete" class="act-del">삭제</button>' +
        '</div>' +
      '</article>';
  }

  function renderFranchiseList() {
    if (!els.frAdminList) return;
    var list = (fstate.list || []).slice().sort(S.byNewest);
    if (els.frCount) els.frCount.textContent = '(' + list.length + '건)';
    if (fstate.tab === 'franchise' && els.countPill) els.countPill.textContent = '가맹 ' + list.length + '건';
    if (!list.length) {
      els.frAdminList.innerHTML = '<p class="a-empty">아직 등록된 가맹 모집 글이 없어요.<br>위에서 첫 가맹 모집 글을 올려 보세요. 게시판(/franchise/)은 글이 없을 때 ‘모집 준비 중’ 안내를 보여 줍니다.</p>';
      return;
    }
    els.frAdminList.innerHTML = list.map(frItemHTML).join('');
  }

  /* ---------- 들어온 가맹 문의 목록 ---------- */
  function frFmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function frReqHTML(r) {
    var brand = r.brandName ? S.esc(r.brandName) : '일반 문의';
    var tel = phoneHref(r.phone);
    var meta = [r.name, r.phone, r.region].filter(Boolean).map(S.esc).join(' · ');
    return '<article class="frq-item" data-id="' + S.esc(r.id || '') + '">' +
      '<div class="frq-top">' +
        '<span class="frq-brand">' + brand + '</span>' +
        '<span class="frq-time">' + S.esc(frFmtTime(r.createdAt)) + '</span>' +
      '</div>' +
      '<p class="frq-name">' + meta + '</p>' +
      (r.memo ? '<p class="frq-memo">' + S.esc(r.memo) + '</p>' : '') +
      (tel ? '<div class="frq-links">' +
        '<a class="frq-tel" href="tel:' + tel + '">전화하기</a>' +
        '<a class="frq-sms" href="sms:' + tel + '">문자하기</a>' +
      '</div>' : '') +
    '</article>';
  }

  function renderFranchiseRequests() {
    if (!els.frReqList) return;
    var dbOn = !!(S.dbEnabled && S.dbEnabled());
    var useDb = dbOn && fstate.reqDbOk === true;
    var arr = useDb ? (fstate.dbRequests || []) : S.loadFranchiseRequests();
    arr = arr.slice().sort(function (a, b) {
      var x = String(a && a.createdAt || ''), y = String(b && b.createdAt || '');
      if (x === y) return 0;
      return x < y ? 1 : -1;
    });
    if (els.frReqCount) els.frReqCount.textContent = '(' + arr.length + '건)';
    if (!arr.length) {
      els.frReqList.innerHTML = '<p class="a-empty">아직 들어온 가맹 문의가 없어요.<br>손님이 /franchise/ 문의 폼을 보내면 이곳에 바로 보입니다.</p>';
      return;
    }
    els.frReqList.innerHTML = arr.map(frReqHTML).join('');
  }

  function loadFranchiseRequests(announce) {
    if (!els.frReqList) return Promise.resolve();
    renderFranchiseRequests();
    if (!(S.dbEnabled && S.dbEnabled())) return Promise.resolve();
    var key = S.getAdminKey();
    if (!key || fstate.reqLoading) return Promise.resolve();
    fstate.reqLoading = true;
    return S.dbFetchFranchiseRequests(key).then(function (arr) {
      fstate.reqDbOk = true;
      fstate.dbRequests = arr || [];
      if (els.frReqStatus) els.frReqStatus.textContent = '구글 시트에서 ' + fstate.dbRequests.length + '건 불러옴';
      renderFranchiseRequests();
      if (announce) showToast('가맹 문의 ' + fstate.dbRequests.length + '건을 불러왔어요.');
    }).catch(function (err) {
      var code = err && err.code;
      if (code === 'UNKNOWN_ACTION') {
        fstate.reqDbOk = false;
        if (els.frReqStatus) els.frReqStatus.textContent = '가맹 문의 DB(새 버전) 배포 전이라 이 기기에 저장된 문의만 보입니다.';
      } else if (code === 'ADMIN_DENIED' || code === 'ADMIN_REQUIRED') {
        if (els.frReqStatus) els.frReqStatus.textContent = '관리자 인증이 필요합니다.';
      } else {
        if (els.frReqStatus) els.frReqStatus.textContent = '가맹 문의를 불러오지 못했어요: ' + S.dbErrorText(err);
      }
      renderFranchiseRequests();
      if (announce) showToast('가맹 문의를 불러오지 못했어요.');
    }).then(function () { fstate.reqLoading = false; });
  }

  function showToast(html, isHtml) {
    var t = els.toast;
    if (isHtml) t.innerHTML = html;
    else t.textContent = html;
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3600);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
