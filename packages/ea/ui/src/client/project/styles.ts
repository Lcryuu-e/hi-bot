/** Project page styles: theme-token driven for light and dark shells. */

export const projectStyles = String.raw`
.ea-project-page { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.ea-project-head {
  display: flex; align-items: center; justify-content: space-between; gap: 12px
  padding: 14px 20px 10px; border-bottom: 1px solid var(--dsw-alias-border-l2)
}
.ea-project-head-main { display: flex; align-items: center; gap: 10px; min-width: 0; }
.ea-project-title { margin: 0; font-size: 18px; font-weight: 650; }
.ea-project-working { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.ea-bot-stack { display: inline-flex; align-items: center; }
.ea-bot-stack-item {
  width: 26px; height: 26px; border-radius: 50%; margin-left: -6px
  display: inline-flex; align-items: center; justify-content: center
  font-size: 11px; font-weight: 650; color: #0b0d10
  border: 2px solid var(--dsw-alias-bg-base)
}
.ea-bot-stack-item:first-child { margin-left: 0; }
.ea-bot-stack-more { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.ea-session-bots { margin-left: 4px; }
.ea-topic-action {
  border: 1px solid var(--dsw-alias-border-l2); background: transparent; border-radius: 999px
  padding: 2px 9px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); cursor: pointer
}
.ea-topic-action:hover:not(:disabled) { border-color: var(--dsw-alias-border-l3); color: var(--dsw-alias-label-primary); }
.ea-topic-action:disabled { opacity: .6; cursor: default; }
.ea-session-project-link {
  border: none; background: transparent; padding: 0; font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary); cursor: pointer; text-decoration: underline;
  text-underline-offset: 2px;
}
.ea-session-project-link:hover { color: var(--dsw-alias-label-primary); }
.ea-project-hint {
  margin: 0 0 6px; text-align: center; font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
`
