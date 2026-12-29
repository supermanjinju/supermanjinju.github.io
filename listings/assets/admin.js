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
    category: 'room', status: 'new', photo: null, editingId: null,
    privateMap: {}, unlocked: false, uiReady: false, privateFresh: false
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

  function init() {
    els = {
      form: $('listingForm'),
      editBanner: $('editBanner'),
      editIdText: $('editIdText'),
      photoInput: $('photoInput'),
      photoAddBtn: $('photoAddBtn'),
      photoPreview: $('photoPreview'),
      photoImg: $('photoImg'),
      photoChange: $('photoChange'),
      photoRemove: $('photoRemove'),
      catChips: $('catChips'),
      statusChips: $('statusChips'),
      fTitle: $('fTitle'),
      fRegion: $('fRegion'),
      fId: $('fId'),
      fPriceTop: $('fPriceTop'),
      fPriceSub: $('fPriceSub'),
      fArea: $('fArea'),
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
    state.photo = null;
    if (els.toast) els.toast.hidden = true;
    if (els.navDrawer) els.navDrawer.hidden = true;
    document.documentElement.classList.remove('nav-open', 'lock-sheet-open');
    if (state.uiReady) {
      try { resetForm(); } catch (e) { /* ignore */ }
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

    // 사진 선택
    els.photoAddBtn.addEventListener('click', function () { els.photoInput.click(); });
    els.photoChange.addEventListener('click', function () { els.photoInput.click(); });
    els.photoRemove.addEventListener('click', function () {
      state.photo = null;
      renderPhoto();
    });
    els.photoInput.addEventListener('change', function () {
      var file = els.photoInput.files && els.photoInput.files[0];
      if (!file) return;
      els.photoAddBtn.disabled = true;
      compressImage(file).then(function (data) {
        state.photo = data;
        renderPhoto();
      }).catch(function (err) {
        showToast(err && err.message ? err.message : '사진을 불러오지 못했어요. 다른 사진으로 다시 시도해 주세요.');
      }).then(function () {
        els.photoAddBtn.disabled = false;
        els.photoInput.value = '';
      });
    });

    // 입력 중 오류 표시 해제
    ['fTitle', 'fRegion', 'fPriceTop', 'fPriceSub', 'fArea', 'fFloor'].forEach(function (id) {
      els[id].addEventListener('input', function () {
        els[id].classList.remove('is-error');
      });
    });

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
    if (hint) hint.textContent = '올린 사진은 폰에서 자동으로 줄여 압축되어 구글 시트에 저장됩니다.';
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

  function renderPhoto() {
    if (state.photo) {
      els.photoAddBtn.hidden = true;
      els.photoPreview.hidden = false;
      els.photoImg.src = state.photo;
    } else {
      els.photoAddBtn.hidden = false;
      els.photoPreview.hidden = true;
      els.photoImg.removeAttribute('src');
    }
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
      area: els.fArea.value.trim(),
      floorDir: els.fFloor.value.trim(),
      status: state.status,
      desc: els.fDesc.value.trim(),
      photo: state.photo,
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
      els.submitBtn.disabled = true;
      S.dbSaveListing(dbItem, key).then(function (res) {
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
      });
      return;
    }

    if (editing) {
      var merged = Object.assign({}, prevItem, payload);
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

  function scrollToList() {
    if (els.myList && els.myList.scrollIntoView) {
      els.myList.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function resetForm() {
    state.editingId = null;
    state.category = 'room';
    state.status = 'new';
    state.photo = null;

    els.form.reset();
    ['fTitle', 'fRegion', 'fPriceTop', 'fPriceSub', 'fArea', 'fFloor', 'fDesc'].forEach(function (id) {
      els[id].classList.remove('is-error');
    });
    els.fId.value = S.nextId(S.load());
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
    state.photo = S.safePhoto(item.photo);

    els.fTitle.value = item.title;
    els.fRegion.value = item.region;
    els.fId.value = item.id;
    els.fPriceTop.value = item.priceTop;
    els.fPriceSub.value = item.priceSub;
    els.fArea.value = item.area;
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
    var st = S.statusMeta(l.status);
    var photo = S.safePhoto(l.photo) || (l.sample ? S.safeImage(l.image) : '');
    var title = S.esc(l.title || '제목 없음');
    var meta = [c.label, l.region, l.id].filter(Boolean).map(S.esc).join(' · ');
    var price = [l.priceTop, l.priceSub].filter(Boolean).map(S.esc).join(' · ') || '가격 문의';
    var isDone = l.status === 'done';
    var priv = state.privateMap[l.id];
    var unitNo = priv && priv.unitNo ? priv.unitNo : '';

    return '' +
      '<article class="a-item' + (state.editingId === l.id ? ' is-editing' : '') + '" data-id="' + S.esc(l.id) + '">' +
        '<div class="a-thumb" style="--c1:' + c.c1 + ';--c2:' + c.c2 + '">' +
          (photo ? '<img src="' + photo + '" alt="">' : S.icon(c.icon)) +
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
    els.countPill.textContent = '매물 ' + data.length + '건';
    els.myCount.textContent = '(' + data.length + '건)';

    if (!data.length) {
      els.adminList.innerHTML = '<p class="a-empty">아직 등록된 매물이 없어요.<br>위에서 첫 매물을 등록해 보세요. ‘예시 초기화’로 예시 6건을 되살릴 수도 있어요.</p>';
      return;
    }
    els.adminList.innerHTML = data.map(itemHTML).join('');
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
