# HTML Presentation Support Strategy

## Overview

AI 시대의 프레젠테이션은 정적인 슬라이드 파일에서 실행 가능한 문서(Runtime Document) 형태로 변화하고 있다.

기존 PPT는 사람이 작성하고 발표하는 문서였지만, HTML 기반 프레젠테이션은 AI가 생성하고 수정하며 배포할 수 있는 새로운 표현 방식이 된다.

Presenter는 HTML을 단순 파일 형식으로 지원하는 것이 아니라, Presentation Model의 하나의 출력(Rendering) 대상으로 지원한다.

---

## Design Principle

### Presentation Model First

HTML을 Primary Data Format으로 사용하지 않는다. HTML은 표현 계층(Rendering Layer)으로 취급한다.

```
Presentation State
       |
       v
 Renderer Layer
       |
  +----+----+-----+
  |    |    |     |
Canvas HTML PDF   PPT
```

하나의 Presentation Model에서 다양한 출력 형식을 생성한다.

**핵심 원칙**: Presentation Model은 하나. 표현 방식은 여러 개.

---

## Why HTML Support?

### 1. AI Native Format

AI는 픽셀 기반 문서보다 구조화된 문서를 더 잘 다룬다.

**기술적 근거:**
- LLM 훈련에서 텍스트 기반 웹 생태계(HTML/CSS/JS)가 차지하는 비중이 매우 높음
- HTML의 구조화된 DOM은 LLM의 토큰 효율성 측면에서 이미지 기반 형식보다 우수
- 기존 웹 개발 생태계와의 호환성으로 도구 체인 활용도 높음

HTML의 특성:
- **Semantic structure**: 명확한 의미 구조로 AI 이해 용이
- **Component based layout**: 재사용 가능한 컴포넌트 단위 조작
- **Scriptable behavior**: 동적 동작 프로그래밍 가능
- **Web native distribution**: 서버/클라이언트 배포 용이

AI가 수행하기 적합한 작업:
- 슬라이드 생성 및 콘텐츠 채우기
- 레이아웃 변경 및 스타일 조정
- 인터랙션 추가 (클릭 이벤트, 애니메이션)
- 데이터 연결 및 동적 업데이트

### 2. Living Presentation

기존 PPT의 생명주기:
```
작성 → 파일 저장 → 발표 (이후 수정 어려움)
```

HTML Presentation의 생명주기:
```
State → Render → Interaction → Update → Re-render
(지속적인 순환 가능)
```

프레젠테이션이 고정된 문서가 아니라 실행 가능한 콘텐츠가 된다:
- 발표 중 실시간 데이터 업데이트 가능
- 청중 피드백에 즉각적 반응
- 배포 후에도 지속적인 진화 가능

---

## Architecture

### Core Model

Presenter 내부 데이터는 모든 Renderer로부터 독립적으로 유지된다.

예시:
```json
{
  "slideId": "slide-1",
  "elements": [
    {
      "type": "text",
      "content": "AI 시대의 프레젠테이션",
      "position": { "x": 0, "y": 0 },
      "style": { "fontSize": 32, "fontWeight": "bold" }
    },
    {
      "type": "component",
      "componentId": "chart-1",
      "state": { "data": [...] }
    }
  ]
}
```

이 모델을 기반으로 여러 Renderer가 독립적으로 동작한다.

### Renderer System

#### Canvas Renderer
**목적:**
- 편집 화면 (WYSIWYG)
- 정밀한 위치 제어
- 디자인 작업 및 미리보기

#### HTML Renderer
**목적:**
- Web Presentation (배포)
- Interactive Content (사용자 인터랙션)
- AI Generated Output
- 소셜 공유 및 임베드

**출력 흐름:**
```
Presentation State
       |
       v
HTML Document (with CSS/JS)
       |
       v
Browser Runtime (렌더링 및 상호작용)
```

#### PDF Renderer
**목적:**
- 출력 및 인쇄
- 장기 보관
- 제출 및 아카이브

---

## HTML Support Levels

