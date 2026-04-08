# @sdm/qa-overlay

React 앱에서 QA 피드백을 수집하는 오버레이 컴포넌트입니다.  
DOM 요소를 클릭해 스크린샷과 메타데이터를 캡처하고, GitHub Issue로 자동 등록합니다.

## 주요 기능

- **핫키 토글** — `Cmd+Shift+.` (Mac) / `Ctrl+Shift+.` (Windows/Linux)로 QA 모드 활성화
- **요소 선택** — 페이지 내 DOM 요소를 hover/click으로 선택
- **스크린샷 캡처** — 선택된 요소를 자동 캡처하여 이슈에 첨부
- **구조화된 피드백** — 우선순위, 유형(기능/디자인), AS-IS / TO-BE 형식
- **GitHub Issue 연동** — 버전별 상위 이슈에 sub-issue로 자동 등록
- **GitHub Projects v2** — 프로젝트 보드에 자동 추가
- **환경 정보 자동 수집** — 브라우저, OS, 해상도, 뷰포트, 색상 모드 등

## 설치

```bash
pnpm add @sdm/qa-overlay
```

## 사용법

### 클라이언트 (React)

```tsx
import { QaOverlay } from '@sdm/qa-overlay';

function App() {
  return (
    <>
      <QaOverlay
        version="1.2.0"
        user={{ email: 'qa@example.com', role: 'QA' }}
        assignees={['octocat']}
        onSubmit={async (params) => {
          const res = await fetch('/api/qa-feedback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(params),
          });
          return res.json(); // { issueUrl: string }
        }}
      />
      {/* 앱 컴포넌트들 */}
    </>
  );
}
```

### 서버 (API Route)

```ts
import { submitQaFeedback } from '@sdm/qa-overlay/server';

// Next.js API Route 예시
export async function POST(request: Request) {
  const params = await request.json();

  const result = await submitQaFeedback(
    {
      token: process.env.GITHUB_TOKEN!,
      repo: 'owner/repo',
      projectId: 'PVT_xxxxx', // optional
    },
    params
  );

  return Response.json(result);
}
```

## API

### `<QaOverlay>` Props

| Prop | 타입 | 필수 | 설명 |
|---|---|---|---|
| `onSubmit` | `(params: QaSubmitParams) => Promise<{ issueUrl: string }>` | O | 피드백 제출 핸들러 |
| `version` | `string` | O | 현재 앱 버전 (이슈 그룹핑에 사용) |
| `user` | `{ email: string; role: string }` | - | 보고자 정보 |
| `metadata` | `Record<string, string>` | - | 추가 메타데이터 |
| `assignees` | `string[]` | - | GitHub Issue 담당자 |

### `submitQaFeedback(config, params)`

서버에서 GitHub Issue를 생성하는 함수입니다.

**GitHubConfig:**

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| `token` | `string` | O | GitHub Personal Access Token |
| `repo` | `string` | O | `"owner/repo"` 형식 |
| `projectId` | `string` | - | GitHub Projects v2 node ID |

**반환값:** `{ issueUrl, issueNumber, parentIssueNumber }`

## 동작 흐름

1. 핫키로 QA 모드 활성화
2. 페이지 내 요소를 클릭하여 선택
3. 피드백 폼 작성 (요약, 우선순위, AS-IS/TO-BE)
4. 제출 시 스크린샷 캡처 → GitHub Issue 생성
5. 버전별 상위 이슈의 sub-issue로 자동 등록

## 개발

```bash
pnpm install
pnpm build     # 빌드
pnpm dev       # watch 모드
```

## 라이선스

Private
