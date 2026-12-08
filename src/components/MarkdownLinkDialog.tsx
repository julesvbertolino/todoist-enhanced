import { createPortal } from 'react-dom';
import { normalizeLink } from '@/domain/editorInput';
import { useT } from '@/hooks/useT';
import { Overlay } from './overlays/Overlay';

/** The same link editor for the rich description and plain text fields. */
export function MarkdownLinkDialog({ text, url, onText, onUrl, onClose, onApply, returnFocusTo }: {
  text: string; url: string; onText: (value: string) => void; onUrl: (value: string) => void;
  onClose: () => void; onApply: () => void; returnFocusTo: () => HTMLElement | null;
}) {
  const { t } = useT();
  return createPortal(<Overlay open label={t('editor.link')} size="sm" onClose={onClose} returnFocusTo={returnFocusTo}>
    <form className="md-link-dialog" onSubmit={(event) => { event.preventDefault(); onApply(); }}>
      <label>{t('editor.linkText')}<input aria-label={t('editor.linkText')} value={text} onChange={(event) => onText(event.target.value)} /></label>
      <label>{t('editor.url')}<input data-autofocus type="text" inputMode="url" aria-label={t('editor.url')} placeholder={t('editor.urlPlaceholder')} value={url} onChange={(event) => onUrl(event.target.value)} /></label>
      <footer><button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button><button type="submit" className="btn primary" disabled={!normalizeLink(url)}>{t('editor.apply')}</button></footer>
    </form>
  </Overlay>, document.body);
}
