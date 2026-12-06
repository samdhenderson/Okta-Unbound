/**
 * @module sidepanel/components/home/spine/SubjectChip
 * @description The Okta tab's entity, in Spine's foot: a quiet dashed chip (the kind's glyph
 * over "Okta tab") that opens a small panel offering **Use here**. In use it fills and shows the
 * subject's first word, and a dot says the Okta tab has since moved to another user or group.
 *
 * @remarks
 * - It sits absolutely inside the foot's first unit, which Spine always draws, so it takes no
 *   layout space and nothing shifts when it appears or goes.
 * - It sits outside the tablist: it is not a kind, it changes what the kinds list.
 */
import React from 'react';
import IconButton from '../../shared/IconButton';
import Icon from '../../shared/Icon';
import type { SubjectRef } from './taskRegistry';

/** What the chip stands for. */
export type SubjectChipState =
  /** The Okta tab is on a user or group, not in use. */
  | { mode: 'offer'; entity: SubjectRef }
  /** A subject is in use; `moved` when the Okta tab is now on another entity. */
  | { mode: 'used'; subject: SubjectRef; moved: boolean };

/** Props for {@link SubjectChip}. */
export interface SubjectChipProps {
  /** What it stands for. */
  state: SubjectChipState;
  /** Whether its panel is open. */
  expanded: boolean;
  /** The panel's id, while it is open; omitted while closed, as `MenuButton` does. */
  controls?: string;
  /** Open or close the panel. */
  onToggle: () => void;
  /** The button, so the panel can return focus to it. */
  buttonRef: React.Ref<HTMLButtonElement>;
}

/** The glyph each subject kind wears: the spine's own. */
const KIND_GLYPH = { user: 'user', group: 'users' } as const;

/**
 * Render the chip.
 *
 * @param props - See {@link SubjectChipProps}.
 */
const SubjectChip: React.FC<SubjectChipProps> = ({
  state,
  expanded,
  controls,
  onToggle,
  buttonRef,
}) => {
  const entity = state.mode === 'offer' ? state.entity : state.subject;
  const label =
    state.mode === 'offer'
      ? `Okta tab is on ${entity.kind} ${entity.name}. Show options`
      : `Subject in use: ${entity.name}, ${entity.kind}. Show options${state.moved ? '. The Okta tab moved' : ''}`;
  // The first word only: a name is read whole in the panel, and a 52px chip
  // ellipsizes only when even one word does not fit.
  const shown = state.mode === 'offer' ? 'Okta tab' : (entity.name.split(/\s+/)[0] ?? entity.name);

  const surface =
    state.mode === 'offer'
      ? 'border-dashed bg-white text-primary-text font-medium hover:bg-primary-light'
      : 'bg-primary-light text-primary-dark font-semibold';

  return (
    <IconButton
      variant="bare"
      label={label}
      title={entity.name}
      expanded={expanded}
      controls={controls}
      hasPopup="dialog"
      onClick={onToggle}
      buttonRef={buttonRef}
      className={`absolute inset-x-0.5 top-1 h-12 flex-col gap-1 border border-primary-highlight text-xs transition-colors duration-(--dur-instant) ${surface}`}
    >
      <Icon type={KIND_GLYPH[entity.kind]} size="md" />
      <span className="max-w-full truncate">{shown}</span>
      {state.mode === 'used' && state.moved && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 size-1.5 rounded-full bg-primary ring-2 ring-primary-light"
        />
      )}
    </IconButton>
  );
};

export default SubjectChip;
