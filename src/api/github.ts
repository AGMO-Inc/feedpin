export interface LocalConfig {
  mode: "local";
  outputDir?: string; // default: './feedpin-requests'
}

export interface RemoteConfig {
  mode?: "remote";
  token: string;
  repo: string; // "owner/repo"
  projectId?: string; // GitHub Projects v2 node ID (e.g. "PVT_xxxxx")
  projectStatusFieldId?: string; // Status field node ID in the project (e.g. "PVTSSF_xxxxx")
  projectQaStatusOptionId?: string; // The "QA" single-select option ID within the Status field
}

export type FeedpinConfig = LocalConfig | RemoteConfig;

/** @deprecated Use RemoteConfig instead */
export type GitHubConfig = RemoteConfig;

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

const GITHUB_API = "https://api.github.com";

function resolveMode(config: FeedpinConfig): "local" | "remote" {
  if ("mode" in config && config.mode === "local") return "local";
  if (!("token" in config) && process.env.NODE_ENV === "development")
    return "local";
  return "remote";
}

function headers(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

/** Search for an open issue by title prefix */
export async function findIssueByTitle(
  config: GitHubConfig,
  titleQuery: string,
): Promise<GitHubIssue | null> {
  const { token, repo } = config;
  const q = encodeURIComponent(
    `repo:${repo} is:issue is:open in:title "${titleQuery}"`,
  );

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
  params: CreateIssueParams,
): Promise<GitHubIssue> {
  const { token, repo } = config;

  const res = await fetch(`${GITHUB_API}/repos/${repo}/issues`, {
    method: "POST",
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
  childIssueId: number,
): Promise<void> {
  const { token, repo } = config;

  const res = await fetch(
    `${GITHUB_API}/repos/${repo}/issues/${parentIssueNumber}/sub_issues`,
    {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({ sub_issue_id: childIssueId }),
    },
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub add sub-issue failed: ${res.status} - ${err}`);
  }
}

/** Add an issue to a GitHub Projects v2 board (GraphQL), returns the project item node ID */
export async function addToProject(
  config: GitHubConfig,
  issueNodeId: string,
): Promise<string | null> {
  const { token, projectId } = config;
  if (!projectId) {
    return null;
  }

  const mutation = `
    mutation($projectId: ID!, $contentId: ID!) {
      addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) {
        item { id }
      }
    }
  `;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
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

  return data.data?.addProjectV2ItemById?.item?.id ?? null;
}

/**
 * Set the Status field of a project item to the configured "QA" option.
 * Requires projectStatusFieldId and projectQaStatusOptionId in GitHubConfig.
 */
export async function setProjectItemStatus(
  config: GitHubConfig,
  itemId: string,
): Promise<void> {
  const { token, projectId, projectStatusFieldId, projectQaStatusOptionId } =
    config;
  if (!projectId || !projectStatusFieldId || !projectQaStatusOptionId) {
    return;
  }

  const mutation = `
    mutation($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) {
      updateProjectV2ItemFieldValue(input: {
        projectId: $projectId
        itemId: $itemId
        fieldId: $fieldId
        value: { singleSelectOptionId: $optionId }
      }) {
        projectV2Item { id }
      }
    }
  `;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      query: mutation,
      variables: {
        projectId,
        itemId,
        fieldId: projectStatusFieldId,
        optionId: projectQaStatusOptionId,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub set project status failed: ${res.status} - ${err}`);
  }

  const data = await res.json();
  if (data.errors) {
    throw new Error(`GraphQL error: ${JSON.stringify(data.errors)}`);
  }
}

const FEEDPIN_ASSETS_BRANCH = "feedpin-assets";

/**
 * Creates an orphan branch (no parent commits) for storing QA screenshots.
 * Uses Git Data API: blob → tree → commit (no parents) → ref
 */
async function createOrphanBranch(config: GitHubConfig): Promise<void> {
  const { token, repo } = config;

  const blob = await fetch(`${GITHUB_API}/repos/${repo}/git/blobs`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ content: "# QA Screenshots\n", encoding: "utf-8" }),
  }).then((r) => r.json());

  const tree = await fetch(`${GITHUB_API}/repos/${repo}/git/trees`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      tree: [
        { path: "README.md", mode: "100644", type: "blob", sha: blob.sha },
      ],
    }),
  }).then((r) => r.json());

  const commit = await fetch(`${GITHUB_API}/repos/${repo}/git/commits`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      message: "chore: init feedpin-assets branch",
      tree: tree.sha,
      parents: [],
    }),
  }).then((r) => r.json());

  const refRes = await fetch(`${GITHUB_API}/repos/${repo}/git/refs`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      ref: `refs/heads/${FEEDPIN_ASSETS_BRANCH}`,
      sha: commit.sha,
    }),
  });

  if (!refRes.ok) {
    const err = await refRes.text();
    throw new Error(
      `Failed to create ${FEEDPIN_ASSETS_BRANCH} branch: ${refRes.status} - ${err}`,
    );
  }
}

