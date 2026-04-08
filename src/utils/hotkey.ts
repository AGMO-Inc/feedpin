const isMac =
  typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);

/**
 * Default hotkey: Cmd+Shift+. (Mac) / Ctrl+Shift+. (Windows/Linux)
 */
export function isToggleHotkey(e: KeyboardEvent): boolean {
  const modKey = isMac ? e.metaKey : e.ctrlKey;
  return e.code === 'Period' && modKey && e.shiftKey;
}
