# @seamos/feedpin

A QA feedback overlay for React apps.  
Click on any element, and a **structured GitHub Issue** is created — right from the screen where the problem was found.

## Why feedpin?

QA feedback typically goes through a painful cycle: take a screenshot, post it on Slack, and hope someone turns it into a proper issue. Context gets lost, reproduction environments are missing, and feedback slips through the cracks.

**feedpin creates the issue right where the problem happens.**

### For Designers

- **What you see is what gets reported** — Click the problematic element and a screenshot is captured automatically. No more "it's that button on the second row."
- **AS-IS / TO-BE structure** — Describe the current state and the expected state separately, so your intent is communicated clearly.
- **Set priority directly** — Choose urgent / high / medium / low and it maps straight to issue labels.
- **No more Slack-to-issue relay** — Your feedback becomes a GitHub Issue instantly. Nothing gets lost.

### For Developers

- **Environment info collected automatically** — Browser, OS, viewport, screen resolution, pixel ratio, color scheme, and language are all recorded in the issue. No more asking "what browser are you on?"
- **DOM context included** — The clicked element's CSS selector, DOM path, tag name, and text content are attached, so you can pinpoint the exact location immediately.
- **AI-agent friendly** — Issues are stored in a structured format on GitHub, so AI coding agents like Claude can read the issue and understand what needs to be fixed — no interpretation needed.
- **Version-based issue tracking** — A parent issue is auto-created per app version, and each feedback is linked as a sub-issue. You can see the full QA status at a glance per release.

## Features

- **Hotkey toggle** — `Cmd+Shift+.` (Mac) / `Ctrl+Shift+.` (Windows/Linux)
- **Element selection** — Hover to preview with purple outline, click to select
- **Feedback form** — AS-IS / TO-BE input, type and priority selection
- **Auto screenshot** — Captures the selected element via html-to-image and attaches it to the issue
- **Screenshot storage** — Uploaded to an orphan branch `feedpin-assets` (no main branch pollution)
- **GitHub Issue creation** — Labels, assignees, sub-issues, and Projects v2 integration
- **Auto environment capture** — Browser, OS, resolution, viewport, color scheme, language, and more

## Install

```bash
npm install @seamos/feedpin
```

## Usage

### Client (React)

```tsx
import { FeedpinOverlay } from '@seamos/feedpin';

export default function App() {
  return (
    <>
      <YourApp />
      <FeedpinOverlay
        version="1.2.0"
        user={{ email: "qa@company.com", role: "QA" }}
        onSubmit={async (params) => {
          const res = await fetch('/api/feedpin', {
            method: 'POST',
            body: JSON.stringify(params),
          });
          return res.json(); // { issueUrl: string }
        }}
      />
    </>
  );
}
```

### Server (Next.js App Router)

```ts
import { submitFeedback } from '@seamos/feedpin/server';

export async function POST(req: Request) {
  const params = await req.json();
  const result = await submitFeedback(params, {
    token: process.env.GITHUB_TOKEN!,
    repo: 'your-org/your-repo',
    projectId: 'PVT_xxx',              // optional
    projectStatusFieldId: 'PVTF_xxx',  // optional
    projectQaStatusOptionId: 'xxx',    // optional
  });
  return Response.json(result);
}
```

## API Reference

### `<FeedpinOverlay>` Props

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `version` | `string` | Yes | Current app version (used for issue grouping) |
| `onSubmit` | `(params) => Promise<{ issueUrl: string }>` | Yes | Feedback submit handler |
| `user` | `{ email: string; role: string }` | — | Reporter info |
| `metadata` | `Record<string, string>` | — | Custom metadata to include in the issue |
| `assignees` | `string[]` | — | GitHub usernames to auto-assign on the issue |

### `submitFeedback(params, config)`

Server-side function that creates a GitHub Issue with full QA metadata.

**GitHubConfig:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `token` | `string` | Yes | GitHub Personal Access Token |
| `repo` | `string` | Yes | `"owner/repo"` format |
| `projectId` | `string` | — | GitHub Projects v2 node ID |
| `projectStatusFieldId` | `string` | — | Projects Status field node ID |
| `projectQaStatusOptionId` | `string` | — | "QA" status option ID |

**Returns:** `{ issueUrl, issueNumber, parentIssueNumber }`

## How It Works

1. Press the hotkey (`Cmd+Shift+.` / `Ctrl+Shift+.`) to enter QA mode — hovering over elements shows a purple outline
2. Click an element to open the feedback form tooltip (AS-IS / TO-BE input, type and priority selection)
3. On submit, html-to-image captures a screenshot of the selected element
4. The screenshot is uploaded to the `feedpin-assets` orphan branch, keeping the main branch clean
5. **QA type** — creates a sub-issue under a `[QA] {version}` parent issue for version-based tracking
6. **Task type** — creates an independent issue
7. If configured, the issue is automatically added to a GitHub Projects v2 board
8. The overlay closes immediately; a toast notification appears on completion

### Auto-collected Environment Info

OS, browser, device type, viewport, screen resolution, device pixel ratio (DPR), color scheme (dark/light), language

## Development

```bash
pnpm install
pnpm dev     # watch mode
pnpm build   # production build
pnpm pack    # build + pack
```

## License

Private
