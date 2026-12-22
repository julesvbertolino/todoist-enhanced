import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { Icon } from './Icon';
import { useRecapBannerVisible } from './YearlyRecapBanner';

/** A voluntary, one-time survey, dismissed in account settings. */
export function SurveyBanner() {
  const prefs = useStore((s) => s.prefs);
  const demo = useStore((s) => s.demo);
  const connected = useStore((s) => s.connected);
  const settingsChecked = useStore((s) => s.settingsChecked);
  const setPrefs = useStore((s) => s.setPrefs);
  const { t } = useT();
  // One announcement at a time: the recap, in December and January, goes first.
  const recapShows = useRecapBannerVisible();
  if (recapShows || demo || !connected || !settingsChecked || !prefs.setupDone || prefs.surveyDismissed || prefs.surveyVisitDays.length < 3) return null;
  return <section className="survey-banner" aria-label={t('survey.label')}>
    <button type="button" className="survey-dismiss" onClick={() => setPrefs({ surveyDismissed: true })}>{t('survey.never')} <Icon name="close" size="sm" /></button>
    <h2>{t('survey.title')}</h2>
    <p>{t('survey.body')}</p>
    <div className="survey-actions"><a className="btn primary" href="https://forms.fillout.com/t/vZmMCfDMcuus" target="_blank" rel="noopener noreferrer">{t('survey.fill')}</a></div>
  </section>;
}
