import { useState, useEffect, useRef } from "react";
import { isToggleHotkey } from "../utils/hotkey";
import { getCssSelector, getDomPath, getNearestText } from "../utils/selector";
import { captureScreenshot } from "../utils/screenshot";

export interface FeedpinUser {
  email: string;
  role: string;
}

export interface FeedpinSubmitParams {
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

export interface FeedpinOverlayProps {
  onSubmit: (params: FeedpinSubmitParams) => Promise<{ issueUrl: string }>;
  version: string;
  user?: FeedpinUser;
  metadata?: Record<string, string>;
  assignees?: string[];
}

type Priority = "urgent" | "high" | "medium" | "low";
type FeedbackType = "qa" | "task";

interface Toast {
  id: number;
  type: "success" | "error";
  title: string;
  url?: string;
}

const PRIORITY_OPTIONS: { value: Priority; label: string; color: string }[] = [
  { value: "urgent", label: "긴급", color: "#ef4444" },
  { value: "high", label: "높음", color: "#f97316" },
  { value: "medium", label: "보통", color: "#3b82f6" },
  { value: "low", label: "낮음", color: "#94a3b8" },
];

const TYPE_OPTIONS: { value: FeedbackType; label: string }[] = [
  { value: "qa", label: "QA" },
  { value: "task", label: "기능 제안" },
];

const STORAGE_KEY = "feedpin-reporter-name";

interface TooltipPosition {
  top: number;
  left: number;
  arrowDirection: "up" | "down";
}

function getTooltipPosition(el: HTMLElement): TooltipPosition {
  const rect = el.getBoundingClientRect();
  const tooltipWidth = 420;
  const tooltipHeight = 540;
  const gap = 12;

  let top: number;
  let arrowDirection: "up" | "down";

  if (rect.bottom + gap + tooltipHeight < window.innerHeight) {
    top = rect.bottom + gap;
    arrowDirection = "up";
  } else {
    top = rect.top - gap - tooltipHeight;
    arrowDirection = "down";
  }

  let left = rect.left + rect.width / 2 - tooltipWidth / 2;
  left = Math.max(12, Math.min(left, window.innerWidth - tooltipWidth - 12));
  top = Math.max(12, Math.min(top, window.innerHeight - tooltipHeight - 12));

  return { top, left, arrowDirection };
}

function getDeviceType(): string {
  if (/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return "Mobile";
  }
  return "Desktop";
}

function getBrowserName(): string {
  const ua = navigator.userAgent;
  if (ua.includes("Firefox")) {
    return "Firefox";
  }
  if (ua.includes("Edg/")) {
    return "Edge";
  }
  if (ua.includes("Chrome") && !ua.includes("Edg/")) {
    return "Chrome";
  }
  if (ua.includes("Safari") && !ua.includes("Chrome")) {
    return "Safari";
  }
  return "Other";
}

function getOSName(): string {
  const ua = navigator.userAgent;
  if (ua.includes("Windows")) {
    return "Windows";
  }
  if (ua.includes("Mac OS")) {
    return "macOS";
  }
  if (ua.includes("Linux")) {
    return "Linux";
  }
  if (ua.includes("Android")) {
    return "Android";
  }
  if (/iPhone|iPad|iPod/.test(ua)) {
    return "iOS";
  }
  return "Unknown";
}

export default function FeedpinOverlay({
  onSubmit,
  version,
  user,
  metadata,
  assignees,
}: FeedpinOverlayProps) {
  const [active, setActive] = useState(false);
  const [hoveredEl, setHoveredEl] = useState<HTMLElement | null>(null);
  const [selectedEl, setSelectedEl] = useState<HTMLElement | null>(null);
  const hoveredElRef = useRef<HTMLElement | null>(null);
  const selectedElRef = useRef<HTMLElement | null>(null);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [tooltipPos, setTooltipPos] = useState<TooltipPosition>({
    top: 0,
    left: 0,
    arrowDirection: "up",
  });

  const [reporterName, setReporterName] = useState("");
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const [feedbackType, setFeedbackType] = useState<FeedbackType>("qa");
  const [asIs, setAsIs] = useState("");
  const [toBe, setToBe] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastIdRef = useRef(0);
  const overlayRef = useRef<HTMLDivElement>(null);

  // ── Toast helpers ──
  const addToast = (toast: Omit<Toast, "id">) => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  };

