/** Locale keys and small pure helpers for the handoff card and Bot pages. */

/** Dictionary keys owned by the EA product copy. */
export type EaHandoffKey =
  | 'running'
  | 'done'
  | 'failed'
  | 'dispatched'
  | 'openChild'
  | 'kind.dispatch'
  | 'kind.accepted'
  | 'kind.delivered';

/** Minimal translate signature the card needs (the Slot locale seat). */
export type HandoffTranslate = (key: EaHandoffKey, params?: Record<string, unknown>) => string;

/** Status label for one handoff payload. */
export function handoffStatusLabel(status: 'running' | 'done' | 'failed', t: HandoffTranslate): string {
  if (status === 'done') return t('done');
  if (status === 'failed') return t('failed');
  return t('running');
}

/**
 * Relative label for a timestamp, bounded to what a card needs: seconds,
 * minutes, hours, days. A missing or invalid time renders an em dash.
 */
export function formatRelative(iso: string | undefined): string {
  if (iso === undefined || iso === '') return '—';
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '—';
  const delta = Date.now() - time;
  const minutes = Math.round(delta / 60_000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.round(hours / 24);
  return `${days} 天前`;
}
