/** Handoff card styles: theme-token driven so light and dark shells both work. */

export const handoffStyles = String.raw`
.ea-handoff {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0;
  padding: 2px 0;
}
.ea-handoff-head { display: flex; align-items: center; gap: 8px; }
.ea-handoff-avatar {
  width: 20px; height: 20px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  color: #0b0d10; font-size: 11px; font-weight: 650;
}
.ea-handoff-agent { font-size: 13px; font-weight: 600; }
.ea-handoff-badge {
  font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px;
  color: var(--dsw-alias-label-secondary, #5b6470);
  background: var(--dsw-alias-bg-layer-2, #f2f4f7);
}
.ea-handoff[data-status='done'] .ea-handoff-badge { color: #147a4e; background: rgba(46, 229, 157, 0.16); }
.ea-handoff[data-status='failed'] .ea-handoff-badge { color: #b42318; background: rgba(224, 92, 122, 0.16); }
.ea-handoff-time { margin-left: auto; font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-handoff-dispatch { font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-handoff[data-kind='accepted'] { gap: 0; margin: 2px 0; }
.ea-handoff-route {
  display: flex; align-items: center; flex-wrap: wrap; gap: 4px;
  font-size: 13.5px; line-height: 1.7; color: var(--dsw-alias-label-primary, #1c2026);
}
.ea-handoff-mention {
  border: none; padding: 1px 7px; border-radius: 7px; cursor: pointer;
  color: var(--dsw-alias-label-primary, #1c2026);
  background: var(--dsw-alias-bg-layer-2, #f2f4f7);
  font: inherit; font-weight: 600;
}
.ea-handoff-mention:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-3, #e8ebef); }
.ea-handoff-mention:focus-visible { outline: 2px solid var(--dsw-alias-accent, #3d8bff); outline-offset: 2px; }
.ea-handoff-mention:disabled { cursor: default; }
.ea-handoff-summary {
  margin: 0; font-size: 13.5px; line-height: 1.7;
  display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
}
.ea-handoff-artifacts { display: flex; flex-direction: column; gap: 6px; }
.ea-handoff-file {
  display: flex; align-items: center; gap: 10px; width: 100%; text-align: left;
  padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
  border-radius: 10px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); cursor: pointer;
}
.ea-handoff-file:disabled { cursor: default; }
.ea-handoff-file:hover:not(:disabled) { border-color: var(--dsw-alias-border-l3, #cfd4db); }
.ea-handoff-file-icon { font-size: 14px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-handoff-file-body { display: flex; flex-direction: column; min-width: 0; }
.ea-handoff-file-name { font-size: 12.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-handoff-file-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-handoff-review { display: flex; gap: 6px; flex-wrap: wrap; }
.ea-handoff-review-btn {
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 8px;
  padding: 4px 9px; background: var(--dsw-alias-bg-layer-2, #f7f8fa);
  color: var(--dsw-alias-label-primary, #1c2026); font: inherit; font-size: 12px; cursor: pointer;
}
.ea-handoff-review-btn:hover:not(:disabled) { border-color: var(--dsw-alias-border-l3, #cfd4db); }
.ea-handoff-review-btn:disabled { cursor: wait; opacity: 0.6; }
.ea-handoff-review-primary { background: var(--dsw-alias-accent, #3d8bff); border-color: transparent; color: #fff; }
.ea-handoff-error { margin: 0; font-size: 12px; color: #b42318; }
.ea-handoff-open {
  align-self: flex-start; border: none; background: transparent; padding: 0; font-size: 12px;
  color: var(--dsw-alias-label-secondary, #5b6470); cursor: pointer; text-decoration: underline;
  text-underline-offset: 2px;
}
.ea-handoff-open:hover { color: var(--dsw-alias-label-primary, #1c2026); }
`
