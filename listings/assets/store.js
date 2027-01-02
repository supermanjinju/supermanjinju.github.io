/* 슈퍼맨 매물판 · 데이터 저장소 (localStorage 키: superman_listings_v1)
   - 1차 시범 버전: 이 기기(같은 브라우저)에만 저장됩니다.
   - 확정 후 구글 시트 DB로 교체할 때 이 파일의 load/save만 바꾸면 됩니다.
   - 🔒 비공개 관리 정보(ownerName·ownerPhone·unitNo·addressDetail·ownerMemo)는
     공개 캐시(superman_listings_v1)에 절대 넣지 않고, 별도 키(superman_admin_private_v1)에만
     보관합니다. 공개 API(action=list) 응답에도 이 5필드는 내려오지 않습니다. */
(function (global) {
  'use strict';

  var KEY = 'superman_listings_v1';
  var PRIVATE_KEY = 'superman_admin_private_v1';
  /* 🔒 대표님 전용 비공개 관리 필드 5개 — 손님 화면·공개 캐시에서는 사용하지 않는다. */
  var PRIVATE_FIELDS = ['ownerName', 'ownerPhone', 'unitNo', 'addressDetail', 'ownerMemo'];

  /* ================= 가맹점주 모집 게시판 (/franchise/) 저장소 키 =================
     - 공개 캐시: superman_franchise_v1 (공개 13필드만)
     - 🔒 비공개 3필드(브랜드 측 담당자·협의 메모): superman_franchise_admin_private_v1 (관리자 화면 전용)
     - 가맹 문의 접수: superman_franchise_requests_v1 (DB 미연결 시 이 기기 저장용) */
  var FR_KEY = 'superman_franchise_v1';
  var FR_PRIVATE_KEY = 'superman_franchise_admin_private_v1';
  var FR_REQ_KEY = 'superman_franchise_requests_v1';
  var FRANCHISE_PRIVATE_FIELDS = ['managerName', 'managerPhone', 'memo'];

  var CATS = {
    room: {
      key: 'room', label: '경상대 원룸', short: '원룸', tile: '경상대 원룸',
      sub: '원룸 · 1.5룸 · 투룸', c1: '#0B2545', c2: '#1B3A66', icon: 'room'
    },
    shop: {
      key: 'shop', label: '상가 · 점포', short: '상가', tile: '상가 · 점포',
      sub: '1층 상가 · 카페 · 사무실', c1: '#0F4C81', c2: '#1D6BAA', icon: 'shop'
    },
    building: {
      key: 'building', label: '건물 · 다가구', short: '건물', tile: '건물 · 다가구',
      sub: '원룸건물 · 상가주택', c1: '#16697A', c2: '#2A93A6', icon: 'building'
    },
    land: {
      key: 'land', label: '토지 · 공장', short: '토지', tile: '토지 · 공장',
      sub: '토지 · 창고 · 특수물건', c1: '#B5892E', c2: '#D2A446', icon: 'land'
    },
    /* 경매(법원 경매·공매) — 2026-12-30 매물판 필터 칩 '경매'용 분류.
       Apps Script DB v3(CATEGORIES에 'auction' 추가)부터 관리자 화면 등록·저장·조회 그대로 지원. */
    auction: {
      key: 'auction', label: '경매 · 공매', short: '경매', tile: '경매 물건',
      sub: '법원 경매 · 공매', c1: '#0F294D', c2: '#1F4E8C', icon: 'auction'
    }
  };
  var ORDER = ['room', 'shop', 'building', 'land', 'auction'];

  var STATUS = {
    new: { key: 'new', label: '신규', cls: 'st-new' },
    hot: { key: 'hot', label: '급매', cls: 'st-hot' },
    done: { key: 'done', label: '거래완료', cls: 'st-done' }
  };

  /* 가맹 모집 글 상태 — open 모집중 · soon 준비중 · closed 마감 */
  var FR_STATUS = {
    open: { key: 'open', label: '모집중', cls: 'fr-open' },
    soon: { key: 'soon', label: '준비중', cls: 'fr-soon' },
    closed: { key: 'closed', label: '마감', cls: 'fr-closed' }
  };

  var ICONS = {
    room: '<path d="M3 11.2 12 3.8l9 7.4"/><path d="M5.4 9.8v9.7h13.2V9.8"/><path d="M9.8 19.5v-5.2h4.4v5.2"/>',
    shop: '<path d="M4 9.8 5.3 4.3h13.4L20 9.8"/><path d="M4 9.8c0 1.5 1.2 2.7 2.7 2.7s2.7-1.2 2.7-2.7c0 1.5 1.2 2.7 2.7 2.7s2.7-1.2 2.7-2.7c0 1.5 1.2 2.7 2.7 2.7S20 11.3 20 9.8"/><path d="M5.4 13.2v6.3h13.2v-6.3"/><path d="M9.6 19.5v-4h4.8v4"/>',
    building: '<rect x="5" y="3.4" width="14" height="17.1" rx="1.4"/><path d="M8.8 7.4h2.2M13 7.4h2.2M8.8 11.2h2.2M13 11.2h2.2M8.8 15h2.2M13 15h2.2"/><path d="M10.4 20.5v-3h3.2v3"/>',
    land: '<path d="M2.8 19.6 8.6 12.8l4.2 3.8L16.6 11l4.6 8.6Z"/><path d="M17 3.8v6.4"/><path d="M14.3 6.3 17 3.8l2.7 2.5"/>',
    auction: '<path d="m14.5 12.5-8 8a2.12 2.12 0 1 1-3-3l8-8"/><path d="m16 16 6-6"/><path d="m8 8 6-6"/><path d="m9 7 8 8"/><path d="m21 11-8-8"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    sms: '<path d="M4 5.2h16v11.2H9.4L4.8 19.8v-3.4H4Z"/><path d="M8 9.6h8M8 12.4h5.5"/>',
    search: '<circle cx="11" cy="11" r="6.4"/><path d="M15.8 15.8 20.4 20.4"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function icon(name) {
    var body = ICONS[name] || '';
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  /* 경매(auction) 구분 — 법원 경매('court')와 온비드 공매('public')
     · 법원 경매: 사건번호 '타경'·'법원경매'·courtauction → 타일 '경매', 분류 배지 '법원경매' (딥 네이비 #0F294D→#1F4E8C)
     · 온비드 공매: '온비드'·'onbid'·'공매'·물건관리번호(2026-1200-068265 등) → 타일 '공매', 분류 배지 '온비드공매' (딥 틸네이비 #0F3A4D→#1F6E8C)
     (2026-12-30 대표님 지시: "경매는 경매 · 공매는 공매 뜨기") */
  var AUCTION_KINDS = {
    court: { key: 'court', label: '법원경매', tile: '경매', c1: '#0F294D', c2: '#1F4E8C' },
    public: { key: 'public', label: '온비드공매', tile: '공매', c1: '#0F3A4D', c2: '#1F6E8C' }
  };

  /* 경매(auction) 물건 한 건의 구분 판별 — 목록 타일·분류 배지·상세 모달이 모두 이 결과 하나를 쓴다.
     법원 경매 표기(타경·법원경매·대법원·courtauction)가 있으면 'court',
     온비드 공매 표기(온비드·onbid·공매·물건관리번호·2026-1200-068265 형식)가 있으면 'public'.
     auction 이 아닌 매물은 '' (구분 없음). */
  function auctionKind(l) {
    if (!l || l.category !== 'auction') return '';
    var text = [l.title, l.region, l.desc].join(' ');
    var low = text.toLowerCase();
    if (/타경|courtauction|법원\s*경매|대법원/.test(low)) return 'court';
    if (/온비드|onbid|공매|물건관리번호/.test(low) || /\b20\d{2}-\d{4}-\d{3,}\b/.test(text)) return 'public';
    return 'court';
  }

  function auctionMeta(l) {
    var kind = auctionKind(l);
    return kind ? AUCTION_KINDS[kind] : null;
  }

  /* 경매(auction) 타일 전용 — 법봉(gavel) + 받침대(sound block) + 아래 흰색 굵은 '경매' 또는 '공매'
     2027-01-02 대표님 지시("홈페이지에 경매 아이콘 법봉으로 변경해죠"):
     · 법원 경매(court) = 선명한 레드 법봉 (경매 테마색 #DC2626 계열)
       머리 #FF5A5A · 머리 하이라이트 #FFC2C2 · 자루 #EF4444(가운데 #DC2626) · 받침대 위 #FF5A5A / 아래 #DC2626
     · 온비드 공매(public) = 기존 골드 법봉 그대로
       머리 #FFD43B · 자루 #F0C65B · 받침대 위 #FFD43B / 아래 #F0C65B
     같은 법봉 실루엣에 색만 레드/골드로 나눠 40px 안팎의 작은 타일에서도 한눈에 구분된다. */
  var AUCTION_GAVEL_COURT_SVG =
    '<svg class="auction-gavel auction-gavel-court" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">' +
      '<rect x="9" y="54" width="46" height="7" rx="3" fill="#DC2626"/>' +
      '<rect x="19" y="47" width="26" height="7" rx="2" fill="#FF5A5A"/>' +
      '<g transform="translate(21 17) rotate(-45)">' +
        '<rect x="-4" y="5" width="8" height="26" rx="4" fill="#EF4444"/>' +
        '<rect x="-18" y="-9" width="36" height="18" rx="5" fill="#FF5A5A"/>' +
        '<rect x="-15" y="-6.6" width="30" height="3.6" rx="1.8" fill="#FFC2C2"/>' +
        '<rect x="-2.4" y="8" width="4.8" height="20" rx="2.4" fill="#DC2626"/>' +
      '</g>' +
    '</svg>';

  var AUCTION_GAVEL_PUBLIC_SVG =
    '<svg class="auction-gavel auction-gavel-public" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">' +
      '<rect x="9" y="54" width="46" height="7" rx="3" fill="#F0C65B"/>' +
      '<rect x="19" y="47" width="26" height="7" rx="2" fill="#FFD43B"/>' +
      '<g transform="translate(21 17) rotate(-45)">' +
        '<rect x="-4" y="5" width="8" height="26" rx="4" fill="#F0C65B"/>' +
        '<rect x="-18" y="-9" width="36" height="18" rx="5" fill="#FFD43B"/>' +
      '</g>' +
    '</svg>';

  function auctionTile(kindKey) {
    var k = AUCTION_KINDS[kindKey] || AUCTION_KINDS.court;
    /* 법원 경매(court)는 레드 법봉, 공매(public)는 골드 법봉 */
    var art = (k.key === 'public') ? AUCTION_GAVEL_PUBLIC_SVG : AUCTION_GAVEL_COURT_SVG;
    return art + '<span class="auction-gavel-label">' + esc(k.tile) + '</span>';
  }

  /* 분류 타일 아이콘 — 경매는 법봉 + '경매'/'공매' 조합, 나머지 분류는 기존 선 아이콘 그대로 */
  function tileIcon(name, kindKey) {
    if (name === 'auction') return auctionTile(kindKey);
    return icon(name);
  }

  function catMeta(key) {
    return CATS[key] || CATS.room;
  }

  function statusMeta(key) {
    return STATUS[key] || STATUS.new;
  }

  function safePhoto(p) {
    return (typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p)) ? p : null;
  }

  /* v4: 매물 사진 최대 5장 — 사진은 Google Drive에 저장되고 서버가 돌려주는 썸네일 주소만 허용한다.
     (upload_photo 가 만드는 https://drive.google.com/thumbnail?id=...&sz=w1200 형태만)
     옛 매물의 data URL 사진(safePhoto)과 함께 사진 주소로 인정한다. */
  var MAX_PHOTOS = 5;
  var DRIVE_PHOTO_RE = /^https:\/\/drive\.google\.com\/thumbnail\?id=[A-Za-z0-9_-]{10,80}&sz=w\d{3,4}$/;
  function safePhotoUrl(p) {
    return (typeof p === 'string' && DRIVE_PHOTO_RE.test(p)) ? p : '';
  }
  function safePhotoSrc(p) {
    return safePhoto(p) || safePhotoUrl(p) || null;
  }
  /* 매물 1건의 사진 목록(최대 5장) — photos 배열이 없으면 옛 단일 photo 1장을 [photo] 로 본다. */
  function photoList(l) {
    var out = [];
    if (l && Object.prototype.toString.call(l.photos) === '[object Array]') {
      for (var i = 0; i < l.photos.length && out.length < MAX_PHOTOS; i++) {
        var s = safePhotoSrc(l.photos[i]);
        if (s) out.push(s);
      }
    }
    if (!out.length) {
      var p = safePhotoSrc(l && l.photo);
      if (p) out.push(p);
    }
    return out;
  }

  /* [예시] 매물 전용 샘플 사진 경로 (사이트 내부 상대경로만 허용) */
  function safeImage(p) {
    return (typeof p === 'string' && /^\.\/assets\/sample\/[a-z0-9._-]+\.(jpe?g|png|webp)$/i.test(p)) ? p : '';
  }

  /* 초기 예시 6건 (원룸 2 · 상가 2 · 건물 1 · 토지 1) — 모두 sample:true 로 [예시] 배지 표시 */
  function seeds() {
    return [
      {
        id: 'SM-2026-001', category: 'room', title: '경상대 정문 도보 3분 신축 풀옵션 원룸',
        region: '진주시 가좌동', priceTop: '보증금 300만원', priceSub: '월세 38만원 / 관리비 5만원',
        area: '23㎡ (7평)', floorDir: '3층 / 남향', status: 'new',
        desc: '경상대 정문까지 도보 3분 거리의 신축 원룸입니다.\n에어컨·세탁기·냉장고·인덕션·붙박이장 풀옵션이며, 채광이 좋고 조용한 골목 안쪽입니다. 즉시 입주 가능합니다.',
        photo: null, image: './assets/sample/sample-01-room-studio.jpg', sample: true,
        createdAt: '2026-12-28T11:40:00+09:00', updatedAt: '2026-12-28T11:40:00+09:00'
      },
      {
        id: 'SM-2026-002', category: 'room', title: '가좌동 조용한 골목 1.5룸 · 투룸',
        region: '진주시 가좌동', priceTop: '보증금 500만원', priceSub: '월세 45만원 / 관리비 5만원',
        area: '33㎡ (10평)', floorDir: '2층 / 동향', status: 'hot',
        desc: '가좌동 주택가 조용한 골목의 1.5룸(투룸형)입니다.\n주방이 분리되어 있고 수납이 넉넉해 1인~2인 거주에 좋습니다. 경상대까지 도보 6분 거리입니다.',
        photo: null, image: './assets/sample/sample-02-room-15room.jpg', sample: true,
        createdAt: '2026-12-28T10:15:00+09:00', updatedAt: '2026-12-28T10:15:00+09:00'
      },
      {
        id: 'SM-2026-003', category: 'shop', title: '가좌동 대학가 1층 코너 상가 점포',
        region: '진주시 가좌동', priceTop: '보증금 2,000만원', priceSub: '월세 120만원 / 관리비 10만원',
        area: '40㎡ (12평)', floorDir: '1층 / 남서향', status: 'new',
        desc: '경상대 정문 대로변 1층 코너 자리의 상가 점포입니다.\n유동인구가 많고 간판 노출이 좋아 카페·분식·편의점 등 다양한 업종에 적합합니다. 주차 1대 협의 가능합니다.',
        photo: null, image: './assets/sample/sample-03-shop-corner.jpg', sample: true,
        createdAt: '2026-12-28T09:30:00+09:00', updatedAt: '2026-12-28T09:30:00+09:00'
      },
      {
        id: 'SM-2026-004', category: 'shop', title: '경상대 인근 카페 · 사무실 승계 점포',
        region: '진주시 가좌동', priceTop: '보증금 1,000만원', priceSub: '월세 85만원 / 관리비 8만원',
        area: '30㎡ (9평)', floorDir: '2층 / 남향', status: 'hot',
        desc: '경상대 인근 2층 점포로 카페·스터디카페·사무실 등으로 이용하기 좋습니다.\n기존 시설 일부 승계가 가능하며, 임대인과 조건 조정이 가능합니다.',
        photo: null, image: './assets/sample/sample-04-shop-cafe.jpg', sample: true,
        createdAt: '2026-12-27T16:20:00+09:00', updatedAt: '2026-12-27T16:20:00+09:00'
      },
      {
        id: 'SM-2026-005', category: 'building', title: '가좌동 원룸형 다가구 건물 매매',
        region: '진주시 가좌동', priceTop: '매매 18억 5,000만원', priceSub: '월세 수입 월 420만원',
        area: '280㎡ (85평)', floorDir: '지하 1층~4층 / 남향', status: 'new',
        desc: '경상대 인근 원룸형 다가구 건물 매매 물건입니다.\n총 12실(원룸 10실·주인세대 2실)로 공실이 적어 수익률이 안정적입니다. 대학가 임대 수요가 꾸준한 자리입니다.',
        photo: null, image: './assets/sample/sample-05-building.jpg', sample: true,
        createdAt: '2026-12-27T11:05:00+09:00', updatedAt: '2026-12-27T11:05:00+09:00'
      },
      {
        id: 'SM-2026-006', category: 'land', title: '진주 혁신도시 인근 창고 · 공장 부지 토지',
        region: '진주시 충무공동 인근', priceTop: '매매 6억 2,000만원', priceSub: '',
        area: '660㎡ (200평)', floorDir: '대지 / 도로 접함', status: 'new',
        desc: '진주 혁신도시 인근 창고·공장 부지로 활용하기 좋은 토지입니다.\n도로와 접해 차량 진출입이 편리하고, 지목 변경 및 건축 상담이 가능합니다.',
        photo: null, image: './assets/sample/sample-06-land.jpg', sample: true,
        createdAt: '2026-12-26T15:45:00+09:00', updatedAt: '2026-12-26T15:45:00+09:00'
      }
    ];
  }

  /* 공개 매물 1건 정리 — 공개 필드만 남기고 비공개 5필드가 섞여 들어와도 버린다. */
  function sanitize(l) {
    if (!l || typeof l !== 'object') return null;
    var id = String(l.id || '').trim();
    if (!id) return null;
    var photos = photoList(l);
    return {
      id: id,
      category: CATS[l.category] ? l.category : 'room',
      title: String(l.title || ''),
      region: String(l.region || ''),
      priceTop: String(l.priceTop || ''),
      priceSub: String(l.priceSub || ''),
      area: String(l.area || ''),
      floorDir: String(l.floorDir || ''),
      status: STATUS[l.status] ? l.status : 'new',
      desc: String(l.desc || ''),
      photo: photos.length ? photos[0] : null,
      photos: photos,
      image: l.sample ? safeImage(l.image) : '',
      sample: !!l.sample,
      createdAt: String(l.createdAt || ''),
      updatedAt: String(l.updatedAt || l.createdAt || '')
    };
  }

  /* 🔒 비공개 관리 정보 5필드만 정리(문자열로) — 관리자 화면 전용, 공개 캐시와 분리된 키에만 저장한다. */
  function sanitizePrivate(v) {
    var o = {};
    for (var i = 0; i < PRIVATE_FIELDS.length; i++) {
      var f = PRIVATE_FIELDS[i];
      o[f] = String((v && v[f] != null) ? v[f] : '').trim();
    }
    return o;
  }

  function hasPrivateInfo(v) {
    if (!v) return false;
    for (var i = 0; i < PRIVATE_FIELDS.length; i++) {
      if (String(v[PRIVATE_FIELDS[i]] == null ? '' : v[PRIVATE_FIELDS[i]]).trim()) return true;
    }
    return false;
  }

  function readRaw() {
    try {
      return global.localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  }

  function writeRaw(str) {
    try {
      global.localStorage.setItem(KEY, str);
    } catch (e) {
      var quota = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
      var err = new Error(quota ? 'STORAGE_FULL' : 'STORAGE_FAIL');
      err.code = quota ? 'STORAGE_FULL' : 'STORAGE_FAIL';
      throw err;
    }
  }

  /* 예전 저장본의 [예시] 매물(sample:true)에 새 샘플 사진 경로를 자동 보강.
     직접 등록한 매물(sample:false)은 절대 건드리지 않는다. */
  function fillSampleImages(list) {
    var map = {};
    seeds().forEach(function (s) { if (s.sample && s.image) map[s.id] = s.image; });
    var changed = false;
    list.forEach(function (l) {
      if (l.sample && !l.image && map[l.id]) {
        l.image = map[l.id];
        changed = true;
      }
    });
    if (changed) { try { writeRaw(JSON.stringify(list)); } catch (e) { /* 저장 불가해도 화면에는 표시 */ } }
    return list;
  }

  function load() {
    var raw = readRaw();
    if (raw != null) {
      try {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          return fillSampleImages(arr.map(sanitize).filter(Boolean));
        }
      } catch (e) { /* 손상된 값은 예시로 복구 */ }
    }
    var s = seeds();
    try { writeRaw(JSON.stringify(s)); } catch (e) { /* 저장 불가해도 화면은 예시로 표시 */ }
    return s;
  }

  function save(arr) {
    writeRaw(JSON.stringify(arr));
  }

  function resetSamples() {
    var s = seeds();
    save(s);
    return s;
  }

  /* ================= 🔒 비공개 관리 정보 전용 저장소 =================
     공개 캐시(superman_listings_v1)와 완전히 분리된 키(superman_admin_private_v1)에만
     매물번호 → { ownerName, ownerPhone, unitNo, addressDetail, ownerMemo } 를 보관한다.
     손님용 매물판(index.html · listings.js)은 이 키를 읽지 않는다. */
  function loadAdminPrivate() {
    var raw = null;
    try { raw = global.localStorage.getItem(PRIVATE_KEY); } catch (e) { raw = null; }
    if (!raw) return {};
    try {
      var obj = JSON.parse(raw);
      var out = {};
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        Object.keys(obj).forEach(function (id) {
          var key = String(id || '').trim();
          if (key) out[key] = sanitizePrivate(obj[id]);
        });
      }
      return out;
    } catch (e) { return {}; }
  }

  function saveAdminPrivate(map) {
    var clean = {};
    if (map && typeof map === 'object') {
      Object.keys(map).forEach(function (id) {
        var key = String(id || '').trim();
        if (key) clean[key] = sanitizePrivate(map[key]);
      });
    }
    try {
      global.localStorage.setItem(PRIVATE_KEY, JSON.stringify(clean));
      return true;
    } catch (e) { return false; }
  }

  function nextId(list) {
    var year = String(new Date().getFullYear());
    var max = 0;
    (list || []).forEach(function (l) {
      var m = new RegExp('^SM-' + year + '-(\\d+)$').exec(String(l && l.id || ''));
      if (m) max = Math.max(max, parseInt(m[1], 10) || 0);
    });
    return 'SM-' + year + '-' + String(max + 1).padStart(3, '0');
  }

  /* "3,000만원" / "1억 2,000만원" / "3천만원" / "5000" → 만원 단위 숫자 */
  function parseWon(text) {
    if (text == null) return 0;
    var s = String(text).replace(/\s+/g, '');
    if (!s) return 0;
    var total = 0;
    var m;
    if ((m = s.match(/([\d,.]+)억/))) total += parseFloat(m[1].replace(/,/g, '')) * 10000;
    s = s.replace(/[\d,.]+억/, '');
    if ((m = s.match(/([\d,.]+)천만/))) total += parseFloat(m[1].replace(/,/g, '')) * 1000;
    s = s.replace(/[\d,.]+천만/, '');
    if ((m = s.match(/([\d,.]+)만/))) {
      total += parseFloat(m[1].replace(/,/g, ''));
    } else if ((m = s.match(/([\d,.]+)천/))) {
      total += parseFloat(m[1].replace(/,/g, '')) * 1000;
    } else if (total === 0) {
      m = s.match(/([\d,.]+)/);
      if (m) total += parseFloat(m[1].replace(/,/g, ''));
    }
    return isNaN(total) ? 0 : total;
  }

  /* 정렬용 가격(만원): 매매·보증금 + 월세 × 100 (환산보증금) */
  function priceKey(l) {
    if (!l) return 0;
    var top = parseWon(l.priceTop);
    var sub = String(l.priceSub || '').split('/')[0] || '';
    var monthly = parseWon(sub);
    return top + monthly * 100;
  }

  function byNewest(a, b) {
    if (a.createdAt === b.createdAt) return 0;
    return a.createdAt < b.createdAt ? 1 : -1;
  }

  /* ================= 구글 시트 실시간 DB (선택) =================
     db-config.js 의 window.SUPERMAN_DB_URL 이 비어 있으면 아래 기능은 모두 꺼져 있고
     지금까지처럼 localStorage만 씁니다. URL이 있으면 시트와 동기화합니다.
     시트: 슈퍼맨부동산_매물판_DB / API: work/superman-listings-apps-script/Code.gs */

  var ADMIN_KEY_LS = 'superman_admin_key_v1';
  var DB_TIMEOUT = 15000;
  var SYNC_GAP = 8000;
  var lastSyncAt = 0;

  function dbError(code, message) {
    var e = new Error(message || code);
    e.code = code;
    return e;
  }

  function dbUrl() {
    var u = (typeof global.SUPERMAN_DB_URL === 'string') ? global.SUPERMAN_DB_URL.trim() : '';
    return /^https?:\/\/[^\s]+$/.test(u) ? u : '';
  }

  function dbEnabled() { return !!dbUrl(); }

  /* 관리자 키는 이 기기의 브라우저에만 저장한다. (코드·저장소에 적지 않음) */
  function getAdminKey() {
    try { return global.localStorage.getItem(ADMIN_KEY_LS) || ''; } catch (e) { return ''; }
  }

  function setAdminKey(k) {
    k = String(k == null ? '' : k).trim();
    try {
      if (k) global.localStorage.setItem(ADMIN_KEY_LS, k);
      else global.localStorage.removeItem(ADMIN_KEY_LS);
      return true;
    } catch (e) { return false; }
  }

  /* GET은 쿼리로, POST는 본문 JSON(text/plain)으로 보낸다 → CORS 프리플라이트 없음 */
  function dbRequest(method, action, params, payload, timeoutMs) {
    var base = dbUrl();
    if (!base) return Promise.reject(dbError('NO_DB_URL', '구글 시트 DB 주소가 설정되지 않았습니다.'));
    if (typeof global.fetch !== 'function') return Promise.reject(dbError('NO_FETCH', '이 브라우저에서는 구글 시트 DB를 쓸 수 없습니다.'));

    var qs = ['action=' + encodeURIComponent(action)];
    if (params) {
      Object.keys(params).forEach(function (k) {
        if (params[k] != null && params[k] !== '') qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
      });
    }
    var url = base + (base.indexOf('?') >= 0 ? '&' : '?') + qs.join('&');
    var opts = { method: method, redirect: 'follow', cache: 'no-store' };
    opts.headers = method === 'POST' ? { 'Content-Type': 'text/plain;charset=utf-8' } : {};
    if (method === 'POST') opts.body = JSON.stringify(payload || {});

    var timer = null;
    var wait = (typeof timeoutMs === 'number' && timeoutMs > 0) ? timeoutMs : DB_TIMEOUT;
    if (global.AbortController) {
      var ctrl = new global.AbortController();
      opts.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, wait);
    }
    var done = function () { if (timer) { clearTimeout(timer); timer = null; } };

    return global.fetch(url, opts).then(function (res) {
      if (!res.ok) throw dbError('HTTP_' + res.status, '구글 시트 DB 응답 오류 (' + res.status + ')');
      return res.text();
    }, function (netErr) {
      var aborted = netErr && netErr.name === 'AbortError';
      throw dbError(aborted ? 'TIMEOUT' : 'NETWORK', aborted
        ? '구글 시트 DB 응답이 늦어지고 있습니다. 잠시 후 다시 시도해 주세요.'
        : '구글 시트 DB에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.');
    }).then(function (text) {
      done();
      var data;
      try { data = JSON.parse(text); } catch (e) { throw dbError('BAD_RESPONSE', '구글 시트 DB 응답을 읽지 못했습니다.'); }
      if (!data || data.ok !== true) {
        var code = (data && data.error) || 'DB_ERROR';
        var err = dbError(code, (data && data.message) || '구글 시트 DB 요청이 실패했습니다.');
        err.data = data;
        throw err;
      }
      return data;
    }, function (err) { done(); throw err; });
  }

  /* 시트의 매물 목록을 받아 이 기기 캐시(localStorage)에 저장하고 돌려준다. */
  function syncListings(force) {
    if (!dbEnabled()) return Promise.resolve(null);
    var now = Date.now();
    if (!force && lastSyncAt && now - lastSyncAt < SYNC_GAP) return Promise.resolve(load());
    return dbRequest('GET', 'list', null).then(function (data) {
      var arr = Array.isArray(data.listings) ? data.listings : [];
      var clean = arr.map(sanitize).filter(Boolean);
      try { writeRaw(JSON.stringify(clean)); } catch (e) { /* 저장 공간이 부족해도 화면 표시는 됨 */ }
      lastSyncAt = Date.now();
      return clean;
    });
  }

  /* 매물 저장(없으면 추가, 있으면 수정) → { listing: 공개 매물, private: 비공개 5필드 }
     서버(save_listing)는 공개 필드만 listing 으로, 비공개 5필드는 private 으로 따로 돌려준다.
     v4: photos 배열에 Drive 사진 URL(없으면 새 base64 data URL)이 섞여 실린다. */
  function dbSaveListing(listing, key) {
    return dbRequest('POST', 'save_listing', null, {
      action: 'save_listing', key: key != null ? key : getAdminKey(), listing: listing
    }, 45000).then(function (data) {
      return { listing: data.listing, private: data.private ? sanitizePrivate(data.private) : null };
    });
  }

  /* v4: 매물 사진 1장을 Google Drive에 올린다 (관리자 키 필요) → { url, fileId }
     dataUrl 은 브라우저에서 줄여 압축한 base64 사진(jpeg·png·webp · 2MB 이하).
     한 장씩 순서대로 호출해 payload 한도·시간 초과를 피한다. */
  function dbUploadPhoto(dataUrl, listingId) {
    return dbRequest('POST', 'upload_photo', null, {
      action: 'upload_photo', key: getAdminKey(), dataUrl: dataUrl, listingId: listingId || ''
    }, 60000).then(function (data) {
      var url = safePhotoUrl(data.url);
      if (!url) throw dbError('BAD_RESPONSE', '사진 주소를 받지 못했습니다. 잠시 후 다시 시도해 주세요.');
      return { url: url, fileId: data.fileId || '' };
    });
  }

  /* 🔒 관리자 키 필요: 비공개 5필드까지 포함한 전체 매물 목록 (action=admin_list) */
  function dbFetchAdminListings(key) {
    return dbRequest('GET', 'admin_list', { key: key != null ? key : getAdminKey() })
      .then(function (data) { return Array.isArray(data.listings) ? data.listings : []; });
  }

  function dbDeleteListing(id, key) {
    return dbRequest('POST', 'delete_listing', null, {
      action: 'delete_listing', key: key != null ? key : getAdminKey(), id: id
    }).then(function (data) { return data.deleted; });
  }

  /* 매물 의뢰 접수(공개) */
  function dbSubmitRequest(rec) {
    return dbRequest('POST', 'submit_request', null, { action: 'submit_request', request: rec });
  }

  /* 의뢰 목록(관리자 키 필요) */
  function dbFetchRequests(key) {
    return dbRequest('GET', 'requests', { key: key != null ? key : getAdminKey() })
      .then(function (data) { return Array.isArray(data.requests) ? data.requests : []; });
  }

  function dbErrorText(err) {
    if (err && err.message && err.message !== err.code) return err.message;
    return '구글 시트 DB 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }

  /* ================= 가맹점주 모집 게시판 (/franchise/) =================
     공개 13필드만 sanitizeFranchise 로 통과시키고, 🔒 비공개 3필드는 별도 키에만 저장한다. */

  function frStatusMeta(key) {
    return FR_STATUS[key] || FR_STATUS.open;
  }

  function sanitizeFranchise(f) {
    if (!f || typeof f !== 'object') return null;
    var id = String(f.id || '').trim();
    if (!id) return null;
    return {
      id: id,
      brandName: String(f.brandName || ''),
      industry: String(f.industry || ''),
      region: String(f.region || ''),
      fee: String(f.fee || ''),
      totalCost: String(f.totalCost || ''),
      condition: String(f.condition || ''),
      recruit: String(f.recruit || ''),
      status: FR_STATUS[f.status] ? f.status : 'open',
      desc: String(f.desc || ''),
      photo: safePhoto(f.photo),
      createdAt: String(f.createdAt || ''),
      updatedAt: String(f.updatedAt || f.createdAt || '')
    };
  }

  function sanitizeFranchisePrivate(v) {
    var o = {};
    for (var i = 0; i < FRANCHISE_PRIVATE_FIELDS.length; i++) {
      var f = FRANCHISE_PRIVATE_FIELDS[i];
      o[f] = String((v && v[f] != null) ? v[f] : '').trim();
    }
    return o;
  }

  function hasFranchisePrivateInfo(v) {
    if (!v) return false;
    for (var i = 0; i < FRANCHISE_PRIVATE_FIELDS.length; i++) {
      if (String(v[FRANCHISE_PRIVATE_FIELDS[i]] == null ? '' : v[FRANCHISE_PRIVATE_FIELDS[i]]).trim()) return true;
    }
    return false;
  }

  function loadFranchise() {
    var raw = null;
    try { raw = global.localStorage.getItem(FR_KEY); } catch (e) { raw = null; }
    if (raw == null) return [];
    try {
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map(sanitizeFranchise).filter(Boolean) : [];
    } catch (e) { return []; }
  }

  function saveFranchise(arr) {
    try {
      global.localStorage.setItem(FR_KEY, JSON.stringify((arr || []).map(sanitizeFranchise).filter(Boolean)));
    } catch (e) {
      var quota = e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
      var err = new Error(quota ? 'STORAGE_FULL' : 'STORAGE_FAIL');
      err.code = quota ? 'STORAGE_FULL' : 'STORAGE_FAIL';
      throw err;
    }
  }

  function loadFranchisePrivate() {
    var raw = null;
    try { raw = global.localStorage.getItem(FR_PRIVATE_KEY); } catch (e) { raw = null; }
    if (!raw) return {};
    try {
      var obj = JSON.parse(raw);
      var out = {};
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        Object.keys(obj).forEach(function (id) {
          var key = String(id || '').trim();
          if (key) out[key] = sanitizeFranchisePrivate(obj[id]);
        });
      }
      return out;
    } catch (e) { return {}; }
  }

  function saveFranchisePrivate(map) {
    var clean = {};
    if (map && typeof map === 'object') {
      Object.keys(map).forEach(function (id) {
        var key = String(id || '').trim();
        if (key) clean[key] = sanitizeFranchisePrivate(map[key]);
      });
    }
    try { global.localStorage.setItem(FR_PRIVATE_KEY, JSON.stringify(clean)); return true; } catch (e) { return false; }
  }

  function nextFranchiseId(list) {
    var year = String(new Date().getFullYear());
    var max = 0;
    (list || []).forEach(function (f) {
      var m = new RegExp('^FR-' + year + '-(\\d+)$').exec(String(f && f.id || ''));
      if (m) max = Math.max(max, parseInt(m[1], 10) || 0);
    });
    return 'FR-' + year + '-' + String(max + 1).padStart(3, '0');
  }

  function loadFranchiseRequests() {
    try {
      var raw = global.localStorage.getItem(FR_REQ_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter(function (r) { return r && typeof r === 'object'; }) : [];
    } catch (e) { return []; }
  }

  function saveFranchiseRequests(arr) {
    try { global.localStorage.setItem(FR_REQ_KEY, JSON.stringify(arr || [])); return true; } catch (e) { return false; }
  }

  /* 공개 가맹 목록 (action=franchise_list) — 공개 13필드만, 이 기기 캐시(FR_KEY)에 저장 */
  function dbFetchFranchiseList() {
    if (!dbEnabled()) return Promise.resolve(null);
    return dbRequest('GET', 'franchise_list', null).then(function (data) {
      var arr = Array.isArray(data.franchises) ? data.franchises : [];
      var clean = arr.map(sanitizeFranchise).filter(Boolean);
      try { global.localStorage.setItem(FR_KEY, JSON.stringify(clean)); } catch (e) { /* 저장 공간이 부족해도 화면 표시는 됨 */ }
      return clean;
    });
  }

  /* 🔒 관리자 키 필요: 비공개 3필드까지 포함한 전체 가맹 목록 (action=admin_franchise_list) */
  function dbFetchAdminFranchise(key) {
    return dbRequest('GET', 'admin_franchise_list', { key: key != null ? key : getAdminKey() })
      .then(function (data) { return Array.isArray(data.franchises) ? data.franchises : []; });
  }

  /* 가맹 모집 글 저장(없으면 추가, 있으면 수정) → { franchise: 공개 글, private: 비공개 3필드 } */
  function dbSaveFranchise(item, key) {
    return dbRequest('POST', 'save_franchise', null, {
      action: 'save_franchise', key: key != null ? key : getAdminKey(), franchise: item
    }).then(function (data) {
      return {
        franchise: data.franchise ? sanitizeFranchise(data.franchise) : null,
        'private': data['private'] ? sanitizeFranchisePrivate(data['private']) : null
      };
    });
  }

  function dbDeleteFranchise(id, key) {
    return dbRequest('POST', 'delete_franchise', null, {
      action: 'delete_franchise', key: key != null ? key : getAdminKey(), id: id
    }).then(function (data) { return data.deleted; });
  }

  /* 가맹 문의 접수 (공개) */
  function dbSubmitFranchiseRequest(rec) {
    return dbRequest('POST', 'submit_franchise_request', null, { action: 'submit_franchise_request', request: rec });
  }

  /* 가맹 문의 목록 (관리자 키 필요) */
  function dbFetchFranchiseRequests(key) {
    return dbRequest('GET', 'franchise_requests', { key: key != null ? key : getAdminKey() })
      .then(function (data) { return Array.isArray(data.requests) ? data.requests : []; });
  }

  global.SupermanStore = {
    KEY: KEY,
    PRIVATE_KEY: PRIVATE_KEY,
    PRIVATE_FIELDS: PRIVATE_FIELDS,
    CATS: CATS,
    ORDER: ORDER,
    STATUS: STATUS,
    PHONE: '01035963787',
    PHONE_TEXT: '010-3596-3787',
    LEGAL: '슈퍼맨 공인중개사 사무소 · 대표 최상진 · 등록번호 제48170-2026-00034호 · 경남 진주시 가좌길 82 (1층) · 010-3596-3787',
    esc: esc,
    icon: icon,
    tileIcon: tileIcon,
    AUCTION_KINDS: AUCTION_KINDS,
    auctionKind: auctionKind,
    auctionMeta: auctionMeta,
    catMeta: catMeta,
    statusMeta: statusMeta,
    safePhoto: safePhoto,
    safePhotoUrl: safePhotoUrl,
    safePhotoSrc: safePhotoSrc,
    photoList: photoList,
    MAX_PHOTOS: MAX_PHOTOS,
    safeImage: safeImage,
    seeds: seeds,
    load: load,
    save: save,
    resetSamples: resetSamples,
    sanitize: sanitize,
    sanitizePrivate: sanitizePrivate,
    hasPrivateInfo: hasPrivateInfo,
    loadAdminPrivate: loadAdminPrivate,
    saveAdminPrivate: saveAdminPrivate,
    nextId: nextId,
    parseWon: parseWon,
    priceKey: priceKey,
    byNewest: byNewest,

    /* 구글 시트 DB (db-config.js 의 SUPERMAN_DB_URL 이 있을 때만 동작) */
    dbEnabled: dbEnabled,
    dbUrl: dbUrl,
    dbRequest: dbRequest,
    dbErrorText: dbErrorText,
    getAdminKey: getAdminKey,
    setAdminKey: setAdminKey,
    syncListings: syncListings,
    dbFetchAdminListings: dbFetchAdminListings,
    dbSaveListing: dbSaveListing,
    dbUploadPhoto: dbUploadPhoto,
    dbDeleteListing: dbDeleteListing,
    dbSubmitRequest: dbSubmitRequest,
    dbFetchRequests: dbFetchRequests,

    /* 가맹점주 모집 게시판 (/franchise/) */
    FR_KEY: FR_KEY,
    FR_PRIVATE_KEY: FR_PRIVATE_KEY,
    FR_REQ_KEY: FR_REQ_KEY,
    FRANCHISE_PRIVATE_FIELDS: FRANCHISE_PRIVATE_FIELDS,
    FR_STATUS: FR_STATUS,
    frStatusMeta: frStatusMeta,
    sanitizeFranchise: sanitizeFranchise,
    sanitizeFranchisePrivate: sanitizeFranchisePrivate,
    hasFranchisePrivateInfo: hasFranchisePrivateInfo,
    loadFranchise: loadFranchise,
    saveFranchise: saveFranchise,
    loadFranchisePrivate: loadFranchisePrivate,
    saveFranchisePrivate: saveFranchisePrivate,
    nextFranchiseId: nextFranchiseId,
    loadFranchiseRequests: loadFranchiseRequests,
    saveFranchiseRequests: saveFranchiseRequests,
    dbFetchFranchiseList: dbFetchFranchiseList,
    dbFetchAdminFranchise: dbFetchAdminFranchise,
    dbSaveFranchise: dbSaveFranchise,
    dbDeleteFranchise: dbDeleteFranchise,
    dbSubmitFranchiseRequest: dbSubmitFranchiseRequest,
    dbFetchFranchiseRequests: dbFetchFranchiseRequests
  };
})(window);
