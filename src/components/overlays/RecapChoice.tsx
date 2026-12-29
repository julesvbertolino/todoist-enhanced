import { useState } from 'react';
import { Overlay } from './Overlay';
import { Icon } from '../Icon';
import { useT } from '@/hooks/useT';
import { useStore } from '@/store/store';
import art from '@/assets/recap-choice.svg';
import '@/styles/recap-choice.css';

/**
 * Asked once per account: which recaps to announce (#444). Closing it keeps
 * what is already set, and counts as seen.
 */
export function RecapChoice({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const setPrefs = useStore((s) => s.setPrefs);
  const [yearly, setYearly] = useState(() => useStore.getState().prefs.yearlyRecap);
  const [quarterly, setQuarterly] = useState(() => useStore.getState().prefs.quarterlyRecap);
  const close = () => { setPrefs({ recapChoiceSeen: true }); onClose(); };
  const rows = [
    { name: t('recapChoice.year'), hint: t('recapChoice.yearHint'), checked: yearly, set: setYearly },
    { name: t('recapChoice.quarter'), hint: t('recapChoice.quarterHint'), checked: quarterly, set: setQuarterly },
  ];
  return (
    <Overlay open onClose={close} label={t('recapChoice.title')} size="sm">
      <div className="recap-choice">
        <button type="button" className="iconbtn recap-choice-close" aria-label={t('common.close')} onClick={close}><Icon name="close" size="sm" /></button>
        <img src={art} alt="" width={440} height={180} />
        <h2>{t('recapChoice.title')}</h2>
        <p>{t('recapChoice.lead')}</p>
        {rows.map((row) => (
          <div className="recap-choice-row" key={row.name}>
            <div><strong>{row.name}</strong><span>{row.hint}</span></div>
            <button type="button" className="switch" role="switch" aria-checked={row.checked} aria-label={row.name} onClick={() => row.set(!row.checked)} />
          </div>
        ))}
        <footer>
          <button type="button" className="btn primary" data-autofocus onClick={() => { setPrefs({ yearlyRecap: yearly, quarterlyRecap: quarterly }); close(); }}>{t('recapChoice.confirm')}</button>
        </footer>
      </div>
    </Overlay>
  );
}
