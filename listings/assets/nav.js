/* 슈퍼맨 매물판 · 헤더 돋보기(검색 드로어) & 삼선(≡) 메뉴 드로어
   index.html · request.html · admin.html 공통 */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  ready(function () {
    var page = document.body.getAttribute('data-page') || 'inner';
    var searchBtn = document.getElementById('searchToggleBtn');
    var menuBtn = document.getElementById('menuToggleBtn');
    var searchDrawer = document.getElementById('searchDrawer');
    var searchForm = document.getElementById('searchDrawerForm');
    var searchInput = document.getElementById('sdq');
    var navDrawer = document.getElementById('navDrawer');
    var navPanel = document.getElementById('navPanel');
    var navClose = document.getElementById('navCloseBtn');

    function isOpen(el) { return !!(el && !el.hidden); }

    function openSearch() {
      closeNav(false);
      if (!searchDrawer) return;
      searchDrawer.hidden = false;
      if (searchBtn) searchBtn.setAttribute('aria-expanded', 'true');
      if (searchInput) {
        searchInput.value = '';
        try { searchInput.focus({ preventScroll: true }); } catch (e) { searchInput.focus(); }
      }
    }

    function closeSearch(refocus) {
      if (!isOpen(searchDrawer)) return;
      searchDrawer.hidden = true;
      if (searchBtn) {
        searchBtn.setAttribute('aria-expanded', 'false');
        if (refocus) searchBtn.focus();
      }
    }

    function openNav() {
      closeSearch(false);
      if (!navDrawer) return;
      navDrawer.hidden = false;
      document.documentElement.classList.add('nav-open');
      if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
      if (navClose) {
        try { navClose.focus({ preventScroll: true }); } catch (e) { navClose.focus(); }
      }
    }

    function closeNav(refocus) {
      if (!isOpen(navDrawer)) return;
      navDrawer.hidden = true;
      document.documentElement.classList.remove('nav-open');
      if (menuBtn) {
        menuBtn.setAttribute('aria-expanded', 'false');
        if (refocus) menuBtn.focus();
      }
    }

    if (searchBtn) {
      searchBtn.addEventListener('click', function () {
        if (isOpen(searchDrawer)) closeSearch(true);
        else openSearch();
      });
    }
    if (menuBtn) {
      menuBtn.addEventListener('click', function () {
        if (isOpen(navDrawer)) closeNav(true);
        else openNav();
      });
    }
    if (navClose) navClose.addEventListener('click', function () { closeNav(true); });
    if (navDrawer) {
      navDrawer.addEventListener('click', function (e) {
        if (e.target.closest('[data-nav-close]')) closeNav(true);
      });
    }

    /* 검색 실행
       - index.html: 슈퍼맨 간편검색(#q)에 연동 → 즉시 필터링 + 매물 목록으로 스크롤
       - request.html · admin.html: index.html?q=검색어 로 이동 */
    function goSearch(raw) {
      var v = String(raw == null ? '' : raw).trim();
      var q = document.getElementById('q');
      if ((page === 'index' || document.getElementById('searchForm')) && q) {
        q.value = v;
        q.dispatchEvent(new Event('input', { bubbles: true }));
        closeSearch(false);
        var list = document.getElementById('listings');
        if (list && list.scrollIntoView) list.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      window.location.href = 'index.html' + (v ? '?q=' + encodeURIComponent(v) : '');
    }

    if (searchForm) {
      searchForm.addEventListener('submit', function (e) {
        e.preventDefault();
        goSearch(searchInput ? searchInput.value : '');
      });
    }
    if (searchDrawer) {
      searchDrawer.addEventListener('click', function (e) {
        var chip = e.target.closest('.sd-chip');
        if (!chip) return;
        if (searchInput) searchInput.value = chip.getAttribute('data-q') || chip.textContent;
        goSearch(chip.getAttribute('data-q') || chip.textContent);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (isOpen(navDrawer)) { closeNav(true); return; }
        if (isOpen(searchDrawer)) { closeSearch(true); return; }
      }
      if (e.key === 'Tab' && isOpen(navDrawer) && navPanel) {
        var f = navPanel.querySelectorAll('a[href], button, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        var first = f[0];
        var last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !navPanel.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    /* 검색 드로어 바깥(헤더 밖) 클릭 시 닫기 */
    document.addEventListener('click', function (e) {
      if (!isOpen(searchDrawer)) return;
      if (e.target.closest('.site-head')) return;
      closeSearch(false);
    });
  });
})();
