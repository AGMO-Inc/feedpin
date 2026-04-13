import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import type { FeedpinFeedbackParams } from "./github";

export async function saveLocalFeedback(
  outputDir: string,
  params: FeedpinFeedbackParams,
): Promise<{ issueUrl: string; issueNumber: number }> {
  // 1. Timestamp in Windows-compatible format (colons replaced with hyphens)
  const timestamp = new Date()
    .toISOString()
    .replace(/:/g, "-")
    .replace(/\..+/, "");

  // 2. Filename slug from title
  const slug = (params.title || "untitled")
    .replace(/[/\\:*?"<>|]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 50);

  const filename = `${timestamp}_${params.feedbackType}_${slug}.json`;

  // 3. Ensure output directory exists
  await mkdir(outputDir, { recursive: true });

  // 4. Handle screenshot
  let screenshotPath: string | undefined;
  if (params.screenshot) {
    const screenshotsDir = join(outputDir, "screenshots");
    await mkdir(screenshotsDir, { recursive: true });
    const base64Data = params.screenshot.replace(
      /^data:image\/\w+;base64,/,
      "",
    );
    const screenshotFilename = `${timestamp}.png`;
    await writeFile(
      join(screenshotsDir, screenshotFilename),
      Buffer.from(base64Data, "base64"),
    );
    screenshotPath = `screenshots/${screenshotFilename}`;
  }

  // 5. Save JSON (exclude base64 screenshot, include file path reference)
  const { screenshot, ...rest } = params;
  const data = {
    ...rest,
    ...(screenshotPath ? { screenshotPath } : {}),
    savedAt: new Date().toISOString(),
  };

  await writeFile(
    join(outputDir, filename),
    JSON.stringify(data, null, 2),
    "utf-8",
  );

  return {
    issueUrl: `local://${outputDir}/${filename}`,
    issueNumber: 0,
  };
}