  const removeToast = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // ── localStorage for reporter name ──
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setReporterName(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleReporterNameChange = (value: string) => {
    setReporterName(value);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // ignore
    }
  };

  // ── Refs sync ──
  useEffect(() => {
    hoveredElRef.current = hoveredEl;
  }, [hoveredEl]);
  useEffect(() => {
    selectedElRef.current = selectedEl;
  }, [selectedEl]);

  // ── Hotkey ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isToggleHotkey(e)) {
        e.preventDefault();
        setActive((prev) => {
          if (prev) {
            cleanupHighlight();
            setTooltipOpen(false);
            setSelectedEl(null);
            setHoveredEl(null);
          }
          return !prev;
        });
      }
      if (e.key === "Escape" && active) {
        if (tooltipOpen) {
          handleClose();
        } else {
          setActive(false);
          cleanupHighlight();
          setSelectedEl(null);
          setHoveredEl(null);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [active, tooltipOpen]);

  // ── Hover & click ──
  useEffect(() => {
    if (!active || tooltipOpen) {
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (overlayRef.current?.contains(target)) {
        return;
      }
      if (hoveredEl && hoveredEl !== target) {
        hoveredEl.style.outline = "";
        hoveredEl.style.outlineOffset = "";
      }
      target.style.outline = "2px solid #6366f1";
      target.style.outlineOffset = "2px";
      setHoveredEl(target);
    };

    const handleMouseOut = () => {
      if (hoveredEl) {
        hoveredEl.style.outline = "";
        hoveredEl.style.outlineOffset = "";
        setHoveredEl(null);
      }
    };

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (overlayRef.current?.contains(target)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();

      if (hoveredEl) {
        hoveredEl.style.outline = "";
        hoveredEl.style.outlineOffset = "";
      }

      target.style.outline = "2px solid #6366f1";
      target.style.outlineOffset = "2px";
      setSelectedEl(target);
      setTooltipPos(getTooltipPosition(target));
      setTooltipOpen(true);
    };

    document.addEventListener("mousemove", handleMouseMove, true);
    document.addEventListener("mouseout", handleMouseOut, true);
    document.addEventListener("click", handleClick, true);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove, true);
      document.removeEventListener("mouseout", handleMouseOut, true);
      document.removeEventListener("click", handleClick, true);
    };
  }, [active, tooltipOpen, hoveredEl]);

  const cleanupHighlight = () => {
    if (hoveredElRef.current) {
      hoveredElRef.current.style.outline = "";
      hoveredElRef.current.style.outlineOffset = "";
    }
    if (selectedElRef.current) {
      selectedElRef.current.style.outline = "";
      selectedElRef.current.style.outlineOffset = "";
    }
  };

  // ── Submit (fire-and-forget queue) ──
  const handleSubmit = async () => {
    if (!selectedEl || !title.trim() || !reporterName.trim()) {
      return;
    }
    if (!asIs.trim() && !toBe.trim()) {
      return;
    }

    const submittedTitle = title.trim();
    const snapshot = {
      version,
      title: submittedTitle,
      reporterName: reporterName.trim(),
      priority,
      feedbackType,
      asIs: asIs.trim(),
      toBe: toBe.trim(),
      pageUrl: window.location.href,
      selector: getCssSelector(selectedEl),
      domPath: getDomPath(selectedEl),
      elementTag: selectedEl.tagName.toLowerCase(),
      elementText: getNearestText(selectedEl),
      userEmail: user?.email || "unknown",
      userRole: user?.role || "unknown",
      browserName: getBrowserName(),
      browserInfo: navigator.userAgent,
      deviceType: getDeviceType(),
      osName: getOSName(),
      screenResolution: `${screen.width} x ${screen.height}`,
      pixelRatio: String(window.devicePixelRatio || 1),
      colorScheme: window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "Dark"
        : "Light",
      language: navigator.language,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      metadata,
      assignees,
    };

    // Capture screenshot around selected element
    setSubmitting(true);
    const targetEl = selectedEl;
    let screenshot: string | undefined;
    try {
      screenshot = await captureScreenshot(overlayRef.current, targetEl);
    } catch {
      // continue without screenshot
    }

    // Close tooltip immediately — work continues in background
    handleClose();
    setSubmitting(false);

    // Show "요청 완료" toast right away
    addToast({
      type: "success",
      title: `"${submittedTitle}" 이슈 생성이 요청됐습니다`,
    });

    // Fire-and-forget
    onSubmit({ ...snapshot, screenshot })
      .then((result) => {
        addToast({
          type: "success",
          title: `"${submittedTitle}" 이슈가 생성됐습니다`,
          url: result.issueUrl,
        });
      })
      .catch((err: unknown) => {
        addToast({
          type: "error",
          title:
            err instanceof Error ? err.message : "이슈 생성에 실패했습니다",
        });
      });
  };

  const handleClose = () => {
    setTooltipOpen(false);
    setTitle("");
    setAsIs("");
    setToBe("");
    setPriority("medium");
    setFeedbackType("qa");
    setMetaOpen(false);
    if (selectedEl) {
      selectedEl.style.outline = "";
      selectedEl.style.outlineOffset = "";
      setSelectedEl(null);
    }
  };

  const canSubmit = !submitting && !!title.trim() && !!reporterName.trim();
  const priorityOption = PRIORITY_OPTIONS.find((o) => o.value === priority);
  const isQa = feedbackType === "qa";
  const headerTitle = isQa ? "QA 피드백" : "기능 제안";
  const titlePlaceholder = isQa
    ? "어떤 문제인지 한 줄로 요약해주세요"
    : "어떤 기능을 제안하시나요";
  const asIsPlaceholder = isQa ? "현재 어떤 문제가 있나요" : "현재 어떤 불편함이 있나요";
  const toBePlaceholder = isQa ? "기대하는 동작을 설명해주세요" : "어떤 기능이 있으면 좋겠나요";

  return (
    <div
      ref={overlayRef}
      style={{ position: "fixed", zIndex: 99999, pointerEvents: "none" }}
    >
      {/* ── Toasts ── */}
      {toasts.length > 0 && (
        <div style={st.toastContainer}>
          {toasts.map((toast) => (
            <div
              key={toast.id}
              style={{
                ...st.toast,
                borderLeft: `4px solid ${toast.type === "success" ? "#10b981" : "#ef4444"}`,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={st.toastTitle}>{toast.title}</div>
                {toast.url && (
                  <a
                    href={toast.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={st.toastLink}
                  >
                    GitHub에서 보기 &rarr;
                  </a>
                )}
              </div>
              <button
                onClick={() => removeToast(toast.id)}
                style={st.toastClose}
              >
                &times;
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── QA Mode Badge ── */}
      {active && (
        <div style={st.badge}>
          <span style={st.badgeDot} />
          Feedpin — {version}
          <button
            onClick={() => {
              setActive(false);
              cleanupHighlight();
              setSelectedEl(null);
              setHoveredEl(null);
            }}
            style={st.badgeEsc}
          >
            ESC
          </button>
        </div>
      )}

      {/* ── Tooltip ── */}
      {active && tooltipOpen && (
        <div
          style={{
            position: "fixed",
            top: tooltipPos.top,
            left: tooltipPos.left,
            width: 420,
            pointerEvents: "auto",
            zIndex: 100000,
          }}
        >
          <div
            style={{
              position: "absolute",
              [tooltipPos.arrowDirection === "up" ? "top" : "bottom"]: -6,
              left: "50%",
              transform: `translateX(-50%) rotate(${tooltipPos.arrowDirection === "up" ? "0" : "180"}deg)`,
              width: 0,
              height: 0,
              borderLeft: "7px solid transparent",
              borderRight: "7px solid transparent",
              borderBottom: "7px solid #ffffff",
            }}
          />

          <div style={st.card}>
            {/* Header */}
            <div style={st.header}>
              <span style={st.headerTitle}>{headerTitle}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                <button
                  onClick={() => setMetaOpen((o) => !o)}
                  style={{
                    ...st.iconBtn,
                    color: metaOpen ? "#6366f1" : "#94a3b8",
                    background: metaOpen ? "#eef2ff" : "none",
                  }}
                  title="등록 정보"
                >
                  <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                    <circle cx="7.5" cy="7.5" r="6.5" stroke="currentColor" strokeWidth="1.5" />
                    <rect x="7" y="6.5" width="1" height="4.5" rx="0.5" fill="currentColor" />
                    <rect x="7" y="4" width="1" height="1.5" rx="0.5" fill="currentColor" />
                  </svg>
                </button>
                <button onClick={handleClose} style={st.iconBtn}>
                  <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                    <path
                      d="M3.5 3.5l8 8M11.5 3.5l-8 8"
                      stroke="#94a3b8"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* Meta info panel */}
            {metaOpen && (
              <div style={st.metaPanel}>
                <div style={st.metaRow}>
                  <span style={st.metaKey}>버전</span>
                  <span style={st.metaVal}>{version}</span>
                </div>
                <div style={st.metaRow}>
                  <span style={st.metaKey}>등록 위치</span>
                  <span style={st.metaVal}>
                    {isQa
                      ? <><code style={st.metaCode}>[QA] {version}</code> 하위 · QA 탭</>
                      : <>독립 이슈 · No status</>}
                  </span>
                </div>
                <div style={st.metaRow}>
                  <span style={st.metaKey}>URL</span>
                  <span style={{ ...st.metaVal, wordBreak: "break-all" }}>
                    {window.location.href}
                  </span>
                </div>
                {selectedEl && (
                  <div style={st.metaRow}>
                    <span style={st.metaKey}>선택 요소</span>
                    <span style={st.metaVal}>
                      <code style={st.metaCode}>{`<${selectedEl.tagName.toLowerCase()}>`}</code>
                      {getNearestText(selectedEl)
                        ? ` "${getNearestText(selectedEl).slice(0, 40)}"`
                        : ""}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Reporter */}
            <div style={st.field}>
              <label style={st.label}>
                보고자 <span style={{ color: "#ef4444" }}>*</span>
              </label>
              <input
                type="text"
                value={reporterName}
                onChange={(e) => handleReporterNameChange(e.target.value)}
                placeholder="이름을 입력하세요"
                style={st.input}
              />
            </div>

            {/* Summary */}
            <div style={st.field}>
              <label style={st.label}>
                이슈 요약 <span style={{ color: "#ef4444" }}>*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={titlePlaceholder}
                style={st.input}
                autoFocus
              />
            </div>

            {/* Priority + Type */}
            <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
              <div style={{ flex: 1 }}>
                <label style={st.label}>우선순위</label>
                <div style={st.selectWrapper}>
                  <span
                    style={{
                      ...st.selectDot,
                      background: priorityOption?.color || "#3b82f6",
                    }}
                  />
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as Priority)}
                    style={st.select}
                  >
                    {PRIORITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ flex: 1 }}>
                <label style={st.label}>유형</label>
                <div style={st.typeToggle}>
                  {TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setFeedbackType(opt.value)}
                      style={{
                        ...st.typeBtn,
                        ...(feedbackType === opt.value ? st.typeBtnActive : {}),
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* AS-IS */}
            <div style={st.field}>
              <label style={st.label}>AS-IS</label>
              <textarea
                value={asIs}
                onChange={(e) => setAsIs(e.target.value)}
                placeholder={asIsPlaceholder}
                rows={3}
                style={st.textarea}
              />
            </div>

            {/* TO-BE */}
            <div style={{ marginBottom: 18 }}>
              <label style={st.label}>TO-BE</label>
              <textarea
                value={toBe}
                onChange={(e) => setToBe(e.target.value)}
                placeholder={toBePlaceholder}
                rows={3}
                style={st.textarea}
              />
            </div>

            {/* Buttons */}
            <div
              style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}
            >
              <button
                onClick={handleClose}
                disabled={submitting}
                style={st.btnGhost}
              >
                취소
              </button>
              <button
                onClick={handleSubmit}
                disabled={!canSubmit}
                style={{
                  ...st.btnPrimary,
                  opacity: canSubmit ? 1 : 0.5,
                  cursor: canSubmit ? "pointer" : "not-allowed",
                }}
              >
                {submitting ? (
                  <span
                    style={{ display: "flex", alignItems: "center", gap: 6 }}
                  >
                    <span style={st.spinner} />
                    캡처 중...
                  </span>
                ) : (
                  "제출"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes qa-pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        @keyframes qa-spin {
          to { transform: rotate(360deg); }
        }
        @keyframes qa-slide-in {
          from { transform: translateY(-20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
      `}</style>
    </div>
  );
}

const font =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';

const st = {
  /* ── Toast ── */
  toastContainer: {
    position: "fixed",
    top: 16,
    left: "50%",
    transform: "translateX(-50%)",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    pointerEvents: "auto",
    zIndex: 100001,
  } as React.CSSProperties,

  toast: {
    background: "#ffffff",
    borderRadius: 10,
    padding: "12px 16px",
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    minWidth: 320,
    maxWidth: 480,
    boxShadow: "0 8px 24px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.05)",
    fontFamily: font,
    animation: "qa-slide-in 0.25s ease-out",
  } as React.CSSProperties,

  toastTitle: {
    fontSize: 14,
    fontWeight: 600,
    color: "#0f172a",
    lineHeight: 1.4,
  } as React.CSSProperties,

  toastLink: {
    fontSize: 12,
    color: "#6366f1",
    textDecoration: "none",
    fontWeight: 500,
    marginTop: 2,
    display: "inline-block",
  } as React.CSSProperties,

  toastClose: {
    background: "none",
    border: "none",
    color: "#94a3b8",
    fontSize: 18,
    cursor: "pointer",
    padding: 0,
    lineHeight: 1,
    flexShrink: 0,
  } as React.CSSProperties,

  /* ── Badge ── */
  badge: {
    position: "fixed",
    top: 16,
    right: 16,
    pointerEvents: "auto",
    background: "#6366f1",
    color: "#fff",
    padding: "6px 14px",
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 600,
    display: "flex",
    alignItems: "center",
    gap: 8,
    boxShadow: "0 2px 12px rgba(99,102,241,0.35)",
    fontFamily: font,
  } as React.CSSProperties,

  badgeDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
    background: "#c7d2fe",
    animation: "qa-pulse 1.5s infinite",
    display: "inline-block",
  } as React.CSSProperties,

  badgeEsc: {
    marginLeft: 4,
    background: "rgba(255,255,255,0.2)",
    border: "none",
    color: "#fff",
    borderRadius: 4,
    padding: "2px 8px",
    cursor: "pointer",
    fontSize: 11,
    fontFamily: font,
  } as React.CSSProperties,

  /* ── Card ── */
  card: {
    background: "#ffffff",
    borderRadius: 14,
    padding: "20px 24px",
    color: "#1e293b",
    fontFamily: font,
    boxShadow: "0 12px 40px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.05)",
  } as React.CSSProperties,

  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  } as React.CSSProperties,

  headerTitle: {
    fontSize: 16,
    fontWeight: 700,
    color: "#0f172a",
  } as React.CSSProperties,

  closeBtn: {
    background: "none",
    border: "none",
    cursor: "pointer",
    padding: 4,
    borderRadius: 6,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  } as React.CSSProperties,

  iconBtn: {
    background: "none",
    border: "none",
    cursor: "pointer",
    padding: 4,
    borderRadius: 6,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#94a3b8",
    transition: "background 0.15s",
  } as React.CSSProperties,

  /* ── Meta panel ── */
  metaPanel: {
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    borderRadius: 8,
    padding: "10px 12px",
    marginBottom: 14,
    display: "flex",
    flexDirection: "column",
    gap: 7,
  } as React.CSSProperties,

  metaRow: {
    display: "flex",
    gap: 8,
    alignItems: "flex-start",
    fontSize: 12,
    lineHeight: 1.5,
  } as React.CSSProperties,

  metaKey: {
    color: "#94a3b8",
    fontWeight: 600,
    flexShrink: 0,
    width: 58,
    fontFamily: font,
  } as React.CSSProperties,

  metaVal: {
    color: "#334155",
    flex: 1,
    fontFamily: font,
  } as React.CSSProperties,

  metaCode: {
    background: "#e2e8f0",
    borderRadius: 3,
    padding: "1px 5px",
    fontFamily: "monospace",
    fontSize: 11,
    color: "#475569",
  } as React.CSSProperties,

  /* ── Fields ── */
  field: { marginBottom: 14 } as React.CSSProperties,

  label: {
    display: "block",
    fontSize: 13,
    fontWeight: 600,
    marginBottom: 5,
    color: "#475569",
    fontFamily: font,
  } as React.CSSProperties,

  input: {
    width: "100%",
    padding: "9px 12px",
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    background: "#f8fafc",
    color: "#0f172a",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box",
    fontFamily: font,
  } as React.CSSProperties,

  textarea: {
    width: "100%",
    padding: "9px 12px",
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    background: "#f8fafc",
    color: "#0f172a",
    fontSize: 14,
    outline: "none",
    resize: "vertical",
    boxSizing: "border-box",
    fontFamily: font,
  } as React.CSSProperties,

  selectWrapper: {
    position: "relative",
    display: "flex",
    alignItems: "center",
  } as React.CSSProperties,

  selectDot: {
    position: "absolute",
    left: 10,
    width: 8,
    height: 8,
    borderRadius: "50%",
    pointerEvents: "none",
    zIndex: 1,
  } as React.CSSProperties,

  select: {
    width: "100%",
    padding: "9px 12px 9px 26px",
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    background: "#f8fafc",
    color: "#0f172a",
    fontSize: 14,
    outline: "none",
    appearance: "none",
    cursor: "pointer",
    fontFamily: font,
    backgroundImage:
      "url(\"data:image/svg+xml,%3Csvg width='10' height='6' viewBox='0 0 10 6' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%2394a3b8' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "right 10px center",
  } as React.CSSProperties,

  typeToggle: {
    display: "flex",
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    overflow: "hidden",
  } as React.CSSProperties,

  typeBtn: {
    flex: 1,
    padding: "9px 0",
    border: "none",
    background: "#f8fafc",
    color: "#64748b",
    fontSize: 13,
    fontWeight: 500,
    cursor: "pointer",
    fontFamily: font,
  } as React.CSSProperties,

  typeBtnActive: {
    background: "#6366f1",
    color: "#ffffff",
    fontWeight: 600,
  } as React.CSSProperties,

  btnGhost: {
    padding: "8px 18px",
    borderRadius: 8,
    border: "1px solid #e2e8f0",
    background: "#ffffff",
    color: "#64748b",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: font,
  } as React.CSSProperties,

  btnPrimary: {
    padding: "8px 18px",
    borderRadius: 8,
    border: "none",
    background: "#6366f1",
    color: "#ffffff",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: font,
  } as React.CSSProperties,

  spinner: {
    width: 12,
    height: 12,
    border: "2px solid rgba(255,255,255,0.3)",
    borderTopColor: "#fff",
    borderRadius: "50%",
    display: "inline-block",
    animation: "qa-spin 0.6s linear infinite",
  } as React.CSSProperties,
};
