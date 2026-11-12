/** Handoff card styles: theme-token driven so light and dark shells both work. */

export const handoffStyles = String.raw`
.ea-handoff {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0;
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
  border-radius: 14px;
  background: var(--dsw-alias-card-fill, #fff);
}
.ea-handoff-head { display: flex; align-items: center; gap: 8px; }
.ea-handoff-avatar {
  width: 22px; height: 22px; border-radius: 50%;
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
.ea-handoff-lead { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-handoff-summary { margin: 0; font-size: 13px; line-height: 1.65; }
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
.ea-handoff-open {
  align-self: flex-start; border: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
  background: transparent; border-radius: 8px; padding: 3px 9px; font-size: 11.5px;
  color: var(--dsw-alias-label-secondary, #5b6470); cursor: pointer;
}
`;
