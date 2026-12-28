# 슈퍼맨 공인중개사 사무소 홈페이지 (AI 검색 노출용 정적 사이트)

비용 0원, 외부 유료 API·자바스크립트 라이브러리 없이 동작하는 정적 홈페이지입니다.

- 확정 공개 주소: **https://supermanjinju.github.io/**
- GitHub 계정: `@supermanjinju`

## 파일 구성

| 파일 | 용도 |
| --- | --- |
| `index.html` | 메인 페이지. 시맨틱 HTML5, 메타·Open Graph·canonical, JSON-LD(`RealEstateAgent` + `FAQPage`), 매물 접수 창구(`#listing-request`) 포함 |
| `styles.css` | 반응형 스타일시트. 외부 CSS 의존성 없음 (Pretendard 웹폰트는 HTML에서 선택 로드) |
| `brief.json` | `#jinju-brief`(진주 · 경상대 오늘의 부동산 소식) 코너와 같은 내용의 구조화 데이터. 매일 아침 브리핑 갱신용 |
| `briefs/index.html` | **지난 소식 보관함** 목록 페이지 (`https://supermanjinju.github.io/briefs/`). 날짜별 카드 최신순, `CollectionPage` JSON-LD |
| `briefs/YYYY-MM-DD.html` | 날짜별 **영구 보관 기사** 페이지. `NewsArticle` JSON-LD, 출처 원문 링크, 보관함·홈 링크, 법정 5종 표시 |
| `briefs/archive.json` | 보관함 목록 JSON (`schema`, `site`, `archiveUrl`, 최신순 `items`: `date`·`title`·`headline`·`url`·`sources`) |
| `preview.html` | CSS를 인라인한 **단일 파일 미리보기**. 이메일·카카오톡·드라이브 공유용 |
| `robots.txt` | 검색엔진·AI 크롤러 허용 및 사이트맵 위치 |
| `sitemap.xml` | 사이트맵 (`https://supermanjinju.github.io/`) |
| `llms.txt` | AI 검색·요약 도구용 공식 사실 요약 |
| `README.md` | 이 안내 문서 |

## GitHub Pages(무료)로 배포하는 방법

1. GitHub 계정 `@supermanjinju`에 **정확히 `supermanjinju.github.io`라는 이름의 Public 저장소**를 만듭니다. (사용자 사이트 주소 `https://supermanjinju.github.io/`가 루트로 열리려면 이 저장소 이름이어야 합니다.)
2. 이 폴더의 파일들을 저장소 **루트**에 올립니다.
3. 저장소 **Settings → Pages → Build and deployment**에서 Source를 `Deploy from a branch`, Branch를 `main / (root)`로 설정합니다.
4. 잠시 후 `https://supermanjinju.github.io/` 에서 사이트가 열리는지 확인합니다.
5. 배포 후 Google Search Console·네이버 서치어드바이저에 사이트와 사이트맵(`https://supermanjinju.github.io/sitemap.xml`)을 등록하면 검색 노출 확인이 빨라집니다.
6. 나중에 소유 도메인을 연결하는 경우(선택): `CNAME` 파일을 추가하고, `index.html`·`robots.txt`·`sitemap.xml`·`llms.txt`·`preview.html`의 주소를 함께 바꿉니다.

## 수정 시 주의사항

- **사실 확인 없이 추가하지 말 것**: 중개사무소 등록번호, 사업자등록번호, 영업시간 확정 표기, 매물 가격, 리뷰·평점, 카카오톡 오픈채팅 주소. 현재 의도적으로 비워 두었으며 푸터·`llms.txt`에 "확인 후 반영 예정"으로만 표시했습니다.
- 시세 수치를 바꿀 때는 반드시 `index.html`(본문·JSON-LD·히어로 카드)과 `llms.txt`를 함께 수정하고, 출처·기준 시점·건수도 같이 맞춥니다.
- FAQ 문답을 바꿀 때는 본문 `<details>`와 JSON-LD `FAQPage`의 문구를 같게 유지합니다.
- 공식 주소를 바꿀 때는 `index.html`의 canonical·`og:url`·JSON-LD(`@id`·`url`), `robots.txt`, `sitemap.xml`, `llms.txt`, `preview.html`을 함께 수정합니다.
- Open Graph 이미지(`og:image`)는 현재 이미지 자산이 없어 넣지 않았습니다. 대표 이미지를 준비하면 절대 URL로 추가하는 것을 권장합니다.

