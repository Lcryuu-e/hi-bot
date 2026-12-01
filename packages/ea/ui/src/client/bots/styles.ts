/** Bot profile panel styles: theme-token driven for light and dark shells. */

export const botPanelStyles = String.raw`
/* Fixed entry in the conversation header's leading seat: same top row as the
   native right-panel toggle, and only while that panel is collapsed. */
.ea-header-bot-slot {
  display: none; align-items: center; justify-content: center; order: -1; margin-right: 4px;
}
[data-rightbar-collapsed] .ea-header-bot-slot { display: inline-flex; }

/* The Bot avatar entry in the Session header, beside the right-panel toggle. */
.ea-header-bot {
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0; border: none; border-radius: 50%; corner-shape: round;
  background: transparent; cursor: pointer;
}
.ea-header-bot:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.14)); }
.ea-header-bot:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #2ee59d));
  outline-offset: -2px;
}

.ea-bot-panel {
  position: relative; display: flex; flex-direction: column; gap: 14px;
  box-sizing: border-box; height: 100%; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
  padding: 8px 20px 24px;
}
.ea-bot-close {
  position: absolute; top: 0; right: 4px; display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0; border: none; border-radius: 7px; background: transparent;
  color: var(--dsw-alias-label-tertiary, #7c8590); cursor: pointer;
}
.ea-bot-close:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); color: var(--dsw-alias-label-primary, #14181d); }
.ea-bot-panel-empty { padding: 24px 8px; font-size: 12.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-bot-hero { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 14px 10px 6px; }
.ea-bot-hero .ea-glyph { margin-bottom: 2px; }
.ea-bot-hero-name { font-size: 16px; font-weight: 650; }
.ea-bot-hero-role { font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #7c8590); text-align: center; }
.ea-bot-hero-status {
  display: inline-flex; align-items: center; gap: 5px; margin-top: 2px; padding: 2px 9px; border-radius: 999px;
  font-size: 11px; color: #147a4e; background: rgba(46, 229, 157, 0.16);
}
.ea-bot-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.ea-bot-dot-muted { opacity: 0.45; }
.ea-bot-tabs {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; padding: 3px; border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2, #f2f4f7);
}
.ea-bot-tab {
  border: none; background: transparent; border-radius: 8px; padding: 6px 0; cursor: pointer;
  font-size: 12px; color: var(--dsw-alias-label-secondary, #5b6470);
}
.ea-bot-tabs-three { grid-template-columns: repeat(3, 1fr); }
.ea-bot-tab-active { background: var(--dsw-alias-card-fill, #fff); color: var(--dsw-alias-label-primary, #14181d); font-weight: 600; }
.ea-bot-results { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.ea-bot-result {
  display: flex; align-items: flex-start; gap: 9px; padding: 10px 12px; border-radius: 12px;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); background: var(--dsw-alias-card-fill, #fff);
}
.ea-bot-result-avatar {
  width: 28px; height: 28px; flex: none; border-radius: 50%; display: grid; place-items: center;
  color: #10141a; font-size: 12px; font-weight: 700;
}
.ea-bot-result-main { display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0; }
.ea-bot-result-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; font-size: 12px; }
.ea-bot-result-head strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-bot-result-status {
  flex: none; padding: 1px 7px; border-radius: 999px; font-size: 10px; color: var(--dsw-alias-label-secondary, #5b6470);
  background: var(--dsw-alias-bg-layer-2, #f2f4f7);
}
.ea-bot-result-status.is-done { color: #147a4e; background: rgba(46, 229, 157, 0.14); }
.ea-bot-result-status.is-review { color: #9a6200; background: rgba(242, 166, 59, 0.15); }
.ea-bot-result-status.is-failed { color: #b42318; background: rgba(224, 92, 122, 0.14); }
.ea-bot-result-meta { font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-bot-result-summary {
  margin: 0; font-size: 11.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #5b6470);
  white-space: pre-wrap; display: -webkit-box; -webkit-line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden;
}
.ea-bot-result-files { display: flex; flex-wrap: wrap; gap: 4px; }
.ea-bot-result-file {
  display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 6px;
  font-size: 10px; color: var(--dsw-alias-label-secondary, #5b6470);
  background: var(--dsw-alias-bg-layer-2, #f2f4f7); max-width: 100%; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap;
}
.ea-bot-error { font-size: 11.5px; color: #b42318; }
.ea-bot-detail, .ea-bot-library { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.ea-bot-profile { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--dsw-alias-label-secondary, #5b6470); white-space: pre-wrap; }
.ea-bot-section-head {
  display: flex; align-items: center; justify-content: space-between;
  font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary, #7c8590);
}
.ea-bot-link { border: none; background: transparent; color: #147a4e; font-size: 11px; cursor: pointer; }
.ea-bot-bindings { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
.ea-bot-binding {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 9px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(127, 137, 150, 0.08));
  font-size: 11.5px;
}
.ea-bot-binding-main { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; }
.ea-bot-binding-command { display: block; padding: 6px 8px; border-radius: 7px; font-family: var(--dsw-font-mono, monospace); font-size: 11px; overflow-x: auto; background: var(--dsw-alias-bg-layer-1, rgba(0, 0, 0, 0.18)); }
.ea-bot-binding-form { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ea-bot-binding-form .ea-input { min-width: 0; flex: 1; }
.ea-bot-routine-form { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.ea-bot-routine-form .ea-input { flex: 1; min-width: 110px; }
.ea-bot-check { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary, #5b6470); white-space: nowrap; }
.ea-bot-routines { display: flex; flex-direction: column; gap: 6px; }
.ea-bot-routine {
  display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
  background: var(--dsw-alias-card-fill, #fff);
}
.ea-bot-routine-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.ea-bot-routine-title { font-size: 12px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-bot-routine-schedule { font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-bot-routine-source { font-size: 10px; padding: 1px 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, #f2f4f7); color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-bot-routine-source-admin { background: rgba(61, 139, 255, 0.14); color: #1f5fbf; }
.ea-switch {
  position: relative; width: 30px; height: 18px; flex: none; border: none; border-radius: 999px; cursor: pointer;
  background: var(--dsw-alias-bg-layer-2, #d8dce2); padding: 0; transition: background 120ms ease;
}
.ea-switch-on { background: #2ee59d; }
.ea-switch-knob {
  position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff;
  transition: transform 120ms ease;
}
.ea-switch-on .ea-switch-knob { transform: translateX(12px); }
.ea-switch:disabled { opacity: 0.6; cursor: default; }
.ea-bot-runs { display: flex; flex-direction: column; gap: 6px; }
.ea-bot-run { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-bot-muted { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-bot-memory { display: flex; flex-direction: column; gap: 6px; }
.ea-bot-memory-body {
  margin: 0; padding: 8px 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2);
  font-size: 12px; line-height: 1.6; white-space: pre-wrap;
}
.ea-bot-memory-scratch { margin: 0; font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.ea-bot-footnote { margin: 6px 0 0; font-size: 10.5px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-bot-search { display: flex; align-items: center; gap: 6px; }
.ea-bot-search input {
  flex: 1; min-width: 0; padding: 6px 9px; border-radius: 9px; font-size: 12px;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
  background: var(--dsw-alias-bg-layer-2, #f7f8fa); color: inherit;
}
.ea-bot-search-add {
  width: 26px; height: 26px; border-radius: 8px; cursor: pointer; font-size: 13px;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); background: transparent; color: inherit;
}
.ea-bot-skills { display: flex; flex-direction: column; gap: 8px; }
.ea-bot-skill-actions { display: inline-flex; gap: 10px; align-items: center; }
.ea-skill-import-path { display: flex; gap: 8px; align-items: center; }
.ea-skill-import-path .ea-input { flex: 1; min-width: 0; }
.ea-skill-import-mode { display: inline-flex; gap: 4px; padding: 3px; margin-bottom: 10px; border-radius: 9px; background: var(--dsw-alias-bg-layer-2, #f2f4f7); }
.ea-skill-import-mode button { border: none; border-radius: 7px; padding: 5px 14px; background: transparent; color: var(--dsw-alias-label-secondary, #5b6470); font-size: 12px; cursor: pointer; }
.ea-skill-import-mode button.active { background: var(--dsw-alias-card-fill, #fff); color: var(--dsw-alias-label-primary, #14181d); font-weight: 600; }
.ea-skill-import-preview { display: flex; flex-direction: column; gap: 9px; margin-top: 10px; }
.ea-skill-import-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ea-skill-import-meta { display: flex; gap: 12px; flex-wrap: wrap; font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-skill-import-warning { margin: 0; font-size: 11.5px; line-height: 1.5; color: #a16207; }
.ea-skill-import-files { display: flex; flex-direction: column; gap: 3px; max-height: 180px; overflow-y: auto; padding: 7px 9px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 8px; }
.ea-skill-import-file { display: flex; justify-content: space-between; gap: 12px; font-size: 11px; }
.ea-skill-import-file span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--dsw-font-mono, monospace); }
.ea-skill-import-content { font-size: 11.5px; }
.ea-skill-import-content summary { cursor: pointer; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-skill-import-content pre { max-height: 260px; overflow: auto; margin: 8px 0 0; padding: 10px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #f2f4f7); font-family: var(--dsw-font-mono, monospace); font-size: 10.5px; line-height: 1.5; white-space: pre-wrap; }
.ea-bot-skill { display: flex; align-items: center; gap: 8px; padding: 9px 10px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 10px; background: var(--dsw-alias-card-fill, #fff); }
.ea-bot-skill-icon { color: #7b61ff; font-size: 14px; }
.ea-bot-skill-flags { font-size: 10px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-bot-skill-options { display: flex; flex-wrap: wrap; gap: 12px; padding: 4px 0 8px; }
.ea-bot-library-group { display: flex; flex-direction: column; gap: 5px; }
.ea-bot-file {
  display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); background: var(--dsw-alias-card-fill, #fff);
}
.ea-bot-file-icon { font-size: 13px; color: var(--dsw-alias-label-tertiary, #7c8590); line-height: 1.4; }
.ea-bot-file-body { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.ea-bot-file-edit {
  display: inline-flex; flex: none; align-items: center; justify-content: center;
  width: 24px; height: 24px; padding: 0; border: none; border-radius: 7px;
  background: transparent; color: var(--dsw-alias-label-tertiary, #7c8590); cursor: pointer;
}
.ea-bot-file-edit:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); color: var(--dsw-alias-label-primary, #14181d); }
.ea-bot-file-edit:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #2ee59d));
  outline-offset: -2px;
}
.ea-bot-file-title { font-size: 12px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-bot-file-meta { font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-bot-hero-actions { display: flex; gap: 6px; }
.ea-bot-edit {
  margin-top: 6px; padding: 3px 12px; border: 1px solid var(--dsw-alias-border-l2, rgba(127, 137, 150, 0.28));
  border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary, #a6adb8); font: inherit; font-size: 11px; cursor: pointer;
}
.ea-bot-edit:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); color: var(--dsw-alias-label-primary, #e9edf2); }

.ea-bot-import { display: flex; flex-direction: column; gap: 12px; }
.ea-bot-import-tools { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
.ea-bot-import-notice { margin: 0; padding: 7px 9px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #f2f4f7); font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-hidden-input { display: none; }
.ea-bot-import-preview { display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 12px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.ea-bot-import-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.ea-bot-import-head > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ea-bot-import-head strong { font-size: 14px; }
.ea-bot-import-head span { font-size: 11px; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-bot-import-groups { display: flex; flex-direction: column; gap: 6px; }
.ea-bot-import-group { display: grid; grid-template-columns: 72px 22px minmax(0, 1fr); align-items: baseline; gap: 7px; font-size: 11px; }
.ea-bot-import-group > span { color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-bot-import-group > strong { text-align: right; color: var(--dsw-alias-label-primary, #14181d); }
.ea-bot-import-group > small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-bot-import-warnings { display: flex; flex-direction: column; gap: 3px; }
.ea-bot-import-warnings p { margin: 0; font-size: 11px; line-height: 1.45; color: #a16207; }
.ea-bot-import-persona { font-size: 11.5px; }
.ea-bot-import-persona summary { cursor: pointer; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-bot-import-persona pre { max-height: 150px; overflow: auto; margin: 8px 0 0; padding: 9px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2, #f2f4f7); font: inherit; font-size: 11px; line-height: 1.55; white-space: pre-wrap; }
`
