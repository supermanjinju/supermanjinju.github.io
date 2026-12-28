/* 슈퍼맨 매물 등록 창 · 대표님 전용 (admin.html) */
(function () {
  'use strict';

  var S = window.SupermanStore;
  var state = { category: 'room', status: 'new', photo: null, editingId: null };
  var els = {};
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }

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
      submitBtn: $('submitBtn'),
      cancelWrap: $('cancelWrap'),
      cancelEditBtn: $('cancelEditBtn'),
      myList: $('myList'),
      myCount: $('myCount'),
      adminList: $('adminList'),
      resetBtn: $('resetBtn'),
      countPill: $('countPill'),
      toast: $('toast')
    };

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
      if (!window.confirm('등록한 매물을 모두 지우고 예시 6건으로 되돌릴까요?\n이 작업은 되돌릴 수 없어요.')) return;
      try {
        S.resetSamples();
      } catch (err) {
        showToast(quotaText(err));
        return;
      }
      resetForm();
      refreshAdmin();
      showToast('예시 6건으로 초기화했어요.');
    });

    // 다른 탭에서 바뀐 내용 반영
    window.addEventListener('storage', function (e) {
      if (e.key === S.KEY) refreshAdmin();
    });
    window.addEventListener('pageshow', function (e) {
      if (e.persisted) refreshAdmin();
    });

    resetForm();
    refreshAdmin();
  }

  function quotaText(err) {
    if (err && err.code === 'STORAGE_FULL') {
      return '이 기기 저장 공간이 가득 찼어요. 사진이 큰 매물을 줄이거나 예시 초기화 후 다시 시도해 주세요.';
    }
    return '저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.';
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

  /* 사진 리사이즈·압축 → DataURL (최대 1000px, JPEG, 약 260KB 이하로 반복 압축) */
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
          var MAX = 1000;
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          if (!w || !h) throw new Error('사진 크기를 읽지 못했어요.');
          var scale = Math.min(1, MAX / w, MAX / h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          var q = 0.78;
          var data = canvas.toDataURL('image/jpeg', q);
          while (data.length > 260000 && q > 0.42) {
            q -= 0.08;
            data = canvas.toDataURL('image/jpeg', q);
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

    var savedId = '';
    if (state.editingId) {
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
      var prev = data[idx];
      var merged = Object.assign({}, prev, payload);
      data[idx] = merged;
      try {
        S.save(data);
      } catch (err) {
        data[idx] = prev;
        showToast(quotaText(err));
        return;
      }
      savedId = merged.id;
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
      data.push(item);
      try {
        S.save(data);
      } catch (err) {
        showToast(quotaText(err));
        return;
      }
      savedId = id;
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
    var next = data.filter(function (l) { return l.id !== id; });
    try {
      S.save(next);
    } catch (err) {
      showToast(quotaText(err));
      return;
    }
    if (state.editingId === id) resetForm();
    refreshAdmin();
    showToast('매물을 삭제했어요.');
  }

  function refreshAdmin() {
    renderList();
    if (!state.editingId) els.fId.value = S.nextId(S.load());
  }

  function itemHTML(l) {
    var c = S.catMeta(l.category);
    var st = S.statusMeta(l.status);
    var photo = S.safePhoto(l.photo) || (l.sample ? S.safeImage(l.image) : '');
    var title = S.esc(l.title || '제목 없음');
    var meta = [c.label, l.region, l.id].filter(Boolean).map(S.esc).join(' · ');
    var price = [l.priceTop, l.priceSub].filter(Boolean).map(S.esc).join(' · ') || '가격 문의';
    var isDone = l.status === 'done';

    return '' +
      '<article class="a-item' + (state.editingId === l.id ? ' is-editing' : '') + '" data-id="' + S.esc(l.id) + '">' +
        '<div class="a-thumb" style="--c1:' + c.c1 + ';--c2:' + c.c2 + '">' +
          (photo ? '<img src="' + photo + '" alt="">' : S.icon(c.icon)) +
        '</div>' +
        '<div class="a-info">' +
          '<div class="a-badges">' +
            '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
            (l.sample ? '<span class="badge bd-sample">[예시]</span>' : '') +
          '</div>' +
          '<h3 class="a-title">' + title + '</h3>' +
          '<p class="a-meta">' + meta + '</p>' +
          '<p class="a-price">' + price + '</p>' +
        '</div>' +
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