/**
 * Upload a screenshot to the feedpin-assets orphan branch.
 * This keeps .feedpin-screenshots commits off main so CI/CD is not triggered.
 */
export async function uploadScreenshot(
  config: GitHubConfig,
  base64Data: string,
  filename: string,
): Promise<string> {
  const { token, repo } = config;

  const pure = base64Data.replace(/^data:image\/\w+;base64,/, "");
  const path = `.feedpin-screenshots/${filename}`;

  const tryUpload = async (): Promise<Response> => {
    return fetch(`${GITHUB_API}/repos/${repo}/contents/${path}`, {
      method: "PUT",
      headers: headers(token),
      body: JSON.stringify({
        message: `[feedpin] screenshot: ${filename}`,
        content: pure,
        branch: FEEDPIN_ASSETS_BRANCH,
      }),
    });
  };

  let res = await tryUpload();

  // Branch doesn't exist yet — create it and retry once
  if (res.status === 422 || res.status === 404) {
    await createOrphanBranch(config);
    res = await tryUpload();
  }

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Screenshot upload failed: ${res.status} - ${err}`);
  }

  return `https://github.com/${repo}/raw/${FEEDPIN_ASSETS_BRANCH}/${path}`;
}

export interface FeedpinFeedbackParams {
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
  urgent: "긴급",
  high: "높음",
  medium: "보통",
  low: "낮음",
};

const TYPE_LABELS: Record<string, string> = {
  qa: "QA",
  task: "기능 제안",
};

/**
 * Full feedback flow:
 *
 * QA feedback (feedbackType === 'qa'):
 *   1. Find or create [QA] <version> parent issue
 *   2. Upload screenshot
 *   3. Create [QA] issue with structured metadata
 *   4. Register as sub-issue under version parent
 *   5. Add to project board + set Status → "QA"
 *
 * Feature request (feedbackType === 'task'):
 *   1. Upload screenshot
 *   2. Create [Task] issue
 *   3. Add to project board (No status)
 */
