import './whatsnew.css';
import { displayVersion } from '@/app-info';
import { changelogVisual, type ChangelogVisual } from '@/domain/changelogVisuals';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Overlay } from './Overlay';
import { Icon } from '../Icon';
import { Select } from '../Select';
import { useT } from '@/hooks/useT';
import { renderTitle } from '@/domain/markdown';
import {
  changePresentation, localisedReleases, parseChangelog, releaseDisplay, unseenFeed, type Change, type ChangeKind, type Release,
} from '@/domain/changelog';
import { tourStops } from '@/domain/tour';
import { coffeeUrl } from '@/app-info';
import type { TranslationKey } from '@/i18n';

/* The pictures are only drawn once the list is open: they stay out of the first screen's code. */
const loadPreview = () => import('./ChangelogPreview');
const ChangelogPreview = lazy(() => loadPreview().then((module) => ({ default: module.ChangelogPreview })));

/**
 * Which releases the dialog is showing: the ones not seen yet after an
 * update, or the whole history when it is opened from Settings.
 */
export type WhatsNewScope = { versions: string[] } | 'all';

interface WhatsNewProps {
  scope: WhatsNewScope | null;
  onClose: () => void;
  onSeeChangelog: () => void;
  /** Closes the window and runs the tour over what these releases brought. */
  onShowMe?: (versions: string[]) => void;
}

/**
 * The two changelogs, fetched only when the dialog opens.
 *
 * The English file is the whole history since 0.1 and has no business in the
 * bundle every page load downloads; the dialog is shown once per release.
 */
function useChangelog(open: boolean, locale: string) {
  const [releases, setReleases] = useState<Array<Release & { untranslated: boolean }> | null>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    /* Beside the text, not after it (#710). A failure is the lazy component's to report. */
    loadPreview().catch(() => {});
    void Promise.all([
      import('../../../CHANGELOG.md?raw').then((m) => m.default),
      locale === 'fr'
        ? import('../../../CHANGELOG.fr.md?raw').then((m) => m.default)
        : Promise.resolve(null),
    ]).then(([english, french]) => {
      if (cancelled) return;
      setReleases(localisedReleases(
        parseChangelog(english),
        french === null ? null : parseChangelog(french),
      ));
    });
    return () => { cancelled = true; };
  }, [open, locale]);
  return releases;
}

const KIND_ORDER: ChangeKind[] = ['new', 'design', 'fix'];

const KIND_LABEL: Record<ChangeKind, TranslationKey> = {
  new: 'whatsNew.kind.new',
  design: 'whatsNew.kind.design',
  fix: 'whatsNew.kind.fix',
};

/** Stable section anchors for the version selector. */
const anchorOf = (version: string) => `whatsnew-${version.replace(/\./g, '-')}`;

/**
 * What changed, said inside the app (#115).
 *
 * Shown once after an update that brings something new, and on demand from
 * Settings. The Calendar release pairs its text with an illustration; older
 * entries keep the same source text and change categories, localised when
 * the release has been translated. The title and the buttons hold still while
 * the list scrolls between them.
 *
 * After an update the title says "since your last visit" and the unseen
 * releases are grouped by category, each tagged with its version when needed. The whole
 * history, from Settings, keeps its sections and adds a version selector to
 * jump from one release to the next.
 */
