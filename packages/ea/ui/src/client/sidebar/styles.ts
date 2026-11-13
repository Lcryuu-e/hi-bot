/**
 * EA sidebar styles: theme-token driven, so the light and dark shells both read
 * correctly. The column geometry stays the sidebar shell's; this only styles the
 * browsing region's contents.
 */

export const sidebarStyles = String.raw`
.ea-side { display: flex; flex-direction: column; gap: 10px; padding: 10px 8px 0; min-height: 0; }
.ea-quick-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 2px 4px 6px; }
.ea-side .ea-quick {
  position: relative; display: flex; flex: none; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; height: 68px; min-height: 68px; padding: 0 4px; border-radius: 12px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
  background: var(--dsw-alias-bg-layer-2, #f7f8fa);
  color: var(--dsw-alias-label-primary, #14181d); line-height: 16px; font-family: inherit;
}
.ea-side .ea-quick:hover { border-color: var(--dsw-alias-border-l3, #cfd4db); }
.ea-side .ea-quick-dot {
  display: block; width: 22px; height: 22px; flex: none; border-radius: 50%;
  background: radial-gradient(circle at 32% 28%, #2ee59d, #16b47a 70%);
}
.ea-side .ea-quick-label { display: block; height: 16px; line-height: 16px; font-size: 10.5px; color: var(--dsw-alias-label-secondary, #5b6470); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.ea-quick-badge {
  position: absolute; top: 4px; right: 6px; min-width: 14px; height: 14px; padding: 0 4px;
  border-radius: 999px; background: #e05c7a; color: #fff; font-size: 9.5px; line-height: 14px; text-align: center;
}
.ea-side-head { display: flex; align-items: center; justify-content: space-between; padding: 2px 6px; }
.ea-side-list { padding: 0 2px; }
.ea-side-head-title { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-side-head-count { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-side-list { display: flex; flex-direction: column; gap: 2px; overflow-y: auto; min-height: 0; }
.ea-side-row {
  display: flex; align-items: center; gap: 9px; width: 100%; padding: 7px 8px; border: none; border-radius: 10px;
  background: transparent; cursor: pointer; text-align: left; color: inherit;
}
.ea-side-row:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); }
.ea-side-row-active { background: var(--dsw-alias-interactive-bg-hover-accent, rgba(46, 229, 157, 0.14)); }
.ea-side-avatar {
  width: 26px; height: 26px; flex: none; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 650; color: #0b0d10;
}
.ea-side-row-body { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
.ea-side-row-title { font-size: 12.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-side-row-sub { font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-side-empty { padding: 10px 8px; font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-side-foot {
  margin-top: auto; display: flex; align-items: center; gap: 8px; padding: 9px 8px;
  border-top: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
}
.ea-side-foot-avatar {
  width: 22px; height: 22px; border-radius: 50%; background: #f0b27a; color: #2b1c0f;
  display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 650;
}
.ea-side-foot-name { font-size: 12px; color: var(--dsw-alias-label-secondary, #5b6470); }
.ea-side-head .ea-side-back {
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); background: transparent; color: inherit;
  width: 24px; height: 24px; border-radius: 8px; cursor: pointer; font-size: 12px;
}
.ea-side-new {
  width: 100%; padding: 8px 10px; border-radius: 10px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
  background: var(--dsw-alias-bg-layer-2, #f7f8fa); color: inherit; font-size: 12px; text-align: left;
}
.ea-side-label { display: flex; align-items: center; padding: 4px 4px 0; font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-side-label-count { margin-left: 6px; opacity: .7; }
.ea-side-project-page {
  margin-left: auto; border: none; background: transparent; padding: 0 2px;
  font-size: 11px; color: var(--dsw-alias-label-tertiary, #7c8590); cursor: pointer;
  text-decoration: underline; text-underline-offset: 2px;
}
.ea-side-project-page:hover { color: var(--dsw-alias-label-primary); }
.ea-side-group { display: flex; flex-direction: column; }
.ea-side-group-head {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 8px; border: none; border-radius: 8px;
  background: transparent; color: inherit; cursor: pointer; font-size: 12px; text-align: left;
}
.ea-side-group-head:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); }
.ea-side-group-caret { color: var(--dsw-alias-label-tertiary, #7c8590); font-size: 10px; }
.ea-side-group-title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ea-side-group-count { font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-side-group-body { padding-left: 14px; display: flex; flex-direction: column; }
.ea-side-rail { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 10px 0; }
.ea-side-rail-dot {
  width: 28px; height: 28px; border-radius: 50%; border: none; cursor: pointer;
  color: #0b0d10; font-size: 12px; font-weight: 650;
}
`
