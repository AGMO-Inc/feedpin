export interface GitHubConfig {
  token: string;
  repo: string; // "owner/repo"
  projectId?: string; // GitHub Projects v2 node ID (e.g. "PVT_xxxxx")
}

interface CreateIssueParams {
  title: string;
  body: string;
  labels?: string[];
  assignees?: string[];
}

interface GitHubIssue {
  id: number;
  node_id: string;
  number: number;
  html_url: string;
  title: string;
}

const GITHUB_API = 'https://api.github.com';

function headers(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

/** Search for an open issue by title prefix */
export async function findIssueByTitle(
  config: GitHubConfig,
  titleQuery: string
): Promise<GitHubIssue | null> {
  const { token, repo } = config;
  const q = encodeURIComponent(`repo:${repo} is:issue is:open in:title "${titleQuery}"`);

  const res = await fetch(`${GITHUB_API}/search/issues?q=${q}&per_page=1`, {
    headers: headers(token),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub search failed: ${res.status} - ${err}`);
  }

  const data = await res.json();
  if (data.items && data.items.length > 0) {
    return data.items[0] as GitHubIssue;
  }

  return null;
}

/** Create a new issue */
export async function createIssue(
  config: GitHubConfig,
  params: CreateIssueParams
): Promise<GitHubIssue> {
  const { token, repo } = config;

  const res = await fetch(`${GITHUB_API}/repos/${repo}/issues`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({
      title: params.title,
      body: params.body,
      labels: params.labels || [],
      assignees: params.assignees || [],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub create issue failed: ${res.status} - ${err}`);
  }

  return res.json();
}

/** Add an issue as a sub-issue of a parent issue */
export async function addSubIssue(
  config: GitHubConfig,
  parentIssueNumber: number,
  childIssueId: number
): Promise<void> {
  const { token, repo } = config;

  const res = await fetch(
    `${GITHUB_API}/repos/${repo}/issues/${parentIssueNumber}/sub_issues`,
    {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify({ sub_issue_id: childIssueId }),
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub add sub-issue failed: ${res.status} - ${err}`);
  }
}

/** Add an issue to a GitHub Projects v2 board (GraphQL) */
export async function addToProject(
  config: GitHubConfig,
  issueNodeId: string
): Promise<void> {
  const { token, projectId } = config;
  if (!projectId) {
    return;
  }

  const mutation = `
    mutation($projectId: ID!, $contentId: ID!) {
      addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
        item { id }
      }
    }
  `;

  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({
      query: mutation,
      variables: { projectId, contentId: issueNodeId },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub add to project failed: ${res.status} - ${err}`);
  }

  const data = await res.json();
  if (data.errors) {
    throw new Error(`GraphQL error: ${JSON.stringify(data.errors)}`);
  }
}

/**
 * Upload a screenshot to the repo, then attach it to an issue comment
 * so GitHub generates a permanent `user-attachments` URL.
 *
 * For private repos, raw.githubusercontent.com URLs expire.
 * Instead we use the `https://github.com/{owner}/{repo}/raw/main/{path}` format
 * which works for authenticated GitHub users viewing issues.
 */
