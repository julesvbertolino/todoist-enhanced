import { useT } from '@/hooks/useT';
import { applyUpdate, dismissUpdateCard, useUpdateCard } from '@/lib/appUpdate';

/**
 * The announcement of a new version: once, until it is answered.
 *
 * On a computer it sits at the foot of the sidebar, over the account capsule,
 * and "Later" folds it into the line that keeps the update at hand, in the
 * same place. Where the sidebar cannot be seen (a phone, a collapsed sidebar)
 * it floats on its own. It never takes the keyboard: whatever is being typed carries on.
 */
export function UpdateCard({ floating = false }: { floating?: boolean }) {
  const { t } = useT();
  const open = useUpdateCard();
  if (!open) return null;
  return (
    <div className={`updatecard${floating ? ' floating' : ''}`} role="status">
      <strong>{t('update.cardTitle')}</strong>
      <p>{t('update.cardText')}</p>
      <div className="updatecard-actions">
        <button className="updatecard-apply" onClick={applyUpdate}>{t('update.apply')}</button>
        <button className="updatecard-later" onClick={dismissUpdateCard}>{t('update.later')}</button>
      </div>
    </div>
  );
}
