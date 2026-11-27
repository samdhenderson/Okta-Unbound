/**
 * @module sidepanel/components/selection/SaveCollectionModal
 * @description The naming step that turns the basket into a saved collection.
 *
 * {@link module:sidepanel/selection/collectionStore}'s module doc states the one
 * thing that separates a collection from a basket: a collection exists **because
 * someone typed a name for it**. This dialog is where that typing happens, and
 * everything in it follows from that — the name field and its checks, which
 * partition of the basket is being kept, and the one storage decision the reader
 * is allowed to make.
 *
 * ## Three things it asks, and why each is there
 *
 * 1. **The name.** A blank field disables Save without shouting at a field
 *    nobody has filled in yet, and only a real fault (too long, already taken) becomes an `error`
 *    that replaces the `hint`.
 * 2. **What to save.** The whole basket, or one kind of it. A kind with nothing
 *    ticked is not offered at all — an empty partition is absent, never a pill
 *    reading `(0)` (`docs/claims.md`).
 * 3. **Whether to remember display names.** The one storage decision with a
 *    consequence, so both answers state theirs as a fact. Keeping the names
 *    writes them to this device unencrypted; dropping them means the exact
 *    number of requests a reopen costs, because the store's module doc has
 *    already worked that number out — one `GET /api/v1/users/{id}` per user.
 *    Neither sentence estimates a duration: how long four-at-a-time requests
 *    take is not something this dialog knows, and a guessed "about 30 seconds"
 *    is the hedge `docs/claims.md` forbids.
 *
 * ## The refusal comes back from the store, not from a string
 *
 * `onSave` resolves to the store's {@link SaveOutcome}. A refusal keeps the
 * dialog open and is rendered from its **reason code** through
 * `refusalText` — never by reading a message the store wrote for a human.
 * That is what lets both the store's log line and this copy be rewritten
 * without moving a gate (`docs/claims.md`).
 *
 * Two of the checks here (duplicate, over-length) are therefore deliberately
 * duplicated with the store's: this side stops a doomed write before it
 * happens, and the store stays the authority regardless of who calls it.
 */
import React, { useMemo, useState } from 'react';
import { AlertMessage, Button, Checkbox, FilterPill, Input, Modal, typeNounForms } from '../shared';
import { pluralNoun } from '../../../shared/utils/plural';
import {
  COLLECTION_LIMIT,
  COLLECTION_NAME_MAX,
  COLLECTION_ROW_LIMIT,
  type SaveOutcome,
  type SaveRefusal,
} from '../../selection/collectionStore';
import type { SelectionKind } from '../../selection/selectionStore';

/** Which partition is being saved, or the whole basket. */
export type SaveScope = SelectionKind | 'all';

/** Props for {@link SaveCollectionModal}. */
export interface SaveCollectionModalProps {
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** Close without saving (Cancel, Escape, overlay, header close). */
  onClose: () => void;
  /**
   * Per-kind counts of the current basket. Kinds with nothing ticked are
   * **absent**, not zero — an absent kind gets no pill and is named in no
   * sentence.
   */
  counts: Partial<Record<SelectionKind, number>>;
  /** Collection names already used in this org, for the duplicate check. */
  existingNames: string[];
  /**
   * Commit. Resolves to the store's outcome so a refusal can be reported in
   * place, with the dialog still open and the draft still in the field.
   */
  onSave: (name: string, scope: SaveScope, rememberNames: boolean) => Promise<SaveOutcome>;
}

/**
 * The order kinds are offered and named in when two counts are equal.
 *
 * Matches `collectionStore`'s own `KINDS`, so a tie never depends on the
 * iteration order of the `counts` object it was handed.
 */
const KIND_ORDER: readonly SelectionKind[] = ['rule', 'group', 'user', 'app', 'policy'];

/** A kind and how many of it the basket holds. */
interface KindCount {
  kind: SelectionKind;
  count: number;
}

/**
 * Why a save was refused, as a sentence.
 *
 * Keyed by reason code rather than derived from any message the store produced:
 * a correctness decision — and the copy hanging off one — never reads a string
 * written for a human (`docs/claims.md`).
 *
 * @param refusal - The store's reason code.
 * @returns A plain-language sentence naming what happened and what to do next.
 */
function refusalText(refusal: SaveRefusal): string {
  switch (refusal) {
    case 'duplicate-name':
      return 'This org already has a collection with that name. Nothing was saved.';
    case 'blank-name':
      return 'A collection needs a name. Nothing was saved.';
    case 'name-too-long':
      return `A name may be ${COLLECTION_NAME_MAX} characters. Nothing was saved.`;
    case 'too-many':
      return `This org already holds ${COLLECTION_LIMIT} collections, which is the limit. Delete one, then save again.`;
    case 'too-big':
      return `A collection holds ${COLLECTION_ROW_LIMIT} entities. This one is larger, and it was refused whole rather than trimmed. Nothing was saved.`;
    case 'no-origin':
      return 'No Okta org is connected, so there is nowhere to file this collection. Open your Okta tab, then save again.';
  }
}

/**
 * Join phrases into an English list — `a`, `a and b`, `a, b and c`.
 *
 * @param parts - The phrases, already pluralised.
 * @returns The joined list.
 */
