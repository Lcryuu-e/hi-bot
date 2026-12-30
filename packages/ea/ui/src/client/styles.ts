/** Product styles. Scoped with `ea-`; colors use DSH theme variables with neutral fallbacks. */
export const styles = String.raw`
/* Product surfaces ride the shell theme: every token below resolves through the
   shell's alias layer, so the same page reads correctly in light and dark.
   Every EA surface root must carry one of the scoped classes below (ea-page for
   main pages, ea-settings-page for Settings bodies, ea-overlay / ea-flow-overlay
   for portaled layers); otherwise form/button tokens resolve to nothing and the
   fields lose their borders. See docs/design/STYLE.md. */
.ea-page, .ea-overlay, .ea-toasts, .ea-settings-page, .ea-flow-overlay {
  --ea-border: var(--dsw-alias-border-l2, #e5e7eb);
  --ea-border-strong: var(--dsw-alias-border-l3, #d5d9e0);
  --ea-text: var(--dsw-alias-label-primary, #1a1d23);
  --ea-sub: var(--dsw-alias-label-secondary, #65707c);
  --ea-elev: var(--dsw-alias-card-fill, #ffffff);
  --ea-subtle: var(--dsw-alias-bg-layer-2, #f6f7f9);
  --ea-hover: var(--dsw-alias-interactive-bg-hover, #f1f3f6);
  --ea-accent: var(--dsw-alias-label-primary, #16181d);
  --ea-accent-contrast: var(--dsw-alias-bg-base, #ffffff);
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
}
body[data-ea-mode="projects"] button[aria-label^="在“"][aria-label$="中新建会话"],
body[data-ea-mode="projects"] button[aria-label*="新建会话"] { display: none !important; }
.ea-page {
  box-sizing: border-box;
  min-height: 100%;
  max-width: 1520px;
  margin: 0 auto;
  padding: 26px 30px 48px;
  color: var(--ea-text);
  background: transparent;
  font-family: var(--ds-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif);
  font-size: 13px;
  line-height: 1.55;
  position: relative;
  /* The conversation skeleton paints full-height column resize strips at
     z-index 0 across the content column. A product page is not a resize
     target, so it must own a higher layer; otherwise those strips swallow
     clicks on its own controls and the buttons look dead. */
  z-index: 1;
}
.ea-page-scroll {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  /* The Session composer is a sticky seat above the content column; without
     this reserve the last card's controls sit underneath it and cannot be
     clicked even though they are visible after scrolling. */
  padding-bottom: calc(48px + var(--dsh-composer-height, 128px));
}
.ea-page *, .ea-overlay *, .ea-toasts *, .ea-settings-page *, .ea-flow-overlay * { box-sizing: border-box; }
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

/* ---------- document AI co-creation ---------- */
.ea-doc-coedit-action {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  flex: none; height: 24px; padding: 0 7px; box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-border-l4, #d5d9e0); border-radius: var(--dsw-radius-sm, 6px);
  background: none; color: var(--dsw-alias-label-primary, #1a1d23);
  font-family: var(--dsw-font-family, inherit); font-size: 11px; line-height: 16px; font-weight: 550;
  white-space: nowrap; cursor: pointer;
}
.ea-doc-coedit-action:hover { background: var(--dsw-alias-interactive-bg-hover, #f1f3f6); }
.ea-doc-coedit-action:focus-visible { outline: 2px solid var(--dsw-alias-focus-ring, #4d6bfe); outline-offset: 1px; }
.ea-doc-coedit-overlay {
  position: fixed; inset: 0; z-index: 1500; display: flex;
  background: #0c0e0f; align-items: stretch; justify-content: stretch;
}
.ea-doc-coedit-frame { display: block; width: 100%; height: 100%; border: 0; background: #0c0e0f; }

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
.ea-gate-strip { margin: 14px 0; padding: 12px; border: 1px solid var(--ea-border); border-radius: 12px; background: var(--ea-subtle); }
.ea-gate-strip-head { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; margin-bottom: 8px; }
.ea-gate-strip-body { display: flex; flex-wrap: wrap; gap: 8px; }
.ea-gate-chip { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 220px; max-width: 340px; padding: 10px 12px; border: 1px solid var(--ea-border); border-radius: 10px; background: var(--ea-elev); color: inherit; text-align: left; cursor: pointer; }
.ea-gate-chip:hover { border-color: var(--ea-border-strong); }
.ea-gate-chip-title { font-size: 12px; font-weight: 600; }
.ea-gate-chip-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 11px; }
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
.ea-attention { display: flex; flex-direction: column; gap: 14px; }
.ea-attention-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.ea-attention-list { display: flex; flex-direction: column; gap: 10px; }
.ea-attention-card { border: 1px solid var(--ea-border); border-radius: 12px; padding: 14px; background: var(--ea-surface); display: flex; flex-direction: column; gap: 8px; }
.ea-attention-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ea-attention-time { font-size: 11px; color: var(--ea-muted); }
.ea-attention-question { margin: 0; font-size: 15px; font-weight: 650; }
.ea-attention-context { margin: 0; font-size: 13px; line-height: 1.7; color: var(--ea-text-2); white-space: pre-wrap; }
.ea-attention-evidence { display: flex; flex-wrap: wrap; gap: 6px; }
.ea-attention-options { display: flex; flex-wrap: wrap; gap: 6px; }
.ea-task-review { display: flex; flex-direction: column; gap: 10px; margin: 14px 0; padding: 12px 14px; border: 1px solid var(--ea-border); border-radius: 12px; background: var(--ea-surface); }
.ea-task-review-checks { display: flex; flex-direction: column; gap: 6px; }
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


/* ---------- ontology ---------- */
.ea-ontology-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.ea-ontology-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 4px; }
.ea-object-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.ea-object-card { padding: 13px 15px; }
.ea-object-name { font-size: 13px; font-weight: 650; }
.ea-details { margin-top: 18px; border-top: 1px solid var(--ea-border); padding-top: 12px; }
.ea-details summary { cursor: pointer; font-size: 12.5px; color: var(--ea-sub); margin-bottom: 8px; }
.ea-codeblock { font-family: var(--dsh-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 11.5px; line-height: 1.6; background: var(--ea-subtle); border: 1px solid var(--ea-border); border-radius: 10px; padding: 12px; white-space: pre-wrap; word-break: break-word; overflow: auto; margin: 8px 0 0; }


/* ---------- overlays ---------- */
.ea-overlay { position: fixed; inset: 0; z-index: 1200; background: rgba(16, 20, 28, 0.32); display: flex; justify-content: flex-end; }
.ea-overlay-center { justify-content: center; align-items: center; padding: 32px; }
.ea-drawer, .ea-modal {
  background: var(--ea-elev); color: var(--ea-text);
  height: 100%; max-height: 100%; display: flex; flex-direction: column;
  box-shadow: -10px 0 34px rgba(16, 24, 40, 0.16); border: none; outline: none;
  font-family: var(--ds-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif);
  font-size: 13px;
}
.ea-drawer { max-width: 96vw; }
.ea-modal { height: auto; max-height: 88vh; border-radius: 16px; box-shadow: 0 18px 48px rgba(16, 24, 40, 0.22); max-width: 96vw; }
.ea-drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding: 16px 18px; border-bottom: 1px solid var(--ea-border); }
.ea-drawer-title { font-size: 16px; font-weight: 660; }
.ea-drawer-sub { font-size: 11.5px; color: var(--ea-sub); margin-top: 4px; }
.ea-drawer-body { flex: 1; overflow-y: auto; padding: 16px 18px; }
.ea-drawer-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px; border-top: 1px solid var(--ea-border); background: var(--ea-subtle); flex-wrap: wrap; }
.ea-modal-section { margin-top: 14px; }


/* ---------- toasts ---------- */
.ea-toasts {
  position: fixed; right: 22px; bottom: 22px; z-index: 1300; display: flex; flex-direction: column; gap: 8px; max-width: 380px;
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

/* Enterprise settings section */
.ea-settings-page { display: flex; flex-direction: column; gap: 14px; padding: 2px 2px 24px; }
.ea-settings-section { display: flex; flex-direction: column; gap: 14px; }
.ea-settings-section .ea-section { padding: 0; }
.ea-import-report {
  margin-top: 8px; padding: 10px 12px; border-radius: 10px; font-size: 12px;
  background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08));
}
.ea-import-report p { margin: 2px 0; }
.ea-backup-list { margin: 8px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.ea-backup-list li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 10px; border-radius: 8px; background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08)); }
.ea-ontology-cards { display: flex; flex-direction: column; gap: 8px; }
.ea-ontology-card {
  display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 10px;
  background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08));
}
.ea-tool-floor { display: flex; flex-wrap: wrap; gap: 6px; }
.ea-tool-floor code {
  padding: 1px 6px; border-radius: 6px; font-size: 11px;
  background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.1)); color: var(--dsw-alias-label-secondary, #a6adb8);
}
.ea-im-binding {
  display: flex; flex-direction: column; gap: 10px; padding: 12px;
  border-radius: 10px; background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08));
  font-size: 13px;
}
.ea-im-binding > div { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ea-im-binding > .ea-btn { align-self: flex-start; }
.ea-im-command {
  display: block; padding: 8px 10px; border-radius: 8px; overflow-x: auto;
  background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.2));
  color: var(--dsw-alias-label-primary, #e8eaed);
  font-family: var(--dsw-font-mono, monospace); font-size: 12px;
}
.ea-im-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.ea-im-error { color: var(--dsw-alias-state-error-primary, #ff6b6b); font-size: 12px; margin: 0; }
body.ea-child-session [class*="composerStack"] { display: none !important; }
body.ea-child-session [class*="viewsMore"] { display: none !important; }
.ea-child-artifacts { display: flex; align-items: center; gap: 4px; max-width: 360px; overflow: hidden; }
.ea-child-artifact {
  display: inline-flex; align-items: center; gap: 4px; padding: 3px 7px; border-radius: 5px;
  border: 1px solid transparent; background: var(--dsw-alias-bg-layer-2, #f2f4f7);
  color: var(--dsw-alias-label-secondary, #5b6470); cursor: pointer;
  font-size: 10px; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ea-child-artifact:hover { border-color: var(--dsw-alias-border-l3, #cfd4db); }
.ea-child-artifact-more { font-size: 10px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-taskrun {
  margin: 8px 0 12px 44px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2, #3a3e45);
  border-left: 3px solid var(--dsw-alias-state-accent-primary, #4d6bfe); border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2, #24272d); color: var(--dsw-alias-label-secondary, #c4c9d1);
}
.ea-taskrun-head { display: flex; align-items: center; gap: 7px; }
.ea-taskrun-avatar { display: inline-flex; }
.ea-taskrun-head strong { color: var(--dsw-alias-label-primary, #f2f4f7); font-size: 12px; }
.ea-taskrun-status { color: var(--dsw-alias-state-accent-primary, #8ea1ff); font-size: 11px; }
.ea-taskrun-open { margin-left: auto; border: none; background: transparent; color: var(--dsw-alias-label-tertiary, #7c8590); font-size: 11px; cursor: pointer; }
.ea-taskrun-open:hover { color: var(--dsw-alias-label-primary, #f2f4f7); }
.ea-taskrun-title { margin-top: 5px; font-size: 12px; }
.ea-taskrun-last { margin-top: 3px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-taskrun-artifacts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 7px; }
.ea-taskrun-file { border: 1px solid var(--dsw-alias-border-l2, #3a3e45); background: var(--dsw-alias-bg-layer-3, #34383f); color: var(--dsw-alias-label-secondary, #c4c9d1); border-radius: 5px; padding: 2px 6px; font-size: 10px; cursor: pointer; }
.ea-taskrun-file:hover { border-color: var(--dsw-alias-border-l3, #cfd4db); }
.ea-active-tasks {
  display: flex; align-items: center; gap: 7px; width: 100%; max-width: 720px; height: 34px;
  margin: 0 auto 8px; padding: 0 6px 0 12px; border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l2, #3a3e45);
  background: var(--dsw-alias-bg-layer-2, #24272d); color: var(--dsw-alias-label-secondary, #c4c9d1);
  font-size: 11px; line-height: 1; box-sizing: border-box; overflow: hidden; cursor: pointer;
}
.ea-active-tasks-open {
  display: flex; align-items: center; gap: 7px; flex: 1; min-width: 0; border: none;
  background: transparent; color: inherit; padding: 0; text-align: left; cursor: pointer; font: inherit;
}
.ea-active-pulse { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-accent-primary, #4d6bfe); animation: ea-pulse 1.2s ease-in-out infinite; flex: none; }
@keyframes ea-pulse { 0%,100% { opacity: .35; transform: scale(.85); } 50% { opacity: 1; transform: scale(1.15); } }
.ea-active-bots { display: flex; align-items: center; gap: 4px; flex: none; min-width: 0; }
.ea-active-bot {
  display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px 2px 3px;
  border-radius: 6px; background: var(--dsw-alias-bg-layer-3, #34383f);
  border: 1px solid var(--dsw-alias-border-l2, #3a3e45); min-width: 0;
}
.ea-active-bot strong { color: var(--dsw-alias-state-accent-primary, #8ea1ff); font-weight: 600; max-width: 118px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-active-extra { color: var(--dsw-alias-label-tertiary, #7c8590); font-size: 10px; }
.ea-active-copy { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-active-copy strong { color: var(--dsw-alias-state-accent-primary, #8ea1ff); font-weight: 600; }
.ea-active-close {
  border: none; background: transparent; color: var(--dsw-alias-label-tertiary, #7c8590);
  width: 20px; height: 20px; border-radius: 4px; cursor: pointer; flex: none; font-size: 14px; line-height: 1;
  opacity: 0; transition: opacity .12s ease;
}
.ea-active-tasks:hover .ea-active-close, .ea-active-close:focus-visible { opacity: 1; }
.ea-active-close:hover { background: var(--dsw-alias-bg-layer-3, #34383f); color: var(--dsw-alias-label-primary, #f2f4f7); }
.ea-project-side { padding: 10px 8px; }
.ea-side-label { padding: 4px 8px 8px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-project-side-row { display: flex; align-items: center; gap: 8px; width: 100%; border: none; background: transparent; color: inherit; text-align: left; padding: 8px; border-radius: 8px; cursor: pointer; }
.ea-project-side-row:hover { background: var(--dsw-alias-bg-layer-2, #24272d); }
.ea-project-side-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-label-tertiary, #7c8590); flex: none; }
.ea-project-side-dot[data-status="active"] { background: var(--dsw-alias-state-success-primary, #2ee59d); }
.ea-project-side-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.ea-project-side-count { font-size: 10px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-session-tabs {
  display: flex; align-items: center; gap: 4px; max-width: 520px; overflow-x: auto;
  margin-left: 8px; padding: 0 2px;
}
.ea-session-tab { display: inline-flex; align-items: center; min-width: 0; border-radius: 7px; }
.ea-session-tab.is-active { background: var(--dsw-alias-bg-layer-3, #e8ebef); }
.ea-session-tab-label {
  border: none; background: transparent; padding: 5px 7px; max-width: 160px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: var(--dsw-alias-label-secondary, #5b6470); font-size: 12px; cursor: pointer;
}
.ea-session-tab.is-active .ea-session-tab-label { color: var(--dsw-alias-label-primary, #14181d); font-weight: 600; }
.ea-session-tab-close {
  border: none; background: transparent; color: var(--dsw-alias-label-tertiary, #7c8590);
  width: 18px; height: 18px; padding: 0; border-radius: 4px; cursor: pointer; line-height: 1;
}
.ea-session-tab-close:hover { background: var(--dsw-alias-bg-layer-3, #e8ebef); }
.ea-task-filters { display: flex; gap: 4px; margin-bottom: 14px; }
.ea-task-filter {
  border: none; background: transparent; padding: 6px 12px; border-radius: 8px;
  color: var(--dsw-alias-label-secondary, #5b6470); font-size: 12px; cursor: pointer;
}
.ea-task-filter.is-active { background: var(--dsw-alias-bg-layer-2, #f2f4f7); color: var(--dsw-alias-label-primary, #14181d); font-weight: 600; }
.ea-task-list { display: flex; flex-direction: column; gap: 6px; }
.ea-task-row {
  display: flex; align-items: center; gap: 10px; width: 100%; padding: 11px 12px;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 12px;
  background: var(--dsw-alias-card-fill, #fff); color: inherit; text-align: left; cursor: pointer;
}
.ea-task-row:hover { border-color: var(--dsw-alias-border-l3, #cfd4db); }
.ea-task-mark { display: grid; place-items: center; flex: none; }
.ea-task-main { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0; }
.ea-task-title { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-task-sub { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-task-side { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex: none; }
.ea-task-time { font-size: 10px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-im-embedded { min-height: 320px; }
.ea-im-delivery-list { display: flex; flex-direction: column; gap: 6px; }
.ea-im-delivery-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 10px; border: 1px solid var(--ea-border); border-radius: 8px; background: var(--ea-elev); }
.ea-im-delivery-main { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
.ea-im-delivery-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; font-size: 11px; }
.ea-im-bot-list { display: flex; flex-direction: column; gap: 10px; }
.ea-im-bot-row {
  display: flex; flex-direction: column; gap: 8px; padding: 10px 12px;
  border-radius: 10px; background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08));
}
.ea-im-bot-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; }
.ea-im-binding-list { display: flex; flex-wrap: wrap; gap: 6px; font-size: 11.5px; }
.ea-im-binding-chip {
  display: inline-flex; align-items: center; gap: 6px; padding: 3px 7px; border-radius: 7px;
  background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.18));
}
.ea-im-binding-chip code { font-size: 10.5px; color: var(--dsw-alias-label-secondary, #a6adb8); }
.ea-im-bot-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ea-im-bot-actions .ea-input { flex: 1; min-width: 160px; }
.ea-im-bot-actions .ea-im-command { flex-basis: 100%; }
.ea-im-missing { display: flex; flex-direction: column; gap: 8px; }

/* Product channel surface: only WeChat, Feishu, DingTalk and WeCom are offered.
   dsh-im still ships its other channel adapters, but they are not product
   choices and must not appear in either Settings or the plugin panel. */
#dim-tab-qq,
#dim-tab-slack,
#dim-tab-telegram,
#dim-tab-discord,
#dim-tab-whatsapp,
#dim-tab-imessage,
#dim-tab-email,
#dim-tab-matrix,
#dim-tab-office {
  display: none !important;
}


/* Organization graph (ontology data tab) */
.ea-org { display: flex; flex-direction: column; gap: 10px; }
.ea-org-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.ea-org-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.ea-org-canvas { height: 480px; border: 1px solid var(--ea-border); border-radius: 12px; overflow: hidden; background: var(--ea-subtle); }
.ea-org-node { width: 210px; display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid var(--ea-border); border-radius: 10px; background: var(--ea-elev); color: var(--ea-text); }
.ea-org-node-department { border-left: 3px solid var(--dsw-alias-state-business-primary, #2ee59d); }
.ea-org-node-employee { border-left: 3px solid rgba(61, 139, 255, 0.75); }
.ea-org-node-title { font-size: 12.5px; font-weight: 600; }
.ea-org-node-sub { font-size: 11px; color: var(--ea-sub); }
.ea-org-node-duty { max-width: 100%; overflow: hidden; font-size: 10.5px; color: var(--ea-sub); text-overflow: ellipsis; white-space: nowrap; }
.ea-org-node-meta { font-size: 10.5px; color: var(--ea-sub); }
.ea-org-handle { width: 6px; height: 6px; opacity: 0; pointer-events: none; }

/* Business flows (canvas, list, project view) */
.ea-general-defaults { border: 1px solid var(--dsw-alias-border-l2, rgba(127, 137, 150, 0.24)); border-radius: 10px; padding: 10px 12px; }
.ea-general-defaults > summary { cursor: pointer; font-size: 12.5px; color: var(--dsw-alias-label-secondary, #a6adb8); }
.ea-general-defaults[open] > summary { margin-bottom: 10px; }
.ea-flow-list { display: flex; flex-direction: column; gap: 12px; }
.ea-flow-list-head { display: block; }
.ea-flow-list-actions { display: flex; justify-content: flex-start; }
.ea-flow-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 10px; }
.ea-flow-card { display: flex; flex-direction: column; gap: 6px; padding: 12px; border-radius: 12px; background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08)); }
.ea-flow-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ea-flow-card-name { font-size: 13px; font-weight: 600; }
.ea-flow-card-desc { margin: 0; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-flow-card-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-flow-card-actions { display: flex; gap: 6px; margin-top: 4px; }
.ea-flow-editor { display: flex; flex-direction: column; gap: 8px; }
.ea-flow-overlay { position: fixed; inset: 0; z-index: 1100; display: flex; flex-direction: column; gap: 10px; padding: 16px 20px; background: var(--dsw-alias-bg-base, #0f1114); overflow: hidden; }
.ea-flow-overlay .ea-flow-body { height: auto; flex: 1; min-height: 0; }

.ea-flow-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ea-flow-toolbar-title { font-size: 13px; font-weight: 600; }
.ea-flow-toolbar-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-flow-toolbar-spacer { flex: 1; }
.ea-flow-hint { font-size: 11.5px; color: var(--dsw-alias-state-warn-primary, #f2a63b); }
.ea-flow-body { display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 10px; height: 60vh; min-height: 360px; }
.ea-flow-canvas { position: relative; height: 100%; min-height: 0; border: 1px solid var(--dsw-alias-border-l2, rgba(127, 137, 150, 0.24)); border-radius: 12px; overflow: hidden; background: var(--dsw-alias-bg-l1, rgba(0, 0, 0, 0.12)); }
.ea-flow-canvas-readonly { height: 54vh; margin-top: 10px; }
.ea-flow-panel { min-height: 0; overflow-y: auto; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2, rgba(127, 137, 150, 0.24)); border-radius: 12px; }
.ea-flow-panel-title { margin: 0 0 8px; font-size: 12.5px; font-weight: 600; }
.ea-flow-node { width: 190px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, rgba(127, 137, 150, 0.3)); background: var(--dsw-alias-bg-l2, #22262b); color: var(--dsw-alias-label-primary, #e9edf2); font-size: 12px; }
.ea-flow-node-selected { border-color: var(--dsw-alias-state-business-primary, #2ee59d); box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #2ee59d); }
.ea-flow-node-done { border-color: rgba(46, 229, 157, 0.5); }
.ea-flow-node-running, .ea-flow-node-review { border-color: rgba(242, 166, 59, 0.6); }
.ea-flow-node-blocked { border-color: rgba(224, 92, 122, 0.6); }
.ea-flow-node-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; }
.ea-flow-node-title { font-weight: 600; line-height: 1.35; }
.ea-flow-node-remove { border: none; background: transparent; color: var(--dsw-alias-label-tertiary, #7c8590); cursor: pointer; font-size: 13px; line-height: 1; padding: 0 2px; }
.ea-flow-node-remove:hover { color: var(--dsw-alias-label-primary, #e9edf2); }
.ea-flow-node-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-flow-node-badge { padding: 1px 5px; border-radius: 5px; background: rgba(127, 137, 150, 0.16); }
.ea-flow-node-badge-warn { color: var(--dsw-alias-state-warn-primary, #f2a63b); }
.ea-flow-node-status { margin-left: auto; padding: 1px 6px; border-radius: 999px; background: rgba(127, 137, 150, 0.18); }
.ea-flow-node-status-done { color: #147a4e; background: rgba(46, 229, 157, 0.18); }
.ea-flow-node-status-running, .ea-flow-node-status-review { color: #a06a12; background: rgba(242, 166, 59, 0.2); }
.ea-flow-node-status-blocked { color: #b43a55; background: rgba(224, 92, 122, 0.2); }
.ea-flow-handle { width: 9px; height: 9px; border: 2px solid var(--dsw-alias-bg-base, #14171a); background: var(--dsw-alias-state-business-primary, #2ee59d); }
.ea-flow-outputs-head { display: flex; align-items: center; justify-content: space-between; margin: 8px 0 4px; font-size: 12px; }
.ea-flow-output { display: flex; flex-direction: column; gap: 6px; padding: 8px; margin-bottom: 8px; border-radius: 10px; background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08)); }
.ea-flow-output-row { display: flex; align-items: center; gap: 6px; }
.ea-flow-output-row .ea-input { flex: 1; min-width: 0; }
.ea-flow-output-meta { gap: 10px; }
.ea-flow-output-meta .ea-select { width: auto; min-width: 118px; }
.ea-flow-summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ea-flow-summary-name { font-size: 13px; font-weight: 600; }
.ea-flow-summary-meta { font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-flow-task-card { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08)); }
.ea-flow-task-actions { display: flex; gap: 6px; }
.ea-flow-preview { display: flex; flex-direction: column; gap: 4px; margin: 4px 0 10px; padding: 8px 10px; border-radius: 10px; background: var(--dsw-alias-bg-l2, rgba(127, 137, 150, 0.08)); }
.ea-flow-preview-row { display: flex; align-items: baseline; gap: 8px; font-size: 11.5px; }
.ea-flow-preview-index { color: var(--dsw-alias-label-tertiary, #7c8590); min-width: 12px; }
.ea-flow-preview-title { font-weight: 500; }
.ea-flow-preview-meta { color: var(--dsw-alias-label-tertiary, #7c8590); }

/* ---------- cross-project board ---------- */
.ea-board-page { width: 100%; max-width: 100%; min-width: 0; overflow-x: hidden; }
.ea-board-section { min-width: 0; }
.ea-board-columns { width: 100%; max-width: 100%; min-width: 0; }
.ea-board-toolbar {
  display: flex; align-items: center; justify-content: space-between; gap: 14px;
  flex-wrap: wrap; margin-bottom: 14px;
}
.ea-board-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ea-board-filters .ea-select { width: auto; min-width: 132px; }
.ea-board-updated { font-size: 11.5px; color: var(--ea-sub); }
.ea-board-alerts {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px;
  margin-bottom: 12px;
}
.ea-board-alert {
  display: flex; flex-direction: column; gap: 2px; padding: 11px 13px;
  border: 1px solid var(--ea-border); border-radius: 10px;
  background: var(--ea-elev); box-shadow: inset 3px 0 0 var(--ea-border-strong);
}
.ea-board-alert span { font-size: 11.5px; color: var(--ea-sub); font-weight: 550; }
.ea-board-alert strong { font-size: 19px; line-height: 1.2; }
.ea-board-alert small { font-size: 10.5px; color: var(--ea-sub); line-height: 1.4; }
.ea-board-alert-amber { box-shadow: inset 3px 0 0 #f2a63b; }
.ea-board-alert-purple { box-shadow: inset 3px 0 0 #7b61ff; }
.ea-board-alert-red { box-shadow: inset 3px 0 0 #e05c7a; }
.ea-board-alert-muted { box-shadow: inset 3px 0 0 #9aa3ad; }
.ea-board-metrics { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.ea-board-section { margin-top: 20px; }
.ea-board-section-head {
  display: flex; align-items: flex-end; justify-content: space-between; gap: 12px;
  margin-bottom: 9px;
}
.ea-board-section-head h2 { font-size: 14px; font-weight: 650; }
.ea-board-section-head p { margin-top: 3px; font-size: 11.5px; color: var(--ea-sub); }
.ea-board-muted { font-size: 11px; color: var(--ea-sub); }
.ea-board-delegations { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
.ea-board-delegation {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px;
  border: 1px solid var(--ea-border); border-radius: 10px; background: var(--ea-elev);
}
.ea-board-delegation-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.ea-board-delegation-body strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.ea-board-delegation-body span { font-size: 11px; color: var(--ea-sub); }
.ea-board-health { border: 1px solid var(--ea-border); border-radius: 12px; overflow: hidden; background: var(--ea-elev); }
.ea-board-health-row {
  display: grid; grid-template-columns: minmax(130px, 1.4fr) minmax(150px, 1.4fr) 70px minmax(90px, .9fr) 92px 76px;
  align-items: center; gap: 12px; padding: 10px 14px;
  border-bottom: 1px solid var(--ea-border); font-size: 12px;
}
.ea-board-health-row:last-child { border-bottom: none; }
.ea-board-health-header { background: var(--ea-subtle); color: var(--ea-sub); font-size: 10.5px; font-weight: 600; }
.ea-board-health-row strong { font-size: 12.5px; font-weight: 600; }
.ea-board-progress { display: flex; flex-direction: column; gap: 3px; }
.ea-board-progress-head { display: flex; justify-content: space-between; font-size: 10.5px; color: var(--ea-sub); }
.ea-board-gate { font-weight: 600; color: var(--ea-text); }
.ea-board-members { display: flex; align-items: center; }
.ea-board-members .ea-bot-avatar { margin-right: -6px; }
.ea-board-health .ea-badge { justify-self: start; }
.ea-board-columns {
  display: flex; align-items: flex-start; gap: 10px; overflow-x: auto;
  padding: 2px 0 12px; scroll-snap-type: x proximity;
}
.ea-board-column {
  flex: 0 0 268px; min-height: 260px; max-height: 570px; display: flex; flex-direction: column;
  border: 1px solid var(--ea-border); border-radius: 12px; background: var(--ea-subtle);
  scroll-snap-align: start;
}
.ea-board-column-head {
  display: flex; flex-direction: column; gap: 2px; padding: 10px 12px 8px;
  border-bottom: 1px solid var(--ea-border);
}
.ea-board-column-head > div { display: flex; align-items: center; gap: 7px; }
.ea-board-column-head strong { font-size: 12.5px; }
.ea-board-column-head > span { font-size: 10.5px; color: var(--ea-sub); }
.ea-board-column-head .ea-badge { margin-left: auto; }
.ea-board-column-body { display: flex; flex-direction: column; gap: 7px; padding: 8px; overflow-y: auto; }
.ea-board-task {
  display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 10px;
  border: 1px solid var(--ea-border); background: var(--ea-elev);
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.03);
}
.ea-board-task-gate { border-left: 3px solid #7b61ff; }
.ea-board-task-integration { border-left: 3px solid #3d8bff; }
.ea-board-task-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.ea-board-task-title { font-size: 12.5px; font-weight: 600; line-height: 1.45; }
.ea-board-task-project { font-size: 10.5px; color: var(--ea-sub); }
.ea-board-task-footer { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 1px; }
.ea-board-person { display: inline-flex; align-items: center; gap: 5px; min-width: 0; font-size: 10.5px; color: var(--ea-sub); }
.ea-board-person span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-board-task-meta { flex: none; font-size: 10px; color: var(--ea-sub); text-align: right; }
.ea-board-task-note { padding: 4px 6px; border-radius: 6px; font-size: 10.5px; color: #b42318; background: var(--ea-red-bg); }
.ea-board-task-note.is-muted { color: var(--ea-sub); background: var(--ea-subtle); }
@media (max-width: 1100px) {
  .ea-board-alerts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ea-board-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ea-board-health-row { grid-template-columns: minmax(120px, 1.2fr) minmax(130px, 1.2fr) 64px 80px; }
  .ea-board-health-row > :nth-child(5), .ea-board-health-row > :nth-child(6) { display: none; }
}

/* ---------- board refinement ---------- */
.ea-board-page { max-width: 1440px; padding-bottom: 30px; }
.ea-board-page .ea-header { margin-bottom: 14px; }
.ea-board-updated { font-size: 11.5px; color: var(--ea-sub); white-space: nowrap; }
.ea-board-refresh { white-space: nowrap; }
.ea-board-toolbar { margin-bottom: 10px; }
.ea-board-sample { font-size: 10.5px; color: var(--ea-sub); }
.ea-board-attention {
  display: flex; align-items: center; gap: 20px; padding: 11px 15px;
  border: 1px solid var(--ea-border); border-left: 3px solid #f2a63b;
  border-radius: 10px; background: var(--ea-elev);
}
.ea-board-attention-lead { display: flex; align-items: baseline; gap: 7px; white-space: nowrap; }
.ea-board-attention-lead span { font-size: 11.5px; color: var(--ea-sub); }
.ea-board-attention-lead strong { font-size: 22px; line-height: 1; }
.ea-board-attention-items { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; font-size: 11.5px; color: var(--ea-sub); }
.ea-board-attention-items span { display: inline-flex; align-items: baseline; gap: 5px; }
.ea-board-attention-items strong { font-size: 14px; color: var(--ea-text); }
.ea-board-link { margin-left: auto; border: none; background: transparent; color: var(--ea-green); font-size: 12px; cursor: pointer; }
.ea-board-kpi {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: 10px; border: 1px solid var(--ea-border); border-radius: 10px;
  background: var(--ea-elev); overflow: hidden;
}
.ea-board-kpi-cell { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 13px 17px; min-width: 0; }
.ea-board-kpi-cell > span { font-size: 11.5px; color: var(--ea-sub); }
.ea-board-kpi-cell > strong { font-size: 26px; line-height: 1.15; font-weight: 650; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.ea-board-kpi-cell > small { font-size: 10.5px; color: var(--ea-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ea-board-kpi-cell > i { position: absolute; right: 0; top: 13px; bottom: 13px; width: 1px; background: var(--ea-border); }
.ea-board-section { margin-top: 16px; }
.ea-board-section-head { margin-bottom: 7px; }
.ea-board-section-head h2 { font-size: 13px; font-weight: 650; }
.ea-board-section-head p { font-size: 10.5px; margin-top: 2px; }
.ea-board-health { border-radius: 10px; }
.ea-board-health-row { padding: 8px 13px; grid-template-columns: minmax(120px, 1.3fr) minmax(145px, 1.5fr) 58px minmax(78px, .8fr) 82px 62px; gap: 10px; font-size: 11.5px; }
.ea-board-health-header { font-size: 10px; }
.ea-board-progress-head { font-size: 10px; }
.ea-board-health .ea-progress { height: 4px; margin-top: 1px; }
.ea-board-members .ea-bot-avatar { margin-right: -5px; }
.ea-board-delegations {
  display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
  margin-top: 12px; padding: 8px 2px 0; border-top: 1px solid var(--ea-border);
}
.ea-board-delegations-label { font-size: 11px; font-weight: 600; color: var(--ea-sub); white-space: nowrap; }
.ea-board-delegation { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--ea-sub); min-width: 0; }
.ea-board-delegation strong { color: var(--ea-text); font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px; }
.ea-board-tasks-section { margin-top: 14px; }
.ea-board-columns { gap: 8px; overflow-x: auto; }
.ea-board-column {
  flex: 1 1 0; min-width: 220px; min-height: 220px; max-height: 420px;
  background: transparent; border: none; border-top: 1px solid var(--ea-border); border-radius: 0;
}
.ea-board-column-head { padding: 8px 4px 7px; border-bottom: none; flex-direction: row; align-items: baseline; justify-content: space-between; gap: 6px; }
.ea-board-column-head > div { gap: 5px; }
.ea-board-column-head strong { font-size: 12px; }
.ea-board-column-head > span { font-size: 9.5px; color: var(--ea-sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-board-count { display: inline-flex; min-width: 17px; height: 17px; padding: 0 4px; align-items: center; justify-content: center; border-radius: 999px; background: var(--ea-subtle); color: var(--ea-sub); font-size: 10px; }
.ea-board-column-body { padding: 0 2px 4px; gap: 6px; }
.ea-board-task { gap: 4px; padding: 8px 9px; border-radius: 8px; box-shadow: none; border-color: var(--ea-border); }
.ea-board-task-gate { border-left: 2px solid #7b61ff; }
.ea-board-task-integration { border-left: 2px solid #3d8bff; }
.ea-board-task.is-problem { border-color: rgba(224, 92, 122, 0.45); }
.ea-board-task-line { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; }
.ea-board-task-title { font-size: 12px; font-weight: 600; line-height: 1.4; }
.ea-board-priority { flex: none; padding: 1px 4px; border-radius: 4px; font-size: 9px; line-height: 15px; }
.ea-board-priority-high { color: #a16207; background: var(--ea-amber-bg); }
.ea-board-priority-urgent { color: var(--ea-red); background: var(--ea-red-bg); }
.ea-board-task-meta { display: flex; align-items: center; gap: 4px; min-width: 0; font-size: 9.5px; color: var(--ea-sub); white-space: nowrap; overflow: hidden; }
.ea-board-task-meta > span { overflow: hidden; text-overflow: ellipsis; }
.ea-board-task-meta .ea-bot-avatar { flex: none; }
.ea-board-meta-sep { color: var(--ea-border-strong); }
.ea-board-task-age { margin-left: auto; font-size: 9px; color: var(--ea-sub); }
.ea-board-task-kind { align-self: flex-start; font-size: 9px; color: var(--ea-sub); }
.ea-board-task-note { margin-top: 1px; padding: 3px 5px; border-radius: 4px; font-size: 9.5px; color: var(--ea-red); background: var(--ea-red-bg); }
.ea-board-task-note.is-muted { color: var(--ea-sub); background: var(--ea-subtle); }
.ea-board-more { border: none; background: transparent; color: var(--ea-sub); font-size: 10px; text-align: left; padding: 3px 4px; cursor: pointer; }
.ea-board-column-done .ea-board-task { opacity: .82; }
.ea-board-column-exception .ea-board-task { background: color-mix(in srgb, var(--ea-elev) 82%, var(--ea-red-bg)); }
@media (max-width: 900px) {
  .ea-board-attention { align-items: flex-start; flex-direction: column; gap: 5px; }
  .ea-board-link { margin-left: 0; }
  .ea-board-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ea-board-health-row { grid-template-columns: minmax(110px, 1.2fr) minmax(130px, 1.3fr) 54px 70px; }
  .ea-board-health-row > :nth-child(5), .ea-board-health-row > :nth-child(6) { display: none; }
}

/* ---------- board v3: levels, tabs, charts ---------- */
body[data-ea-board-focus] [data-sidebar-collapsed] > :first-child { display: none !important; }
body[data-ea-board-focus] .ea-nav-rail { display: none !important; }
.ea-board-page { max-width: 1500px; padding-bottom: 30px; }
.ea-board-page .ea-header { margin-bottom: 10px; }
.ea-board-tabs {
  display: flex; align-items: center; gap: 4px; border-bottom: 1px solid var(--ea-border);
  margin-bottom: 14px; padding-bottom: 0;
}
.ea-board-tabs button {
  position: relative; border: none; background: transparent; color: var(--ea-sub);
  font: inherit; font-size: 12.5px; padding: 8px 14px 10px; cursor: pointer;
}
.ea-board-tabs button.is-active { color: var(--ea-text); font-weight: 600; }
.ea-board-tabs button.is-active::after {
  content: ''; position: absolute; left: 12px; right: 12px; bottom: -1px; height: 2px;
  border-radius: 2px 2px 0 0; background: var(--ea-green);
}
.ea-board-sample { margin-left: auto; font-size: 10.5px; color: var(--ea-sub); }
.ea-board-tab-body { display: flex; flex-direction: column; gap: 14px; }
.ea-board-updated { font-size: 11.5px; color: var(--ea-sub); white-space: nowrap; }
.ea-board-attention {
  display: flex; align-items: center; gap: 20px; padding: 11px 15px;
  border: 1px solid var(--ea-border); border-left: 3px solid #f2a63b;
  border-radius: 10px; background: var(--ea-elev);
}
.ea-board-attention-lead { display: flex; align-items: baseline; gap: 7px; white-space: nowrap; }
.ea-board-attention-lead span { font-size: 11.5px; color: var(--ea-sub); }
.ea-board-attention-lead strong { font-size: 22px; line-height: 1; }
.ea-board-attention-items { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; font-size: 11.5px; color: var(--ea-sub); }
.ea-board-attention-items span { display: inline-flex; align-items: baseline; gap: 5px; }
.ea-board-attention-items strong { font-size: 14px; color: var(--ea-text); }
.ea-board-link { margin-left: auto; border: none; background: transparent; color: var(--ea-green); font-size: 12px; cursor: pointer; }
.ea-board-kpi {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  border: 1px solid var(--ea-border); border-radius: 10px; background: var(--ea-elev); overflow: hidden;
}
.ea-board-kpi-cell { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 13px 17px; min-width: 0; }
.ea-board-kpi-cell > span { font-size: 11.5px; color: var(--ea-sub); }
.ea-board-kpi-cell > strong { font-size: 26px; line-height: 1.15; font-weight: 650; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.ea-board-kpi-cell > small { font-size: 10.5px; color: var(--ea-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ea-board-kpi-cell > i { position: absolute; right: 0; top: 13px; bottom: 13px; width: 1px; background: var(--ea-border); }
.ea-board-chart-grid { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); gap: 12px; }
.ea-board-chart-card {
  min-width: 0; padding: 14px 16px; border: 1px solid var(--ea-border);
  border-radius: 11px; background: var(--ea-elev);
}
.ea-board-chart-card > header { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.ea-board-chart-card h2 { font-size: 13px; font-weight: 650; }
.ea-board-chart-card header span { display: block; margin-top: 2px; font-size: 10.5px; color: var(--ea-sub); }
.ea-board-chart-wide { width: 100%; }
.ea-board-chart-legend { margin-top: 4px !important; white-space: nowrap; font-size: 10px !important; }
.ea-board-donut-wrap { display: flex; align-items: center; gap: 24px; min-height: 138px; }
.ea-board-donut {
  position: relative; flex: none; width: 126px; height: 126px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.ea-board-donut::after { content: ''; position: absolute; inset: 22px; border-radius: 50%; background: var(--ea-elev); }
.ea-board-donut-hole { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; }
.ea-board-donut-hole strong { font-size: 28px; line-height: 1; }
.ea-board-donut-hole span { margin-top: 3px; font-size: 10px; color: var(--ea-sub); }
.ea-board-legend { display: flex; flex-direction: column; gap: 8px; min-width: 0; flex: 1; }
.ea-board-legend-row { display: flex; align-items: center; gap: 7px; font-size: 11.5px; color: var(--ea-sub); }
.ea-board-legend-row i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.ea-board-legend-row strong { margin-left: auto; color: var(--ea-text); font-size: 12.5px; }
.ea-board-stack-wrap { display: flex; flex-direction: column; gap: 14px; justify-content: center; min-height: 138px; }
.ea-board-stack { display: flex; height: 28px; border-radius: 7px; overflow: hidden; gap: 2px; background: var(--ea-subtle); }
.ea-board-stack > span { display: block; height: 100%; min-width: 2px; }
.ea-board-stack-legend { display: flex; gap: 16px; flex-wrap: wrap; }
.ea-board-stack-legend > span { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--ea-sub); }
.ea-board-stack-legend i { width: 7px; height: 7px; border-radius: 2px; }
.ea-board-stack-legend strong { color: var(--ea-text); margin-left: 2px; }
.ea-board-bubble { min-height: 220px; }
.ea-board-bubble svg { width: 100%; height: 220px; overflow: visible; }
.ea-board-axis { stroke: var(--ea-border-strong); stroke-width: 1; }
.ea-board-axis-label { fill: var(--ea-sub); font-size: 9px; }
.ea-board-bubble-label { fill: var(--ea-text); font-size: 10px; font-weight: 600; }
.ea-board-bubble-value { fill: #fff; font-size: 10px; font-weight: 700; }
.ea-board-chart-note { margin-top: -2px; font-size: 10px; color: var(--ea-sub); }
.ea-board-tab-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; }
.ea-board-tab-heading h2 { font-size: 13px; font-weight: 650; }
.ea-board-tab-heading span { display: block; margin-top: 2px; font-size: 10.5px; color: var(--ea-sub); }
.ea-board-tab-heading .ea-select { width: auto; min-width: 130px; }
.ea-board-project-table, .ea-board-bot-table { border: 1px solid var(--ea-border); border-radius: 11px; overflow: hidden; background: var(--ea-elev); }
.ea-board-project-row {
  display: grid; grid-template-columns: minmax(170px, 1.4fr) minmax(140px, 1.3fr) minmax(100px, .9fr) 80px 95px 80px;
  align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--ea-border); font-size: 11.5px;
}
.ea-board-project-row:last-child, .ea-board-bot-row:last-child { border-bottom: none; }
.ea-board-project-header, .ea-board-bot-header { background: var(--ea-subtle); color: var(--ea-sub); font-size: 10px; font-weight: 600; }
.ea-board-project-name { display: flex; align-items: center; gap: 9px; min-width: 0; }
.ea-board-project-name > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ea-board-project-name strong { font-size: 12.5px; }
.ea-board-project-name span { font-size: 10px; color: var(--ea-sub); }
.ea-board-ring {
  position: relative; display: inline-flex; flex: none; align-items: center; justify-content: center; border-radius: 50%;
}
.ea-board-ring::after { content: ''; position: absolute; inset: 5px; border-radius: 50%; background: var(--ea-elev); }
.ea-board-ring span { position: relative; z-index: 1; font-size: 9px; font-weight: 650; }
.ea-board-project-work { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ea-board-project-work > div:first-child { display: flex; justify-content: space-between; font-size: 10px; color: var(--ea-sub); }
.ea-board-gatebar { display: inline-flex; align-items: center; gap: 3px; }
.ea-board-gatebar i { width: 14px; height: 6px; border-radius: 2px; background: var(--ea-subtle); }
.ea-board-gatebar i.is-done { background: #7b61ff; }
.ea-board-gatebar span { margin-left: 4px; font-size: 10px; color: var(--ea-sub); }
.ea-board-risk { color: var(--ea-red); font-size: 10.5px; }
.ea-board-risk-none { color: var(--ea-sub); }
.ea-board-project-footer { display: flex; justify-content: space-between; align-items: center; font-size: 10.5px; color: var(--ea-sub); }
.ea-board-project-footer .ea-board-link { margin-left: 0; }
.ea-board-bars { display: flex; flex-direction: column; gap: 10px; }
.ea-board-bar-row { display: grid; grid-template-columns: 130px minmax(0, 1fr) 26px; align-items: center; gap: 12px; }
.ea-board-bar-person { display: inline-flex; align-items: center; gap: 7px; min-width: 0; font-size: 11.5px; }
.ea-board-bar-person span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-board-bar-track { height: 10px; border-radius: 999px; background: var(--ea-subtle); overflow: hidden; }
.ea-board-bar-track i { display: block; height: 100%; border-radius: 999px; }
.ea-board-bar-row > strong { text-align: right; font-size: 12px; font-variant-numeric: tabular-nums; }
.ea-board-bot-row {
  display: grid; grid-template-columns: minmax(150px, 1.3fr) 70px 56px 56px 92px minmax(110px, 1.1fr) 70px;
  align-items: center; gap: 10px; padding: 9px 14px; border-bottom: 1px solid var(--ea-border); font-size: 11.5px;
}
.ea-board-bot-name { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.ea-board-bot-name > span:last-child { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.ea-board-bot-name strong { font-size: 12px; }
.ea-board-bot-name small { font-size: 9.5px; color: var(--ea-sub); }
.ea-board-bot-count { font-size: 13px; font-variant-numeric: tabular-nums; }
.ea-board-bot-latest { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ea-sub); }
.ea-board-delegation-count { color: var(--ea-purple); font-size: 10.5px; }
.ea-board-delegation-note { font-size: 10px; color: var(--ea-sub); }
@media (max-width: 1050px) {
  .ea-board-chart-grid { grid-template-columns: 1fr; }
  .ea-board-project-row { grid-template-columns: minmax(150px, 1.3fr) minmax(120px, 1.2fr) 90px 75px; }
  .ea-board-project-row > :nth-child(5), .ea-board-project-row > :nth-child(6) { display: none; }
  .ea-board-bot-row { grid-template-columns: minmax(130px, 1.2fr) 65px 50px 50px 80px minmax(90px, 1fr); }
  .ea-board-bot-row > :nth-child(7) { display: none; }
}
@media (max-width: 700px) {
  .ea-board-attention { align-items: flex-start; flex-direction: column; gap: 5px; }
  .ea-board-link { margin-left: 0; }
  .ea-board-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ea-board-tabs button { padding-left: 10px; padding-right: 10px; }
  .ea-board-sample { display: none; }
  .ea-board-donut-wrap { flex-direction: column; align-items: flex-start; }
}

/* ---------- board v4: colour-block dashboard ---------- */
body[data-ea-board-focus] [data-shell-leading],
body[data-ea-board-focus] button[aria-label="打开侧边栏"],
body[data-ea-board-focus] button[aria-label="收起侧边栏"] { display: none !important; }
.ea-board-v4 {
  box-sizing: border-box; width: 100%; max-width: 1500px; min-height: 100%; margin: 0 auto;
  padding: 14px 26px 30px; color: #e8edf2; background: #111315;
  font-family: var(--ds-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
}
.ea-v4-top { display: flex; align-items: center; gap: 20px; min-height: 42px; margin-bottom: 18px; }
.ea-v4-back {
  display: inline-flex; align-items: center; gap: 8px; border: none; background: transparent;
  color: #8e99a5; font: inherit; font-size: 12px; cursor: pointer; padding: 0;
}
.ea-v4-back:hover { color: #e8edf2; }
.ea-v4-back-icon {
  display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px;
  border-radius: 9px; background: #25292d; color: #e8edf2; font-size: 17px;
}
.ea-v4-tabs { display: flex; align-items: center; gap: 4px; }
.ea-v4-tabs button {
  border: none; background: transparent; color: #8e99a5; font: inherit; font-size: 13px;
  padding: 7px 15px; border-radius: 9px; cursor: pointer;
}
.ea-v4-tabs button:hover { color: #e8edf2; }
.ea-v4-tabs button.is-active { color: #e8edf2; background: #2a2f34; font-weight: 600; }
.ea-v4-refresh {
  display: inline-flex; align-items: center; gap: 6px; margin-left: auto; border: 1px solid #2b3035;
  border-radius: 9px; background: #1b1f22; color: #9aa5b0; height: 32px; padding: 0 11px;
  font: inherit; font-size: 11.5px; cursor: pointer;
}
.ea-v4-refresh:hover { color: #e8edf2; border-color: #3b4148; }
.ea-v4-body { min-width: 0; }
.ea-v4-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 14px; min-height: calc(100vh - 128px); }
.ea-v4-span-7 { grid-column: span 7; }
.ea-v4-span-6 { grid-column: span 6; }
.ea-v4-span-5 { grid-column: span 5; }
.ea-v4-card {
  position: relative; box-sizing: border-box; min-width: 0; min-height: 0; height: 100%; padding: 21px 22px;
  border-radius: 20px; overflow: hidden; display: flex; flex-direction: column;
}
.ea-v4-card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ea-v4-card-head h2 { font-size: 18px; line-height: 1.2; font-weight: 720; letter-spacing: -.02em; }
.ea-v4-card-head > span {
  display: inline-flex; align-items: center; justify-content: center; min-width: 25px; height: 25px;
  padding: 0 7px; border-radius: 999px; background: rgba(255,255,255,.2); color: #fff;
  font-size: 11px; font-weight: 650;
}
.ea-v4-card-head > span.is-dark { background: rgba(0,0,0,.16); color: #271816; }
.ea-v4-coral { background: #f26a5f; color: #2a1513; }
.ea-v4-purple { background: #8878f4; color: #fff; }
.ea-v4-blue { background: #a8e3f2; color: #10252b; }
.ea-v4-sage { background: #c6d6b8; color: #1e291b; }
.ea-v4-attention-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: auto; margin-bottom: auto; }
.ea-v4-attention-grid > div { display: flex; flex-direction: column; gap: 2px; }
.ea-v4-attention-grid strong { font-size: 43px; line-height: 1; font-weight: 680; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
.ea-v4-attention-grid span { font-size: 12px; font-weight: 600; opacity: .7; }
.ea-v4-mini-bars {
  position: absolute; right: 22px; bottom: 20px; left: 22px; height: 72px;
  display: flex; align-items: flex-end; gap: 8px; opacity: .2;
}
.ea-v4-mini-bars i { flex: 1; min-width: 0; border-radius: 5px 5px 2px 2px; background: #2a1513; }
.ea-v4-status-body { display: flex; align-items: center; gap: 26px; margin-top: auto; margin-bottom: auto; }
.ea-v4-donut {
  flex: none; width: 116px; height: 116px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.ea-v4-donut > span { width: 76px; height: 76px; border-radius: 50%; background: #8878f4; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.ea-v4-donut strong { font-size: 29px; line-height: 1; }
.ea-v4-donut small { font-size: 9px; opacity: .7; margin-top: 3px; }
.ea-v4-status-list { display: flex; flex-direction: column; gap: 11px; min-width: 0; flex: 1; }
.ea-v4-status-list span { display: flex; align-items: center; gap: 7px; font-size: 11.5px; opacity: .78; white-space: nowrap; }
.ea-v4-status-list i { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.ea-v4-status-list b { margin-left: auto; font-size: 14px; color: #fff; opacity: 1; }
.ea-v4-stack { display: flex; height: 34px; border-radius: 8px; overflow: hidden; gap: 2px; margin-top: auto; background: rgba(0,0,0,.08); }
.ea-v4-stack i { display: block; height: 100%; min-width: 2px; }
.ea-v4-stack-labels { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 13px; }
.ea-v4-stack-labels span { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; opacity: .8; }
.ea-v4-stack-labels i { width: 7px; height: 7px; border-radius: 2px; }
.ea-v4-stack-labels strong { font-size: 14px; opacity: 1; }
.ea-v4-gate-list { display: flex; flex-direction: column; gap: 20px; margin-top: auto; margin-bottom: auto; }
.ea-v4-gate-row { display: grid; grid-template-columns: minmax(80px, 1fr) auto 32px; align-items: center; gap: 10px; font-size: 11.5px; }
.ea-v4-gate-row > span:first-child { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ea-v4-gate-track { display: inline-flex; gap: 3px; align-items: center; }
.ea-v4-gate-track i { display: block; width: 23px; height: 8px; border-radius: 3px; background: rgba(0,0,0,.15); }
.ea-v4-gate-track i.is-done { background: #5c704f; }
.ea-v4-gate-row strong { text-align: right; font-size: 12px; }
.ea-v4-project-grid { display: grid; grid-template-columns: 1fr; grid-auto-rows: 1fr; gap: 14px; min-height: calc(100vh - 118px); }
.ea-v4-project-card { min-height: 0; height: 100%; padding: 22px; border-radius: 20px; display: flex; flex-direction: column; overflow: hidden; }
.ea-v4-project-card header { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.ea-v4-project-card h2 { font-size: 18px; font-weight: 720; letter-spacing: -.02em; }
.ea-v4-project-card header span { font-size: 10.5px; opacity: .7; white-space: nowrap; }
.ea-v4-project-main { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; margin-top: auto; margin-bottom: auto; }
.ea-v4-big-number { font-size: 64px; line-height: .95; font-weight: 700; letter-spacing: -.06em; font-variant-numeric: tabular-nums; }
.ea-v4-big-number small { font-size: 24px; letter-spacing: -.02em; }
.ea-v4-gate-track-light i { background: rgba(0,0,0,.14); }
.ea-v4-gate-track-light i.is-done { background: #2a1513; opacity: .72; }
.ea-v4-blue .ea-v4-gate-track-light i.is-done, .ea-v4-blue .ea-v4-gate-track i.is-done { background: #10252b; opacity: .65; }
.ea-v4-purple .ea-v4-gate-track-light i { background: rgba(255,255,255,.2); }
.ea-v4-purple .ea-v4-gate-track-light i.is-done { background: #fff; opacity: .85; }
.ea-v4-kindbar { display: flex; height: 10px; gap: 2px; margin: 14px 0 0; border-radius: 999px; overflow: hidden; }
.ea-v4-kindbar i { display: block; height: 100%; }
.ea-v4-project-card footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 20px; }
.ea-v4-avatar-stack { display: inline-flex; align-items: center; }
.ea-v4-avatar-stack .ea-bot-avatar { margin-right: -5px; }
.ea-v4-safe { font-size: 10px; opacity: .62; }
.ea-v4-risk { padding: 4px 8px; border-radius: 999px; background: rgba(0,0,0,.15); font-size: 10px; font-weight: 650; }
.ea-v4-bot-page { display: flex; flex-direction: column; gap: 14px; min-height: calc(100vh - 118px); }
.ea-v4-bot-grid { display: grid; grid-template-columns: 1fr; grid-auto-rows: 1fr; gap: 14px; flex: 1; min-height: 0; }
.ea-v4-bot-card { min-height: 0; padding: 20px; border-radius: 20px; display: flex; flex-direction: column; }
.ea-v4-bot-card:nth-child(1) { background: #f26a5f; color: #2a1513; }
.ea-v4-bot-card:nth-child(2) { background: #8878f4; color: #fff; }
.ea-v4-bot-card:nth-child(3) { background: #a8e3f2; color: #10252b; }
.ea-v4-bot-card header { display: flex; align-items: center; gap: 9px; }
.ea-v4-bot-card header > div { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.ea-v4-bot-card h2 { font-size: 15px; font-weight: 720; }
.ea-v4-bot-card header span { font-size: 10px; opacity: .68; }
.ea-v4-bot-card header b { margin-left: auto; font-size: 38px; line-height: 1; font-weight: 700; letter-spacing: -.05em; }
.ea-v4-bot-bars { display: flex; flex-direction: column; gap: 9px; margin-top: auto; margin-bottom: auto; }
.ea-v4-bot-bars > div { display: grid; grid-template-columns: 58px minmax(0, 1fr) 20px; align-items: center; gap: 7px; }
.ea-v4-bot-bars span { font-size: 10px; opacity: .68; }
.ea-v4-bot-bars i { display: block; height: 7px; border-radius: 999px; background: rgba(0,0,0,.1); overflow: hidden; }
.ea-v4-bot-bars b { display: block; height: 100%; border-radius: 999px; }
.ea-v4-bot-bars strong { text-align: right; font-size: 12px; font-variant-numeric: tabular-nums; }
.ea-v4-bot-latest { margin-top: 10px; font-size: 11px; opacity: .7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-v4-delegation-block { padding: 16px 20px; border-radius: 16px; background: #1d2125; border: 1px solid #2a3035; }
.ea-v4-delegation-block header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
.ea-v4-delegation-block header span { font-size: 12px; color: #9aa5b0; }
.ea-v4-delegation-block header strong { font-size: 12px; color: #e8edf2; }
.ea-v4-delegation-list { display: flex; flex-direction: column; gap: 7px; }
.ea-v4-delegation-row { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: #cbd3da; }
.ea-v4-delegation-row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-v4-delegation-row small { margin-left: auto; color: #7f8b96; white-space: nowrap; }
@media (max-width: 1100px) {
  .ea-v4-span-7, .ea-v4-span-5, .ea-v4-span-6 { grid-column: span 12; }
  .ea-v4-project-grid, .ea-v4-bot-grid { grid-template-columns: 1fr; }
}
@media (max-width: 700px) {
  .ea-board-v4 { padding-left: 16px; padding-right: 16px; }
  .ea-v4-top { gap: 10px; flex-wrap: wrap; }
  .ea-v4-refresh { margin-left: 0; }
  .ea-v4-card { padding: 17px; min-height: 210px; }
  .ea-v4-card-head h2 { font-size: 16px; }
  .ea-v4-attention-grid strong { font-size: 34px; }
  .ea-v4-project-card, .ea-v4-bot-card { padding: 17px; }
}

/* ---------- board v4 sections and data forms ---------- */
.ea-v4-column-chart { display: flex; align-items: flex-end; justify-content: center; gap: 22px; height: 100%; min-height: 150px; padding: 8px 8px 0; flex: 1; }
.ea-v4-column { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 5px; width: 62px; height: 100%; }
.ea-v4-column strong { font-size: 15px; font-weight: 700; }
.ea-v4-column i { display: block; width: 32px; min-height: 12px; border-radius: 6px 6px 2px 2px; }
.ea-v4-column span { font-size: 10px; opacity: .7; white-space: nowrap; }
.ea-v4-sections { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 14px; min-height: calc(100vh - 118px); }
.ea-v4-section { min-width: 0; min-height: 0; padding: 22px; border-radius: 20px; display: flex; flex-direction: column; overflow: hidden; }
.ea-v4-span-8 { grid-column: span 8; }
.ea-v4-span-7 { grid-column: span 7; }
.ea-v4-span-5 { grid-column: span 5; }
.ea-v4-span-4 { grid-column: span 4; }
.ea-v4-section > header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ea-v4-section > header h2 { font-size: 19px; font-weight: 720; letter-spacing: -.02em; }
.ea-v4-section > header > span { display: inline-flex; align-items: center; justify-content: center; min-width: 25px; height: 25px; padding: 0 7px; border-radius: 999px; background: rgba(255,255,255,.14); font-size: 10px; font-weight: 650; }
.ea-v4-coral.ea-v4-section > header > span { background: rgba(0,0,0,.14); }
.ea-v4-section-hero { display: flex; align-items: baseline; gap: 8px; padding-top: 20px; }
.ea-v4-section-hero strong { font-size: 60px; line-height: .95; font-weight: 700; letter-spacing: -.06em; font-variant-numeric: tabular-nums; }
.ea-v4-section-hero strong small { font-size: 24px; letter-spacing: -.02em; }
.ea-v4-section-hero span { font-size: 10.5px; opacity: .62; white-space: nowrap; }
.ea-v4-project-list { display: flex; flex-direction: column; gap: 8px; margin-top: auto; margin-bottom: auto; }
.ea-v4-project-row {
  display: grid; grid-template-columns: minmax(120px, 1.1fr) minmax(120px, .9fr) minmax(100px, .85fr) 76px 64px;
  align-items: center; gap: 12px; padding: 14px 16px; border-radius: 14px;
  background: rgba(255,255,255,.12);
}
.ea-v4-project-title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ea-v4-project-title strong { font-size: 15px; font-weight: 700; }
.ea-v4-project-title span { font-size: 10px; opacity: .65; }
.ea-v4-project-percent { display: grid; grid-template-columns: auto auto; align-items: baseline; justify-content: start; gap: 1px; }
.ea-v4-project-percent strong { font-size: 31px; line-height: 1; font-weight: 720; letter-spacing: -.04em; }
.ea-v4-project-percent small { font-size: 13px; opacity: .7; }
.ea-v4-project-percent i { grid-column: 1 / -1; display: block; height: 5px; margin-top: 6px; border-radius: 999px; background: rgba(255,255,255,.18); overflow: hidden; }
.ea-v4-project-percent i b { display: block; height: 100%; border-radius: inherit; background: #fff; }
.ea-v4-coral .ea-v4-project-percent i b { background: #2a1513; }
.ea-v4-project-gate { display: flex; align-items: center; gap: 7px; min-width: 0; font-size: 10px; opacity: .8; }
.ea-v4-project-gate > span:first-child { opacity: .6; }
.ea-v4-project-row .ea-v4-avatar-stack { margin-left: 0; }
.ea-v4-risk-list { display: flex; flex-direction: column; gap: 9px; margin-top: auto; margin-bottom: auto; }
.ea-v4-risk-list > div { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 12px; border-radius: 12px; background: rgba(0,0,0,.1); }
.ea-v4-risk-list strong { font-size: 12.5px; }
.ea-v4-risk-list span { font-size: 10.5px; padding: 3px 7px; border-radius: 999px; background: rgba(0,0,0,.12); }
.ea-v4-bot-list { display: flex; flex-direction: column; gap: 8px; margin-top: auto; margin-bottom: auto; }
.ea-v4-bot-row { display: grid; grid-template-columns: minmax(135px, 1.3fr) 64px 64px 54px minmax(90px, 1.2fr); align-items: center; gap: 8px; padding: 13px 14px; border-radius: 14px; background: rgba(255,255,255,.12); }
.ea-v4-bot-name { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.ea-v4-bot-name > span:last-child { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.ea-v4-bot-name strong { font-size: 13px; }
.ea-v4-bot-name small { font-size: 9.5px; opacity: .6; }
.ea-v4-bot-count { display: flex; flex-direction: column; gap: 1px; }
.ea-v4-bot-count b { font-size: 18px; line-height: 1; }
.ea-v4-bot-count small { font-size: 9px; opacity: .62; white-space: nowrap; }
.ea-v4-bot-mini { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ea-v4-bot-mini i { display: block; height: 5px; border-radius: 999px; background: rgba(255,255,255,.18); overflow: hidden; }
.ea-v4-bot-mini i b { display: block; height: 100%; border-radius: inherit; }
.ea-v4-bot-mini small { font-size: 9.5px; opacity: .65; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ea-v4-workload { display: flex; flex-direction: column; gap: 10px; margin-top: auto; margin-bottom: auto; }
.ea-v4-workload-row { display: grid; grid-template-columns: 100px minmax(0, 1fr) 22px; align-items: center; gap: 8px; }
.ea-v4-workload-row > span { display: inline-flex; align-items: center; gap: 5px; min-width: 0; font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ea-v4-workload-row > i { display: block; height: 7px; border-radius: 999px; background: rgba(0,0,0,.12); overflow: hidden; }
.ea-v4-workload-row > i b { display: block; height: 100%; border-radius: inherit; }
.ea-v4-workload-row > strong { font-size: 12px; text-align: right; }
.ea-v4-delegation-block { margin-top: 14px; padding: 10px 12px; border-radius: 12px; background: rgba(0,0,0,.1); }
.ea-v4-delegation-block header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 5px; }
.ea-v4-delegation-block header span { font-size: 10.5px; opacity: .65; }
.ea-v4-delegation-block header strong { font-size: 10.5px; opacity: .85; }
.ea-v4-delegation-list { display: flex; flex-direction: column; gap: 5px; }
.ea-v4-delegation-row { display: flex; align-items: center; gap: 6px; font-size: 10.5px; min-width: 0; }
.ea-v4-delegation-row > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-v4-delegation-row small { margin-left: auto; opacity: .6; white-space: nowrap; }
@media (max-width: 1100px) {
  .ea-v4-sections { grid-template-columns: 1fr; min-height: 0; }
  .ea-v4-span-8, .ea-v4-span-7, .ea-v4-span-5, .ea-v4-span-4 { grid-column: span 12; }
}
@media (max-width: 700px) {
  .ea-v4-project-row { grid-template-columns: minmax(100px, 1.2fr) minmax(100px, 1fr) 90px; }
  .ea-v4-project-row > :nth-child(4), .ea-v4-project-row > :nth-child(5) { display: none; }
  .ea-v4-bot-row { grid-template-columns: minmax(120px, 1.2fr) 52px 52px; }
  .ea-v4-bot-row > :nth-child(4), .ea-v4-bot-row > :nth-child(5) { display: none; }
}

/* ---------- board v6: token usage, node records, bot usage ---------- */
.ea-b6 {
  box-sizing: border-box; width: 100%; max-width: 1500px; min-height: 100%; margin: 0 auto;
  padding: 14px 26px 30px; color: #e8edf2; background: #111315;
  font-family: var(--ds-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
}
.ea-b6-top { display: flex; align-items: center; gap: 20px; min-height: 42px; margin-bottom: 16px; }
.ea-b6-back { display: inline-flex; align-items: center; gap: 8px; border: none; background: transparent; color: #8e99a5; font: inherit; font-size: 12px; cursor: pointer; padding: 0; }
.ea-b6-back:hover { color: #e8edf2; }
.ea-b6-back-icon { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 9px; background: #25292d; color: #e8edf2; font-size: 17px; }
.ea-b6-tabs { display: flex; align-items: center; gap: 4px; }
.ea-b6-tabs button { border: none; background: transparent; color: #8e99a5; font: inherit; font-size: 13px; padding: 7px 15px; border-radius: 9px; cursor: pointer; }
.ea-b6-tabs button:hover { color: #e8edf2; }
.ea-b6-tabs button.is-active { color: #e8edf2; background: #2a2f34; font-weight: 600; }
.ea-b6-refresh { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; border: 1px solid #2b3035; border-radius: 9px; background: #1b1f22; color: #9aa5b0; height: 32px; padding: 0 11px; font: inherit; font-size: 11.5px; cursor: pointer; }
.ea-b6-refresh:hover { color: #e8edf2; border-color: #3b4148; }
.ea-b6-panel { min-width: 0; padding: 20px; border-radius: 20px; overflow: hidden; }
.ea-b6-panel > header { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.ea-b6-panel > header h2 { font-size: 18px; font-weight: 720; letter-spacing: -.02em; }
.ea-b6-panel > header > span { font-size: 10.5px; opacity: .65; white-space: nowrap; }
.ea-b6-ink { background: #1b2024; border: 1px solid #2a3035; color: #e8edf2; }
.ea-b6-teal { background: #a8e3f2; color: #10252b; }
.ea-b6-coral { background: #f26a5f; color: #2a1513; }
.ea-b6-purple { background: #8878f4; color: #fff; }
.ea-b6-sage { background: #c6d6b8; color: #1e291b; }
.ea-b6-kpi { display: flex; align-items: stretch; gap: 46px; padding: 16px 22px; }
.ea-b6-kpi > div { display: flex; flex-direction: column; gap: 1px; min-width: 110px; }
.ea-b6-kpi span { font-size: 10.5px; color: #9aa5b0; }
.ea-b6-kpi strong { font-size: 31px; line-height: 1.1; font-weight: 700; font-variant-numeric: tabular-nums; }
.ea-b6-data { display: flex; flex-direction: column; gap: 14px; }
.ea-b6-data-row { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(280px, 1fr); gap: 14px; align-items: stretch; }
.ea-b6-trend { min-height: 312px; }
.ea-b6-task { min-height: 312px; display: flex; flex-direction: column; }
.ea-b6-task-numbers { display: flex; flex-direction: column; gap: 24px; margin: auto 0; }
.ea-b6-task-numbers > div { display: flex; flex-direction: column; gap: 2px; }
.ea-b6-task-numbers strong { font-size: 54px; line-height: .95; font-weight: 700; letter-spacing: -.05em; font-variant-numeric: tabular-nums; }
.ea-b6-task-numbers span { font-size: 11px; font-weight: 600; opacity: .7; }
.ea-b6-chart { width: 100%; }
.ea-b6-chart svg { display: block; width: 100%; height: auto; overflow: visible; }
.ea-b6-grid { stroke: currentColor; opacity: .14; stroke-width: 1; }
.ea-b6-axis { fill: currentColor; opacity: .5; font-size: 9px; font-variant-numeric: tabular-nums; }
.ea-b6-chart .is-dimmed { opacity: .25; }
.ea-b6-chart .is-selected { filter: drop-shadow(0 0 4px rgba(255,255,255,.32)); }
.ea-b6-legend { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 10px; }
.ea-b6-legend button { display: inline-flex; align-items: center; gap: 5px; border: none; background: transparent; color: inherit; font: inherit; font-size: 10.5px; cursor: pointer; padding: 0; opacity: .55; }
.ea-b6-legend button.is-active { opacity: 1; font-weight: 600; }
.ea-b6-legend i { width: 7px; height: 7px; border-radius: 50%; flex: none; border: 1px solid rgba(255,255,255,.35); }
.ea-b6-legend strong { margin-left: 1px; font-weight: 650; font-variant-numeric: tabular-nums; }
.ea-b6-project-layout { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(280px, 1fr); gap: 14px; align-items: start; }
.ea-b6-projects { min-height: 430px; }
.ea-b6-project-list { display: flex; flex-direction: column; gap: 10px; }
.ea-b6-project { padding: 14px 15px; border-radius: 14px; background: rgba(255,255,255,.12); }
.ea-b6-project-head { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.ea-b6-project-head strong { font-size: 15px; font-weight: 700; }
.ea-b6-project-head span { font-size: 10px; padding: 2px 6px; border-radius: 999px; background: rgba(255,255,255,.15); }
.ea-b6-project-head small { margin-left: auto; font-size: 10.5px; opacity: .6; white-space: nowrap; }
.ea-b6-project-count { display: flex; align-items: baseline; gap: 5px; margin-top: 5px; }
.ea-b6-project-count strong { font-size: 25px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; }
.ea-b6-project-count span { font-size: 10px; opacity: .65; }
.ea-b6-node-rail { display: flex; align-items: flex-start; gap: 7px; flex-wrap: wrap; margin-top: 10px; }
.ea-b6-node { display: inline-flex; align-items: flex-start; gap: 5px; min-width: 0; }
.ea-b6-node > i { display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 15px; border-radius: 50%; background: rgba(255,255,255,.22); color: #fff; font-size: 9px; font-style: normal; flex: none; }
.ea-b6-node > span { display: flex; flex-direction: column; gap: 0; font-size: 10.5px; white-space: nowrap; }
.ea-b6-node small { font-size: 9.5px; opacity: .55; }
.ea-b6-recent { min-height: 430px; display: flex; flex-direction: column; }
.ea-b6-recent-list { display: flex; flex-direction: column; gap: 0; margin-top: 12px; }
.ea-b6-recent-row { display: grid; grid-template-columns: minmax(70px, .8fr) minmax(100px, 1.2fr) auto; align-items: baseline; gap: 7px; padding: 12px 0; border-bottom: 1px solid rgba(0,0,0,.12); font-size: 10.5px; }
.ea-b6-recent-row:last-child { border-bottom: none; }
.ea-b6-recent-row > span { opacity: .62; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ea-b6-recent-row strong { font-size: 11px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ea-b6-recent-row small { opacity: .55; text-align: right; white-space: nowrap; }
.ea-b6-bot-layout { display: flex; flex-direction: column; gap: 14px; }
.ea-b6-bot-overview { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(320px, 1fr); gap: 14px; align-items: stretch; }
.ea-b6-bot-usage, .ea-b6-bot-load { min-height: 318px; }
.ea-b6-bot-detail { min-height: 190px; }
.ea-b6-bot-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.ea-b6-bot-card { padding: 14px; border-radius: 14px; background: rgba(255,255,255,.13); }
.ea-b6-bot-card-head { display: flex; align-items: center; gap: 8px; }
.ea-b6-bot-card-head > div { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.ea-b6-bot-card-head strong { font-size: 13px; font-weight: 700; }
.ea-b6-bot-card-head span { font-size: 9px; opacity: .6; }
.ea-b6-bot-card-numbers { display: flex; gap: 28px; margin-top: 18px; }
.ea-b6-bot-card-numbers > div { display: flex; flex-direction: column; gap: 1px; }
.ea-b6-bot-card-numbers strong { font-size: 29px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; }
.ea-b6-bot-card-numbers span { font-size: 9.5px; opacity: .65; }
@media (max-width: 1050px) {
  .ea-b6-data-row, .ea-b6-project-layout, .ea-b6-bot-overview { grid-template-columns: 1fr; }
  .ea-b6-bot-cards { grid-template-columns: 1fr; }
  .ea-b6-projects, .ea-b6-recent { min-height: 0; }
}
@media (max-width: 700px) {
  .ea-b6 { padding-left: 16px; padding-right: 16px; }
  .ea-b6-top { gap: 10px; flex-wrap: wrap; }
  .ea-b6-kpi { gap: 22px; padding: 14px 16px; }
  .ea-b6-panel { padding: 16px; border-radius: 16px; }
  .ea-b6-panel > header h2 { font-size: 16px; }
  .ea-b6-project-head { flex-wrap: wrap; }
  .ea-b6-project-head small { margin-left: 0; }
}

/* ---------- board v7: single page, calendar and project timeline ---------- */
.ea-b7 {
  box-sizing: border-box; width: 100%; max-width: 1500px; height: 100vh; margin: 0 auto; overflow-y: auto; overflow-x: hidden;
  padding: 0 26px 20px; color: #e8edf2; background: #111315;
  font-family: var(--ds-font-family-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
}
.ea-b7-top { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 20px; min-height: 42px; padding: 14px 0 12px; background: #111315; }
.ea-b7-back { display: inline-flex; align-items: center; gap: 8px; border: none; background: transparent; color: #8e99a5; font: inherit; font-size: 12px; cursor: pointer; padding: 0; }
.ea-b7-back:hover { color: #e8edf2; }
.ea-b7-back-icon { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 9px; background: #25292d; color: #e8edf2; font-size: 17px; }
.ea-b7-refresh { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; border: 1px solid #2b3035; border-radius: 9px; background: #1b1f22; color: #9aa5b0; height: 32px; padding: 0 11px; font: inherit; font-size: 11.5px; cursor: pointer; }
.ea-b7-refresh:hover { color: #e8edf2; border-color: #3b4148; }
.ea-b7-layout { display: grid; grid-template-columns: minmax(340px, 380px) minmax(0, 1fr); gap: 14px; align-items: start; min-height: calc(100vh - 100px); }
.ea-b7-left { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.ea-b7-panel { box-sizing: border-box; min-width: 0; padding: 16px 18px; border-radius: 20px; overflow: hidden; }
.ea-b7-panel > header { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.ea-b7-panel > header h2 { font-size: 18px; font-weight: 720; letter-spacing: -.02em; }
.ea-b7-panel > header > span { font-size: 10.5px; opacity: .65; white-space: nowrap; }
.ea-b7-purple { background: #8878f4; color: #fff; }
.ea-b7-teal { background: #a8e3f2; color: #10252b; }
.ea-b7-sage { background: #c6d6b8; color: #1e291b; }
.ea-b7-ink { background: #1b2024; border: 1px solid #2a3035; color: #e8edf2; }
.ea-b7-overview { min-height: 138px; }
.ea-b7-overview-main { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: 4px; }
.ea-b7-overview-main > div { display: flex; flex-direction: column; gap: 1px; }
.ea-b7-overview-main strong { font-size: 42px; line-height: .92; font-weight: 700; letter-spacing: -.06em; font-variant-numeric: tabular-nums; }
.ea-b7-overview-main span { font-size: 10.5px; opacity: .68; }
.ea-b7-share-label { align-items: flex-end; text-align: right; }
.ea-b7-share-label strong { font-size: 24px; letter-spacing: -.03em; }
.ea-b7-share { position: relative; display: flex; align-items: center; margin-top: 6px; height: 22px; }
.ea-b7-share-track { display: block; width: 100%; height: 12px; border-radius: 999px; background: linear-gradient(90deg, #f2a63b 0%, #f7e36b 24%, #4d97ff 50%, #2ec4b6 74%, #8b7df4 100%); box-shadow: 0 0 20px rgba(142,216,248,.1); }
.ea-b7-share-pointer { position: absolute; top: 50%; width: 5px; height: 20px; border-radius: 999px; background: #f7fbf2; box-shadow: 0 0 0 3px rgba(17,19,21,.85), 0 0 16px rgba(255,255,255,.35); transform: translate(-50%, -50%); }
.ea-b7-token { min-height: 186px; }
.ea-b7-bars { display: flex; align-items: flex-end; gap: 9px; height: 92px; padding-top: 4px; }
.ea-b7-bar { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; height: 100%; min-width: 0; }
.ea-b7-bar strong { font-size: 9.5px; font-weight: 650; opacity: .75; }
.ea-b7-bar i { width: 70%; max-width: 26px; min-height: 5px; border-radius: 5px 5px 2px 2px; background: #1e7d86; }
.ea-b7-bar span { font-size: 9px; opacity: .55; white-space: nowrap; }
.ea-b7-calendar { flex: 0 0 auto; min-height: 340px; padding-bottom: 16px; display: flex; flex-direction: column; }
.ea-b7-weekdays, .ea-b7-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; }
.ea-b7-weekdays { margin-bottom: 5px; }
.ea-b7-weekdays span { text-align: center; font-size: 9.5px; opacity: .5; }
.ea-b7-days button, .ea-b7-days .is-blank { display: flex; align-items: center; justify-content: center; position: relative; aspect-ratio: 1; min-height: 30px; border: none; border-radius: 9px; background: transparent; color: inherit; font: inherit; font-size: 10.5px; cursor: pointer; }
.ea-b7-days button:hover { background: rgba(0,0,0,.1); }
.ea-b7-days button.is-selected { background: #1e291b; color: #e9f0e3; font-weight: 700; }
.ea-b7-days button > i { position: absolute; bottom: 4px; width: 4px; height: 4px; border-radius: 50%; background: #5d3fd3; }
.ea-b7-days button.is-selected > i { background: #d7f36b; }
.ea-b7-events { margin-top: auto; padding: 10px 12px 8px; border-radius: 12px; background: rgba(0,0,0,.08); }
.ea-b7-events header { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.ea-b7-events header strong { font-size: 11px; }
.ea-b7-events header span { font-size: 9.5px; opacity: .55; }
.ea-b7-event-list { display: flex; flex-direction: column; gap: 3px; }
.ea-b7-event { display: flex; align-items: center; gap: 6px; font-size: 10.5px; }
.ea-b7-event > i { width: 5px; height: 5px; border-radius: 50%; background: #5d3fd3; flex: none; }
.ea-b7-event strong { font-weight: 650; }
.ea-b7-event span { margin-left: auto; opacity: .55; font-size: 9.5px; }
.ea-b7-empty { padding: 4px 0; font-size: 10px; opacity: .45; }
.ea-b7-timeline { display: flex; flex-direction: column; min-height: 700px; padding: 22px 24px; }
.ea-b7-timeline-axis { display: grid; grid-template-columns: repeat(15, minmax(0, 1fr)); margin: 4px 0 0; padding-bottom: 9px; }
.ea-b7-timeline-axis span { text-align: center; font-size: 9px; color: #7f8b96; white-space: nowrap; }
.ea-b7-timeline-body { position: relative; flex: 1; margin-top: 4px; }
.ea-b7-timeline-grid { position: absolute; inset: 0 0 20px; display: grid; grid-template-columns: repeat(15, minmax(0, 1fr)); }
.ea-b7-timeline-grid i { border-left: 1px solid rgba(255,255,255,.05); }
.ea-b7-lanes { position: relative; z-index: 1; display: flex; flex-direction: column; height: 100%; padding-bottom: 10px; }
.ea-b7-lane { position: relative; flex: 1; min-height: 52px; border-bottom: 1px solid rgba(255,255,255,.05); }
.ea-b7-lane-name { position: absolute; top: 4px; left: 0; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 9px; color: #aeb8c2; }
.ea-b7-lane:last-child { border-bottom: none; }
.ea-b7-timeline-bar { position: absolute; top: 50%; transform: translateY(-50%); height: 26px; display: flex; align-items: center; justify-content: flex-end; min-width: 30px; padding: 0 9px; border-radius: 7px; color: #17191b; font-size: 10px; font-weight: 720; cursor: default; box-sizing: border-box; }
.ea-b7-tooltip { position: fixed; z-index: 10000; min-width: 150px; padding: 8px 10px; border-radius: 9px; background: #e8edf2; color: #16191b; box-shadow: 0 8px 22px rgba(0,0,0,.3); pointer-events: none; }
.ea-b7-tooltip strong { display: block; font-size: 12px; }
.ea-b7-tooltip span { display: block; margin-top: 2px; font-size: 9.5px; opacity: .62; }
@media (max-width: 1100px) {
  .ea-b7-layout { grid-template-columns: 1fr; min-height: 0; }
  .ea-b7-timeline { min-height: 500px; }
}
@media (max-width: 700px) {
  .ea-b7 { padding-left: 16px; padding-right: 16px; }
  .ea-b7-panel { padding: 16px; border-radius: 16px; }
  .ea-b7-panel > header h2 { font-size: 16px; }
  .ea-b7-timeline { padding: 16px; }
  .ea-b7-timeline-axis span { font-size: 7.5px; }
}

/* ---------- board v7: dark module surfaces with colour accents ---------- */
.ea-b7-overview .ea-b7-share-label strong { color: #d7f36b; }
.ea-b7-overview-tasks { display: flex; gap: 16px; margin-top: 8px; font-size: 10px; color: #7f8b96; }
.ea-b7-overview-tasks strong { color: #dbe3ea; font-size: 12px; margin-left: 3px; font-variant-numeric: tabular-nums; }
.ea-b7-token .ea-b7-bar strong { color: #dbe3ea; opacity: .9; }
.ea-b7-token .ea-b7-bar span { color: #7f8b96; opacity: 1; }
.ea-b7-token .ea-b7-bar i { box-shadow: 0 0 14px rgba(142,216,248,.12); }
.ea-b7-calendar-nav { display: inline-flex; align-items: center; gap: 6px; }
.ea-b7-calendar-nav button { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border: 1px solid #30363d; border-radius: 7px; background: #24292e; color: #b8c2cc; font: inherit; font-size: 14px; line-height: 1; cursor: pointer; }
.ea-b7-calendar-nav button:hover { color: #e8edf2; border-color: #48515a; }
.ea-b7-calendar-nav span { font-size: 10.5px; color: #9aa5b0; white-space: nowrap; }
.ea-b7-weekdays span { color: #7f8b96; opacity: 1; }
.ea-b7-days { flex: 1; grid-auto-rows: minmax(0, 1fr); gap: 2px; }
.ea-b7-days button, .ea-b7-days .is-blank { flex-direction: column; gap: 2px; aspect-ratio: auto; height: 100%; min-height: 0; font-size: 10.5px; color: #dbe3ea; }
.ea-b7-days button:hover { background: rgba(255,255,255,.07); }
.ea-b7-days button.is-past { color: #5f6972; opacity: .8; }
.ea-b7-days button.is-today { box-shadow: inset 0 0 0 1px #d7f36b; }
.ea-b7-days button.is-selected { background: #d7f36b; color: #1e291b; box-shadow: none; }
.ea-b7-days button.is-selected.is-today { box-shadow: 0 0 0 2px rgba(215,243,107,.22); }
.ea-b7-day > span:first-child { line-height: 1; }
.ea-b7-day-events { display: inline-flex; align-items: center; gap: 2px; height: 5px; }
.ea-b7-day-events i { width: 4px; height: 4px; border-radius: 50%; background: #8ed8f8; }
.ea-b7-day-events b { font-size: 7px; line-height: 1; color: #9aa5b0; }
.ea-b7-days button.is-selected .ea-b7-day-events i { box-shadow: 0 0 0 1px rgba(30,41,27,.15); }
.ea-b7-calendar .ea-b7-events { background: #24292e; border: 1px solid #30363d; }
.ea-b7-events header strong { color: #e8edf2; }
.ea-b7-events header span { color: #7f8b96; opacity: 1; }
.ea-b7-event-list { max-height: none; overflow: visible; }
.ea-b7-event { color: #dbe3ea; font-size: 10.5px; }
.ea-b7-event time { width: 30px; flex: none; color: #7f8b96; font-size: 9px; font-variant-numeric: tabular-nums; }
.ea-b7-event > i { width: 6px; height: 6px; }
.ea-b7-event strong { color: #e8edf2; }
.ea-b7-event span { color: #9aa5b0; opacity: 1; }
.ea-b7-empty { color: #7f8b96; opacity: 1; }
.ea-b7-timeline { background: #1b2024; }

/* ---------- board v7: fixed one-screen, bottom-aligned modules ---------- */
.ea-b7 { height: 100vh; min-height: 0; overflow: hidden; padding: 0 26px 20px; }
.ea-b7-top { position: static; padding: 14px 0 12px; background: #111315; }
.ea-b7-layout { height: calc(100vh - 88px); min-height: 0; align-items: stretch; }
.ea-b7-left { height: 100%; min-height: 0; }
.ea-b7-overview, .ea-b7-token { flex: none; }
.ea-b7-calendar { position: relative; flex: 1; min-height: 0; padding-bottom: 16px; overflow: visible; }
.ea-b7-calendar > header { margin-bottom: 8px; }
.ea-b7-weekdays { margin-bottom: 3px; }
.ea-b7-days button, .ea-b7-days .is-blank { min-height: 28px; }
.ea-b7-event-popover {
  position: absolute; z-index: 20; top: 0; left: calc(100% + 10px); width: 300px;
  padding: 12px; border: 1px solid #3a424b; border-radius: 13px;
  background: #24292e; box-shadow: 0 18px 44px rgba(0,0,0,.55);
}
.ea-b7-event-popover > header { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 7px; }
.ea-b7-event-popover > header > div { display: flex; align-items: baseline; gap: 7px; min-width: 0; }
.ea-b7-event-popover > header strong { font-size: 11.5px; color: #e8edf2; }
.ea-b7-event-popover > header span { font-size: 9.5px; color: #7f8b96; white-space: nowrap; }
.ea-b7-event-popover > header button { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border: 1px solid #3a424b; border-radius: 6px; background: #1b2024; color: #9aa5b0; font: inherit; font-size: 13px; line-height: 1; cursor: pointer; }
.ea-b7-event-popover > header button:hover { color: #e8edf2; }
.ea-b7-event-popover .ea-b7-event-list { max-height: 146px; overflow-y: auto; scrollbar-width: thin; }
.ea-b7-timeline { position: relative; height: 100%; min-height: 0; }
.ea-b7-timeline-body { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
.ea-b7-lanes { min-height: 100%; }
.ea-b7-lane { min-height: 52px; }
@media (max-width: 1100px) {
  .ea-b7-event-popover { top: auto; right: 12px; bottom: 12px; left: 12px; width: auto; }
}

.ea-task-plan-section { margin: 12px 0; padding: 11px 12px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 9px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.ea-task-plan-understanding { margin: 4px 0 8px; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-primary, #20242a); }
.ea-task-plan-list { margin: 6px 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-task-plan-list ol { margin: 4px 0 0 18px; padding: 0; }
.ea-task-plan-drift { margin: 8px 0; padding: 7px 8px; border-left: 2px solid #e7a23b; background: rgba(231, 162, 59, 0.08); font-size: 11.5px; }
.ea-task-plan-drift p { margin: 3px 0; }

.ea-delegation-plan { display: flex; flex-direction: column; gap: 8px; }
.ea-delegation-plan-head { display: flex; justify-content: flex-end; }
.ea-delegation-plan-understanding { margin: 0; font-size: 12px; line-height: 1.55; }
.ea-delegation-plan ol { margin: 4px 0 0 18px; padding: 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary, #5b6470); }

.ea-delegation-intent { margin-bottom: 10px; padding: 9px 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.ea-delegation-intent-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; }
.ea-delegation-intent-body p { margin: 5px 0 0; font-size: 11px; color: var(--dsw-alias-label-secondary, #5b6470); }

.ea-delegation-decisions { margin: 8px 0; display: flex; flex-direction: column; gap: 5px; font-size: 11px; }
.ea-delegation-decision { padding: 6px 8px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-delegation-decision small { display: block; margin-top: 3px; color: var(--dsw-alias-label-tertiary, #7c8590); }

.ea-parallel-summary { margin: 10px 0 12px; padding: 11px 13px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 10px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.ea-parallel-summary-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.ea-parallel-summary-head strong { font-size: 12px; }
.ea-parallel-summary-head span { font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-parallel-summary-counts { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px; font-size: 11px; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-parallel-summary-counts strong { color: var(--dsw-alias-label-primary, #20242a); }
.ea-parallel-summary-counts .is-danger strong { color: #d14b4b; }
.ea-parallel-artifacts { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin-top: 8px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-parallel-artifact { padding: 2px 6px; border-radius: 5px; background: var(--dsw-alias-card-fill, #fff); border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ea-delegation-timeline { margin: 8px 0; display: flex; flex-direction: column; gap: 4px; font-size: 11px; }
.ea-delegation-timeline-row { display: flex; justify-content: space-between; gap: 10px; padding: 4px 0; border-bottom: 1px solid var(--dsw-alias-border-l2, #e3e6ea); color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-delegation-timeline-row small { color: var(--dsw-alias-label-tertiary, #7c8590); white-space: nowrap; }

.ea-parallel-summary-counts button { appearance: none; border: 0; background: transparent; padding: 0; font: inherit; color: inherit; cursor: pointer; }
.ea-parallel-summary-counts button:hover { color: var(--dsw-alias-label-primary, #20242a); }
.ea-parallel-artifact { font: inherit; cursor: pointer; }

.ea-delegation-review { display: flex; flex-direction: column; gap: 8px; }
.ea-delegation-review-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-delegation-review h3 { margin: 0; font-size: 15px; }
.ea-delegation-review-summary { margin: 0; font-size: 12px; line-height: 1.6; }
.ea-delegation-review-artifacts, .ea-delegation-review-checks { padding: 8px 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); font-size: 11.5px; }
.ea-delegation-review-artifacts span { display: inline-block; margin: 4px 6px 0 0; padding: 2px 6px; border-radius: 5px; background: var(--dsw-alias-card-fill, #fff); border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); }
.ea-delegation-review-checks p { margin: 3px 0; color: var(--dsw-alias-label-secondary, #5b6470); }

.ea-parallel-timeline { margin: 0 0 12px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 10px; background: var(--dsw-alias-card-fill, #fff); }
.ea-parallel-timeline-row { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border-top: 1px solid var(--dsw-alias-border-l2, #e3e6ea); font-size: 11px; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-parallel-timeline-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-parallel-timeline-row small { color: var(--dsw-alias-label-tertiary, #7c8590); white-space: nowrap; }

.ea-parallel-timeline-row { width: 100%; border: 0; background: transparent; text-align: left; font: inherit; cursor: pointer; }
.ea-parallel-timeline-row:hover { color: var(--dsw-alias-label-primary, #20242a); }

.ea-task-decision-history { margin: 10px 0; display: flex; flex-direction: column; gap: 4px; font-size: 11px; }
.ea-task-decision-row { display: flex; justify-content: space-between; gap: 10px; padding: 5px 7px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-task-decision-row small { color: var(--dsw-alias-label-tertiary, #7c8590); white-space: nowrap; }
/* Enterprise desktop has no cloud account; the shell's account menu is not part of the product. */
button[aria-label="账号菜单"] { display: none !important; }
[data-ea-personal-workspace="hidden"],
[data-ea-duplicate-project-session="hidden"] { display: none !important; }

/* ---------- board v7: light palette follows the resolved shell theme ---------- */
.ea-hibot-logo { display: block; flex: none; }
body[data-ea-theme="light"] .ea-hibot-logo { filter: invert(1); }
@media (prefers-color-scheme: light) {
  body:not([data-ea-theme]) .ea-hibot-logo { filter: invert(1); }
}
body[data-ea-theme="light"] .ea-b7 { color: #20242a; background: #f5f6f8; }
body[data-ea-theme="light"] .ea-b7-top { background: #f5f6f8; }
body[data-ea-theme="light"] .ea-b7-back { color: #5b6470; }
body[data-ea-theme="light"] .ea-b7-back:hover { color: #20242a; }
body[data-ea-theme="light"] .ea-b7-back-icon { background: #e7ebf0; color: #20242a; }
body[data-ea-theme="light"] .ea-b7-refresh { background: #fff; border-color: #dde2e8; color: #5b6470; }
body[data-ea-theme="light"] .ea-b7-refresh:hover { color: #20242a; border-color: #b9c2cc; }
body[data-ea-theme="light"] .ea-b7-ink { background: #fff; border-color: #e2e6eb; color: #20242a; }
body[data-ea-theme="light"] .ea-b7-overview-tasks,
body[data-ea-theme="light"] .ea-b7-timeline-axis span,
body[data-ea-theme="light"] .ea-b7-lane-name { color: #6b7580; }
body[data-ea-theme="light"] .ea-b7-overview-tasks strong,
body[data-ea-theme="light"] .ea-b7-token .ea-b7-bar strong { color: #20242a; }
body[data-ea-theme="light"] .ea-b7-token .ea-b7-bar span { color: #6b7580; }
body[data-ea-theme="light"] .ea-b7-calendar-nav button { background: #f1f3f6; border-color: #dde2e8; color: #5b6470; }
body[data-ea-theme="light"] .ea-b7-calendar-nav button:hover { color: #20242a; border-color: #b9c2cc; }
body[data-ea-theme="light"] .ea-b7-calendar-nav span,
body[data-ea-theme="light"] .ea-b7-weekdays span { color: #6b7580; }
body[data-ea-theme="light"] .ea-b7-days button { color: #20242a; }
body[data-ea-theme="light"] .ea-b7-days button:hover { background: rgba(0,0,0,.06); }
body[data-ea-theme="light"] .ea-b7-days button.is-past { color: #9aa5b0; }
body[data-ea-theme="light"] .ea-b7-days button.is-selected { background: #d7f36b; color: #1e291b; }
body[data-ea-theme="light"] .ea-b7-calendar .ea-b7-events { background: #f1f3f6; border-color: #e2e6eb; }
body[data-ea-theme="light"] .ea-b7-events header strong,
body[data-ea-theme="light"] .ea-b7-event strong { color: #20242a; }
body[data-ea-theme="light"] .ea-b7-events header span,
body[data-ea-theme="light"] .ea-b7-event time,
body[data-ea-theme="light"] .ea-b7-event span,
body[data-ea-theme="light"] .ea-b7-empty { color: #6b7580; }
body[data-ea-theme="light"] .ea-b7-event { color: #20242a; }
body[data-ea-theme="light"] .ea-b7-timeline { background: #fff; }
body[data-ea-theme="light"] .ea-b7-timeline-grid i { border-left-color: rgba(32,36,42,.08); }
body[data-ea-theme="light"] .ea-b7-lane { border-bottom-color: rgba(32,36,42,.08); }
body[data-ea-theme="light"] .ea-b7-tooltip { background: #20242a; color: #fff; }
body[data-ea-theme="light"] .ea-b7-event-popover { background: #fff; border-color: #dde2e8; box-shadow: 0 18px 44px rgba(32,36,42,.18); }
body[data-ea-theme="light"] .ea-b7-event-popover > header strong { color: #20242a; }
body[data-ea-theme="light"] .ea-b7-event-popover > header span { color: #6b7580; }
body[data-ea-theme="light"] .ea-b7-event-popover > header button { background: #f1f3f6; border-color: #dde2e8; color: #5b6470; }
.ea-task-usage { margin: 8px 0; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-project-question { margin: 10px 0; padding: 12px 14px; border: 1px solid #e7c46b; border-radius: 10px; background: #fff9e8; display: flex; flex-direction: column; gap: 8px; }
.ea-project-question-head { display: flex; justify-content: space-between; gap: 10px; font-size: 11px; color: #8a6a1d; }
.ea-project-question p { margin: 0; font-size: 13px; line-height: 1.6; color: #20242a; }
.ea-project-question-options { display: flex; flex-wrap: wrap; gap: 6px; }
.ea-host-offline { position: fixed; z-index: 9999; left: 50%; bottom: 18px; transform: translateX(-50%); max-width: min(680px, calc(100vw - 32px)); padding: 10px 14px; border: 1px solid #c94a4a; border-radius: 10px; background: #2b1414; color: #ffd9d9; font-size: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.28); }
`
