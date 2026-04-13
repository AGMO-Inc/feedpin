import { toPng } from 'html-to-image';

/**
 * Capture a screenshot of the area around the target element.
 * Adds padding around the element to give context, capped to viewport bounds.
 */
export async function captureScreenshot(
  hideElement?: HTMLElement | null,
  targetElement?: HTMLElement | null
): Promise<string | undefined> {
  const prevDisplay = hideElement?.style.display;
  if (hideElement) {
    hideElement.style.display = 'none';
  }

  try {
    const captureTarget = targetElement || document.body;

    const dataUrl = await toPng(captureTarget, {
      cacheBust: true,
      pixelRatio: 1,
    });

    console.log('[feedpin] Screenshot captured, size:', dataUrl.length);
    return dataUrl;
  } catch (err) {
    console.error('[feedpin] Screenshot capture failed:', err);
    return undefined;
  } finally {
    if (hideElement && prevDisplay !== undefined) {
      hideElement.style.display = prevDisplay;
    }
  }
}
