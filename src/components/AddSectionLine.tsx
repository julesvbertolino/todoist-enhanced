import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { useStore } from '@/store/store';
import { SectionForm } from './SectionNote';

interface AddSectionLineProps {
  label: string;
  /** Identifies the position, so a dragged section can be dropped into it. */
  slotId: string;
  onAdd: (name: string, description: string) => void;
}

/**
 * The seam between two sections.
 *
 * It does two jobs, and both are about the same position: click it to make a
 * section there, or drop a section onto it to move one there. Invisible until
 * the pointer is on it, so a project at rest is a list of sections rather than
 * a list of sections interleaved with controls.
 */
export function AddSectionLine({ label, slotId, onAdd }: AddSectionLineProps) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${slotId}` });
  /* A 20px invisible strip is not a target anyone can hit while dragging. The
     slots open up and show themselves for as long as a section is in flight. */
  const armed = useStore((s) => s.draggingSectionId !== null);

  const [open, setOpen] = useState(false);
  if (open) return <SectionForm onSave={onAdd} onClose={() => setOpen(false)} />;

  return (
    <div
      ref={setNodeRef}
      className={`addsection-slot${armed ? ' armed' : ''}${isOver ? ' over' : ''}`}
    >
      <button className="addsection" onClick={() => setOpen(true)} aria-label={label}>
        <span className="addsection-rule" aria-hidden="true" />
        <span className="addsection-label">{label}</span>
        <span className="addsection-rule" aria-hidden="true" />
      </button>
    </div>
  );
}