function joinPhrases(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** `12 users`, `3 groups`, `1 policy` — the count with the right form of its noun. */
const phrase = ({ kind, count }: KindCount): string =>
  `${count.toLocaleString()} ${pluralNoun(count, typeNounForms[kind])}`;

/** `Users`, `Policies` — a pill's label, plural form, sentence-cased. */
const pillLabel = ({ kind, count }: KindCount): string => {
  const noun = pluralNoun(count, typeNounForms[kind]);
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} (${count.toLocaleString()})`;
};

/**
 * Name the basket, pick what to keep, decide whether display names travel with
 * it — then save, or hear why it could not be.
 *
 * @param props - See {@link SaveCollectionModalProps}.
 *
 * @example
 * ```tsx
 * <SaveCollectionModal
 *   isOpen={isSaving}
 *   onClose={close}
 *   counts={countsByKind(basket)}
 *   existingNames={collections.map((c) => c.name)}
 *   onSave={save}
 * />
 * ```
 */
const SaveCollectionModal: React.FC<SaveCollectionModalProps> = ({
  isOpen,
  onClose,
  counts,
  existingNames,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [scope, setScope] = useState<SaveScope>('all');
  const [rememberNames, setRememberNames] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [refusal, setRefusal] = useState<SaveRefusal | null>(null);

  // A reopen is a fresh decision, not a resumed one — so every field goes back
  // to its default when `isOpen` rises. Adjusted during render rather than in an
  // effect: React re-runs this component before committing, so the reader never
  // sees a frame of the previous draft (https://react.dev/learn/you-might-not-need-an-effect).
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setName('');
      setScope('all');
      setRememberNames(true);
      setIsSaving(false);
      setRefusal(null);
    }
  }

  /** Non-empty kinds, largest partition first; ties fall back to `KIND_ORDER`. */
  const present = useMemo<KindCount[]>(
    () =>
      KIND_ORDER.map((kind) => ({ kind, count: counts[kind] ?? 0 }))
        .filter((entry) => entry.count > 0)
        .sort(
          (a, b) => b.count - a.count || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
        ),
    [counts],
  );

  const total = present.reduce((sum, entry) => sum + entry.count, 0);

  // A pill for a kind that has since emptied would describe nothing, so the
  // scope falls back to the whole basket rather than reading "Saves 0 users".
  const activeScope: SaveScope =
    scope !== 'all' && !present.some((entry) => entry.kind === scope) ? 'all' : scope;

  /** What `activeScope` actually covers — the sentence's and the checkbox's input. */
  const covered = useMemo<KindCount[]>(
    () => (activeScope === 'all' ? present : present.filter((e) => e.kind === activeScope)),
    [activeScope, present],
  );

  const userCount = covered.find((entry) => entry.kind === 'user')?.count ?? 0;

  const trimmed = name.trim();
  const duplicate = existingNames.find(
    (existing) => existing.trim().toLowerCase() === trimmed.toLowerCase(),
  );

  const nameError =
    trimmed.length > COLLECTION_NAME_MAX
      ? `A name may be ${COLLECTION_NAME_MAX} characters; this is ${trimmed.length}.`
      : trimmed.length > 0 && duplicate !== undefined
        ? `This org already has a collection called “${duplicate}”.`
        : null;

  const canSave = trimmed.length > 0 && nameError === null && total > 0 && !isSaving;

  const handleSave = async () => {
    if (!canSave) return;
    setIsSaving(true);
    setRefusal(null);
    // `rememberNames` is only ever true when the checkbox was on screen: a scope
    // with no users in it saves no names, whatever the box last said.
    const outcome = await onSave(trimmed, activeScope, userCount > 0 && rememberNames);
    setIsSaving(false);
    if (outcome.refused !== null) {
      setRefusal(outcome.refused);
      return;
    }
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Save collection"
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handleSave()}
            disabled={!canSave}
            loading={isSaving}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label="Name"
          // `Input` renders its visible label unassociated with the field, so
          // the accessible name has to be stated as well — without it the only
          // control in this dialog is nameless to a screen reader.
          ariaLabel="Name"
          value={name}
          onChange={setName}
          placeholder="Marketing rename"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSave();
          }}
          {...(nameError
            ? { error: nameError }
            : { hint: `Unique within this org, up to ${COLLECTION_NAME_MAX} characters.` })}
        />

        {total === 0 ? (
          <p className="text-xs text-neutral-600">
            Nothing is ticked, so there is nothing to save yet.
          </p>
        ) : (
          <div className="space-y-(--sp-field)">
            <p className="text-xs font-medium text-neutral-700">What to save</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="What to save">
              <FilterPill active={activeScope === 'all'} onClick={() => setScope('all')}>
                Everything ({total.toLocaleString()})
              </FilterPill>
              {/*
                One non-empty kind means "Everything" and that kind name the same
                set. Two pills for one set is noise the reader has to rule out, so
                only "Everything" is offered — and it is still accurate.
              */}
              {present.length > 1 &&
                present.map((entry) => (
                  <FilterPill
                    key={entry.kind}
                    active={activeScope === entry.kind}
                    onClick={() => setScope(entry.kind)}
                  >
                    {pillLabel(entry)}
                  </FilterPill>
                ))}
            </div>
            <p className="text-xs text-neutral-600">Saves {joinPhrases(covered.map(phrase))}.</p>
          </div>
        )}

        {/*
          Absent, never disabled: a scope with no users in it has no display
          names to remember, so there is no question to put to the reader.
        */}
        {userCount > 0 && (
          <Checkbox
            checked={rememberNames}
            onChange={setRememberNames}
            label="Remember display names"
            description={
              rememberNames
                ? 'Names are stored unencrypted on this device.'
                : `Reopening will look up ${userCount.toLocaleString()} ${pluralNoun(userCount, typeNounForms.user)} — one request each.`
            }
          />
        )}

        {refusal !== null && (
          <AlertMessage
            message={{ text: refusalText(refusal), type: 'danger' }}
            onDismiss={() => setRefusal(null)}
          />
        )}
      </div>
    </Modal>
  );
};

export default SaveCollectionModal;