export function WhatsNew({ scope, onClose, onShowMe, onSeeChangelog }: WhatsNewProps) {
  const { t, locale } = useT();
  const open = scope !== null;
  const all = useChangelog(open, locale);
  const bodyRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const footer = footerRef.current;
    if (!open || !footer) return;
    const measure = () => footer.parentElement?.style.setProperty('--whatsnew-footer-height', `${footer.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure); observer.observe(footer);
    return () => observer.disconnect();
  }, [open]);
  const [current, setCurrent] = useState<string | null>(null);

  const shown = useMemo(() => {
    if (!all || !scope) return [];
    if (scope === 'all') return all;
    return all.filter((release) => scope.versions.includes(release.version));
  }, [all, scope]);

  const history = scope === 'all';
  /* Keep the unseen feed order within each category. */
  const feed = useMemo(
    () => (history ? null : unseenFeed(shown, changelogVisual)),
    [history, shown],
  );
  const renderChange = (change: Change, visual: ChangelogVisual | null, version: string, provenance?: ReactNode) => {
    const { title, description } = changePresentation(change.text);
    return (
      <>
        <div className="whatsnew-copy">
          <span className="whatsnew-mark" hidden>{change.mark}</span>
          {/* A bold lead is the title; what follows it is the one paragraph that explains.
              The file is ours, and the renderer escapes it before adding the few inline tags it knows. */}
          <span className="whatsnew-text">
            <span className="whatsnew-titleline">
              <span className="whatsnew-meta">
                {provenance}
              </span>
              <strong className="whatsnew-title" dangerouslySetInnerHTML={{ __html: renderTitle(title) }} />
            </span>
            {description && <span className="whatsnew-para" dangerouslySetInnerHTML={{ __html: renderTitle(description) }} />}
          </span>
        </div>
        {visual && <Suspense fallback={<div className="changelog-preview" aria-hidden="true" />}><ChangelogPreview kind={visual} priority={version === shown[0]?.version} /></Suspense>}
      </>
    );
  };
  /* After an update only, and only when a release brought something the tour
     can point at: the history has no "since you last looked". */
  const showable = scope !== null && scope !== 'all' && onShowMe !== undefined
    && tourStops(scope.versions).length > 0;
  const titleText = history ? t('whatsNew.historyTitle') : t('whatsNew.title');

  /* The pill of the release being read follows the scroll. */
  useEffect(() => {
    if (!history || shown.length === 0) return;
    setCurrent(shown[0].version);
    const body = bodyRef.current;
    if (!body) return;
    const onScroll = () => {
      const top = body.getBoundingClientRect().top;
      let at = shown[0].version;
      for (const release of shown) {
        const section = body.querySelector<HTMLElement>(`#${anchorOf(release.version)}`);
        if (section && section.getBoundingClientRect().top - top <= 24) at = release.version;
      }
      setCurrent(at);
    };
    body.addEventListener('scroll', onScroll, { passive: true });
    return () => body.removeEventListener('scroll', onScroll);
  }, [history, shown]);

  const jump = (version: string) => {
    const body = bodyRef.current;
    const section = body?.querySelector<HTMLElement>(`#${anchorOf(version)}`);
    if (!body || !section) return;
    body.scrollTo({
      top: body.scrollTop + section.getBoundingClientRect().top - body.getBoundingClientRect().top - 8,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    setCurrent(version);
  };

  return (
    <Overlay open={open} onClose={onClose} label={titleText} size="md">
      <div className="whatsnew whatsnew-refresh">
        <div className="sheet-head whatsnew-head">
          <h2>{titleText}</h2>
          {history && shown.length > 1 && (
            <Select
              value={current ?? shown[0].version}
              ariaLabel={t('whatsNew.versions')}
              onChange={jump}
              options={shown.map((release) => ({
                value: release.version,
                label: t('whatsNew.version', { version: displayVersion(release.version) }),
              }))}
            />
          )}
          <button
            className="iconbtn"
            aria-label={t('common.close')}
            title={t('common.close')}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="whatsnew-body" ref={bodyRef}>
          {all === null && <p className="whatsnew-loading">{t('common.loading')}</p>}
          {feed && KIND_ORDER.map((kind) => {
            const entries = feed.filter((entry) => entry.change.kind === kind);
            if (!entries.length) return null;
            return (
              <section className={`whatsnew-category ${kind}`} key={kind}>
                <h3 className="whatsnew-category-heading">{t(KIND_LABEL[kind])}</h3>
                <ul className="whatsnew-feed">
                  {entries.map((entry) => (
                    <li className={`whatsnew-change ${entry.change.kind}${entry.visual ? ' whatsnew-illustrated' : ''}`} key={`${entry.version}:${entry.index}`}>
                      {renderChange(entry.change, entry.visual, entry.version, <>
                        <small className="whatsnew-version">{t('whatsNew.version', { version: displayVersion(entry.version) })}</small>
                        {entry.untranslated && <small className="whatsnew-lang">{t('whatsNew.untranslated')}</small>}
                      </>)}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {!feed && shown.map((release) => {
            const entries = releaseDisplay(release, changelogVisual);
            return (
              <section className="whatsnew-release" key={release.version} id={anchorOf(release.version)}
                aria-label={t('whatsNew.version', { version: displayVersion(release.version) })}>
                <div className="whatsnew-release-meta">
                  <h3>{t('whatsNew.version', { version: displayVersion(release.version) })}</h3>
                  <small className="whatsnew-count">{t('whatsNew.changes', { count: release.changes.length })}</small>
                  {release.untranslated && <small className="whatsnew-lang">{t('whatsNew.untranslated')}</small>}
                </div>
                <div className="whatsnew-release-content">
                  {KIND_ORDER.map((kind) => {
                    const group = entries.filter((entry) => entry.change.kind === kind);
                    if (!group.length) return null;
                    return (
                      <section className={`whatsnew-category ${kind}`} key={kind}>
                        <h4 className="whatsnew-category-heading">{t(KIND_LABEL[kind])}</h4>
                        <ul>
                          {group.map(({ index, change, visual }) => (
                            <li className={`whatsnew-change ${change.kind}${visual ? ' whatsnew-illustrated' : ''}`} key={index}>
                              {renderChange(change, visual, release.version)}
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <div className="sheet-foot whatsnew-foot" ref={footerRef}>
          {/* Only when this update changed what the tour shows. The whole tour is one click away in Settings. */}
          {showable && (
            <button className="btn soft" onClick={() => onShowMe(scope.versions)}>
              <Icon name="week" size="md" />
              {t('whatsNew.showMe')}
            </button>
          )}
          {!history && <button className="btn soft" onClick={() => {
            bodyRef.current?.scrollTo({ top: 0 });
            onSeeChangelog();
            footerRef.current?.querySelector<HTMLButtonElement>('[data-autofocus]')?.focus();
          }}>{t('whatsNew.seeChangelog')}</button>}
          <span className="whatsnew-end">
            {/* The full words are the name; a phone has room for two. */}
            <a className="btn coffee" href={coffeeUrl(history ? 'full-changelog' : 'whats-new')} target="_blank" rel="noreferrer noopener" aria-label={t('coffee.offer')} title={t('coffee.offer')}>
              <Icon name="coffee" size="md" />
              <span className="coffee-long">{t('coffee.offer')}</span>
              <span className="coffee-short">{t('coffee.offerShort')}</span>
            </a>
            <button className="btn primary" data-autofocus onClick={onClose}>
              {t('whatsNew.continue')}
            </button>
          </span>
        </div>
      </div>
    </Overlay>
  );
}
