/* ==========================================================================
   지난 소식 보관함 — FAQ형 접이식 아코디언
   · 서버 HTML의 카드(<a class="archive-card">…)는 그대로 두고, 화면에서만
     같은 내용을 옮겨 담아 접습니다(텍스트·링크 노드 이동만 하며 삭제하지 않음).
   · 기본 상태: 전부 접힘. 버튼 클릭/Enter/Space로 여러 날짜를 동시에 열고 닫습니다.
   · 매일 아침 새 날짜가 <li><a class="archive-card">…</a></li> 형식으로
     앞에 추가되어도 이 스크립트가 자동으로 아코디언으로 바꿉니다.
   ========================================================================== */
(function () {
  'use strict';

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /* 날짜 노드(12월 / 31 / 목요일 / 2026)는 그대로 두고 글자만
     "2026.12.31(목)" 순서로 다듬습니다. (연·월·일·요일 정보 모두 유지) */
  function formatDateBadge(node) {
    var y = node.querySelector('.archive-card-year');
    var m = node.querySelector('.archive-card-month');
    var d = node.querySelector('.archive-card-day');
    var w = node.querySelector('.archive-card-dow');
    if (!y || !m || !d || !w) return;
    var yy = (y.textContent.match(/\d{4}/) || [''])[0];
    var mm = parseInt(m.textContent, 10);
    var dd = parseInt(d.textContent, 10);
    var dow = w.textContent.trim().charAt(0);
    if (!yy || isNaN(mm) || isNaN(dd) || !dow) return;
    y.textContent = yy + '.';
    m.textContent = pad2(mm) + '.';
    d.textContent = pad2(dd);
    w.textContent = '(' + dow + ')';
    /* 화면 순서(연·월·일·요일)와 DOM 읽기 순서를 같게 노드 순서만 옮깁니다. */
    node.appendChild(y);
    node.appendChild(m);
    node.appendChild(d);
    node.appendChild(w);
  }

  function enhance(link, idx) {
    if (!link || link.getAttribute('data-acc-ready') === '1') return;
    var dateNode = link.querySelector('.archive-card-date');
    var body = link.querySelector('.archive-card-body');
    if (!dateNode || !body) return;
    var h3 = body.querySelector('h3');
    if (!h3) return;

    var href = link.getAttribute('href');
    formatDateBadge(dateNode);

    var card = document.createElement('article');
    card.className = 'archive-card brief-acc archive-acc';
    card.setAttribute('data-acc-ready', '1');

    var heading = document.createElement('h3');
    heading.className = 'brief-acc-h';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'brief-acc-toggle';
    btn.id = 'archive-acc-btn-' + idx;
    btn.setAttribute('aria-expanded', 'false');
    var bodyId = 'archive-acc-body-' + idx;
    btn.setAttribute('aria-controls', bodyId);

    var row = document.createElement('span');
    row.className = 'brief-acc-row';
    row.appendChild(dateNode);
    var icon = document.createElement('span');
    icon.className = 'brief-acc-icon';
    icon.setAttribute('aria-hidden', 'true');
    row.appendChild(icon);
    btn.appendChild(row);

    var title = document.createElement('span');
    title.className = 'brief-acc-title';
    while (h3.firstChild) title.appendChild(h3.firstChild);
    btn.appendChild(title);
    heading.appendChild(btn);

    var panel = document.createElement('div');
    panel.className = 'brief-acc-body archive-acc-body';
    panel.id = bodyId;
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-labelledby', btn.id);

    /* 본문의 나머지(기준 시각 kicker, 카테고리 목록, 더보기 문구)를 그대로 옮깁니다. */
    var more = body.querySelector('.archive-card-more');
    while (body.firstChild) panel.appendChild(body.firstChild);
    if (more) {
      var moreLink = document.createElement('a');
      moreLink.className = 'archive-card-more';
      if (href) moreLink.setAttribute('href', href);
      while (more.firstChild) moreLink.appendChild(more.firstChild);
      panel.appendChild(moreLink);
    }

    card.appendChild(heading);
    card.appendChild(panel);
    link.parentNode.replaceChild(card, link);

    btn.addEventListener('click', function () {
      var open = card.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      /* 열린 카드의 본문은 DOM에 그대로 두고 CSS로만 보여 줍니다. */
    });
  }

  function init() {
    var cards = document.querySelectorAll('.archive-list > li > .archive-card');
    for (var i = 0; i < cards.length; i++) enhance(cards[i], i + 1);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