export async function uploadScreenshot(
  config: GitHubConfig,
  base64Data: string,
  filename: string
): Promise<string> {
  const { token, repo } = config;

  const pure = base64Data.replace(/^data:image\/\w+;base64,/, '');
  const path = `.qa-screenshots/${filename}`;

  const res = await fetch(`${GITHUB_API}/repos/${repo}/contents/${path}`, {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify({
      message: `[QA] screenshot: ${filename}`,
      content: pure,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Screenshot upload failed: ${res.status} - ${err}`);
  }

  // Use GitHub UI raw URL — works for authenticated users viewing the issue
  return `https://github.com/${repo}/raw/main/${path}`;
}

export interface QaFeedbackParams {
  version: string;
  title: string;
  reporterName: string;
  priority: string;
  feedbackType: string;
  asIs: string;
  toBe: string;
  pageUrl: string;
  selector: string;
  domPath: string;
  elementTag: string;
  elementText: string;
  userEmail: string;
  userRole: string;
  browserName: string;
  browserInfo: string;
  deviceType: string;
  osName: string;
  screenResolution: string;
  pixelRatio: string;
  colorScheme: string;
  language: string;
  viewportWidth: number;
  viewportHeight: number;
  screenshot?: string;
  metadata?: Record<string, string>;
  assignees?: string[];
}

const PRIORITY_LABELS: Record<string, string> = {
  urgent: '긴급',
  high: '높음',
  medium: '보통',
  low: '낮음',
};

const TYPE_LABELS: Record<string, string> = {
  feature: '기능',
  design: '디자인',
};

/**
 * Full QA feedback flow:
 * 1. Find or create version parent issue
 * 2. Upload screenshot
 * 3. Create bug issue with structured metadata
 * 4. Register as sub-issue
 * 5. Add to project board
 */
export async function submitQaFeedback(
  config: GitHubConfig,
  params: QaFeedbackParams
): Promise<{ issueUrl: string; issueNumber: number; parentIssueNumber: number }> {
  // 1. Find or create version parent issue
  const versionTitle = `[QA] ${params.version}`;
  let parentIssue = await findIssueByTitle(config, versionTitle);

  if (!parentIssue) {
    parentIssue = await createIssue(config, {
      title: versionTitle,
      body: `## QA Report — ${params.version}\n\n이 이슈의 sub-issue로 개별 QA 피드백이 등록됩니다.`,
      labels: ['qa-version'],
    });

    if (config.projectId) {
      await addToProject(config, parentIssue.node_id);
    }
  }

  // 2. Upload screenshot
  let screenshotUrl: string | undefined;
  if (params.screenshot) {
    try {
      const filename = `qa-${Date.now()}.png`;
      screenshotUrl = await uploadScreenshot(config, params.screenshot, filename);
    } catch {
      // continue without screenshot
    }
  }

  // 3. Create bug issue
  const bugBody = buildBugIssueBody(params, screenshotUrl);
  const priorityLabel = `priority:${params.priority}`;
  const typeLabel = `type:${params.feedbackType}`;

  const bugIssue = await createIssue(config, {
    title: `[QA] [${params.reporterName}] ${params.title}`,
    body: bugBody,
    labels: ['bug', 'qa-feedback', priorityLabel, typeLabel],
    assignees: params.assignees,
  });

  // 4. Add as sub-issue
  await addSubIssue(config, parentIssue.number, bugIssue.id);

  // 5. Add to project
  if (config.projectId) {
    await addToProject(config, bugIssue.node_id);
  }

  return {
    issueUrl: bugIssue.html_url,
    issueNumber: bugIssue.number,
    parentIssueNumber: parentIssue.number,
  };
}

function buildBugIssueBody(params: QaFeedbackParams, screenshotUrl?: string): string {
  const priorityLabel = PRIORITY_LABELS[params.priority] || params.priority;
  const typeLabel = TYPE_LABELS[params.feedbackType] || params.feedbackType;

  const lines: string[] = [];

  // Header info
  lines.push(
    `> **우선순위:** ${priorityLabel} · **유형:** ${typeLabel} · **보고자:** ${params.reporterName || '미입력'}`,
    ''
  );

  // AS-IS / TO-BE
  lines.push(
    '## AS-IS (현재 상태)',
    params.asIs || '_미입력_',
    '',
    '## TO-BE (기대 상태)',
    params.toBe || '_미입력_',
    ''
  );

  // Screenshot
  if (screenshotUrl) {
    lines.push('## 스크린샷', `![screenshot](${screenshotUrl})`, '');
  }

  lines.push('---', '');

  // 페이지 정보
  lines.push(
    '### 페이지 정보',
    '| 항목 | 값 |',
    '|---|---|',
    `| URL | ${params.pageUrl} |`,
    `| 선택한 요소 | \`${params.elementTag}\` |`,
    `| 요소 텍스트 | ${params.elementText} |`,
    `| DOM 경로 | \`${params.domPath}\` |`,
    `| CSS 선택자 | \`${params.selector}\` |`,
    ''
  );

  // 계정 정보
  lines.push(
    '### 계정 정보',
    '| 항목 | 값 |',
    '|---|---|',
    `| 이메일 | ${params.userEmail} |`,
    `| 역할 | ${params.userRole} |`
  );

  if (params.metadata) {
    for (const [key, value] of Object.entries(params.metadata)) {
      lines.push(`| ${key} | ${value} |`);
    }
  }

  lines.push('');

  // 환경 정보
  lines.push(
    '### 환경 정보',
    '| 항목 | 값 |',
    '|---|---|',
    `| OS | ${params.osName} |`,
    `| 브라우저 | ${params.browserName} |`,
    `| 디바이스 | ${params.deviceType} |`,
    `| Viewport | ${params.viewportWidth} x ${params.viewportHeight} |`,
    `| 화면 해상도 | ${params.screenResolution} |`,
    `| 픽셀 비율 | ${params.pixelRatio}x |`,
    `| 색상 모드 | ${params.colorScheme} |`,
    `| 언어 | ${params.language} |`,
    `| 보고 시각 | ${new Date().toISOString()} |`
  );

  return lines.join('\n');
}
