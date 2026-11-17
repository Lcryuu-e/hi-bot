/**
 * EA left-column styles: the primary action row, the Bot hub and its rail.
 *
 * Theme-token driven, so the light and dark shells both read correctly. The
 * column geometry, the brand row and the scroll containers stay the sidebar
 * shell's; this only styles what the product puts in them.
 */

export const sidebarStyles = String.raw`
/* Product navigation rail: the shell keeps the collapse and account seats in
   this strip, so the occupant only sizes the entries. */
:root { --dsh-sidebar-nav-width: 62px; }
.ea-nav { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; padding: 2px 0 4px; }
.ea-nav-item {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  width: 50px; min-height: 50px; padding: 7px 0 6px; border: none; border-radius: 12px;
  background: transparent; color: var(--dsw-alias-label-secondary, #5b6470); font: inherit; cursor: pointer;
}
.ea-nav-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); color: var(--dsw-alias-label-primary, #14181d); }
.ea-nav-item-active {
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #14181d) 9%, transparent);
  color: var(--dsw-alias-label-primary, #14181d);
}
.ea-nav-label { font-size: 10.5px; line-height: 13px; }
.ea-nav-compact .ea-nav-item { width: 44px; min-height: 40px; padding: 6px 0; gap: 0; }
.ea-nav-item:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #2ee59d));
  outline-offset: -2px;
}
/* Bot mark: one silhouette everywhere a Bot is named. */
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
.ea-head-icon:focus-visible, .ea-tile:focus-visible, .ea-side-row:focus-visible, .ea-new-project:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #2ee59d)); outline-offset: -2px;
}
.ea-head-badge {
  position: absolute; top: -1px; right: -1px; min-width: 15px; height: 15px; padding: 0 3px;
  border-radius: 999px; background: #e05c7a; color: #fff; font-size: 9.5px; line-height: 15px; text-align: center;
}

/* Project surface: back above a full-width New Project action. */
.ea-head-project { flex-direction: column; align-items: stretch; justify-content: flex-start; }
.ea-new-project {
  display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 38px;
  padding: 0 12px; box-sizing: border-box; border: 0.5px solid var(--dsw-alias-border-l3, #cfd4db);
  border-radius: var(--dsw-radius-md, 10px); background: var(--dsw-alias-button-elevated-fill, #f7f8fa);
  color: var(--dsw-alias-label-primary, #14181d); font: inherit; font-size: 13.5px; font-weight: 500; cursor: pointer;
}
.ea-new-project:hover { background: var(--dsw-alias-button-floating-hover, #eef1f5); }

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
.ea-side-add {
  display: flex; align-items: center; justify-content: center; gap: 4px; flex: none; margin-top: 6px;
  padding: 8px 8px; border: 1px dashed var(--dsw-alias-border-l2, rgba(127, 137, 150, 0.28)); border-radius: 12px;
  background: transparent; color: var(--dsw-alias-label-secondary, #a6adb8); font: inherit; font-size: 12px; cursor: pointer;
}
.ea-side-add:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 137, 150, 0.12)); color: var(--dsw-alias-label-primary, #e9edf2); }

/* ---------- 2026-11-17 design pass: rail, cards, platform insets ---------- */

/* Window chrome clearance: mac traffic lights own the sidebar's top strip;
   Windows draws its own 40px caption row above the frame, so the content only
   needs the ordinary inset below it. */
:root { --ea-head-top: 16px; --dsh-sidebar-rail-fill: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); }
html[data-platform='darwin'] { --ea-head-top: 44px; }
html[data-windows-titlebar] { --ea-head-top: 16px; }
body[data-ds-dark-theme] { --dsh-sidebar-rail-fill: color-mix(in srgb, #000 22%, transparent); }
.ea-head { margin-top: var(--ea-head-top); min-height: 42px; gap: 8px; }
.ea-head-project { padding-top: 8px; margin-bottom: 8px; }

/* Navigation rail: brand above three labelled entries. */
.ea-nav-rail { display: flex; flex-direction: column; align-items: center; gap: 12px; width: 100%; padding: 2px 0 6px; }
.ea-rail-brand {
  display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex: none;
  border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary);
}
.ea-nav { gap: 10px; padding: 0; }
.ea-nav-item { width: 52px; min-height: 56px; padding: 8px 0 7px; gap: 5px; border-radius: 14px; }
.ea-nav-compact .ea-nav-item { width: 52px; min-height: 54px; padding: 8px 0 6px; gap: 5px; }
.ea-nav-label { font-size: 10.5px; line-height: 13px; }

/* Shortcut cards: transparent at rest; only hover/selection paint a tall
   rounded rectangle. */
.ea-tiles { gap: 10px; padding: 2px 0 12px; }
.ea-tile {
  gap: 6px; padding: 10px 6px 12px; border-radius: 16px; background: transparent;
  transition: background 140ms ease;
}
.ea-tile:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
.ea-tile-active { background: var(--dsw-alias-bg-layer-2, #f2f4f7); }
.ea-tile-face {
  width: 100%; aspect-ratio: 1; max-height: none; padding: 0; border: none; border-radius: 16px;
  background: transparent;
}
.ea-tile:hover .ea-tile-face, .ea-tile-active .ea-tile-face { background: transparent; border: none; }
.ea-tile-label {
  display: -webkit-box; max-width: 100%; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  white-space: normal; overflow-wrap: anywhere; text-align: center;
  font-size: 11.5px; line-height: 15px; color: var(--dsw-alias-label-secondary, #5b6470);
}
.ea-tile-active .ea-tile-label { color: var(--dsw-alias-label-primary, #14181d); }

/* 3D Bot mark: a rounded cube resting at a top-left tilt, turning to face the
   viewer while its tile is hovered or focused. */
.ea-avatar3d { display: inline-flex; flex: none; perspective: 520px; filter: drop-shadow(0 7px 10px rgb(0 0 0 / 0.22)); }
.ea-avatar3d-stage {
  position: relative; width: 100%; height: 100%; transform-style: preserve-3d;
  transform: rotateX(16deg) rotateY(-24deg);
  transition: transform 420ms cubic-bezier(0.2, 0.8, 0.2, 1);
  will-change: transform;
}
.ea-avatar3d-face {
  position: absolute; inset: 0; border-radius: 34%; backface-visibility: hidden;
  background: linear-gradient(145deg,
    color-mix(in srgb, var(--ea-avatar-color) 72%, white),
    var(--ea-avatar-color) 56%,
    color-mix(in srgb, var(--ea-avatar-color) 72%, black));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.28), inset 0 -4px 10px rgb(0 0 0 / 0.16);
  transition: border-radius 420ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.ea-avatar3d-front {
  display: flex; align-items: center; justify-content: center; gap: 12%;
  transform: translateZ(calc(var(--ea-avatar-size) * 0.09));
}
.ea-avatar3d-back {
  transform: translate3d(7%, 9%, calc(var(--ea-avatar-size) * -0.08));
  background: color-mix(in srgb, var(--ea-avatar-color) 52%, black);
  box-shadow: none;
  transition: transform 420ms cubic-bezier(0.2, 0.8, 0.2, 1), border-radius 420ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.ea-avatar3d-eye { width: 9%; height: 26%; border-radius: 999px; background: rgb(8 18 32 / 0.58); }
.ea-tile:hover .ea-avatar3d-stage, .ea-tile:focus-visible .ea-avatar3d-stage {
  transform: rotateX(0deg) rotateY(0deg) scale(1.03);
}
.ea-tile:hover .ea-avatar3d-face, .ea-tile:focus-visible .ea-avatar3d-face { border-radius: 24%; }
.ea-tile:hover .ea-avatar3d-back, .ea-tile:focus-visible .ea-avatar3d-back {
  transform: translate3d(0, 0, calc(var(--ea-avatar-size) * -0.08));
}

/* List section header above the Bots that have no shortcut card. */
.ea-side-list-head {
  display: flex; align-items: center; justify-content: space-between; flex: none;
  padding: 2px 8px 6px; font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #7c8590);
}
.ea-side-list-count { font-variant-numeric: tabular-nums; }
.ea-side-row { padding: 8px; }
.ea-side-row-title { font-size: 13.5px; }

@media (prefers-reduced-motion: reduce) {
  .ea-avatar3d-stage, .ea-avatar3d-face, .ea-tile { transition: none; }
  .ea-tile:hover .ea-avatar3d-stage, .ea-tile:focus-visible .ea-avatar3d-stage {
    transform: rotateX(16deg) rotateY(-24deg);
  }
  .ea-tile:hover .ea-avatar3d-face, .ea-tile:focus-visible .ea-avatar3d-face { border-radius: 34%; }
}
`
