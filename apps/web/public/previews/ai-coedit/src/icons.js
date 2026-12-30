/** Inline line icons and the Hi Bot brand mark for the interaction preview. */

export const HIBOT_LOGO_PATH = 'M631.131731,78.5933205 C667.38965,104.93624 695.030906,138.730923 713.481163,176.351157 C760.551221,186.178458 806.354799,205.900331 847.784283,236.000613 C1004.60341,349.936378 1039.36724,569.426586 925.431479,726.245713 C879.587463,789.344587 816.65425,832.682786 747.590555,854.52462 C740.846383,872.252608 731.665179,889.395792 719.977449,905.482573 C654.854685,995.116367 534.493105,1020.87611 439.496381,969.995433 C348.814747,991.621713 249.584043,974.983619 168.247148,915.888906 C20.4927102,808.539023 -12.2616533,601.736111 95.0882293,453.981673 C127.615718,409.211427 169.274155,374.999529 215.654135,352.044363 C199.455927,280.082348 213.13579,201.762974 259.905673,137.389752 C346.180732,18.6423205 512.3843,-7.68173851 631.131731,78.5933205 Z M557.238159,383.370947 C531.720442,356.11286 489.344142,353.562311 460.741257,377.562981 C459.902766,378.266559 459.08282,378.991946 458.282259,379.738398 C432.92436,403.382405 431.534975,443.106299 455.178982,468.464199 C482.860747,498.15253 500.757119,517.829847 508.868104,527.496142 C516.994199,537.180445 533.353396,558.333482 557.945703,590.955248 C558.602949,591.827086 559.282823,592.681634 559.984633,593.518017 C582.274622,620.082192 621.878748,623.547104 648.442923,601.257115 C677.058122,577.246112 681.922858,535.059418 659.523652,505.165716 L658.801493,504.202047 C635.050727,472.515508 619.346566,452.109278 611.689008,442.983356 C603.876479,433.672746 585.726194,413.801945 557.238159,383.370947 Z M731.993132,269.116173 C712.970222,254.981414 686.556786,256.491473 669.268728,272.702135 C668.332966,273.579581 667.446647,274.508311 666.613865,275.484035 C654.189405,290.041092 655.918216,311.913934 670.475274,324.338395 L672.455234,326.034479 C696.852402,347.009596 720.418487,370.089506 743.153491,395.274208 C766.657277,421.31053 786.508399,449.662632 802.706865,480.330509 C802.884086,480.666036 803.066171,480.998971 803.25306,481.32921 C813.91555,500.170154 837.832808,506.800101 856.673752,496.137611 C878.371159,483.858588 886.791988,456.832476 875.909369,434.402129 L875.139654,432.823363 C858.671806,399.211079 839.192554,369.947925 816.7019,345.0339 C792.982962,318.759245 764.746709,293.453331 731.993132,269.116173 Z'

