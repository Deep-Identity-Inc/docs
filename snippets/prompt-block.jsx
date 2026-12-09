/**
 * PromptBlock: a long copy-ready text block (for example an AI-agent prompt).
 *
 * - Shows the first `visibleLines` lines; the rest scrolls, and Expand shows it all.
 * - Copy always copies the full `text`, whatever is visible.
 * - Works in light and dark mode, keyboard accessible, announces "Copied" to screen readers.
 * - Falls back to a hidden-textarea copy, then to selecting the text, when the
 *   Clipboard API is unavailable (for example on plain http or in old browsers).
 *
 * Usage in a page:
 *   import { PromptBlock } from "/snippets/prompt-block.jsx";
 *   export const MY_PROMPT = `...`;
 *   <PromptBlock title="Prompt" text={MY_PROMPT} />
 */
export const PromptBlock = ({ text = "", title = "Prompt", visibleLines = 12 }) => {
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState("idle"); // idle | copied | manual
  const preRef = useRef(null);
  const timerRef = useRef(null);

  const body = String(text).replace(/^\n+|\s+$/g, "");
  const lineCount = body.split("\n").length;
  const collapsible = lineCount > visibleLines;
  const LINE_HEIGHT = 1.6; // em
  const collapsedHeight = `calc(${visibleLines * LINE_HEIGHT}em + 2rem)`;

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const flash = (state) => {
    setCopyState(state);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopyState("idle"), state === "manual" ? 4000 : 1500);
  };

  const legacyCopy = () => {
    try {
      const area = document.createElement("textarea");
      area.value = body;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand && document.execCommand("copy");
      document.body.removeChild(area);
      return !!ok;
    } catch (e) {
      return false;
    }
  };

  const selectForManualCopy = () => {
    setExpanded(true);
    const node = preRef.current;
    if (!node || typeof window === "undefined" || !window.getSelection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const copy = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext !== false) {
        await navigator.clipboard.writeText(body);
        flash("copied");
        return;
      }
    } catch (e) {
      // fall through to the legacy path
    }
    if (legacyCopy()) {
      flash("copied");
      return;
    }
    selectForManualCopy();
    flash("manual");
  };

  const copied = copyState === "copied";
  const manual = copyState === "manual";
  const label = copied ? "Copied" : manual ? "Press Ctrl+C / Cmd+C" : "Copy prompt";
  const id = `prompt-block-${String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  const css = `
.pb-root { --pb-border: rgba(15, 23, 42, 0.12); --pb-bg: #f8fafc; --pb-head: #ffffff; --pb-text: #0f172a; --pb-muted: #64748b; --pb-accent: #1E7FE0; --pb-fade: rgba(248, 250, 252, 0); --pb-fade-to: #f8fafc;
  border: 1px solid var(--pb-border); border-radius: 12px; overflow: hidden; margin: 1.25rem 0; background: var(--pb-bg); }
