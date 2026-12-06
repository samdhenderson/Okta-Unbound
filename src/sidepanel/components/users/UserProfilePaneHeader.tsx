/**
 * @module sidepanel/components/users/UserProfilePaneHeader
 * @description The Profile pane's top strip: what the pane is showing, and every verb that acts on
 * the pane as a whole.
 *
 * @remarks
 * - The summary sentence states what is on screen. Its rule-read clause is dropped entirely when
 *   nothing consulted the rules, because `0 read by rules` is a finding and "we never asked" is
 *   not.
 * - The cluster beside it has three mutually exclusive modes, because value-editing and
 *   display-customizing take over the same rows. The modes are tabulated on
 *   {@link UserProfilePaneHeader}.
 * - Edit is absent, not disabled, when nothing on the profile is editable. The gear is absent
 *   mid-draft (switching modes would discard the draft) and absent when no
 *   {@link UserProfilePaneHeaderProps.customize} bundle is passed.
 * - Customize-mode verbs belong to the editor that owns the draft, in its own footer.
 * - The dirty count exists because Save is disabled: the status line beside it says how many
 *   attributes would be written, that there is nothing to write, or that a value needs fixing
 *   first.
 */
import React from 'react';
import { Badge, Button, IconButton } from '../shared';
import Icon from '../shared/Icon';
import type { ProfileDisplayConfig } from '../../../shared/storage/profileDisplayStore';

/**
 * The pane-level edit verbs and the state that decides which of them show. One
 * object rather than seven props: it travels intact from
 * {@link module:sidepanel/hooks/useUsersTabProfileEdit} down to here.
 */
export interface ProfileEditControls {
  /** Whether **any** attribute can be edited here. `false` hides Edit entirely. */
  canEdit: boolean;
  /** Whether the pane is currently in edit mode. */
  isEditing: boolean;
  /** How many attributes the draft would write. `0` disables Save. */
  changeCount: number;
  /** Whether any drafted value fails validation. Disables Save. */
  hasInvalid: boolean;
  /** Enters edit mode with a clean draft. */
  onBeginEdit: () => void;
  /** Leaves edit mode, discarding every draft. */
  onCancelEdit: () => void;
  /** Arms the save confirmation. It does not write anything itself. */
  onSave: () => void;
}

/**
 * The display-customization verbs and mode flag. **The header reads only
 * `isCustomizing` and calls only `onBegin`**. `onCommit` and `onCancel` are the
 * editor's, carried here so the rung wires the mode once.
 */
export interface ProfileDisplayCustomizeControls {
  /** Whether the pane is currently in display-customize mode. */
  isCustomizing: boolean;
  /** Enters customize mode. The gear's handler. */
  onBegin: () => void;
  /**
   * Persists the edited configuration and leaves customize mode. Receives the
   * **whole** config, never a patch: a record merge un-files what a patch omits.
   */
  onCommit: (config: ProfileDisplayConfig) => void;
  /** Leaves customize mode, discarding the draft. */
  onCancel: () => void;
}

/** Props for {@link UserProfilePaneHeader}. */
export interface UserProfilePaneHeaderProps {
  /** How many attributes the current filter and configuration leave on screen. */
  shown: number;
  /** How many distinct attributes this profile has in total. */
  total: number;
  /**
   * How many of the shown attributes a currently *granting* rule reads, or
   * `undefined` when no rule was consulted: the org rule inventory or the user's
   * memberships never arrived. The clause is then dropped from the summary
   * sentence rather than printed as `0`, which would be a finding.
   */
  ruleReadCount: number | undefined;
  /**
   * The display-customization verbs and mode flag. Absent on a surface that does
   * not offer customization at all, and then the gear is not rendered.
   */
  customize?: ProfileDisplayCustomizeControls;
  /**
   * The edit verbs. Absent on a surface that does not offer editing at all,
   * which is not the same thing as a profile with nothing editable
   * ({@link ProfileEditControls.canEdit}).
   */
  edit?: ProfileEditControls;
}

/** `1 change` / `3 changes`. The count never says "changes" for one. */
function changeCountLabel(count: number): string {
  return count === 1 ? '1 change' : `${count} changes`;
}

/**
 * The status line beside Save, which always says why Save is in the state it is.
 * An invalid value is reported ahead of the count.
 */
const EditStatus: React.FC<{ changeCount: number; hasInvalid: boolean }> = ({
  changeCount,
  hasInvalid,
}) => {
  if (hasInvalid) {
    return <span className="text-xs text-danger-text">Fix the highlighted values</span>;
  }
  return (
    <span className="text-xs text-neutral-600">
      {changeCount === 0 ? 'No changes yet' : changeCountLabel(changeCount)}
    </span>
  );
};

/**
 * The Profile pane's header strip: the attribute summary, the display gear, the
 * Edit / Cancel / Save cluster, and the customize-mode badge.
 *
 * | Mode                            | Renders                                          |
 * | ------------------------------- | ------------------------------------------------ |
 * | read, nothing editable          | the gear only                                    |
 * | read, editable                  | **Edit** + the gear                              |
 * | value edit (`edit.isEditing`)   | the dirty count, **Cancel**, **Save**, no gear   |
 * | customizing                     | a `Customizing display` badge, no Edit, no gear  |
 */
const UserProfilePaneHeader: React.FC<UserProfilePaneHeaderProps> = ({
  shown,
  total,
  ruleReadCount,
  customize,
  edit,
}) => (
  // `flex-wrap`: at the 360px panel floor the sentence and a three-control
  // cluster do not share a line.
  <div className="flex flex-wrap items-start justify-between gap-(--sp-inline) p-(--sp-card)">
    <p className="min-w-0 flex-1 text-xs text-neutral-600 text-pretty">
      {shown} of {total} attributes shown
      {ruleReadCount === undefined ? null : (
        <> &middot; {ruleReadCount} read by rules that grant access</>
      )}
    </p>

    <div className="flex shrink-0 items-center gap-(--sp-field)">
      {customize?.isCustomizing ? (
        // Customize mode's verbs live in the editor's own footer, next to the
        // draft they act on; the header only names the mode.
        <Badge variant="neutral">Customizing display</Badge>
      ) : (
        <>
          {edit?.isEditing ? (
            <>
              <EditStatus changeCount={edit.changeCount} hasInvalid={edit.hasInvalid} />
              <Button size="sm" variant="secondary" onClick={edit.onCancelEdit}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={edit.onSave}
                disabled={edit.changeCount === 0 || edit.hasInvalid}
              >
                Save
              </Button>
            </>
          ) : (
            // No glyph: the `Icon` registry has no pencil.
            edit?.canEdit && (
              <Button size="sm" variant="secondary" onClick={edit.onBeginEdit}>
                Edit
              </Button>
            )
          )}

          {/* Omitted mid-draft: switching modes would discard the draft. */}
          {customize && !edit?.isEditing && (
            <IconButton
              label="Configure attribute display"
              variant="subtle"
              size="md"
              onClick={customize.onBegin}
            >
              <Icon type="settings" size="sm" />
            </IconButton>
          )}
        </>
      )}
    </div>
  </div>
);

export default UserProfilePaneHeader;