### Level 1: HTML Export (초기 단계)

Presenter 문서를 순수 HTML + CSS로 출력한다.

**Presenter Model → HTML File**

특징:
- 정적 콘텐츠만 지원
- 스타일, 레이아웃은 HTML/CSS로 표현
- 애니메이션/인터랙션 미지원

장점:
- 구현 난이도 낮음
- 빠른 검증 가능
- 기존 웹 배포 인프라와 호환

진행 중: 현재 단계

---

### Level 2: HTML Runtime (중기 단계)

HTML을 단순 출력물이 아니라 실행 환경으로 사용한다.

지원 기능:
- **Animation**: CSS/JS 기반 슬라이드 트랜지션, 엘리먼트 애니메이션
- **Interaction**: 클릭, 호버, 스크롤 이벤트 처리
- **Dynamic Data**: 실시간 데이터 바인딩 (예: 실시간 차트)
- **Components**: 웹 컴포넌트 런타임 (Web Components API)

기술 구현:
- Presentation Model에 이벤트 핸들러 및 상태(state) 정보 추가
- JavaScript 런타임 필요 (정적 HTML만으로 불가)
- 웹 브라우저 환경 필수

**주의: 다른 형식으로의 매핑 전략 필요**
- PDF/PPT export 시 애니메이션/인터랙션을 정적 이미지 또는 프레임으로 스냅샷해야 함
- Fallback 전략: 첫 프레임 또는 특정 상태를 기본값으로 저장
- 사용자는 각 형식별 기능 제약을 이해해야 함

계획: Phase 2

---

### Level 3: HTML Component System (장기 비전)

슬라이드 내부에 웹 컴포넌트를 삽입하는 완전한 플러그인 시스템.

예시:
```
Slide
+─────────────────────────────+
│  Title                      │
│                             │
│  ┌──────────────────────┐   │
│  │ Interactive Chart    │   │
│  │ (D3.js / Recharts)   │   │
│  └──────────────────────┘   │
│                             │
│  ┌──────────────────────┐   │
│  │ AI Assistant Chat    │   │
│  │ (Real-time Q&A)      │   │
│  └──────────────────────┘   │
+─────────────────────────────+
```

가능한 컴포넌트 사례:
- **Interactive Chart**: 필터링, 드릴다운 기능
- **Code Block**: 문법 강조, 실행 가능한 Playground
- **Map**: 지리 데이터 시각화
- **Simulation**: 물리 시뮬레이션, 데이터 시뮬레이션
- **Live Data**: API 연동, 실시간 스트림 데이터
- **Custom Widgets**: 도메인별 커스텀 위젯

**보안 고려사항 (필수):**
- 임의 스크립트 실행 제약 필요
  - iframe sandbox 속성 활용
  - Content Security Policy (CSP) 정책 수립
  - 신뢰할 수 있는 컴포넌트 소스만 허용
- 사용자 생성 콘텐츠(UGC) 검증 메커니즘
- 크로스 사이트 스크립팅(XSS) 방지

계획: Phase 3

---

## Import vs Export Strategy

### HTML Import: 제약적 지원 (권장 사항 아님)

HTML을 Presenter 내부 모델로 변환한다.

```
HTML
  |
  v
Parser (HTML → AST)
  |
  v
Semantic Analyzer
  |
  v
Presentation Model
```

**문제점:**
- HTML은 자유도가 매우 높아 완전한 변환이 불가능함
- 개별 CSS 스타일, 임의 DOM 구조는 Presentation Model의 구조와 맞지 않음
- 웹 컴포넌트, JavaScript는 모델로 표현 불가능

**부분적 Import 고려:**
- 제한된 subset만 파싱 가능 (예: 표준 HTML 템플릿)
- 구조화된 HTML 마크업(예: Semantic HTML)에만 지원
- 사용자 경고: "일부 스타일/레이아웃이 손실될 수 있음"
- 추가 수정은 Canvas 편집기에서만 가능

