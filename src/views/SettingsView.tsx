import { DetailsEditor } from '@/components/DetailsEditor';
import { SurveyBanner } from '@/components/SurveyBanner';
import { useSafeDisconnect } from '@/hooks/useSafeDisconnect';
import { useDataSnapshot } from '@/hooks/useDataSnapshot';
import { PrivacyInformation } from '@/components/PrivacyInformation';
import { HireNote } from '@/components/HireNote';
import { MacAppCard } from '@/components/MacApp';
import { EstimateConversion } from '@/components/overlays/EstimateConversion';
import { canStoreDurations } from '@/domain/estimates';
import { useEffect, useMemo, useState } from 'react';
import { BrandIcon, Icon, type IconName } from '@/components/Icon';
import { Select } from '@/components/Select';
import { COMPLETION_SOUNDS, playCompletionSound, type CompletionChoice, type CompletionSound } from '@/lib/completionSound';
import { GroupOrderEditor, SidebarNavEditor } from '@/components/SidebarNavEditor';
import { AccentChoice, BackgroundChoice, DarkStyleChoice, ThemeChoice, LayoutChoice, EstimateStorageChoice, TaskOpenChoice } from '@/components/Choosers';
import { WorkspacePreview } from '@/components/WorkspacePreview';
import { GroupPreview } from '@/components/GroupPreview';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import { avatarUrl } from '@/domain/colors';
import { formatDuration, parseDurationInput } from '@/domain/estimates';
import { defaultCapacity, weeklyCapacity, type DailyCapacity } from '@/domain/load';
import { DATE_FORMATS, formatDay, type DateFormat } from '@/domain/dates';
import { FALLBACK_HOME, HOME_VIEWS, settingsCommentContent, SETTINGS_WARNING, SETTINGS_BUDGET, type HomeView } from '@/store/prefs';
import { DEFAULT_MONTH_LABEL, DEFAULT_WEEK_LABEL } from '@/domain/types';
import { DUST_MONTHS, isDustMonths } from '@/domain/views';
import type { Locale, TranslationKey } from '@/i18n';
import { APP_NAME, AUTHOR, AUTHOR_AVATAR_URL, AUTHOR_GITHUB_URL, coffeeUrl, GITHUB_URL, LINKEDIN_URL, VERSION, X_URL, displayVersion } from '@/app-info';
import { karmaStanding } from '@/domain/karma';
import { PomodoroDisplayChoice } from '@/components/PomodoroDisplayChoice';
import { projectTree } from '@/store/selectors';
import { intlDate } from '@/lib/intl';
import { openStatusEditor, useUserStatus } from '@/hooks/useUserStatus';
import { intlTag, LANGUAGE_OPTIONS } from '@/i18n';

/** Where the things this app only reads are changed. */
const TODOIST_ACCOUNT_URL = 'https://app.todoist.com/app/settings/account?utm_source=todoist_enhanced&utm_medium=referral&utm_campaign=product&utm_content=settings-account';

const SECTIONS = ['account', 'general', 'appearance', 'sidebar', 'lists', 'features', 'conflicts', 'recaps', 'about', 'privacy'] as const;

/** A date with two digits in the day and a month that is short in both
 *  languages, so every option in the list is the same length. */
const SAMPLE_DATE = new Date(2026, 8, 12);
type Section = (typeof SECTIONS)[number];

/** The glyph beside each entry of the menu. */
const SECTION_ICON: Record<Section, IconName> = {
  account: 'user', general: 'settings', appearance: 'palette', sidebar: 'sidebar',
  lists: 'list', features: 'sparkles', conflicts: 'warning', recaps: 'sparkles', about: 'info', privacy: 'eye',
};

/**
 * Settings.
 *
 * One page that scrolls, rather than four that swap: every setting is
 * reachable by reading downwards, and the menu marks where you are instead of
 * deciding what you may see.
 */
