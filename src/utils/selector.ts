/** Generate a unique CSS selector for a DOM element */
export function getCssSelector(el: HTMLElement): string {
  if (el.id) {
    return `#${el.id}`;
  }

  const parts: string[] = [];
  let current: HTMLElement | null = el;

  while (current && current !== document.body) {
    let selector = current.tagName.toLowerCase();

    if (current.id) {
      parts.unshift(`#${current.id}`);
      break;
    }

    if (current.className && typeof current.className === 'string') {
      const classes = current.className
        .trim()
        .split(/\s+/)
        .filter((c) => !c.startsWith('__') && c.length < 30)
        .slice(0, 2);
      if (classes.length > 0) {
        selector += `.${classes.join('.')}`;
      }
    }

    const parent = current.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter(
        (c) => c.tagName === current!.tagName
      );
      if (siblings.length > 1) {
        const index = siblings.indexOf(current) + 1;
        selector += `:nth-of-type(${index})`;
      }
    }

    parts.unshift(selector);
    current = current.parentElement;
  }

  return parts.join(' > ');
}

/**
 * Get a readable DOM path breadcrumb.
 * e.g. "main > section > div > button"
 */
export function getDomPath(el: HTMLElement): string {
  const parts: string[] = [];
  let current: HTMLElement | null = el;

  while (current && current !== document.body && parts.length < 6) {
    let tag = current.tagName.toLowerCase();

    if (current.id) {
      tag += `#${current.id}`;
    } else if (current.getAttribute('data-testid')) {
      tag += `[${current.getAttribute('data-testid')}]`;
    }

    parts.unshift(tag);
    current = current.parentElement;
  }

  if (current && current !== document.body) {
    parts.unshift('...');
  }

  return parts.join(' > ');
}

/**
 * Extract the nearest visible text from an element.
 * Tries the element itself first, then walks up to find text.
 */
export function getNearestText(el: HTMLElement, maxLen = 120): string {
  // Direct text content (excluding deep children text to avoid noise)
  const directText = getShallowText(el).trim();
  if (directText) {
    return truncate(directText, maxLen);
  }

  // Check common descriptive attributes
  const attrs = ['aria-label', 'placeholder', 'alt', 'title', 'name', 'data-testid'];
  for (const attr of attrs) {
    const val = el.getAttribute(attr);
    if (val?.trim()) {
      return truncate(`[${attr}] ${val.trim()}`, maxLen);
    }
  }

  // If element has child text content
  const innerText = (el.textContent || '').trim();
  if (innerText) {
    return truncate(innerText, maxLen);
  }

  // Walk up to find nearest parent with text
  let current = el.parentElement;
  let depth = 0;
  while (current && current !== document.body && depth < 3) {
    const parentText = getShallowText(current).trim();
    if (parentText) {
      return truncate(parentText, maxLen);
    }
    current = current.parentElement;
    depth++;
  }

  return '(텍스트 없음)';
}

/** Get only direct text nodes of an element (not from children) */
function getShallowText(el: HTMLElement): string {
  return Array.from(el.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent || '')
    .join('')
    .trim();
}

function truncate(str: string, max: number): string {
  const cleaned = str.replace(/\s+/g, ' ');
  if (cleaned.length <= max) {
    return cleaned;
  }
  return cleaned.slice(0, max) + '...';
}