이 접근은 AI가 생성한 HTML을 다시 편집해야 하는 실무 워크플로우를 지원하는 선택지로만 고려.

---

### HTML Export (권장 방식) ✓

Presenter Model을 HTML로 출력한다. **SSOT 원칙 유지 가능.**

```
Presentation Model
       |
       v
HTML Renderer
  (Layout Engine)
       |
       v
Web Presentation
(HTML + CSS + JS)
```

장점:
- 단일 정보 소스(Single Source of Truth) 유지
- 모델과 뷰의 명확한 분리
- AI를 통한 안정적 변환
- 버전 관리 용이

흐름:
1. Canvas에서 편집 (Presentation Model 변경)
2. HTML로 export (자동 또는 수동)
3. 웹 배포 (정적 파일 또는 런타임)
4. 웹에서의 변경 사항은 원본 모델로 역동기화하지 않음 (독립적 버전)

---

## Implementation Roadmap

### Phase 1: HTML Export (현재)
- [x] 기본 슬라이드 구조 (title, content)
- [x] 텍스트, 이미지, 도형
- [x] 레이아웃 및 위치 지정
- [ ] 완전한 스타일 지원 (특수 폰트, 그래디언트)

### Phase 2: HTML Runtime
- [ ] 이벤트 핸들러 지원
- [ ] 상태 관리 (State management)
- [ ] 애니메이션 지원
- [ ] 동적 데이터 바인딩
- [ ] PDF/PPT로의 Fallback 메커니즘

### Phase 3: Component System
- [ ] Web Components API 통합
- [ ] 샌드박싱 및 보안 정책
- [ ] 컴포넌트 마켓플레이스
- [ ] 성능 최적화 (lazy loading, code splitting)

---

## Future Vision

### 기존 프레젠테이션 워크플로우
```
Human (작성)
   |
   v
PPT Editor (도구)
   |
   v
Slide (결과물)
```

### AI 시대의 프레젠테이션 워크플로우
```
Human Intent (요구사항)
   |
   v
AI Agent (생성/수정/최적화)
   |
   v
Presentation Model (SSOT)
   |
   +─────────────────────────────────+
   |                                 |
   v                                 v
HTML Renderer                  Multiple Outputs
   |                           /  |  \  \
   v                          /   |   \  \
Web Presentation     PDF  PPT  Mobile  Canvas
   |                (출력)  (편집)  (배포)
   v
Distribution
(Web share, Embed, API)
```

**Presenter의 미래상:**
- PPT Editor가 아닌 **AI 시대의 Presentation Runtime Platform**
- 다양한 출력 채널 지원 (웹, 모바일, 앱, API)
- AI-friendly 데이터 모델 중심
- 지속적 진화 가능한 "Living Document"

---

## Recommendation Summary

| 항목 | 권장사항 | 근거 |
|------|---------|------|
| **Export** | ✓ 우선 구현 | SSOT 원칙, 낮은 복잡도, AI 친화적 |
| **Runtime** | ○ Phase 2 검토 | 사용자 수요 검증 후 진행 |
| **Import** | △ 제한적 지원 | 부분적 subset만, 추가 편집 필수 |
| **Components** | ○ Phase 3 기획 | 샌드박싱/보안 전략 필요 |

---

## Conclusion

HTML 지원은 PPT를 대체하기 위한 기능이 아니라, **Presenter가 미래형 프레젠테이션 환경으로 확장하기 위한 핵심 Renderer 중 하나**이다.

### 핵심 설계 원칙

1. **Model First**: 하나의 Presentation Model을 여러 Renderer로 표현
2. **Export Priority**: Import보다 Export에 집중 (SSOT 유지)
3. **Incremental Growth**: Level 1 → 2 → 3로 단계적 확장
4. **Security First**: 웹 컴포넌트 지원 시 보안을 최우선으로
5. **AI Native**: 생성형 AI와 자동화를 고려한 설계

이 전략을 통해 Presenter는 정적 슬라이드 도구에서 **AI 시대의 프레젠테이션 플랫폼**으로 진화할 수 있다.
