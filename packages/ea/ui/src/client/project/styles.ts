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

/* project execution plan */
.ea-plan { display: flex; flex-direction: column; gap: 12px; }
.ea-plan-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.ea-plan-head > div:first-child { display: flex; flex-direction: column; gap: 3px; }
.ea-plan-head h2 { margin: 0; font-size: 17px; }
.ea-plan-head span { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-plan-actions { display: flex; align-items: center; gap: 8px; }
.ea-plan-baseline { padding: 12px 14px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 11px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); }
.ea-plan-baseline h3 { margin: 0 0 6px; font-size: 12px; }
.ea-plan-baseline p { margin: 4px 0; font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-plan-stages { display: flex; flex-direction: column; gap: 10px; }
.ea-plan-stage { padding: 13px 14px; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 12px; background: var(--dsw-alias-card-fill, #fff); }
.ea-plan-stage-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ea-plan-stage-head > div { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ea-plan-stage-head > div > span { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2, #f2f4f7); font-size: 10px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-plan-stage-head strong { font-size: 13px; }
.ea-plan-stage-meta { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 6px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-plan-line { margin: 7px 0 0; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-plan-task-list { display: flex; flex-direction: column; gap: 3px; margin-top: 9px; }
.ea-plan-task { display: flex; justify-content: space-between; gap: 10px; padding: 5px 8px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); font-size: 11px; }
.ea-plan-task small { color: var(--dsw-alias-label-tertiary, #7c8590); white-space: nowrap; }
.ea-plan-accept { margin-top: 10px; }

.ea-plan-form { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
.ea-plan-form label, .ea-plan-date-form label { display: flex; flex-direction: column; gap: 3px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-plan-form textarea, .ea-plan-form input, .ea-plan-date-form input, .ea-plan-date-form select { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 7px; background: var(--dsw-alias-bg-layer-2, #f7f8fa); color: var(--dsw-alias-label-primary, #20242a); padding: 6px 8px; font: inherit; font-size: 11.5px; }
.ea-plan-form textarea { resize: vertical; }
.ea-plan-date-form { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 9px; }
.ea-plan-date-form .ea-plan-check { flex-direction: row; align-items: center; gap: 5px; align-self: end; padding-bottom: 5px; }
.ea-plan-date-form .ea-plan-check input { width: auto; }
.ea-plan-native-hint { font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
`
