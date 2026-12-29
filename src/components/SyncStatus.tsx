import { useEffect, useState, useSyncExternalStore } from 'react';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import { formatTime } from '@/domain/dates';
import { AnchoredPanel } from '@/components/AnchoredPanel';
import { VERSION } from '@/app-info';
import * as idb from '@/db/idb';
import { onSyncLog, syncLog, syncReport, type SyncFailure } from '@/store/syncLog';
import type { TranslationKey } from '@/i18n';

/** The words for a failure, as the person reading the panel would say it (#469). */
const REASON: Record<SyncFailure['kind'], TranslationKey> = {
  offline: 'sync.reason.offline',
  timeout: 'sync.reason.timeout',
  throttled: 'sync.reason.throttled',
  server: 'sync.reason.server',
  refused: 'sync.reason.refused',
  auth: 'sync.reason.auth',
  unreadable: 'sync.reason.unreadable',
  unknown: 'sync.reason.unknown',
};

/** What the sync has to say right now, and whether it is something to act on. */
function useSyncMessage() {
  const { t, locale } = useT();
  const syncState = useStore((s) => s.syncState);
  const syncedAt = useStore((s) => s.snapshot.syncedAt);
  const pending = useStore((s) => s.pendingCount);
  const hour12 = useStore((s) => s.prefs.hour12);

  let tone = '';
  let message: string;
  const troubled = syncState === 'error' || syncState === 'offline' || pending > 0;

  if (syncState === 'syncing' || syncState === 'loading') {
    tone = 'busy';
    message = t('sync.syncing');
  } else if (syncState === 'offline') {
    tone = 'warn';
    message = t('sync.offline');
  } else if (syncState === 'error') {
    tone = 'err';
    message = t('sync.error');
  } else if (pending > 0) {
    tone = 'warn';
    message = t('sync.pending', { count: pending });
  } else if (syncedAt && Date.now() - syncedAt < 60_000) {
    message = t('sync.syncedJustNow');
  } else if (syncedAt) {
    message = t('sync.syncedAt', { time: formatTime(new Date(syncedAt), locale, hour12) });
  } else {
    message = t('common.loading');
  }

  return { message, tone, troubled };
}

/** An edit waits a moment for its sync; only one that keeps waiting is worth a line. */
const TROUBLE_AFTER_MS = 3000;

/**
 * The line over the capsule at the foot of the sidebar, when what is on screen
 * may not match Todoist. In good health it is not there: the account menu says
 * when the last sync was (`SyncMenuItem`), so the report stays within reach.
 */
export function SyncStatus() {
  const { t } = useT();
  const { message, tone, troubled } = useSyncMessage();
  const demo = useStore((s) => s.demo);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [lasting, setLasting] = useState(false);

  /* A retry passes through "syncing" and back: leaving waits too, or the line would blink. */
  useEffect(() => {
    if (troubled === lasting) return;
    const timer = window.setTimeout(() => setLasting(troubled), troubled ? TROUBLE_AFTER_MS : 600);
    return () => window.clearTimeout(timer);
  }, [troubled, lasting]);

  /* The panel stays open, whatever the sync does, until a press elsewhere closes it. */
  if (demo || (!lasting && !anchor)) return null;
  return (
    <>
      <button
        className={`syncstatus ${tone}${anchor ? ' on' : ''}`}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        title={t('sync.details')}
      >
        <span className="syncdot" />
        <span>{message}</span>
      </button>
      {anchor && <SyncPanel anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}

/** The same news in the account menu, always. The demo has nothing to report and just syncs. */
export function SyncMenuItem({ onOpen, onDone }: { onOpen: () => void; onDone: () => void }) {
  const { t } = useT();
  const { message, tone } = useSyncMessage();
  const demo = useStore((s) => s.demo);
  const refresh = useStore((s) => s.refresh);
  return (
    <button
      className={`menu-sync ${tone}`}
      title={demo ? t('sync.now') : t('sync.details')}
      onClick={() => { if (demo) { onDone(); void refresh(); } else onOpen(); }}
    >
      <span className="syncdot" />
      {message}
    </button>
  );
}

/** Why the last sync did not go through, and what to do about it (#469). */
export function SyncPanel({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
  const { t, locale } = useT();
  const { message, troubled } = useSyncMessage();
  const syncState = useStore((s) => s.syncState);
  const syncedAt = useStore((s) => s.snapshot.syncedAt);
  const pending = useStore((s) => s.pendingCount);
  const hour12 = useStore((s) => s.prefs.hour12);
  const refresh = useStore((s) => s.refresh);
  const log = useSyncExternalStore(onSyncLog, syncLog);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const latest = log[log.length - 1];
  const when = (ms: number) => {
    const date = new Date(ms);
    const sameDay = new Date().toDateString() === date.toDateString();
    const time = formatTime(date, locale, hour12);
    return sameDay ? time : `${date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })} ${time}`;
  };

  const copy = async () => {
    const queue = await idb.readQueue();
    const text = syncReport({
      version: VERSION,
      userAgent: navigator.userAgent,
      state: `${syncState}${pending ? `, ${pending} waiting` : ''}`,
      syncedAt,
      queue: queue.map((cmd) => ({ type: cmd.type, attempts: cmd.attempts, queuedAt: cmd.queuedAt })),
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      /* Clipboard refused (an old browser, a denied permission): nothing to copy into. */
    }
  };

  return (
    <AnchoredPanel anchor={anchor} onClose={onClose} label={t('sync.details')} className="syncpanel">
      <div className="syncpanel-body">
        <p className="syncpanel-title">{message}</p>
        {latest && (troubled || latest.kind === 'refused') && (
          <p className="syncpanel-reason">
            {t(REASON[latest.kind])}
            {latest.status ? <span className="syncpanel-code"> · {latest.status}{latest.tag ? ` ${latest.tag}` : ''}</span> : null}
            {latest.commands?.length ? <span className="syncpanel-code"> · {latest.commands.join(', ')}</span> : null}
          </p>
        )}
        <dl className="syncpanel-facts">
          <dt>{t('sync.lastSuccess')}</dt>
          <dd>{syncedAt ? when(syncedAt) : t('sync.never')}</dd>
          <dt>{t('sync.waitingLabel')}</dt>
          <dd>{pending}</dd>
          {latest && (
            <>
              <dt>{t('sync.lastFailure')}</dt>
              <dd>{when(latest.at)}</dd>
            </>
          )}
        </dl>
        <div className="syncpanel-actions">
          <button type="button" className="btn sm" onClick={() => void copy()}>
            {copied ? t('sync.copied') : t('sync.copy')}
          </button>
          <button
            type="button"
            className="btn sm primary"
            disabled={syncState === 'syncing'}
            onClick={() => { void refresh(syncState === 'error'); }}
          >
            {troubled ? t('sync.retry') : t('sync.now')}
          </button>
        </div>
        <p className="syncpanel-note">{t('sync.copyNote')}</p>
      </div>
    </AnchoredPanel>
  );
}
