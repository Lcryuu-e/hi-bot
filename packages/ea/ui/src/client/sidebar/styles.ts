/**
 * EA left-column styles: the primary action row, the Bot hub and its rail.
 *
 * Theme-token driven, so the light and dark shells both read correctly. The
 * column geometry, the brand row and the scroll containers stay the sidebar
 * shell's; this only styles what the product puts in them.
 */

export const sidebarStyles = String.raw`/* Bot mark: one silhouette everywhere a Bot is named. */
.ea-glyph {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  gap: 14%; flex: none; border-radius: 50%; corner-shape: round;
}
.ea-glyph-eye { width: 9%; height: 26%; border-radius: 999px; background: rgba(8, 18, 32, 0.52); }

/* Primary action row: the seat the shell's New Session capsule otherwise fills. */
.ea-head {
  display: flex; flex: none; align-items: center; justify-content: flex-end; gap: 6px;
  min-height: 38px; padding: 0 2px; margin: 0 calc(var(--dsh-sidebar-paint-inset, 3px) + 1px) 2px;
}
.ea-head-icon {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; flex: none; padding: 0; border: none; border-radius: 8px;
  background: transparent; color: var(--dsw-alias-label-secondary, #5b6470); cursor: pointer;
}
.ea-head-icon:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); color: var(--dsw-alias-label-primary, #14181d); }
.ea-head-icon:focus-visible, .ea-head-projects:focus-visible, .ea-tile:focus-visible, .ea-side-row:focus-visible, .ea-new-project:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #2ee59d)); outline-offset: -2px;
}
.ea-head-badge {
  position: absolute; top: -1px; right: -1px; min-width: 15px; height: 15px; padding: 0 3px;
  border-radius: 999px; background: #e05c7a; color: #fff; font-size: 9.5px; line-height: 15px; text-align: center;
}
.ea-head-projects {
  display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l3, #cfd4db); border-radius: 8px; background: transparent;
  color: var(--dsw-alias-label-secondary, #5b6470); font: inherit; font-size: 12px; cursor: pointer;
}
.ea-head-projects:hover { color: var(--dsw-alias-label-primary, #14181d); background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); }
.ea-head-count { color: var(--dsw-alias-label-tertiary, #7c8590); font-variant-numeric: tabular-nums; }

/* Project surface: back above a full-width New Project action. */
.ea-head-project { flex-direction: column; align-items: stretch; justify-content: flex-start; gap: 6px; }
.ea-head-project .ea-head-icon { align-self: flex-start; }
.ea-new-project {
  display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 38px;
  padding: 0 12px; box-sizing: border-box; border: 0.5px solid var(--dsw-alias-border-l3, #cfd4db);
  border-radius: var(--dsw-radius-md, 10px); background: var(--dsw-alias-button-elevated-fill, #f7f8fa);
  color: var(--dsw-alias-label-primary, #14181d); font: inherit; font-size: 13.5px; font-weight: 500; cursor: pointer;
}
.ea-new-project:hover { background: var(--dsw-alias-button-floating-hover, #eef1f5); }
.ea-head-rail { flex-direction: row; justify-content: center; align-items: center; min-height: 36px; margin: 0 0 6px; padding: 0; }
.ea-head-rail .ea-head-icon { width: 36px; height: 36px; border-radius: 12px; color: var(--dsw-alias-label-primary, #14181d); }

/* Bot hub */
/* One viewport tall: the column's scroll region is a size container, so the
   footer pins to the bottom instead of following a short Bot list. The 10px
   subtracts the region's own top and bottom spacing. */
.ea-side { display: flex; flex-direction: column; height: calc(100cqh - 10px); min-height: 0; padding: 0 2px; }
.ea-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 2px 0 8px; }
.ea-tile {
  display: flex; flex-direction: column; align-items: center; gap: 5px; min-width: 0;
  padding: 0; border: none; background: transparent; color: inherit; font: inherit; cursor: pointer;
}
.ea-tile-face {
  display: flex; align-items: center; justify-content: center; width: 100%; aspect-ratio: 1; max-height: 62px;
  border: 1px solid transparent; border-radius: 14px; background: var(--dsw-alias-bg-layer-2, #f2f4f7);
}
.ea-tile:hover .ea-tile-face { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.14)); }
.ea-tile-active .ea-tile-face { border-color: var(--dsw-alias-border-l3, #cfd4db); background: var(--dsw-alias-bg-layer-2, #f2f4f7); }
.ea-tile-active .ea-tile-label { color: var(--dsw-alias-label-primary, #14181d); }
.ea-tile-label {
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 10.5px; line-height: 14px; color: var(--dsw-alias-label-secondary, #5b6470);
}
.ea-side-list { display: flex; flex: 1; flex-direction: column; gap: 1px; min-height: 0; overflow-y: auto; }
.ea-side-row {
  display: flex; align-items: center; gap: 10px; width: 100%; flex: none; padding: 7px 8px;
  border: none; border-radius: 12px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.ea-side-row:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); }
.ea-side-row-active { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.14)); }
.ea-side-row-body { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
.ea-side-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; }
.ea-side-row-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-side-empty { padding: 10px 8px; font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #7c8590); }
.ea-side-foot {
  display: flex; flex: none; align-items: center; gap: 8px; margin-top: auto; padding: 9px 8px 4px;
  border-top: 1px solid var(--dsw-alias-border-l2, #e3e6ea);
}
.ea-side-foot-avatar {
  display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px;
  border-radius: 50%; corner-shape: round; background: #f0b27a; color: #2b1c0f; font-size: 11px; font-weight: 650;
}
.ea-side-foot-name { font-size: 12px; color: var(--dsw-alias-label-secondary, #5b6470); }

/* Collapsed rail: the Bot shortcuts only; the header row keeps the project entry. */
.ea-side-rail { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 4px 0; }
.ea-rail-dot {
  display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px;
  padding: 0; border: none; border-radius: 50%; corner-shape: round; background: transparent; cursor: pointer;
}
.ea-rail-dot:hover, .ea-rail-dot-active { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.14)); }
`