const ICONS = {
  'arrow-left': '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'chevron-up': '<path d="m18 15-6-6-6 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.3 2.3 4.8-5"/>',
  sparkle: '<path d="M12 2.5 14.2 9l6.3 2.2-6.3 2.2L12 20l-2.2-6.6L3.5 11.2 9.8 9 12 2.5Z" fill="currentColor" stroke="none"/><path d="m19 16 .7 2.1 2.1.7-2.1.7L19 21.6l-.7-2.1-2.1-.7 2.1-.7L19 16Z" fill="currentColor" stroke="none" opacity=".7"/>',
  sparkles: '<path d="m9 3 1.6 4.5L15 9l-4.4 1.5L9 15l-1.6-4.5L3 9l4.4-1.5L9 3Z" fill="currentColor" stroke="none"/><path d="m18 10 1.2 3.2L22 14.5l-2.8 1.3L18 19l-1.2-3.2L14 14.5l2.8-1.3L18 10Z" fill="currentColor" stroke="none"/><path d="m18 2 .8 2.2L21 5l-2.2.8L18 8l-.8-2.2L15 5l2.2-.8L18 2Z" fill="currentColor" stroke="none" opacity=".65"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none"/>',
  send: '<path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4 18-7Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bot: '<rect x="4" y="7" width="16" height="12" rx="4"/><path d="M12 3v4M8 12h.01M16 12h.01M9 16h6"/>',
  memory: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  'cloud-check': '<path d="M7 18a5 5 0 0 1-.7-9.95A6 6 0 0 1 18 9a4.5 4.5 0 0 1 .5 8.96"/><path d="m9.5 15 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  play: '<path d="m8 5 11 7-11 7V5Z"/>',
  'panel-right': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4L16.5 3.5Z"/>',
  undo: '<path d="M9 7 4 12l5 5"/><path d="M4 12h9a7 7 0 0 1 7 7"/>',
  redo: '<path d="m15 7 5 5-5 5"/><path d="M20 12h-9a7 7 0 0 0-7 7"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
  'list-ordered': '<path d="M10 6h10M10 12h10M10 18h10M4 5h1v3M4 11h2l-2 3h2M4 17h2l-2 3h2"/>',
  quote: '<path d="M4 11h5V6H4v5ZM4 11c0 4 2 6 5 7M15 11h5V6h-5v5ZM15 11c0 4 2 6 5 7"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 4v16M15 4v16"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-9 9"/>',
  shape: '<rect x="3" y="3" width="10" height="10" rx="2"/><circle cx="16" cy="16" r="5"/>',
  'shape-rect': '<rect x="3" y="6" width="18" height="12" rx="1.5"/>',
  'shape-ellipse': '<ellipse cx="12" cy="12" rx="9" ry="6"/>',
  'shape-arrow': '<path d="M4 12h15M13 6l6 6-6 6"/>',
  'shape-line': '<path d="M4 19 20 5"/>',
  'shape-round': '<rect x="3" y="6" width="18" height="12" rx="6"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  warning: '<path d="M10.3 3.7 2.8 17a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  'file-text': '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  'folder': '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
  'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  'user-round': '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  'arrow-up': '<path d="M12 19V5M5 12l7-7 7 7"/>',
  'circle': '<circle cx="12" cy="12" r="9"/>',
  stop: '<circle cx="12" cy="12" r="8"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M10 6H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/>',
  'mouse-pointer': '<path d="m4 3 7 17 2.5-7.5L21 10 4 3Z"/>',
  'scan': '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/>',
  'circle-dot': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  'circle-half': '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" stroke="none"/>',
  'layers': '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  'quote-mark': '<path d="M9.5 7C6.5 8 5 10 5 13v4h5v-5H7.5c0-1.7.7-2.8 2-3.5V7ZM19.5 7c-3 1-4.5 3-4.5 6v4h5v-5h-2.5c0-1.7.7-2.8 2-3.5V7Z" fill="currentColor" stroke="none"/>',
  'maximize': '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  'minimize': '<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>',
  'refresh': '<path d="M20 6v5h-5M4 18v-5h5"/><path d="M6.1 8.2A7 7 0 0 1 18 6.5L20 11M4 13l2 4.5A7 7 0 0 0 17.9 15.8"/>',
  'settings': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.1 2.1-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-3v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1-2.1-2.1.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3v-3h.2a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2.1-2.1.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V3h3v.2a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 2.1 2.1-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v3h-.2a1.7 1.7 0 0 0-1.6 1Z"/>',
  'book-open': '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11v16H4.5A2.5 2.5 0 0 0 2 21.5v-16ZM22 5.5A2.5 2.5 0 0 0 19.5 3H13v16h6.5a2.5 2.5 0 0 1 2.5 2.5v-16Z"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  'align-left': '<path d="M4 6h16M4 10h10M4 14h16M4 18h9"/>',
  'align-center': '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  'percent': '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  'redo': '<path d="m15 7 5 5-5 5"/><path d="M20 12h-9a7 7 0 0 0-7 7"/>',
  'box': '<path d="m21 16-9 5-9-5V8l9-5 9 5v8Z"/><path d="m3.3 7.6 8.7 5 8.7-5M12 22V12.6"/>',
};

/**
 * Render a line icon.
 * @param {string} name - key in ICONS.
 * @param {number} [size] - square size in pixels.
 * @param {string} [className] - optional class.
 * @returns {string} inline SVG markup.
 */
export function icon(name, size = 16, className = '') {
  const body = ICONS[name] ?? ICONS.info
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}

/**
 * Render the Hi Bot mark.
 * @param {number} [size] - square size in pixels.
 * @returns {string} inline SVG markup.
 */
export function hibotLogo(size = 28) {
  return `<svg class="hibot-logo" width="${size}" height="${size}" viewBox="0 0 1024 1024" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="hibot-mark-gradient" x1="50%" y1="8.2%" x2="17.8%" y2="80.1%">
        <stop stop-color="#FFFFFF" offset="0%" />
        <stop stop-color="#8D9298" offset="100%" />
      </linearGradient>
    </defs>
    <path d="${HIBOT_LOGO_PATH}" fill="url(#hibot-mark-gradient)" fill-rule="evenodd" />
  </svg>`
}