export async function submitFeedback(
  config: FeedpinConfig,
  params: FeedpinFeedbackParams,
): Promise<{
  issueUrl: string;
  issueNumber: number;
  parentIssueNumber?: number;
}> {
  // Local mode: save to filesystem instead of GitHub
  if (resolveMode(config) === "local") {
    const { saveLocalFeedback } = await import("./local");
    const localConfig = config as LocalConfig;
    return saveLocalFeedback(
      localConfig.outputDir ?? "./feedpin-requests",
      params,
    );
  }

  const remoteConfig = config as RemoteConfig;

  const isQa = params.feedbackType === "qa";
  const prefix = isQa ? "[QA]" : "[Task]";

  // 1. For QA only: find or create version parent issue
  let parentIssue: GitHubIssue | null = null;
  if (isQa) {
    const versionTitle = `[QA] ${params.version}`;
    parentIssue = await findIssueByTitle(remoteConfig, versionTitle);

    if (!parentIssue) {
      parentIssue = await createIssue(remoteConfig, {
        title: versionTitle,
        body: `## QA Report — ${params.version}\n\n이 이슈의 sub-issue로 개별 QA 피드백이 등록됩니다.`,
        labels: ["feedpin-version"],
      });

      if (remoteConfig.projectId) {
        await addToProject(remoteConfig, parentIssue.node_id);
      }
    }
  }

  // 2. Upload screenshot
  let screenshotUrl: string | undefined;
  if (params.screenshot) {
    try {
      const filename = `qa-${Date.now()}.png`;
      screenshotUrl = await uploadScreenshot(
        remoteConfig,
        params.screenshot,
        filename,
      );
    } catch (e) {
      console.error("[feedpin] Screenshot upload failed:", e);
    }
  }

  // 3. Create issue
  const issueBody = buildBugIssueBody(params, screenshotUrl);
  const priorityLabel = `priority:${params.priority}`;
  const typeLabel = `type:${params.feedbackType}`;
  const labels = isQa
    ? ["bug", "feedpin-feedback", priorityLabel, typeLabel]
    : ["enhancement", typeLabel, priorityLabel];

  const issue = await createIssue(remoteConfig, {
    title: `${prefix} [${params.reporterName}] ${params.title}`,
    body: issueBody,
    labels,
    assignees: params.assignees,
  });

  // 4. For QA only: add as sub-issue under version parent
  if (isQa && parentIssue) {
    await addSubIssue(remoteConfig, parentIssue.number, issue.id);
  }

  // 5. Add to project board
  if (remoteConfig.projectId) {
    const itemId = await addToProject(remoteConfig, issue.node_id);
    // QA: set Status to "QA" tab; Task: remains No status
    if (isQa && itemId) {
      await setProjectItemStatus(remoteConfig, itemId);
    }
  }

  return {
    issueUrl: issue.html_url,
    issueNumber: issue.number,
    ...(parentIssue ? { parentIssueNumber: parentIssue.number } : {}),
  };
}

function buildBugIssueBody(
  params: FeedpinFeedbackParams,
  screenshotUrl?: string,
): string {
  const priorityLabel = PRIORITY_LABELS[params.priority] || params.priority;
  const typeLabel = TYPE_LABELS[params.feedbackType] || params.feedbackType;

  const lines: string[] = [];

  // Header info
  lines.push(
    `> **우선순위:** ${priorityLabel} · **유형:** ${typeLabel} · **보고자:** ${params.reporterName || "미입력"}`,
    "",
  );

  // AS-IS / TO-BE
  lines.push(
    "## AS-IS (현재 상태)",
    params.asIs || "_미입력_",
    "",
    "## TO-BE (기대 상태)",
    params.toBe || "_미입력_",
    "",
  );

  // Screenshot
  if (screenshotUrl) {
    lines.push("## 스크린샷", `![screenshot](${screenshotUrl})`, "");
  }

  lines.push("---", "");

  // 페이지 정보
  lines.push(
    "### 페이지 정보",
    "| 항목 | 값 |",
    "|---|---|",
    `| URL | ${params.pageUrl} |`,
    `| 선택한 요소 | \`${params.elementTag}\` |`,
    `| 요소 텍스트 | ${params.elementText} |`,
    `| DOM 경로 | \`${params.domPath}\` |`,
    `| CSS 선택자 | \`${params.selector}\` |`,
    "",
  );

  // 계정 정보
  lines.push(
    "### 계정 정보",
    "| 항목 | 값 |",
    "|---|---|",
    `| 이메일 | ${params.userEmail} |`,
    `| 역할 | ${params.userRole} |`,
  );

  if (params.metadata) {
    for (const [key, value] of Object.entries(params.metadata)) {
      lines.push(`| ${key} | ${value} |`);
    }
  }

  lines.push("");

  // 환경 정보
  lines.push(
    "### 환경 정보",
    "| 항목 | 값 |",
    "|---|---|",
    `| OS | ${params.osName} |`,
    `| 브라우저 | ${params.browserName} |`,
    `| 디바이스 | ${params.deviceType} |`,
    `| Viewport | ${params.viewportWidth} x ${params.viewportHeight} |`,
    `| 화면 해상도 | ${params.screenResolution} |`,
    `| 픽셀 비율 | ${params.pixelRatio}x |`,
    `| 색상 모드 | ${params.colorScheme} |`,
    `| 언어 | ${params.language} |`,
    `| 보고 시각 | ${new Date().toISOString()} |`,
  );

  return lines.join("\n");
}
