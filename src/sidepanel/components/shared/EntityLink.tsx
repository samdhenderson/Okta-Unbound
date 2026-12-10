/**
 * @module sidepanel/components/shared/EntityLink
 * @description A named entity, rendered as a chip that opens it on its own tab. One component for
 * every "that rule / that group / that user / that app" reference.
 *
 * @remarks
 * - The type glyph and trailing chevron say a reference goes somewhere, and say it only when that
 *   is true. Which of three modes renders depends on which of `name`/`id` is present.
 * - **Both**: the chip, which opens the entity when this build can navigate to its kind. Set
 *   `copyId` for a sibling ghost copy control for the raw id. It is a sibling because a button
 *   cannot nest inside a button, and it follows the id rather than navigability.
 * - **Name only**: plain text with a tooltip saying why nothing can be opened. Some references
 *   genuinely carry no id: `isMemberOfGroupName("sales")` can match groups from several sources,
 *   `PushGroupMapping.targetGroupName` names a group inside a downstream app, and
 *   `profile.manager` can arrive without a `managerId`.
 * - **Id only**: a stated absence beside the raw id, which still opens the entity when the id is
 *   navigable. Never pass an id as `name`: an id in a name's slot is indistinguishable from a
 *   resolved one. A non-answer is muted italic text and is never chipped, because chip chrome is
 *   reserved for a proven answer. A reference whose entity is gone is a proven answer and keeps
 *   its chip (`RuleDetailView`'s `MissingGroupChip`).
 * - `size` follows where the reference sits: `sm` (the default) inside a sentence or a meta line,
 *   `md` as a list row's primary line, which the row contract sets at
 *   `text-sm font-semibold text-neutral-900`. Entity names are end-user-controllable Okta data,
 *   rendered as escaped React text and truncating rather than overflowing their row.
 *
 * @see docs/component-primitives.md
 */
import React from 'react';
import Icon from '../shared/Icon';
import CopyIconButton from './CopyIconButton';
import CopyableId from './CopyableId';
import { useEntityNavigation, type EntityType } from '../../contexts/NavigationContext';
import { typeIcon, typeNoun, capitalisedNoun } from './entityKind';

/** Where the reference sits: `sm` in running text or a meta line, `md` as a row's primary line. */
export type EntityLinkSize = 'sm' | 'md';

/** The props both modes share. */
interface EntityLinkBaseProps {
  /** `sm` (default) in running text; `md` as a list row's primary line. */
  size?: EntityLinkSize;
  /** Which kind of entity this is. Picks the glyph and the destination tab. */
  type: EntityType;
  /**
   * Why this reference cannot be opened, shown as the tooltip on the plain-text
   * fallback. Defaults to a generic "no id available" sentence; override it
   * where the real reason is more interesting (a name that could match several
   * groups, a group that lives in another product).
   */
  unlinkableReason?: string;
  /**
   * The words shown in place of the missing name, in the id-only mode. Defaults
   * to `"<Type> name not loaded"`. Keep any override a **statement of absence**:
   * it sits where a name would.
   */
  unresolvedLabel?: string;
  /**
   * The tooltip on that stated absence: why the name is missing here. Defaults
   * to a generic "only the id was loaded" sentence.
   */
  unresolvedReason?: string;
  /**
   * Show a ghost copy-to-clipboard control for the raw `id` beside the chip.
   * Ignored when no `id` is given, and in the id-only mode, where the id is
   * already rendered through {@link CopyableId} with its own copy button.
   */
  copyId?: boolean;
  /**
   * Accessible name for that copy control. Defaults to
   * `"Copy <type> id for <name> (<id>)"`. The id is folded in because two
   * entities can share a display name. In the id-only mode the default
   * is `"Copy <type> id <id>"`.
   */
  copyIdLabel?: string;
  /** Extra classes merged after the chip classes. */
  className?: string;
  /** Optional test handle. */
  testId?: string;
}

/**
 * Props for {@link EntityLink}.
 *
 * A reference carries a **name**, an **id**, or both. Both are optional in the
 * type because Storybook's `Meta`/`StoryObj` inference collapses a discriminated
 * union of props to `never`, so the invariant is held at runtime: with neither,
 * the reference degrades to the stated absence with no id beside it.
 */
export interface EntityLinkProps extends EntityLinkBaseProps {
  /** The visible name. **Omit when this view loaded only the id**. Never pass the id here. */
  name?: string;
  /**
   * The entity's Okta id. **Omit when the reference carries only a name**; the
   * chip then renders as plain text rather than as a control that cannot work.
   */
  id?: string;
}

/** Chip and fallback share these, so a linked and an unlinked name sit on the same baseline. */
const sharedClasses = 'inline-flex max-w-full items-center gap-1';

/** Type per size: a meta line's chip, or a row's primary line. */
const sizeClasses: Record<EntityLinkSize, string> = {
  sm: 'text-xs font-medium',
  md: 'text-sm font-semibold',
};

/** A linked chip's text colour per size: the link colour, or the primary line's. */
const chipTextClasses: Record<EntityLinkSize, string> = {
  sm: 'text-primary-text',
  md: 'text-neutral-900',
};

/** The non-answer register's type per size. */
const nonAnswerSizeClasses: Record<EntityLinkSize, string> = {
  sm: 'text-xs',
  md: 'text-sm',
};