html.dark .pb-root, .dark .pb-root { --pb-border: rgba(255, 255, 255, 0.12); --pb-bg: #0b1220; --pb-head: #111a2e; --pb-text: #e2e8f0; --pb-muted: #94a3b8; --pb-accent: #5aa7f2; --pb-fade: rgba(11, 18, 32, 0); --pb-fade-to: #0b1220; }
.pb-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.5rem 0.75rem 0.5rem 1rem; background: var(--pb-head); border-bottom: 1px solid var(--pb-border); }
.pb-title { font-size: 0.8125rem; font-weight: 600; color: var(--pb-text); margin: 0; }
.pb-meta { font-size: 0.75rem; color: var(--pb-muted); margin-left: 0.5rem; font-weight: 400; }
.pb-actions { display: flex; gap: 0.5rem; align-items: center; }
.pb-btn { position: relative; display: inline-flex; align-items: center; gap: 0.4rem; height: 2rem; padding: 0 0.75rem; border-radius: 8px; border: 1px solid var(--pb-border); background: transparent; color: var(--pb-text); font-size: 0.8125rem; font-weight: 500; line-height: 1; cursor: pointer; transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease, transform 120ms ease; }
.pb-btn:hover { border-color: var(--pb-accent); }
.pb-btn:active { transform: scale(0.96); }
.pb-btn:focus-visible { outline: 2px solid var(--pb-accent); outline-offset: 2px; }
.pb-copy { background: #1A6FC4; border-color: #1A6FC4; color: #fff; min-width: 7.5rem; justify-content: center; }
.pb-copy:hover { filter: brightness(1.08); }
.pb-copy[data-state="copied"] { background: #15803d; border-color: #15803d; animation: pb-pop 320ms ease; }
.pb-copy[data-state="manual"] { background: transparent; color: var(--pb-text); border-color: var(--pb-muted); }
.pb-icon { position: relative; width: 16px; height: 16px; flex: none; }
.pb-icon svg { position: absolute; inset: 0; transition: opacity 180ms ease, transform 220ms cubic-bezier(.2, .8, .2, 1.2); }
.pb-icon .pb-i-copy { opacity: 1; transform: scale(1) rotate(0deg); }
.pb-icon .pb-i-check { opacity: 0; transform: scale(0.4) rotate(-45deg); }
.pb-copy[data-state="copied"] .pb-i-copy { opacity: 0; transform: scale(0.4) rotate(45deg); }
.pb-copy[data-state="copied"] .pb-i-check { opacity: 1; transform: scale(1) rotate(0deg); }
.pb-label { transition: opacity 150ms ease; }
@keyframes pb-pop { 0% { transform: scale(1); } 40% { transform: scale(1.07); } 100% { transform: scale(1); } }
.pb-scroll { position: relative; overflow: auto; font-size: 0.8125rem; transition: max-height 260ms ease; }
.pb-pre { margin: 0 !important; overflow-wrap: anywhere; padding: 1rem !important; background: transparent !important; border: 0 !important; border-radius: 0 !important; color: var(--pb-text); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 1em !important; line-height: 1.6 !important; white-space: pre-wrap; word-break: break-word; tab-size: 2; }
.pb-fade { position: sticky; bottom: 0; height: 2.5rem; margin-top: -2.5rem; pointer-events: none; background: linear-gradient(var(--pb-fade), var(--pb-fade-to)); }
.pb-foot { display: flex; justify-content: center; padding: 0.375rem; border-top: 1px solid var(--pb-border); background: var(--pb-head); }
.pb-toggle { border: 0; background: transparent; color: var(--pb-accent); font-size: 0.8125rem; font-weight: 600; cursor: pointer; padding: 0.25rem 0.75rem; border-radius: 6px; display: inline-flex; align-items: center; gap: 0.35rem; }
.pb-toggle:focus-visible { outline: 2px solid var(--pb-accent); outline-offset: 2px; }
.pb-toggle svg { transition: transform 200ms ease; }
.pb-toggle[aria-expanded="true"] svg { transform: rotate(180deg); }
.pb-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (prefers-reduced-motion: reduce) { .pb-root *, .pb-root *::before, .pb-root *::after { transition: none !important; animation: none !important; } }
`;

  return (
    <div className="pb-root not-prose">
      <style>{css}</style>
      <div className="pb-head">
        <p className="pb-title">
          {title}
          <span className="pb-meta">{lineCount} lines</span>
        </p>
        <div className="pb-actions">
          <button type="button" className="pb-btn pb-copy" data-state={copyState} onClick={copy} aria-label={copied ? "Copied" : "Copy the full prompt"}>
            <span className="pb-icon" aria-hidden="true">
              <svg className="pb-i-copy" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <svg className="pb-i-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
            <span className="pb-label">{label}</span>
          </button>
        </div>
      </div>
      <div
        id={id}
        className="pb-scroll"
        style={{ maxHeight: collapsible && !expanded ? collapsedHeight : "none" }}
        tabIndex={0}
        role="region"
        aria-label={`${title} text`}
      >
        <pre className="pb-pre" ref={preRef}>
          <code>{body}</code>
        </pre>
        {collapsible && !expanded ? <div className="pb-fade" aria-hidden="true" /> : null}
      </div>
      {collapsible ? (
        <div className="pb-foot">
          <button type="button" className="pb-toggle" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Collapse" : `Expand all ${lineCount} lines`}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>
      ) : null}
      <span className="pb-sr" aria-live="polite" role="status">
        {copied ? "Copied" : manual ? "Copy is not available in this browser. The prompt is selected; press Control C or Command C." : ""}
      </span>
    </div>
  );
};
