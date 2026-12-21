import { useEffect, useState } from 'react';

/** One comparison switch, applied to the real shared editor in each context. */
export function PropertiesPrototype() {
  const [variant, setVariant] = useState<'chips' | 'rows' | 'tiles'>('chips');
  useEffect(() => {
    document.documentElement.dataset.propertiesPrototype = variant;
    return () => { delete document.documentElement.dataset.propertiesPrototype; };
  }, [variant]);
  return <aside className="section-prototype properties-prototype" aria-label="Maquettes des propriétés">
    <strong>Propriétés des tâches · maquette</strong>
    <small>Même choix dans le setup, Affichage et Paramètres → Listes. L’emplacement dans les paramètres est une proposition.</small>
    <div role="group" aria-label="Variante de propriétés">
      {([['chips', 'A · Pastilles'], ['rows', 'B · Liste'], ['tiles', 'C · Tuiles']] as const).map(([id, label]) =>
        <button key={id} type="button" aria-pressed={variant === id} onClick={() => setVariant(id)}>{label}</button>)}
    </div>
  </aside>;
}