/**
 * The **non-answer** register, for the id-only mode: muted italic text, never a chip.
 * `text-neutral-600` is 4.64:1 on `neutral-50` and 5.10:1 on white, both over the
 * AA floor; the `text-neutral-400` used by the comparison indicators fails at
 * 2.02:1 and is not the precedent to copy.
 */
const nonAnswerClasses = 'inline-flex max-w-full items-center gap-1 italic text-neutral-600';

/**
 * A reference to another entity: a chip that opens it, plain text when it cannot
 * be opened, or, with no `name`, a stated absence beside the raw id that still
 * opens the entity. Optionally accompanied by a copy control for that id.
 */
const EntityLink: React.FC<EntityLinkProps> = ({
  type,
  id,
  name,
  size = 'sm',
  unlinkableReason,
  unresolvedLabel,
  unresolvedReason,
  copyId = false,
  copyIdLabel,
  className = '',
  testId,
}) => {
  const { navigateTo, canNavigateTo } = useEntityNavigation();
  const linkable = Boolean(id) && canNavigateTo(type);

  // An id and no name: state the absence, show the id, and still open the entity
  // when the id is navigable.
  if (name === undefined) {
    const label = unresolvedLabel ?? `${capitalisedNoun(type)} name not loaded`;
    const reason =
      unresolvedReason ??
      `Only this ${typeNoun[type]}'s id was loaded into this view, so its name cannot be shown here.`;
    const glyph = <Icon type={typeIcon[type]} size="xs" className="shrink-0 text-neutral-500" />;

    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1">
        {linkable ? (
          <button
            type="button"
            onClick={() => navigateTo({ type, id: id as string })}
            // The visible words open the accessible name (WCAG "Label in Name"),
            // and the id follows because with no name it is the only thing
            // distinguishing two unresolved references.
            aria-label={`${label} — open ${typeNoun[type]} ${id}`}
            title={`${reason} It can still be opened by id.`}
            data-testid={testId}
            className={`${nonAnswerClasses} ${nonAnswerSizeClasses[size]} rounded-sm hover:underline transition-colors duration-(--dur-instant) focus:outline-2 focus:outline-offset-2 focus:outline-primary ${className}`}
          >
            {glyph}
            <span className="min-w-0 break-words text-left">{label}</span>
            <Icon type="chevron-right" size="xs" className="shrink-0 opacity-60" />
          </button>
        ) : (
          <span
            className={`${nonAnswerClasses} ${nonAnswerSizeClasses[size]} ${className}`}
            title={reason}
            data-testid={testId}
          >
            {glyph}
            <span className="min-w-0 break-words text-left">{label}</span>
          </span>
        )}
        {id !== undefined && (
          <CopyableId value={id} label={copyIdLabel ?? `Copy ${typeNoun[type]} id ${id}`} />
        )}
      </span>
    );
  }

  const chip = linkable ? (
    <button
      type="button"
      onClick={() => navigateTo({ type, id: id as string })}
      // The visible name is contained in the accessible name (WCAG "Label in
      // Name"). Deliberately NOT `${name} (${id})`: a screen reader would read
      // ~20 opaque characters per row to disambiguate a rare collision. The copy
      // control below keeps its id because the id is what it copies. Two
      // same-named entities still sound alike when opened.
      aria-label={`Open ${typeNoun[type]} ${name}`}
      title={`Open ${typeNoun[type]} ${name}`}
      data-testid={testId}
      className={`
        ${sharedClasses} ${sizeClasses[size]}
        rounded-md border border-primary-highlight bg-primary-light px-2 py-0.5
        ${chipTextClasses[size]} hover:bg-primary-highlight
        transition-colors duration-(--dur-instant)
        focus:outline-2 focus:outline-offset-2 focus:outline-primary
        ${className}
      `
        .trim()
        .replace(/\s+/g, ' ')}
    >
      <Icon type={typeIcon[type]} size="xs" className="shrink-0" />
      <span className="line-clamp-2 min-w-0 break-words text-left">{name}</span>
      <Icon type="chevron-right" size="xs" className="shrink-0 opacity-60" />
    </button>
  ) : (
    <span
      className={`${sharedClasses} ${sizeClasses[size]} ${size === 'md' ? 'text-neutral-900' : 'text-neutral-700'} border-b border-dotted border-neutral-400 ${className}`}
      title={
        unlinkableReason ??
        `${name} — no ${typeNoun[type]} id is available for this reference, so it cannot be opened.`
      }
      data-testid={testId}
    >
      <Icon type={typeIcon[type]} size="xs" className="shrink-0 text-neutral-500" />
      <span className="line-clamp-2 min-w-0 break-words text-left">{name}</span>
    </span>
  );

  // No id means nothing to copy, so the affordance is absent rather than inert.
  if (!copyId || !id) return chip;

  // Sibling, not child: the chip is a `<button>`, and nesting one inside it would
  // be invalid HTML and unreachable for assistive tech.
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1">
      {chip}
      <CopyIconButton
        value={id}
        label={copyIdLabel ?? `Copy ${typeNoun[type]} id for ${name} (${id})`}
      />
    </span>
  );
};

export default EntityLink;