export function SettingsView() {
  const { t, locale } = useT();
  const positionCopy = ({ fr: ['Position du menu du compte', 'En haut', 'En bas'], en: ['Account menu position', 'Top', 'Bottom'], it: ['Posizione del menu account', 'In alto', 'In basso'], nl: ['Positie accountmenu', 'Boven', 'Onder'], 'pt-BR': ['Posição do menu da conta', 'Em cima', 'Embaixo'] } as Record<string, string[]>)[locale] ?? ['Account menu position', 'Top', 'Bottom'];
  const status = useUserStatus();
  const prefs = useStore((s) => s.prefs);
  const demo = useStore((s) => s.demo);
  const setPrefs = useStore((s) => s.setPrefs);
  const setLocale = useStore((s) => s.setLocale);
  const disconnect = useSafeDisconnect();
  const user = useStore((s) => s.snapshot.user);
  const workspaceList = useStore((s) => s.snapshot.workspaces);
  const karma = karmaStanding(user?.karma);

  const current = useCurrentSection();
  const avatar = avatarUrl(user);
  const intl = intlTag(locale);

  /* Monday-first labels. 8 January 2024 was a Monday; the capacity array is
     indexed Sunday-first, so the two are mapped rather than assumed equal. */
  const dayNames = Array.from({ length: 7 }, (_, i) =>
    intlDate(intl, { weekday: 'short' }).format(new Date(2024, 0, 8 + i)),
  );

  /* A day that does not read as a duration is refused out loud, and keeps the
     value it had, rather than quietly snapping back. */
  const [quickError, setQuickError] = useState(false);
  const [capacityError, setCapacityError] = useState<'day' | 'week' | null>(null);
  const setDayCapacity = (index: number, raw: string): boolean => {
    const minutes = parseDurationInput(raw);
    if (minutes === null) return false;
    const next = [...useStore.getState().prefs.dailyCapacity] as DailyCapacity;
    next[index] = minutes;
    setPrefs({ dailyCapacity: next });
    return true;
  };
  const daysTotal = prefs.dailyCapacity.reduce((sum, minutes) => sum + minutes, 0);

  const toggle = (key: keyof typeof prefs.conflicts) =>
    setPrefs({ conflicts: { ...prefs.conflicts, [key]: !prefs.conflicts[key] } });

  const groupsInSidebar = projectTree(useDataSnapshot(), prefs.workspaceOrder);

  const size = useMemo(() => settingsCommentContent(prefs).length, [prefs]);
  const weekly = weeklyCapacity(prefs.dailyCapacity, prefs.weeklyCapacityOverride);

  return (
    <div className="page wide">
      <div className="phead">
        <div>
          <h1 className="ptitle">{t('settings.title')}</h1>
        </div>

      </div>
      <HireNote />
      <SurveyBanner />

      <div className="settings">
        {/* The menu navigates the page rather than replacing it, so these are
            links to anchors — Back works, and a section can be shared. */}
        <nav className="setnav" aria-label={t('settings.sections')}>
          {SECTIONS.map((section) => (
            <a
              key={section}
              href={`#/settings#${section}`}
              aria-current={current === section}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(section)?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              <Icon name={SECTION_ICON[section]} size="sm" />
              {t(`settings.${section}` as TranslationKey)}
            </a>
          ))}
        </nav>

        <div className="setbody">
          {/* ---------------------------------------------------- Account */}
          <section className="setsection" id="account">
            <h2>{t('settings.account')}</h2>

            <div className="setfcard">
              <div className="setarow">
                <span className="setavatar">
                  {avatar
                    ? <img src={avatar} alt="" width={56} height={56} referrerPolicy="no-referrer" />
                    : <span>{(user?.full_name ?? '?').slice(0, 1).toUpperCase()}</span>}
                </span>
                <div className="setwho">
                  <strong>{user?.full_name ?? '—'}</strong>
                  <small>{user?.email ?? t('settings.connected')}</small>
                </div>
                <span className="setactions">
                  <a className="btn" href={TODOIST_ACCOUNT_URL} target="_blank" rel="noreferrer noopener">
                    <Icon name="external" size="sm" />
                    {t('settings.manageTodoist')}
                  </a>
                  <button className="btn danger" title={t('settings.disconnectHint')} onClick={() => void disconnect()}>
                    {t('settings.disconnect')}
                  </button>
                </span>
              </div>
              <button type="button" className="settings-status-row" onClick={(event) => openStatusEditor(event.currentTarget)}><span><strong>{t('status.title')}</strong><small>{status ? `${status.emoji ?? ''} ${status.message ?? ''}` : t('status.set')}</small></span><Icon name="edit" size="sm" /></button>
              {karma && (
                <div className="karma-in">
                  <div className="karma-top">
                    <div>
                      <small>{t('settings.karmaRank')}</small>
                      <strong>{t(`karma.${karma.rank.key}` as TranslationKey)}</strong>
                    </div>
                    {karma.remaining !== null && karma.next && (
                      <div className="end">
                        <small>{t('settings.karmaTo', { remaining: karma.remaining.toLocaleString(intl) })}</small>
                        <strong>{t(`karma.${karma.next.key}` as TranslationKey)}</strong>
                      </div>
                    )}
                  </div>
                  <div className="karma-track" role="img" aria-label={`${karma.progress}%`}>
                    <i style={{ width: `${karma.progress}%` }} />
                    <span className="karma-mark" style={{ left: `${karma.progress}%` }}>
                      <b>{karma.karma.toLocaleString(intl)}</b>
                    </span>
                  </div>
                  <div className="karma-ends">
                    <span>{t(`karma.${karma.rank.key}` as TranslationKey)} · {karma.rank.from.toLocaleString(intl)}</span>
                    {karma.next && karma.rank.to !== null && (
                      <span>{t(`karma.${karma.next.key}` as TranslationKey)} · {karma.rank.to.toLocaleString(intl)}</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="setfcard settings-space" data-state={size > SETTINGS_BUDGET ? 'paused' : size >= SETTINGS_WARNING ? 'warning' : 'normal'}>
              <div><strong>{t('settings.storageTitle')}</strong><span>{size.toLocaleString(intl)} / {SETTINGS_BUDGET.toLocaleString(intl)}</span></div>
              <div className="space-track" role="meter" aria-label={t('settings.storageTitle')} aria-valuemin={0} aria-valuemax={SETTINGS_BUDGET} aria-valuenow={Math.min(size, SETTINGS_BUDGET)}>
                <i style={{ width: Math.min(100, size / SETTINGS_BUDGET * 100) + '%' }} />
              </div>
              <small>{t('settings.storageReserve')}</small>
              {size >= SETTINGS_WARNING && <p role="status">
                {t(size > SETTINGS_BUDGET ? 'settings.syncPaused' : 'settings.syncWarning')}
              </p>}
            </div>

            {/* Always there, and not dismissible: it is the one way the project
                is paid for. */}
            <aside className="setfcard coffee-callout">
              <img className="coffee-callout-avatar" src={AUTHOR_AVATAR_URL} alt="Jules-Valentin Bertolino" width={96} height={96} decoding="async" />
              <div>
                <strong>{t('settings.coffeeCalloutTitle')}</strong>
                <span>{t('settings.coffeeCalloutBody')}</span>
              </div>
              <a className="btn coffee-btn" href={coffeeUrl('settings')} target="_blank" rel="noreferrer noopener">
                <Icon name="coffee" size="sm" />
                {t('settings.coffeeCalloutAction')}
              </a>
            </aside>
          </section>

          {/* ---------------------------------------------------- General */}
          <section className="setsection" id="general">
            <h2>{t('settings.general')}</h2>

            <Row title={t('settings.language')} hint={t('settings.languageHint')}>
              <Select
                ariaLabel={t('settings.language')}
                value={prefs.locale}
                options={LANGUAGE_OPTIONS}
                onChange={(value) => setLocale(value as Locale)}
              />
            </Row>

            <Row title={t('settings.timeFormat')} hint={t('settings.timeFormatHint')}>
              <Choice
                label={t('settings.timeFormat')}
                value={prefs.hour12 ? '12' : '24'}
                onChange={(value) => setPrefs({ hour12: value === '12' })}
                options={[
                  { value: '24', label: t('settings.time24') },
                  { value: '12', label: t('settings.time12') },
                ]}
              />
            </Row>

            <Row title={t('settings.dateFormat')} hint={t('settings.dateFormatHint')}>
              <Select
                value={prefs.dateFormat}
                onChange={(value) => setPrefs({ dateFormat: value as DateFormat })}
                ariaLabel={t('settings.dateFormat')}
                options={DATE_FORMATS.map((format) => ({
                  value: format,
                  /* The sample is the label: naming the orders "day, month,
                     year" explains less than showing one. */
                  label: formatDay(SAMPLE_DATE, locale, format),
                }))}
              />
            </Row>

            <Row title={t('settings.homepage')} hint={t('settings.homepageHint')}>
              <Select
                value={prefs.homepage === 'matrix' && !prefs.eisenhowerEnabled ? FALLBACK_HOME : prefs.homepage}
                onChange={(value) => setPrefs({ homepage: value as HomeView })}
                ariaLabel={t('settings.homepage')}
                options={HOME_VIEWS.filter((view) => view !== 'matrix' || prefs.eisenhowerEnabled).map((view) => ({ value: view, label: t(`nav.${view}` as TranslationKey) }))}
              />
            </Row>
            <Row title={t('settings.naturalDates')} hint={t('settings.naturalDatesHint')}>
              <Switch checked={prefs.naturalDates} onChange={() => setPrefs({ naturalDates: !prefs.naturalDates })} label={t('settings.naturalDates')} />
            </Row>
            <Row title={t('settings.completionSoundChoice')} hint={t('settings.completionSoundChoiceHint')}>
              <Select
                value={prefs.completionSoundChoice}
                onChange={(value) => { setPrefs({ completionSoundChoice: value as CompletionChoice }); if (value !== 'none') playCompletionSound(value as CompletionSound); }}
                ariaLabel={t('settings.completionSoundChoice')}
                options={[
                  { value: 'none', label: t('settings.sound.none') },
                  ...COMPLETION_SOUNDS.map((sound) => ({
                    value: sound,
                    label: t(`settings.sound.${sound}` as TranslationKey),
                    action: { icon: 'volume' as const, label: t('settings.soundListen'), run: () => playCompletionSound(sound) },
                  })),
                ]}
              />
            </Row>
            <Row title={t('settings.searchSections')} hint={t('settings.searchSectionsHint')}>
              <Switch checked={prefs.includeSectionsInSearch} onChange={() => setPrefs({ includeSectionsInSearch: !prefs.includeSectionsInSearch })} label={t('settings.searchSections')} />
            </Row>

            {/* Read from the account, so it is stated rather than offered. */}
            <Row title={t('settings.weekStart')} hint={t('settings.weekStartHint')}>
              <span className="setvalue">
                {dayNames[((user?.start_day ?? 1) + 6) % 7]}
              </span>
            </Row>
          </section>

          {/* ------------------------------------------------ Appearance */}
          <section className="setsection" id="appearance">
            <h2>{t('settings.appearance')}</h2>
            <Row title={t('settings.theme')} hint={t('settings.themeHint')} wide>
              <ThemeChoice value={prefs.theme} onChange={(value) => setPrefs({ theme: value })} />
            </Row>
            {prefs.theme !== 'light' && (
              <Row title={t('settings.darkStyle')} hint={t('settings.darkStyleHint')} wide>
                <DarkStyleChoice value={prefs.darkStyle} onChange={(value) => setPrefs({ darkStyle: value })} />
              </Row>
            )}
            <Row title={t('settings.layout')} hint={t('settings.layoutHint')} wide>
              <LayoutChoice value={prefs.layout} onChange={(value) => setPrefs({ layout: value })} />
            </Row>
            <Row title={t('settings.background')} hint={t('settings.backgroundHint')} wide>
              <BackgroundChoice value={prefs.background} onChange={(value) => setPrefs({ background: value })} />
            </Row>
            <WorkspacePreview stage="appearance" />
            <Row title={t('settings.accent')} hint={t('settings.accentHint')} wide>
              <AccentChoice
                shortCustomLabel
                value={prefs.accent}
                custom={prefs.accentCustom}
                onChange={(value) => setPrefs({ accent: value })}
                onCustom={(value) => setPrefs({ accent: 'custom', accentCustom: value })}
              />
            </Row>
          </section>

          {/* --------------------------------------------------- Sidebar */}
          <section className="setsection" id="sidebar">
            <h2>{t('settings.sidebar')}</h2>
            <Row title={positionCopy[0]}>
              <Select ariaLabel={positionCopy[0]} value={prefs.sidebarAccountPosition} onChange={(value) => setPrefs({ sidebarAccountPosition: value === 'top' ? 'top' : 'bottom' })} options={[{ value: 'top', label: positionCopy[1] }, { value: 'bottom', label: positionCopy[2] }]} />
            </Row>
            <Row title={t('settings.sidebarSearch')} hint={t('settings.sidebarSearchHint')}>
              <Switch checked={prefs.sidebarSearch} onChange={() => setPrefs({ sidebarSearch: !prefs.sidebarSearch })} label={t('settings.sidebarSearch')} />
            </Row>
            <Row title={t('settings.sidebarCounts')} hint={t('settings.sidebarCountsHint')}>
              <Switch checked={prefs.sidebarCounts} onChange={() => setPrefs({ sidebarCounts: !prefs.sidebarCounts })} label={t('settings.sidebarCounts')} />
            </Row>
            {groupsInSidebar.length > 1 && (
              <Row title={t('settings.workspaceOrder')} hint={t('settings.workspaceOrderHint')} wide>
                <div className="wsgroups"><GroupOrderEditor
                  groups={groupsInSidebar.map((g) => ({ id: g.workspaceId ?? 'personal', name: g.name ?? t('nav.myProjects'), avatar: true,
                    logo: g.workspaceId ? workspaceList[g.workspaceId]?.logo_big ?? null : user?.avatar_big ?? null }))}
                  onChange={(workspaceOrder) => setPrefs({ workspaceOrder })}
                /></div>
              </Row>
            )}
            <Row title={t('settings.sidebarArrange')} hint={t('settings.sidebarArrangeHint')} wide>
              <SidebarNavEditor nav={prefs.sidebarNav} onChange={(sidebarNav) => setPrefs({ sidebarNav })} />
            </Row>
          </section>

          {/* ----------------------------------------------------- Lists */}
          <section className="setsection" id="lists">
            <h2>{t('settings.lists')}</h2>
            {import.meta.env.DEV && demo && new URLSearchParams(window.location.search).has('properties-prototype') && <Row title={t('details.title')} hint="Aperçu de placement dans les paramètres" wide><DetailsEditor /></Row>}
            <Row title={t('settings.taskOpen')} hint={t('settings.taskOpenHint')} wide>
              <TaskOpenChoice value={prefs.taskOpen} onChange={(value) => setPrefs({ taskOpen: value })} />
            </Row>
          </section>

          {/* Settings that shape the product rather than its formatting. */}
          <section className="setsection" id="features">
            <h2>{t('settings.features')}</h2>
            <Row title={t('pomodoro.enable')} hint={t('pomodoro.enableHint')}>
              <Switch checked={prefs.pomodoroEnabled} onChange={() => setPrefs({ pomodoroEnabled: !prefs.pomodoroEnabled, pomodoroAsked: true })} label={t('pomodoro.enable')} />
            </Row>
            {prefs.pomodoroEnabled && (
              <Row title={t('pomodoro.title')} hint={t('pomodoro.settingsIntro')} wide>
                <PomodoroDisplayChoice value={prefs.pomodoroDisplay} onChange={(pomodoroDisplay) => setPrefs({ pomodoroDisplay, pomodoroAsked: true })} />
              </Row>
            )}
            {/* How the pages are laid out, in one place, with a picture of it. */}
            {/* The matrix is turned on and off from its entry in Sidebar → Entries (#16). */}
            <Row title={t('settings.showQuick')} hint={t('settings.showQuickHint')}>
              <Switch
                checked={prefs.showQuickGroup}
                onChange={() => setPrefs({ showQuickGroup: !prefs.showQuickGroup })}
                label={t('settings.showQuick')}
              />
            </Row>
            <Row title={t('settings.quickThreshold')} hint={t('settings.quickThresholdHint')}>
              <input className="estinput" type="text" inputMode="numeric" key={prefs.quickThreshold} defaultValue={String(prefs.quickThreshold)} aria-label={t('settings.quickThreshold')} aria-invalid={quickError} aria-describedby={quickError ? 'quick-threshold-error' : undefined} onChange={() => { if (quickError) setQuickError(false); }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} onBlur={(event) => {
                const raw = event.target.value.trim();
                const value = Number(raw);
                if (!/^\d+$/.test(raw) || !Number.isInteger(value) || value < 1 || value > 1440) { setQuickError(true); return; }
                setQuickError(false); setPrefs({ quickThreshold: value });
              }} />
            </Row>
            {quickError && <p id="quick-threshold-error" className="capalert" role="alert">{t('settings.quickThresholdInvalid')}</p>}
            <GroupPreview kind="quick" />
            {/* The tag is a name on the user's own board, not a setting this
                app invented, so it is typed rather than chosen from a list:
                the tag it should read may not exist here yet. */}
            <Row title={t('settings.weekLabel')} hint={t('settings.weekLabelHint')}>
              <input
                className="estinput"
                defaultValue={prefs.weekLabel}
                aria-label={t('settings.weekLabel')}
                onBlur={(event) => {
                  const next = event.target.value.trim().replace(/^@/, '');
                  setPrefs({ weekLabel: next || DEFAULT_WEEK_LABEL });
                  event.target.value = next || DEFAULT_WEEK_LABEL;
                }}
              />
            </Row>
            <Row title={t('settings.monthLabel')} hint={t('settings.monthLabelHint')}>
              <input
                className="estinput"
                defaultValue={prefs.monthLabel}
                aria-label={t('settings.monthLabel')}
                onBlur={(event) => {
                  const next = event.target.value.trim().replace(/^@/, '');
                  setPrefs({ monthLabel: next || DEFAULT_MONTH_LABEL });
                  event.target.value = next || DEFAULT_MONTH_LABEL;
                }}
              />
            </Row>

            <h3 className="setsubhead">{t('settings.groupSomeday')}</h3>
            <Row title={t('settings.showDust')} hint={t('settings.showDustHint')}>
              <Switch
                checked={prefs.showDustGroup}
                onChange={() => setPrefs({ showDustGroup: !prefs.showDustGroup })}
                label={t('settings.showDust')}
              />
            </Row>
            <GroupPreview kind="dust" />
            <Row title={t('settings.dustAfter')} hint={t('settings.dustAfterHint')}>
              <Select
                value={String(prefs.dustAfterMonths)}
                onChange={(value) => {
                  const months = Number(value);
                  if (isDustMonths(months)) setPrefs({ dustAfterMonths: months });
                }}
                ariaLabel={t('settings.dustAfter')}
                options={DUST_MONTHS.map((months) => ({
                  value: String(months),
                  label: t('settings.months', { count: months }),
                }))}
              />
            </Row>
            <Row title={t('settings.quietAfter')} hint={t('settings.quietAfterHint')}>
              <span className="setunit">
                <input
                  className="estinput"
                  inputMode="numeric"
                  defaultValue={String(prefs.quietAfterDays)}
                  aria-label={t('settings.quietAfter')}
                  onBlur={(event) => {
                    const days = Number.parseInt(event.target.value, 10);
                    const next = Number.isFinite(days) && days > 0 ? days : prefs.quietAfterDays;
                    setPrefs({ quietAfterDays: next });
                    event.target.value = String(next);
                  }}
                />
                <span>{t('settings.days')}</span>
              </span>
            </Row>

            {/* Where an estimate is kept. Choosing is never converting: the
                conversion is its own button, with its own preview. */}
            <h3 className="setsubhead">{t('settings.groupEstimates')}</h3>
            <Row title={t('estimates.storage')} hint={t('estimates.dialogIntro')} wide>
              <EstimateStorageChoice value={prefs.estimateStorage} allowed={canStoreDurations(user)} onChange={(value) => setPrefs({ estimateStorage: value })} />
              <EstimateConversion target={prefs.estimateStorage ?? 'tag'} />
            </Row>

            {/* After the choices about the week, because it measures them. */}
            <h3 className="setsubhead">{t('settings.groupCapacity')}</h3>
            <p className="setgroup-hint">{t('settings.groupCapacityHint')}</p>
            <Row title={t('settings.perDayCapacity')} hint={t('settings.dailyCapacityHint')} />
            <div className="capgrid">
              {dayNames.map((name, index) => {
                // The array is indexed Sunday-first; the labels start on Monday.
                const dayIndex = (index + 1) % 7;
                return (
                  <label className="capday" key={name}>
                    <span>{name}</span>
                    {/* Said as a duration ("5 h", "1 h 30"), and typed as one:
                        a bare number is minutes, which "300" never said. */}
                    <input
                      key={prefs.dailyCapacity[dayIndex]}
                      defaultValue={formatDuration(prefs.dailyCapacity[dayIndex], locale)}
                      aria-invalid={capacityError === 'day' || undefined}
                      onChange={() => setCapacityError(null)}
                      onBlur={(event) => {
                        setCapacityError(setDayCapacity(dayIndex, event.target.value) ? null : 'day');
                        event.target.value = formatDuration(useStore.getState().prefs.dailyCapacity[dayIndex], locale);
                      }}
                      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                      aria-label={name}
                    />
                  </label>
                );
              })}
            </div>
            {capacityError === 'day' && <p className="capalert" role="alert">{t('settings.capacityInvalid')}</p>}

            {/* The total the days make, and the value that replaces it when one
                is set, said apart so neither is mistaken for the other. */}
            {prefs.weeklyCapacityOverride === null ? (
              <p className="capnote">{t('settings.weeklyCalculated', { total: formatDuration(daysTotal, locale) })}</p>
            ) : (
              <p className="capnote override">
                {t('settings.weeklyOverrideNote', {
                  value: formatDuration(prefs.weeklyCapacityOverride, locale),
                  total: formatDuration(daysTotal, locale),
                })}
              </p>
            )}

            <Row title={t('settings.weeklySource')} hint={formatDuration(weekly, locale)}>
              <Select
                value={prefs.weeklyCapacityOverride === null ? 'days' : 'custom'}
                onChange={(value) =>
                  setPrefs({ weeklyCapacityOverride: value === 'days' ? null : weekly })}
                ariaLabel={t('settings.weeklySource')}
                options={[
                  { value: 'days', label: t('settings.weeklyFromDays') },
                  { value: 'custom', label: t('settings.weeklyCustom') },
                ]}
              />
            </Row>

            {prefs.weeklyCapacityOverride !== null && (
              <Row title={t('settings.weeklyValue')} hint={t('settings.weeklyOverride')}>
                <input
                  className="estinput"
                  key={prefs.weeklyCapacityOverride}
                  defaultValue={formatDuration(prefs.weeklyCapacityOverride, locale)}
                  aria-invalid={capacityError === 'week' || undefined}
                  onChange={() => setCapacityError(null)}
                  onBlur={(event) => {
                    const minutes = parseDurationInput(event.target.value);
                    if (minutes !== null) { setCapacityError(null); setPrefs({ weeklyCapacityOverride: minutes }); }
                    else { setCapacityError('week'); event.target.value = formatDuration(prefs.weeklyCapacityOverride!, locale); }
                  }}
                  onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                  aria-label={t('settings.weeklyValue')}
                />
              </Row>
            )}
            {capacityError === 'week' && <p className="capalert" role="alert">{t('settings.weeklyInvalid')}</p>}

            <Row title={t('settings.capacityDefaults')} hint={t('settings.capacityDefaultsHint')}>
              <button
                className="btn"
                onClick={() =>
                  setPrefs({ dailyCapacity: defaultCapacity(), weeklyCapacityOverride: null })}
              >
                {t('settings.restore')}
              </button>
            </Row>
          </section>

          {/* ------------------------------------------------- Conflicts */}
          <section className="setsection" id="conflicts">
            <h2>{t('settings.conflicts')}</h2>
            {(
              [
                ['estimateMismatch', 'estimates.conflictSetting', 'estimates.conflictHint'],
                ['dateAndWeek', 'settings.conflictDateWeek', 'settings.conflictDateWeekHint'],
                ['multipleEstimates', 'settings.conflictMultiple', 'settings.conflictMultipleHint'],
                ['quickTooLong', 'settings.conflictQuick', 'settings.conflictQuickHint'],
                ['parentAndChildren', 'settings.conflictParent', 'settings.conflictParentHint'],
                ['invalidEstimate', 'settings.conflictInvalid', 'settings.conflictInvalidHint'],
              ] as const
            ).map(([key, title, hint]) => (
              <Row key={key} title={t(title)} hint={t(hint)}>
                <Switch
                  checked={prefs.conflicts[key]}
                  onChange={() => toggle(key)}
                  label={t(title)}
                />
              </Row>
            ))}
          </section>

          {/* Todoist asks a third-party app to say, in its description, that
              it is not one of theirs. The sign-in screen carries that line
              for anyone who has not connected yet; this carries it for
              everyone who has. */}
          <section className="setsection" id="recaps">
            <h2>{t('settings.recaps')}</h2>
            <Row title={t('recap.banner')} hint={t('recap.hint')}>
              <Switch checked={prefs.yearlyRecap} onChange={() => setPrefs({ yearlyRecap: !prefs.yearlyRecap })} label={t('recap.banner')} />
            </Row>
            <Row title={t('recap.quarterBanner')} hint={t('recap.quarterHint')}>
              <Switch checked={prefs.quarterlyRecap} onChange={() => setPrefs({ quarterlyRecap: !prefs.quarterlyRecap })} label={t('recap.quarterBanner')} />
            </Row>
          </section>
          <section className="setsection" id="about">
            <h2>{t('settings.about')}</h2>
            <div className="setrow">
              <div>
                <strong>{APP_NAME}</strong>
                <span>{t('connect.version', { version: displayVersion(VERSION) })}</span>
              </div>
            </div>

            <MacAppCard />


            <Row title={t('settings.whatsNew')} hint={t('settings.whatsNewHint')}>
              <Switch checked={prefs.whatsNew} onChange={() => setPrefs({ whatsNew: !prefs.whatsNew })} label={t('settings.whatsNew')} />
            </Row>
            {/* What the app can show you again, from the start of the journey to its history. */}
            <div className="alinks">
              <button className="btn soft" onClick={() => window.dispatchEvent(new Event('enhanced:replay-onboarding'))}>
                <Icon name="sliders" size="sm" />
                {t('settings.replayWalkthroughAction')}
              </button>
              <button className="btn soft" onClick={() => window.dispatchEvent(new Event('enhanced:tour'))}>
                <Icon name="week" size="sm" />
                {t('settings.startTour')}
              </button>
              <button className="btn soft" onClick={() => window.dispatchEvent(new Event('enhanced:changelog'))}>
                <Icon name="list" size="sm" />
                {t('settings.changelogAction')}
              </button>
              <a className="btn soft" href={GITHUB_URL} target="_blank" rel="noreferrer noopener">
                <Icon name="external" size="sm" />
                {t('settings.aboutCode')}
              </a>
            </div>
            {/* The author: supporting the project first, then where to follow the author, each in its network's colours (#231). */}
            <div className="alinks social">
              <a className="btn social coffee" href={coffeeUrl('settings-social')} target="_blank" rel="noreferrer noopener">
                <Icon name="coffee" size="sm" />
                {t('settings.support')}
              </a>
              <a className="btn social github" href={AUTHOR_GITHUB_URL} target="_blank" rel="noreferrer noopener">
                <BrandIcon name="github" />
                GitHub
              </a>
              <a className="btn social linkedin" href={LINKEDIN_URL} target="_blank" rel="noreferrer noopener">
                <BrandIcon name="linkedin" />
                LinkedIn
              </a>
              <a className="btn social x" href={X_URL} target="_blank" rel="noreferrer noopener" aria-label="X @julesvbertolino">
                <BrandIcon name="x" />
                @julesvbertolino
              </a>
            </div>
            <p className="setlegal">
              {t('connect.legal', { author: AUTHOR })}
            </p>
          </section>
          <section className="setsection last" id="privacy">
            <h2>{t('settings.privacy')}</h2>
            <PrivacyInformation />
          </section>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Row({
  title, hint, children, wide,
}: { title: string; hint?: string; children?: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`setrow${wide ? ' setrow-wide' : ''}`}>
      <div>
        <strong>{title}</strong>
        {hint && <span>{hint}</span>}
      </div>
      {children}
    </div>
  );
}






function Switch({
  checked, onChange, label,
}: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
    />
  );
}

/**
 * Which section the reader is currently in.
 *
 * The last heading to have passed the top of the page wins. An observer band
 * was the first attempt and it has a hole in it: a section taller than the
 * band leaves no heading inside it, and the menu stops moving.
 */
function useCurrentSection(): Section {
  const [current, setCurrent] = useState<Section>(SECTIONS[0]);

  useEffect(() => {
    const scroller = document.querySelector('.screen.active') ?? window;

    const read = () => {
      let found: Section = SECTIONS[0];
      for (const section of SECTIONS) {
        const node = document.getElementById(section);
        if (node && node.getBoundingClientRect().top <= 140) found = section;
      }
      setCurrent(found);
    };

    read();
    scroller.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => {
      scroller.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
    };
  }, []);

  return current;
}

/** Two or three ways to answer, side by side: a track with the chosen one lifted. */
function Choice({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="segmented choice" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          <small>{option.label}</small>
        </button>
      ))}
    </div>
  );
}
