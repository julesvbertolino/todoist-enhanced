import { useMemo, useRef, useState } from 'react';
import { useStore } from '@/store/store';
import { useT } from '@/hooks/useT';
import { useCreateTag } from '@/hooks/useCreateTag';
import { byLabelOrder } from '@/domain/orderKey';
import { markerStyle } from '@/domain/colors';
import { matchesSearch } from '@/domain/search';
import { Icon } from './Icon';

/** On every task concerned, on none, or on some of a selection. */
export type TagState = 'on' | 'off' | 'mixed';

/**
 * The one tag picker (#704): type to narrow, tick, or create what is missing.
 *
 * It is the content only. The table cell, the task window, the composer and
 * the bulk bar each keep the popover it sits in, which closes on Escape and on
 * an outside press. Tags are listed in Todoist's own order (#430), and the
 * estimate tags stay out of sight: a caller changes one name in the task's
 * labels and leaves the rest alone.
 */
export function TagPicker({ stateOf, onToggle, create, onCreated }: {
  stateOf: (name: string) => TagState;
  onToggle: (name: string) => void;
  /** Makes the tag its own way, for a task that takes it in the same request. */
  create?: (name: string) => Promise<unknown>;
  /** The tag exists now: put it on. Never called for a refused one. */
  onCreated?: (name: string) => void;
}) {
  const { t } = useT();
  const labels = useStore((s) => s.snapshot.labels);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const newTag = useCreateTag(query, create);

  const tags = useMemo(() => Object.values(labels)
    .filter((label) => !label.is_deleted && !label.name.startsWith('est-')).sort(byLabelOrder), [labels]);
  const found = tags.filter((label) => matchesSearch(label.name, query));
  /* The "create" line comes after the matches, so Enter on a half-typed name
     takes the tag that exists rather than making a near-copy of it. */
  const lines = found.length + (newTag.available ? 1 : 0);

  async function createTag() {
    const made = newTag.create();
    setQuery(''); setActive(-1);
    const name = await made;
    if (name) onCreated?.(name);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' || event.nativeEvent.isComposing) return;
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      if (found[active]) onToggle(found[active].name);
      else if (active === found.length && newTag.available) void createTag();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step || !lines) return;
    event.preventDefault();
    const next = active < 0 ? (step > 0 ? 0 : lines - 1) : (active + step + lines) % lines;
    setActive(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  }

  return (
    <>
      <div className="pickersearch">
        <Icon name="search" size="sm" />
        <input
          autoFocus
          data-own-arrows
          value={query}
          placeholder={t('nav.search')}
          aria-label={t('nav.search')}
          onChange={(event) => { setQuery(event.target.value); setActive(event.target.value.trim() ? 0 : -1); }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="taglist" ref={list}>
        {found.map((label, index) => {
          const state = stateOf(label.name);
          return (
            <label className={`checkrow${active === index ? ' active' : ''}`} key={label.id}>
              <input
                type="checkbox"
                checked={state === 'on'}
                /* Some of them, not all: the box says so rather than pretending the answer is no. */
                ref={(node) => { if (node) node.indeterminate = state === 'mixed'; }}
                onChange={() => onToggle(label.name)}
              />
              <Icon name="tag" size="sm" className="taglabel" style={markerStyle(label.color, false)} />
              <span>{label.name}</span>
            </label>
          );
        })}
        {newTag.available && (
          <button type="button" className={`opt tagcreate${active === found.length ? ' active' : ''}`} disabled={newTag.busy} onClick={() => void createTag()}>
            <Icon name="plus" size="sm" /><span>{t('estimates.createTag', { name: newTag.name })}</span>
          </button>
        )}
        {lines === 0 && <p className="menuhint">{t(tags.length ? 'search.noResults' : 'labels.none')}</p>}
      </div>
    </>
  );
}
