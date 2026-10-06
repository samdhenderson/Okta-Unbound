/**
 * @module sidepanel/components/rules/builder/sentence/ValueTokens
 * @description One value as tokens in a sentence row's wrapping token run:
 *
 * - an attribute — its chip, then a chip per function step;
 * - text or a number — a field as wide as its value, with a ▾ for the picker;
 *   true or false — a select;
 * - a list — a field per item with ×, then "+ value";
 * - joined text — its parts separated by "+", then "+ part";
 * - a fallback — "first if not set, use then";
 * - a function call — its chip, whose picker holds its arguments;
 * - an empty slot — "Choose an attribute" or "Choose a value";
 * - anything else — kept as written, a chip that opens in Text.
 *
 * Tokens are fragments: the row's flex run lays them out and wraps them.
 */
import React, { useRef } from 'react';
import { IconButton, TextLink } from '../../../shared';
import Icon from '../../../shared/Icon';
import type { SentenceValue } from '../../../../../shared/rules/builder/sentence/types';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import type { NodePath } from '../../../../../shared/rules/builder/tree/types';
import LiteralField from './LiteralField';
import { useSentence } from './sentenceContext';
import { VALUE_TEXT } from './sentenceLabels';
import { pathKey } from './treePaths';
import { AttributeChip, EmptyChip, FunctionChip, KeptChip, StepChip } from './ValueChips';
import { targetFor, valueType, type ValuePlace } from './valueTargets';
import type { RowPanelControl } from './useRowPanel';

/** Props for {@link ValueTokens}. */
export interface ValueTokensProps {
  /** The value. */
  value: SentenceValue;
  /** The row it is in; edits are refused onto it. */
  row: NodePath;
  /** Where it sits: subject or value, the type wanted, Combine and Remove. */
  place: ValuePlace;
  /** The accessible name of its field, when it has one. */
  label: string;
  /** The row's panel. */
  control: RowPanelControl;
}

/** Plain words between tokens: "+", "if not set, use". */
const Words: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="text-sm text-neutral-600">{children}</span>
);

/** A literal's field and its ▾. */
const LiteralTokens: React.FC<
  ValueTokensProps & { value: Extract<SentenceValue, { kind: 'literal' }> }
> = ({ value, row, place, label, control }) => {
  const { actions, choices } = useSentence();
  const more = useRef<HTMLButtonElement>(null);
  const target = targetFor(value, place, choices);
  const open =
    control.panel?.kind === 'value' &&
    pathKey(control.panel.target.value.path) === pathKey(value.path);
  if (value.value === null) return <KeptOrNull value={value} />;
  return (
    // The field and its ▾ wrap as one, so the ▾ never sits alone on a line.
    <span className="inline-flex max-w-full min-w-0 items-center gap-0.5">
      <LiteralField
        value={value.value}
        label={label}
        onWrite={(next, keystroke) =>
          actions.setValue(row, value.path, { kind: 'literal', value: next }, keystroke)
        }
      />
      <IconButton
        label={VALUE_TEXT.openValue(label)}
        size="sm"
        variant="ghost"
        hasPopup="dialog"
        expanded={open}
        controls={open ? control.id : undefined}
        buttonRef={more}
        onClick={() =>
          open ? control.close() : control.open({ kind: 'value', target }, more.current)
        }
      >
        <Icon type="chevron-down" size="sm" />
      </IconButton>
    </span>
  );
};

/** `null`, shown as written: it is replaced through Text. */
const KeptOrNull: React.FC<{ value: SentenceValue }> = ({ value }) => {
  const { editing } = useSentence();
  const node = nodeAt(editing.tree, value.path);
  return node ? <KeptChip span={node.span} /> : null;
};

/**
 * A value as tokens.
 *
 * @param props - See {@link ValueTokensProps}.
 */
const ValueTokens: React.FC<ValueTokensProps> = (props) => {
  const { value, row, place, label, control } = props;
  const { actions, choices } = useSentence();
  const inner = (part: SentenceValue, at: ValuePlace, name: string) => (
    <ValueTokens
      key={pathKey(part.path)}
      value={part}
      row={row}
      place={at}
      label={name}
      control={control}
    />
  );
  switch (value.kind) {
    case 'attribute':
      return (
        <AttributeChip value={value} target={targetFor(value, place, choices)} control={control} />
      );
    case 'literal':
      return <LiteralTokens {...props} value={value} />;
    case 'empty':
      return <EmptyChip target={targetFor(value, place, choices)} control={control} />;
    case 'chain': {
      const base = {
        ...place,
        stepAt: value.path,
        stepType: valueType(value, choices),
        combinable: false,
      };
      return (
        <>
          {inner(value.base, base, label)}
          {value.steps.map((step) => (
            <StepChip key={pathKey(step.path)} step={step} control={control} />
          ))}
        </>
      );
    }
    case 'list':
      return (
        <>
          {value.items.map((item, i) => (
            <span key={pathKey(item.path)} className="inline-flex items-center gap-0.5">
              {inner(
                item,
                { role: 'value', want: 'unknown', combinable: false },
                `${label} ${i + 1}`,
              )}
              <IconButton
                label={VALUE_TEXT.removeItem(
                  item.kind === 'literal' ? String(item.value) : `${label} ${i + 1}`,
                )}
                size="sm"
                variant="ghost"
                onClick={() => actions.removeListItem(row, value.path, i)}
              >
                <Icon type="close" size="xs" />
              </IconButton>
            </span>
          ))}
          <TextLink size="sm" onClick={() => actions.addListItem(row, value.path)}>
            {VALUE_TEXT.addValue}
          </TextLink>
        </>
      );
    case 'joined':
      return (
        <>
          {value.separator &&
            inner(value.separator, { role: 'value', want: 'text', combinable: false }, 'Separator')}
          {value.parts.map((part, i) => (
            <React.Fragment key={pathKey(part.path)}>
              {i > 0 && <Words>+</Words>}
              {inner(
                part,
                {
                  role: 'value',
                  want: 'text',
                  combinable: false,
                  removal: { kind: 'part', joined: value.path, index: i },
                },
                `Part ${i + 1}`,
              )}
            </React.Fragment>
          ))}
          <TextLink size="sm" onClick={() => actions.addPart(row, value.path)}>
            {VALUE_TEXT.addPart}
          </TextLink>
        </>
      );
    case 'fallback':
      return (
        <>
          {inner(value.first, { ...place, combinable: false, removal: undefined }, label)}
          <Words>{VALUE_TEXT.fallbackSep}</Words>
          {inner(
            value.then,
            {
              ...place,
              role: 'value',
              combinable: false,
              removal: { kind: 'fallback', fallback: value.path },
            },
            `${label}, if not set`,
          )}
        </>
      );
    case 'function':
      return <FunctionChip call={value.call} control={control} />;
    case 'kept':
      return <KeptChip span={value.span} reason={value.reason} />;
    default:
      // A choice or a condition inside a value: Visual shows it as written.
      return <KeptOrNull value={value} />;
  }
};

export default ValueTokens;
