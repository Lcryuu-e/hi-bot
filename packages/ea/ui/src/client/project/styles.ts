/** Project page styles: theme-token driven for light and dark shells. */

export const projectStyles = String.raw`
.ea-project-hint-row { display: flex; align-items: center; gap: 8px; }
.ea-project-hint-row .ea-project-hint { flex: 1; margin: 0; }
.ea-project-hint-config { border: none; background: transparent; color: var(--dsw-alias-state-accent-primary, #8ea1ff); font-size: 11px; cursor: pointer; }
.ea-project-hint-config:hover { text-decoration: underline; }
.ea-project-head-actions { display: flex; align-items: center; gap: 12px; }
.ea-project-members-picker { display: flex; flex-direction: column; gap: 6px; padding: 8px 0; }
.ea-project-config { display: flex; flex-direction: column; gap: 14px; max-width: 760px; }
.ea-project-config .ea-field { margin: 0; }
.ea-config-note { margin-top: 8px; }
.ea-project-page { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.ea-project-empty {
  margin: auto; padding: 24px; max-width: 320px; text-align: center;
  font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary, #7c8590);
}
.ea-project-head {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 14px 20px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2);
}
.ea-project-head-main { display: flex; align-items: center; gap: 10px; min-width: 0; }
.ea-project-title { margin: 0; font-size: 18px; font-weight: 650; }
.ea-project-working { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.ea-bot-stack { display: inline-flex; align-items: center; }
.ea-bot-stack-item {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; margin-left: -6px; border-radius: 50%; corner-shape: round;
  border: 2px solid var(--dsw-alias-bg-base, #fff);
}
.ea-bot-stack-item:first-child { margin-left: 0; }
.ea-bot-stack-more { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.ea-session-bots { margin-left: 4px; }
.ea-project-hint {
  margin: 0 0 6px; text-align: center; font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
`