## 매물 접수 창구(`#listing-request`) 관리

집주인·임대인을 위한 접수 코너입니다. 서버·유료 백엔드 없이 동작합니다.

- **입력 항목**: 거래 유형(선택) · 매물 종류(선택) · 매물 위치(필수) · 희망 금액(필수) · 연락처(필수) · 간단 메모(선택) · 개인정보 수집·이용 동의(필수).
- **제출 방법**: 「문자로 접수하기」(`sms:01035963787?body=…`), 「메일로 접수하기」(`mailto:tooga79@naver.com?subject=…&body=…`), 「내용 복사하기」(클립보드 복사), 「전화 접수」( `tel:01035963787`). 입력 내용은 서버에 저장되지 않고 사용자의 문자·메일 앱으로만 전달됩니다.
- 연락처·이메일 상수는 `index.html` 하단 스크립트의 `OFFICE_PHONE` / `OFFICE_EMAIL`에서 바꿉니다.
- **구글 폼 버튼(3번 접수)**: `<!-- GOOGLE-FORM-CTA:START -->` ~ `<!-- GOOGLE-FORM-CTA:END -->` 사이의 버튼 하나만 관리합니다. 현재 공개 응답 링크는 `https://docs.google.com/forms/d/e/1FAIpQLSdK01pa8TEZz_vQGN6uKrsovd94kgV-IcNyT7fhPvw9LDCl6w/viewform`입니다. 폼을 바꾸면 이 `href`와 `llms.txt`의 매물 접수 절을 함께 고칩니다.
- 문의 항목·문구를 바꿨다면 `llms.txt`의 “매물 접수” 절과 `preview.html`도 같이 갱신합니다.

## 매일 아침 브리핑(`#jinju-brief`) 갱신하기

`index.html`의 `<section id="jinju-brief">` 안, `<div class="container">` 바로 아래의 두 주석 사이에 있는 HTML 전체가 하루치 브리핑입니다.

```html
<!-- DAILY-BRIEF:START -->
  … 날짜 배지 + 소식 카드 + 날씨 안내 + 출처·기준일 …
<!-- DAILY-BRIEF:END -->
```

1. `brief.json`의 값(`date`, `dateFullLabel`, `items[]`, `weather`, `footer` 등)을 그날 아침 확인한 사실로 바꿉니다.
2. `<!-- DAILY-BRIEF:START -->` ~ `<!-- DAILY-BRIEF:END -->` 사이를 같은 구조(`brief-heading` → `brief-grid` → `brief-weather` → `brief-foot`)로 다시 씁니다. `<h2 id="brief-title">`의 `id`와 섹션의 `id="jinju-brief"`, `class`는 바꾸지 않습니다.
3. `llms.txt`의 “오늘의 부동산 소식” 절과 `preview.html`을 같이 갱신합니다.
4. 카드의 `brief-source`에는 출처 링크와 조회 시점을, 맨 아래 `brief-foot`에는 기준일과 참고 자료 안내를 남깁니다.
5. **보관함 갱신**: 그날의 `briefs/YYYY-MM-DD.html`을 앞선 날짜 파일(예: `briefs/2026-12-28.html`)을 본떠 새로 만들고(그날 `brief.json`에 있는 검증된 내용만 사용), `briefs/archive.json`의 `items` 맨 앞과 `briefs/index.html`의 카드 목록 맨 앞에 새 날짜를 추가합니다. `sitemap.xml`에 새 URL과 `<lastmod>`를 추가하고, `llms.txt`의 보관함·오늘 소식 영구 기사 주소도 그날 날짜로 바꿉니다. `#jinju-brief` 안의 「지난 소식 보관함 보기 →」 링크(`briefs/`)는 지우지 말고 그대로 둡니다.

- 확인되지 않은 수치·일정은 넣지 말고 “미확인”으로 남깁니다.
- 날짜 배지의 `aria-label`과 `brief-badge-sub`의 기준일도 그날 날짜로 같이 바꿉니다.

## preview.html 다시 만들기

`index.html`이나 `styles.css`를 수정한 뒤 아래 명령으로 인라인 CSS 미리보기를 갱신합니다.

```bash
python3 - <<'PY'
from pathlib import Path
root = Path("sites/superman-realty")
html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "styles.css").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="styles.css">', "<style>\n" + css + "\n</style>")
(root / "preview.html").write_text(html, encoding="utf-8")
PY
```
