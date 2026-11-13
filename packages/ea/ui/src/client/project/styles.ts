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
`
