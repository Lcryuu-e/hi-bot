/** Product styles. Scoped with `ea-`; colors use DSH theme variables with neutral fallbacks. */
export const styles = String.raw`
.ea-page {
  --ea-border: var(--dsh-border, #e5e7eb);
  --ea-border-strong: var(--dsh-border-strong, #d5d9e0);
  --ea-text: var(--dsh-text-primary, #1a1d23);
  --ea-sub: var(--dsh-text-secondary, #65707c);
  --ea-elev: var(--dsh-bg-elevated, #ffffff);
  --ea-subtle: var(--dsh-bg-subtle, #f6f7f9);
  --ea-hover: var(--dsh-bg-hover, #f1f3f6);
  --ea-accent: var(--dsh-accent, #16181d);
  --ea-accent-contrast: var(--dsh-accent-contrast, #ffffff);
  --ea-blue: #2563eb;
  --ea-green: #15803d;
  --ea-green-bg: #eaf7ee;
  --ea-amber: #a16207;
  --ea-amber-bg: #fdf6e3;
  --ea-red: #b42318;
  --ea-red-bg: #fdeceb;
  --ea-purple: #6d28d9;
  --ea-purple-bg: #f1ecfe;
  --ea-radius: 14px;
  --ea-shadow: 0 1px 2px rgba(16, 24, 40, 0.04);
  box-sizing: border-box;
  min-height: 100%;
  max-width: 1520px;
  margin: 0 auto;
  padding: 26px 30px 48px;
  color: var(--ea-text);
  background: var(--dsh-bg-primary, #ffffff);
  font-family: var(--dsh-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif);
  font-size: 13px;
  line-height: 1.55;
  position: relative;
}
.ea-page *, .ea-overlay *, .ea-toasts * { box-sizing: border-box; }
.ea-page h1, .ea-page h2, .ea-page h3, .ea-page p, .ea-page ul, .ea-page ol { margin: 0; }

/* ---------- header ---------- */
.ea-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 18px; }
.ea-header-main { min-width: 0; flex: 1; }
.ea-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ea-title { font-size: 23px; font-weight: 680; letter-spacing: -0.01em; line-height: 1.3; }
.ea-subtitle { margin-top: 6px; color: var(--ea-sub); font-size: 13px; line-height: 1.65; max-width: 880px; }
.ea-actions { display: flex; gap: 8px; flex-shrink: 0; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
.ea-back {
  appearance: none; border: none; background: none; color: var(--ea-sub); cursor: pointer;
  display: inline-flex; align-items: center; gap: 4px; font-size: 12px; padding: 2px 0 6px; font-weight: 550;
}
.ea-back:hover { color: var(--ea-text); }

/* ---------- buttons ---------- */
.ea-btn {
  appearance: none; border: 1px solid var(--ea-border); background: var(--ea-elev);
  color: inherit; border-radius: 9px; padding: 7px 12px; font-size: 13px; font-weight: 550; cursor: pointer;
  display: inline-flex; align-items: center; gap: 6px; line-height: 1.3; white-space: nowrap;
  transition: background 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
}
.ea-btn:hover { background: var(--ea-hover); }
.ea-btn:disabled { cursor: not-allowed; opacity: 0.5; }
.ea-btn-primary { background: var(--ea-accent); border-color: var(--ea-accent); color: var(--ea-accent-contrast); }
.ea-btn-primary:hover { background: var(--ea-accent); filter: brightness(1.12); }
.ea-btn-danger { color: var(--ea-red); border-color: #f1c0bb; background: #fff; }
.ea-btn-danger:hover { background: var(--ea-red-bg); }
.ea-btn-active { background: var(--ea-hover); border-color: var(--ea-border-strong); }
.ea-btn-sm { padding: 5px 9px; font-size: 12px; border-radius: 8px; }
.ea-btn-xs { padding: 3px 8px; font-size: 11.5px; border-radius: 7px; }
.ea-icon-btn {
  appearance: none; border: none; background: none; color: var(--ea-sub); cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 7px; padding: 0;
}
.ea-icon-btn:hover { background: var(--ea-hover); color: var(--ea-text); }
.ea-linklike { appearance: none; border: none; background: none; color: var(--ea-blue); cursor: pointer; font-size: 12px; padding: 0; }
.ea-linklike:hover { text-decoration: underline; }

/* ---------- pills & badges ---------- */
.ea-pill { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; padding: 3px 9px; font-size: 12px; font-weight: 550; background: var(--ea-subtle); color: var(--ea-sub); }
.ea-pill-ok { color: var(--ea-green); background: var(--ea-green-bg); }
.ea-pill-danger { color: var(--ea-red); background: var(--ea-red-bg); }
.ea-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.ea-dot-ok { color: #1b9e63; }
.ea-dot-warn { color: #c98a1b; }
.ea-dot-err { color: #d14343; }
.ea-badge { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; padding: 2px 8px; font-size: 11.5px; font-weight: 600; white-space: nowrap; background: var(--ea-subtle); color: var(--ea-sub); border: 1px solid transparent; }
.ea-badge-ok { background: var(--ea-green-bg); color: var(--ea-green); }
.ea-badge-warn { background: var(--ea-amber-bg); color: var(--ea-amber); }
.ea-badge-danger { background: var(--ea-red-bg); color: var(--ea-red); }
.ea-badge-info { background: #eef3fe; color: var(--ea-blue); }
.ea-badge-purple { background: var(--ea-purple-bg); color: var(--ea-purple); }
.ea-badge-muted { background: var(--ea-subtle); color: var(--ea-sub); }
.ea-badge-accent { background: var(--ea-accent); color: var(--ea-accent-contrast); }
.ea-badge-default { background: var(--ea-subtle); color: var(--ea-sub); }
.ea-chip { display: inline-flex; align-items: center; gap: 4px; border-radius: 7px; padding: 2px 7px; font-size: 11.5px; background: var(--ea-subtle); color: var(--ea-sub); border: 1px solid var(--ea-border); }
.ea-chip-button { cursor: pointer; }
.ea-chip-button:hover { background: var(--ea-hover); }
.ea-chip-active { background: var(--ea-accent); color: var(--ea-accent-contrast); border-color: var(--ea-accent); }
.ea-chip-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ea-receipt { font-size: 11px; font-weight: 600; border-radius: 6px; padding: 1px 6px; background: var(--ea-subtle); color: var(--ea-sub); }
.ea-receipt-delivered { background: #eef3fe; color: var(--ea-blue); }
.ea-receipt-handled { background: var(--ea-green-bg); color: var(--ea-green); }
.ea-receipt-failed { background: var(--ea-red-bg); color: var(--ea-red); }

/* ---------- layout ---------- */
.ea-section { margin-top: 26px; }
.ea-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.ea-section-title { font-size: 14px; font-weight: 660; }
.ea-section-extra { font-size: 12px; color: var(--ea-sub); display: inline-flex; align-items: center; gap: 8px; }
.ea-card { border: 1px solid var(--ea-border); border-radius: var(--ea-radius); padding: 18px; background: var(--ea-elev); box-shadow: var(--ea-shadow); }
.ea-card-muted { background: var(--ea-subtle); box-shadow: none; }
.ea-card-disabled { opacity: 0.72; }
.ea-card-head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.ea-card-head-main { min-width: 0; }
.ea-card-actions { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; align-items: center; }
.ea-name { font-size: 15px; font-weight: 660; display: inline-flex; align-items: center; gap: 6px; }
.ea-name-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ea-role { font-size: 12px; color: var(--ea-sub); margin-top: 3px; }
.ea-grid { display: grid; gap: 16px; }
.ea-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ea-grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ea-list { display: flex; flex-direction: column; gap: 8px; }
.ea-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; border: 1px solid var(--ea-border); border-radius: 10px; padding: 10px 12px; background: var(--ea-elev); }
.ea-row-title { font-size: 12.5px; font-weight: 600; }
.ea-row-sub { font-size: 11.5px; color: var(--ea-sub); margin-top: 2px; }
.ea-muted { color: var(--ea-sub); }
.ea-nowrap { white-space: nowrap; }
.ea-mono { font-family: var(--dsh-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace); }
.ea-code { font-family: var(--dsh-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 11.5px; background: var(--ea-subtle); border: 1px solid var(--ea-border); border-radius: 6px; padding: 1px 5px; word-break: break-all; }
.ea-time { color: var(--ea-sub); font-size: 12px; white-space: nowrap; }
.ea-meta-dot { color: var(--ea-border-strong); margin: 0 2px; }
.ea-pre-wrap { white-space: pre-wrap; word-break: break-word; line-height: 1.7; }
.ea-error { color: var(--ea-red); font-size: 12.5px; }
.ea-inline-error { display: inline-flex; align-items: center; gap: 5px; margin-top: 8px; }
.ea-required { color: var(--ea-red); margin-left: 3px; }

/* ---------- toolbar / search ---------- */
.ea-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin: 16px 0 14px; }
.ea-toolbar-left, .ea-toolbar-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ea-toolbar .ea-select { width: auto; min-width: 132px; }
.ea-toolbar .ea-inline-form .ea-select { width: auto; }
.ea-search { display: inline-flex; align-items: center; gap: 7px; border: 1px solid var(--ea-border); background: var(--ea-elev); border-radius: 9px; padding: 0 10px; height: 32px; min-width: 240px; color: var(--ea-sub); }
.ea-search:focus-within { border-color: var(--ea-blue); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1); }
.ea-search input { appearance: none; border: none; outline: none; background: transparent; color: var(--ea-text); font-size: 13px; height: 100%; flex: 1; min-width: 0; }

/* ---------- avatars ---------- */
.ea-avatar {
  width: 38px; height: 38px; border-radius: 11px; display: inline-flex; align-items: center; justify-content: center;
  font-size: 14px; font-weight: 660; color: #fff; background: linear-gradient(135deg, #4b5563, #111827); flex-shrink: 0;
}
.ea-avatar-sm { width: 26px; height: 26px; border-radius: 8px; font-size: 11.5px; }
.ea-avatar-md { width: 34px; height: 34px; border-radius: 10px; font-size: 13px; }
.ea-avatar-lg { width: 44px; height: 44px; border-radius: 13px; font-size: 16px; }
.ea-avatar-lead { background: linear-gradient(135deg, #1d4ed8, #0f172a); }
.ea-avatar-user { background: linear-gradient(135deg, #0f766e, #164e63); }
.ea-avatar-a { background: linear-gradient(135deg, #0f766e, #134e4a); }
.ea-avatar-b { background: linear-gradient(135deg, #7c3aed, #312e81); }
.ea-avatar-c { background: linear-gradient(135deg, #b45309, #78350f); }
.ea-avatar-d { background: linear-gradient(135deg, #0369a1, #1e3a8a); }
.ea-avatar-e { background: linear-gradient(135deg, #be185d, #831843); }
.ea-avatar-f { background: linear-gradient(135deg, #4b5563, #111827); }
.ea-avatar-stack { display: inline-flex; margin-right: -6px; }
.ea-inline-user { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }

/* ---------- empty / loading / banners ---------- */
.ea-empty { border: 1px dashed var(--ea-border-strong); border-radius: var(--ea-radius); padding: 44px 24px; text-align: center; color: var(--ea-sub); background: var(--ea-subtle); }
.ea-empty-icon { display: inline-flex; margin-bottom: 10px; color: var(--ea-sub); }
.ea-empty-title { font-size: 15px; font-weight: 660; color: var(--ea-text); margin-bottom: 6px; }
.ea-empty p { font-size: 13px; max-width: 620px; margin: 0 auto; line-height: 1.7; }
.ea-empty-action { margin-top: 14px; display: flex; justify-content: center; gap: 8px; }
.ea-loading { padding: 20px 0; }
.ea-loading-label { display: inline-flex; align-items: center; gap: 8px; color: var(--ea-sub); font-size: 12.5px; margin-bottom: 12px; }
.ea-inline-loading { display: inline-flex; align-items: center; gap: 8px; color: var(--ea-sub); font-size: 12.5px; }
.ea-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--ea-border); border-top-color: var(--ea-text); display: inline-block; animation: ea-spin 0.8s linear infinite; }
@keyframes ea-spin { to { transform: rotate(360deg); } }
.ea-skeleton-list { display: flex; flex-direction: column; gap: 10px; }
.ea-skeleton { height: 62px; border-radius: 12px; background: linear-gradient(90deg, var(--ea-subtle) 25%, var(--ea-hover) 37%, var(--ea-subtle) 63%); background-size: 400% 100%; animation: ea-shimmer 1.4s ease infinite; }
@keyframes ea-shimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }
.ea-banner { border: 1px solid var(--ea-border); border-radius: 12px; padding: 11px 14px; font-size: 12.5px; line-height: 1.65; background: var(--ea-subtle); color: var(--ea-sub); display: flex; gap: 12px; align-items: flex-start; justify-content: space-between; }
.ea-banner-body { flex: 1; min-width: 0; }
.ea-banner-hint { margin-top: 4px; font-size: 12px; opacity: 0.85; word-break: break-word; }
.ea-banner-warn { background: var(--ea-amber-bg); border-color: #f0dcae; color: #7a5208; }
.ea-banner-danger { background: var(--ea-red-bg); border-color: #f4c7c2; color: var(--ea-red); }
.ea-banner-ok { background: var(--ea-green-bg); border-color: #c2e6cf; color: var(--ea-green); }
.ea-banner-muted { background: var(--ea-subtle); color: var(--ea-sub); }
.ea-error-list { margin: 6px 0 0; padding-left: 18px; }

/* ---------- forms ---------- */
.ea-form { display: flex; flex-direction: column; gap: 13px; }
.ea-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ea-field { display: flex; flex-direction: column; gap: 5px; }
.ea-field-label { font-size: 12px; font-weight: 600; color: var(--ea-sub); }
.ea-field-hint { font-size: 11.5px; color: var(--ea-sub); }
.ea-input, .ea-textarea, .ea-select {
  appearance: none; border: 1px solid var(--ea-border); background: var(--ea-elev); color: var(--ea-text);
  border-radius: 9px; padding: 7px 10px; font-size: 13px; font-family: inherit; outline: none; width: 100%;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.ea-input:focus, .ea-textarea:focus, .ea-select:focus { border-color: var(--ea-blue); box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1); }
.ea-input:disabled, .ea-textarea:disabled, .ea-select:disabled { background: var(--ea-subtle); color: var(--ea-sub); cursor: not-allowed; }
.ea-textarea { resize: vertical; line-height: 1.6; min-height: 64px; }
.ea-select { cursor: pointer; }
.ea-checkbox { display: inline-flex; gap: 8px; align-items: flex-start; font-size: 12.5px; color: var(--ea-sub); cursor: pointer; }
.ea-checkbox input { margin-top: 2px; accent-color: var(--ea-accent); }
.ea-checkbox-disabled { opacity: 0.6; cursor: not-allowed; }
.ea-inline-form { display: flex; align-items: center; gap: 8px; margin: 10px 0; }
.ea-check-list { margin: 6px 0 0; padding-left: 20px; color: var(--ea-text); display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.ea-pre-wrap.ea-persona-block { background: var(--ea-subtle); border-radius: 10px; padding: 12px; font-size: 12.5px; color: var(--ea-sub); }

/* ---------- kv ---------- */
.ea-kv { display: grid; grid-template-columns: 116px minmax(0, 1fr); gap: 8px 16px; font-size: 12.5px; margin-top: 10px; }
.ea-kv dt { color: var(--ea-sub); }
.ea-kv dd { margin: 0; color: var(--ea-text); word-break: break-word; }
.ea-kv-mono { font-size: 12px; }

/* ---------- tabs / segmented ---------- */
.ea-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--ea-border); padding-bottom: 0; overflow-x: auto; }
.ea-tab {
  appearance: none; border: none; background: none; color: var(--ea-sub); cursor: pointer;
  padding: 9px 12px 10px; font-size: 13px; font-weight: 550; border-bottom: 2px solid transparent; margin-bottom: -1px;
  display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
}
.ea-tab:hover { color: var(--ea-text); }
.ea-tab-active { color: var(--ea-text); border-bottom-color: var(--ea-accent); font-weight: 650; }
.ea-tab-badge { font-size: 10.5px; background: var(--ea-subtle); color: var(--ea-sub); border-radius: 999px; padding: 0 6px; line-height: 16px; }
.ea-tab-panel { margin-top: 16px; }
.ea-segmented { display: inline-flex; background: var(--ea-subtle); border: 1px solid var(--ea-border); border-radius: 9px; padding: 2px; gap: 2px; }
.ea-segment { appearance: none; border: none; background: none; color: var(--ea-sub); cursor: pointer; font-size: 12px; font-weight: 550; padding: 4px 10px; border-radius: 7px; display: inline-flex; align-items: center; gap: 5px; }
.ea-segment:hover { color: var(--ea-text); }
.ea-segment-active { background: var(--ea-elev); color: var(--ea-text); box-shadow: var(--ea-shadow); }

/* ---------- tables ---------- */
.ea-table-wrap { border: 1px solid var(--ea-border); border-radius: 12px; overflow: auto; background: var(--ea-elev); }
.ea-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.ea-table th { text-align: left; font-size: 11.5px; font-weight: 600; color: var(--ea-sub); background: var(--ea-subtle); padding: 8px 12px; border-bottom: 1px solid var(--ea-border); white-space: nowrap; }
.ea-table td { padding: 10px 12px; border-bottom: 1px solid var(--ea-border); vertical-align: top; }
.ea-table tr:last-child td { border-bottom: none; }
.ea-table-compact td, .ea-table-compact th { padding: 6px 10px; }
.ea-row-clickable { cursor: pointer; }
.ea-row-clickable:hover { background: var(--ea-subtle); }
.ea-table-title { font-weight: 600; color: var(--ea-text); }
.ea-table-sub { font-size: 11.5px; color: var(--ea-sub); margin-top: 2px; }

/* ---------- timeline ---------- */
.ea-timeline-layout { display: flex; flex-direction: column; height: min(700px, calc(100vh - 340px)); min-height: 480px; border: 1px solid var(--ea-border); border-radius: var(--ea-radius); background: var(--ea-elev); overflow: hidden; }
.ea-timeline-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--ea-border); background: var(--ea-elev); flex-wrap: wrap; }
.ea-timeline-hint { font-size: 11.5px; }
.ea-timeline-scroll { flex: 1; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 16px; background: linear-gradient(180deg, var(--ea-subtle), var(--ea-elev) 120px); scroll-behavior: smooth; }
.ea-timeline-older { text-align: center; padding-bottom: 6px; }
.ea-timeline-error { text-align: center; color: var(--ea-red); font-size: 12px; }
.ea-timeline-item { display: flex; gap: 10px; align-items: flex-start; max-width: 860px; }
.ea-timeline-user { align-self: flex-end; flex-direction: row-reverse; }
.ea-timeline-worker { align-self: flex-start; }
.ea-timeline-lead { align-self: flex-start; }
.ea-timeline-body { min-width: 0; max-width: 100%; }
.ea-timeline-user .ea-timeline-body { display: flex; flex-direction: column; align-items: flex-end; }
.ea-timeline-head { display: flex; align-items: center; gap: 8px; font-size: 12px; margin-bottom: 4px; }
.ea-timeline-head strong { font-weight: 620; }
.ea-bubble { border: 1px solid var(--ea-border); background: var(--ea-elev); border-radius: 12px; padding: 10px 13px; white-space: pre-wrap; word-break: break-word; font-size: 13px; line-height: 1.65; max-width: 720px; }
.ea-bubble-user { background: #eef4ff; border-color: #d6e3fb; }
.ea-bubble-lead { background: var(--ea-elev); }
.ea-bubble-worker { background: var(--ea-elev); }
.ea-timeline-task { font-size: 11.5px; color: var(--ea-sub); margin-top: 4px; }
.ea-receipt-row { display: flex; align-items: center; gap: 7px; font-size: 11px; margin-top: 5px; color: var(--ea-sub); }
.ea-system-event { align-self: center; display: inline-flex; align-items: center; gap: 7px; font-size: 11.5px; color: var(--ea-sub); background: var(--ea-subtle); border: 1px dashed var(--ea-border-strong); border-radius: 999px; padding: 4px 12px; max-width: 92%; }
.ea-system-title { font-weight: 600; color: var(--ea-text); }
.ea-system-detail { opacity: 0.9; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 440px; }
.ea-feedback-item { align-self: stretch; border: 1px solid #e3d8f7; background: linear-gradient(180deg, #fbf9ff, #ffffff); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.ea-feedback-attention { border-color: #f0dcae; background: linear-gradient(180deg, #fdf9ee, #ffffff); }
.ea-feedback-item-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ea-feedback-item-author { display: flex; flex-direction: column; line-height: 1.25; }
.ea-feedback-item-author strong { font-size: 12.5px; }
.ea-feedback-item-author .ea-muted { font-size: 10.5px; }
.ea-feedback-item-badges { display: inline-flex; gap: 5px; flex-wrap: wrap; }
.ea-feedback-item-head .ea-time { margin-left: auto; font-size: 11px; }
.ea-feedback-item-content { font-size: 13px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; }
.ea-feedback-item-task { font-size: 11.5px; color: var(--ea-sub); }
.ea-feedback-item-task span { color: var(--ea-text); font-weight: 550; }
.ea-feedback-item-actions { display: flex; gap: 6px; }

/* ---------- composer ---------- */
.ea-composer { border-top: 1px solid var(--ea-border); padding: 12px 14px; background: var(--ea-elev); }
.ea-composer-row { display: flex; gap: 10px; align-items: flex-end; }
.ea-composer-row .ea-textarea { min-height: 62px; }
.ea-send-btn { height: 34px; }
.ea-composer-hint { font-size: 11px; color: var(--ea-sub); margin-top: 6px; }
.ea-composer-disabled { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--ea-amber); background: var(--ea-amber-bg); border: 1px solid #f0dcae; border-radius: 9px; padding: 8px 10px; }
.ea-composer-disabled .ea-btn { margin-left: auto; }
.ea-quote { border: 1px solid var(--ea-border); border-left: 3px solid var(--ea-purple); border-radius: 8px; padding: 7px 10px; margin-bottom: 8px; background: var(--ea-subtle); }
.ea-quote-head { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--ea-purple); font-weight: 600; }
.ea-quote-head .ea-icon-btn { margin-left: auto; }
.ea-quote-body { font-size: 11.5px; color: var(--ea-sub); margin-top: 3px; }

/* ---------- feedback lists (task drawer) ---------- */
.ea-feedback-list { display: flex; flex-direction: column; gap: 8px; }
.ea-feedback-card { border: 1px solid var(--ea-border); border-radius: 10px; padding: 10px 12px; background: var(--ea-elev); display: flex; flex-direction: column; gap: 6px; }
.ea-feedback-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11.5px; }
.ea-feedback-head .ea-time, .ea-feedback-head .ea-badge + .ea-time { margin-left: auto; }
.ea-feedback-content { font-size: 12.5px; line-height: 1.65; white-space: pre-wrap; }
.ea-feedback-mini { border: 1px solid var(--ea-border); border-radius: 10px; padding: 10px; }

/* ---------- boards ---------- */
.ea-tasks-view { display: flex; flex-direction: column; gap: 14px; }
.ea-board { display: grid; grid-template-columns: repeat(6, minmax(164px, 1fr)); gap: 10px; overflow-x: auto; padding-bottom: 6px; }
.ea-board-column { background: var(--ea-subtle); border: 1px solid var(--ea-border); border-radius: 12px; display: flex; flex-direction: column; min-height: 240px; }
.ea-board-column-head { display: flex; align-items: center; justify-content: space-between; padding: 9px 12px; font-size: 12px; font-weight: 650; border-bottom: 1px solid var(--ea-border); }
.ea-board-count { background: var(--ea-elev); border: 1px solid var(--ea-border); border-radius: 999px; font-size: 10.5px; padding: 0 6px; color: var(--ea-sub); }
.ea-board-column-body { display: flex; flex-direction: column; gap: 8px; padding: 9px; flex: 1; }
.ea-board-empty { font-size: 11.5px; color: var(--ea-sub); text-align: center; padding: 14px 0; border: 1px dashed var(--ea-border-strong); border-radius: 9px; }
.ea-board-card { appearance: none; text-align: left; border: 1px solid var(--ea-border); background: var(--ea-elev); border-radius: 10px; padding: 10px; cursor: pointer; display: flex; flex-direction: column; gap: 7px; box-shadow: var(--ea-shadow); }
.ea-board-card:hover { border-color: var(--ea-border-strong); box-shadow: 0 2px 6px rgba(16, 24, 40, 0.06); }
.ea-board-card-title { font-size: 12.5px; font-weight: 600; line-height: 1.45; }
.ea-board-card-meta { display: flex; flex-wrap: wrap; gap: 4px; }
.ea-board-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11px; }
.ea-abnormal { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; }

/* ---------- task detail ---------- */
.ea-task-detail { display: flex; flex-direction: column; gap: 14px; }
.ea-task-summary { border: 1px solid var(--ea-border); border-radius: 12px; padding: 12px 14px; background: var(--ea-subtle); }
.ea-task-summary-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ea-task-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 11.5px; color: var(--ea-sub); margin-top: 8px; }
.ea-control-panel { border: 1px solid var(--ea-border); border-radius: 12px; padding: 12px 14px; background: var(--ea-elev); display: flex; flex-direction: column; gap: 9px; }
.ea-control-buttons { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; }
.ea-control-status { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; }
.ea-control-status .ea-select { width: auto; padding: 4px 8px; font-size: 12px; }
.ea-control-hint { font-size: 11px; color: var(--ea-sub); }
.ea-control-form { border-top: 1px solid var(--ea-border); padding-top: 11px; display: flex; flex-direction: column; gap: 10px; }
.ea-control-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.ea-task-section { border-top: 1px solid var(--ea-border); padding-top: 12px; }
.ea-task-section:first-of-type { border-top: none; padding-top: 0; }
.ea-task-section-title { font-size: 12.5px; font-weight: 650; margin-bottom: 7px; display: flex; align-items: center; gap: 6px; }
.ea-task-brief { font-size: 13px; }
.ea-result-card { border: 1px solid var(--ea-border); border-radius: 10px; padding: 11px 12px; background: var(--ea-subtle); display: flex; flex-direction: column; gap: 8px; }
.ea-result-summary { font-size: 13px; font-weight: 550; }
.ea-result-output { font-family: var(--dsh-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 11.5px; background: var(--ea-elev); border: 1px solid var(--ea-border); border-radius: 8px; padding: 9px; white-space: pre-wrap; margin: 0; max-height: 220px; overflow: auto; }
.ea-result-list { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.ea-timeline-mini { display: flex; flex-direction: column; gap: 10px; }
.ea-revision { border-left: 2px solid var(--ea-border); padding-left: 10px; display: flex; flex-direction: column; gap: 5px; }
.ea-revision-head { display: flex; align-items: center; gap: 8px; }

/* ---------- project ---------- */
.ea-project-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin: 14px 0 18px; }
.ea-stat { border: 1px solid var(--ea-border); border-radius: 12px; background: var(--ea-elev); padding: 12px 14px; display: flex; flex-direction: column; gap: 5px; }
.ea-stat-label { font-size: 11.5px; color: var(--ea-sub); font-weight: 550; }
.ea-stat-value { font-size: 18px; font-weight: 680; letter-spacing: -0.01em; }
.ea-stat-value-sm { font-size: 13px; font-weight: 600; }
.ea-stat-sub { font-size: 11px; color: var(--ea-sub); line-height: 1.5; }
.ea-stat-avatars { display: flex; align-items: center; padding-top: 2px; }
.ea-project-tabs { margin-top: 4px; }
.ea-project-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ea-project-card { padding: 0; overflow: hidden; }
.ea-project-card-main { appearance: none; text-align: left; width: 100%; border: none; background: none; cursor: pointer; padding: 18px; display: flex; flex-direction: column; gap: 11px; color: inherit; font: inherit; }
.ea-project-card-main:hover { background: var(--ea-subtle); }
.ea-project-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.ea-project-card-meta { display: flex; align-items: center; gap: 7px; margin-top: 6px; flex-wrap: wrap; font-size: 11.5px; }
.ea-project-progress { width: 110px; flex-shrink: 0; text-align: right; }
.ea-project-goal { font-size: 12.5px; color: var(--ea-sub); line-height: 1.65; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ea-project-foot { display: flex; align-items: center; gap: 6px; font-size: 11px; flex-wrap: wrap; }
.ea-progress { height: 5px; border-radius: 999px; background: var(--ea-subtle); overflow: hidden; margin-top: 4px; }
.ea-progress-bar { height: 100%; background: var(--ea-accent); border-radius: 999px; transition: width 200ms ease; }
.ea-overview { display: flex; flex-direction: column; gap: 4px; }
.ea-overview-goal { font-size: 13px; line-height: 1.7; margin-top: 6px; }
.ea-overview-scope { font-size: 12.5px; color: var(--ea-sub); line-height: 1.65; }
.ea-activity-main { min-width: 0; flex: 1; font-size: 12.5px; }
.ea-distribution { display: flex; flex-wrap: wrap; gap: 10px; }
.ea-dist-item { display: inline-flex; align-items: center; gap: 7px; border: 1px solid var(--ea-border); border-radius: 10px; padding: 7px 11px; background: var(--ea-elev); }
.ea-dist-count { font-size: 14px; font-weight: 680; }
.ea-dist-empty { opacity: 0.55; }

/* ---------- memory ---------- */
.ea-memory-view { display: flex; flex-direction: column; }
.ea-memory-list { display: flex; flex-direction: column; gap: 10px; }
.ea-memory-card { padding: 13px 15px; }
.ea-memory-head { display: flex; align-items: center; gap: 8px; font-size: 11.5px; }
.ea-memory-head .ea-mono { margin-left: auto; }
.ea-memory-content { font-size: 13px; line-height: 1.7; margin: 8px 0; white-space: pre-wrap; }
.ea-memory-foot { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 11.5px; padding-top: 8px; border-top: 1px solid var(--ea-border); }

/* ---------- member lists ---------- */
.ea-settings .ea-grid { align-items: start; }
.ea-member-list { display: flex; flex-direction: column; gap: 6px; margin: 12px 0; }
.ea-member-list-compact { margin: 4px 0 0; }
.ea-member-row { display: flex; align-items: center; gap: 10px; border: 1px solid var(--ea-border); border-radius: 10px; padding: 8px 10px; background: var(--ea-elev); }
.ea-member-main { flex: 1; min-width: 0; }

/* ---------- approvals ---------- */
.ea-approval-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 4px 0 16px; }
.ea-approval-list { display: flex; flex-direction: column; gap: 12px; }
.ea-approval-card { padding: 16px 18px; }
.ea-approval-risky { border-left: 3px solid var(--ea-red); }
.ea-approval-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.ea-approval-head-main { min-width: 0; }
.ea-approval-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ea-approval-action { font-size: 12.5px; font-weight: 600; }
.ea-approval-sub { font-size: 11.5px; color: var(--ea-sub); margin-top: 6px; }
.ea-approval-reason { font-size: 12.5px; color: var(--ea-sub); line-height: 1.65; margin-top: 10px; background: var(--ea-subtle); border-radius: 8px; padding: 8px 10px; }
.ea-approval-payload-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; }
.ea-approval-decision { margin-top: 10px; font-size: 12px; color: var(--ea-sub); border-top: 1px solid var(--ea-border); padding-top: 9px; display: flex; flex-direction: column; gap: 4px; }
.ea-approval-comment { color: var(--ea-text); }
.ea-approval-detail { display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; border: 1px solid var(--ea-border); border-radius: 10px; padding: 10px 12px; background: var(--ea-subtle); }

/* ---------- triggers ---------- */
.ea-trigger-list { display: flex; flex-direction: column; gap: 12px; }
.ea-trigger-card { padding: 16px 18px; }
.ea-trigger-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.ea-trigger-title { min-width: 0; }
.ea-trigger-title .ea-chip-row { margin-top: 7px; }
.ea-trigger-grid { display: grid; grid-template-columns: 1.1fr 1.6fr 1fr; gap: 16px; margin-top: 13px; padding-top: 12px; border-top: 1px solid var(--ea-border); font-size: 12px; }
.ea-trigger-expr { font-size: 13px; font-weight: 600; margin: 3px 0; }
.ea-trigger-action { margin: 3px 0; line-height: 1.6; }

/* ---------- ontology ---------- */
.ea-ontology-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.ea-ontology-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 4px; }
.ea-object-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.ea-object-card { padding: 13px 15px; }
.ea-object-name { font-size: 13px; font-weight: 650; }
.ea-details { margin-top: 18px; border-top: 1px solid var(--ea-border); padding-top: 12px; }
.ea-details summary { cursor: pointer; font-size: 12.5px; color: var(--ea-sub); margin-bottom: 8px; }
.ea-codeblock { font-family: var(--dsh-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 11.5px; line-height: 1.6; background: var(--ea-subtle); border: 1px solid var(--ea-border); border-radius: 10px; padding: 12px; white-space: pre-wrap; word-break: break-word; overflow: auto; margin: 8px 0 0; }

/* ---------- admin ---------- */
.ea-admin-grid { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 16px; align-items: start; margin-top: 4px; }
.ea-admin-sidebar { padding: 14px; position: sticky; top: 0; }
.ea-admin-main { min-width: 0; display: flex; flex-direction: column; gap: 14px; }
.ea-admin-bot-list { display: flex; flex-direction: column; gap: 4px; }
.ea-admin-bot-item { appearance: none; border: 1px solid transparent; background: none; text-align: left; display: flex; align-items: center; gap: 9px; padding: 7px 8px; border-radius: 9px; cursor: pointer; color: inherit; font: inherit; }
.ea-admin-bot-item:hover { background: var(--ea-subtle); }
.ea-admin-bot-active { background: var(--ea-subtle); border-color: var(--ea-border); }
.ea-admin-bot-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.ea-admin-bot-name { font-size: 12.5px; font-weight: 600; }
.ea-admin-bot-role { font-size: 11px; color: var(--ea-sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-endpoint-list { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; }
.ea-endpoint { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 7px; font-size: 12px; }
.ea-endpoint:nth-child(odd) { background: var(--ea-subtle); }
.ea-method { font-size: 10px; font-weight: 700; border-radius: 5px; padding: 1px 5px; background: var(--ea-subtle); color: var(--ea-sub); border: 1px solid var(--ea-border); min-width: 40px; text-align: center; }
.ea-method-get { color: var(--ea-blue); border-color: #c8d9fb; background: #eef3fe; }
.ea-method-post { color: var(--ea-green); border-color: #bfe3cb; background: var(--ea-green-bg); }
.ea-endpoint-path { font-size: 11.5px; }
.ea-endpoint-label { margin-left: auto; font-size: 11px; color: var(--ea-sub); }
.ea-audit .ea-toolbar { margin-top: 4px; }
.ea-audit-result { max-width: 320px; font-size: 11.5px; color: var(--ea-sub); word-break: break-word; }

/* ---------- overlays ---------- */
.ea-overlay { position: fixed; inset: 0; z-index: 60; background: rgba(16, 20, 28, 0.32); display: flex; justify-content: flex-end; }
.ea-overlay-center { justify-content: center; align-items: center; padding: 32px; }
.ea-drawer, .ea-modal {
  background: var(--dsh-bg-primary, #fff); color: var(--dsh-text-primary, #1a1d23);
  height: 100%; max-height: 100%; display: flex; flex-direction: column;
  box-shadow: -10px 0 34px rgba(16, 24, 40, 0.16); border: none; outline: none;
  font-family: var(--dsh-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif);
  font-size: 13px; color: #1a1d23;
}
.ea-drawer { max-width: 96vw; }
.ea-modal { height: auto; max-height: 88vh; border-radius: 16px; box-shadow: 0 18px 48px rgba(16, 24, 40, 0.22); max-width: 96vw; }
.ea-drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding: 16px 18px; border-bottom: 1px solid #e5e7eb; }
.ea-drawer-title { font-size: 16px; font-weight: 660; }
.ea-drawer-sub { font-size: 11.5px; color: #65707c; margin-top: 4px; }
.ea-drawer-body { flex: 1; overflow-y: auto; padding: 16px 18px; }
.ea-drawer-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px; border-top: 1px solid #e5e7eb; background: #fafbfc; flex-wrap: wrap; }
.ea-modal-section { margin-top: 14px; }
.ea-overlay .ea-card, .ea-overlay .ea-btn, .ea-overlay .ea-input, .ea-overlay .ea-textarea, .ea-overlay .ea-select, .ea-overlay .ea-badge, .ea-overlay .ea-chip, .ea-overlay .ea-banner, .ea-overlay .ea-empty, .ea-overlay .ea-codeblock, .ea-overlay .ea-kv, .ea-overlay .ea-task-section, .ea-overlay .ea-control-panel, .ea-overlay .ea-task-summary, .ea-overlay .ea-result-card, .ea-overlay .ea-feedback-card {
  --ea-border: #e5e7eb; --ea-border-strong: #d5d9e0; --ea-text: #1a1d23; --ea-sub: #65707c;
  --ea-elev: #fff; --ea-subtle: #f6f7f9; --ea-hover: #f1f3f6; --ea-accent: #16181d; --ea-accent-contrast: #fff;
  --ea-green: #15803d; --ea-green-bg: #eaf7ee; --ea-amber: #a16207; --ea-amber-bg: #fdf6e3;
  --ea-red: #b42318; --ea-red-bg: #fdeceb; --ea-purple: #6d28d9; --ea-purple-bg: #f1ecfe;
}

/* ---------- toasts ---------- */
.ea-toasts {
  position: fixed; right: 22px; bottom: 22px; z-index: 90; display: flex; flex-direction: column; gap: 8px; max-width: 380px;
  font-family: var(--dsh-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif);
}
.ea-toast { display: flex; align-items: flex-start; gap: 8px; background: #ffffff; color: #1a1d23; border: 1px solid #e5e7eb; border-radius: 10px; padding: 9px 12px; font-size: 12.5px; line-height: 1.55; box-shadow: 0 8px 24px rgba(16, 24, 40, 0.14); animation: ea-toast-in 160ms ease; }
@keyframes ea-toast-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.ea-toast-icon { display: inline-flex; margin-top: 1px; }
.ea-toast-ok .ea-toast-icon { color: #15803d; }
.ea-toast-err .ea-toast-icon { color: #b42318; }
.ea-toast-info .ea-toast-icon { color: #2563eb; }
.ea-toast-ok { border-left: 3px solid #15803d; }
.ea-toast-err { border-left: 3px solid #b42318; }
.ea-toast-info { border-left: 3px solid #2563eb; }
.ea-toast-text { flex: 1; word-break: break-word; }
.ea-toast-close { appearance: none; border: none; background: none; color: #9aa1ab; cursor: pointer; padding: 0; display: inline-flex; }

/* ---------- responsive (1280+ primary, graceful below) ---------- */
@media (max-width: 1400px) {
  .ea-project-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ea-board { grid-template-columns: repeat(6, minmax(158px, 1fr)); }
}
@media (max-width: 1180px) {
  .ea-grid-3, .ea-object-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ea-grid-2, .ea-project-grid, .ea-ontology-grid { grid-template-columns: 1fr; }
  .ea-admin-grid { grid-template-columns: 1fr; }
  .ea-admin-sidebar { position: static; }
  .ea-approval-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ea-trigger-grid { grid-template-columns: 1fr; }
}
@media (max-width: 860px) {
  .ea-page { padding: 18px 16px 32px; }
  .ea-grid-3, .ea-grid-2, .ea-object-grid, .ea-project-grid { grid-template-columns: 1fr; }
  .ea-header { flex-direction: column; }
  .ea-project-stats, .ea-approval-summary { grid-template-columns: 1fr 1fr; }
  .ea-form-grid { grid-template-columns: 1fr; }
  .ea-timeline-layout { height: calc(100vh - 300px); }
}
`;
