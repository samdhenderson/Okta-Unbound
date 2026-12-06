/**
 * @module guide/chapters/parts/userProfile
 * @description The forward-looking half of the Users chapter, as three scenes:
 * would a rule pick this person up, what moves when you edit their profile,
 * and the account verbs behind More.
 *
 * @remarks
 * - A tab has one page in the guide and a second job on that tab is a scene on it, so these are
 *   scenes of the Users chapter. It renders them after its own two (`chapters/users.tsx`);
 *   nothing else imports this file.
 * - The fixtures, the linked-hover surface and the shared pieces sit beside it in
 *   `userProfileFixtures`, `userProfileLinked` (with its hook, `userProfileUseLinked`) and
 *   `userProfilePieces`.
 * - Every frame is a real leaf component fed fixtures from the demo org, under the frame rule
 *   (`docs/guide.md`): nothing here, or anything it imports, reaches the API, storage, or
 *   `chrome`.
 * - Every frame is built the way the rung builds it, so a reader recognises the thing they are
 *   looking at. The Profile pane is one card holding the real `UserProfilePaneHeader` over the
 *   real category blocks, the way `UserProfilePane` stacks them; a checked rule is the card
 *   `DetailSection` draws around `RuleUserReport`; the account verbs are the rung's own
 *   `UserActionBar` with its **More** tier open, so the reset confirm is reached by pressing the
 *   button that opens it. The only part of the pane left out is its attribute filter row.
 * - The frames are poke-able: edit mode, the draft, the open modals and the cleared reports live
 *   in each scene as local state, and every write goes to a `noop`. One builder (`cellsFor`)
 *   makes the edit cells, and the figure the copy states is counted from it rather than typed
 *   out.
 * - Motion in this file is all response, none of it arrival: the shell already brings the stage
 *   and the legend in. Hovering a legend row tints the element it describes, and the other way
 *   round (`useLinked`); Clear folds a report away and Check again brings it back (`.disclose`,
 *   so the frame never jumps); confirming the save flashes the profile card once. Nothing moves
 *   a marker's target on its own.
 * - Two of the three scenes keep a frame, both because they open a `Modal`, which needs a box to
 *   be centred in.
 *
 * @see docs/guide.md
 */
import React, { useMemo, useState } from 'react';
import Scene from '../../shell/Scene';
import { Marker } from '../../shell/Callout';
import UserProfilePaneHeader, {
  type ProfileEditControls,
} from '../../../sidepanel/components/users/UserProfilePaneHeader';
import ProfileSaveModal from '../../../sidepanel/components/users/ProfileSaveModal';
import UserActionBar from '../../../sidepanel/components/users/UserActionBar';
import type { DraftChange } from '../../../sidepanel/components/users/profileDraft';
import type { AttributeEditCell } from '../../../sidepanel/hooks/useProfileEdit';
import type { LifecycleAction } from '../../../sidepanel/hooks/useUserLifecycleActions';
import { useReducedMotion } from '../../../sidepanel/hooks/useReducedMotion';
import {
  amara,
  ATTRIBUTE_COUNT,
  cellsFor,
  DEPARTMENT_RULE_COUNT,
  doesNotMatch,
  EDITABLE_COUNT,
  emeaContractorsRule,
  githubRule,
  groupContext,
  noop,
  notComputed,
  qualifies,
  resolveGroupName,
  RULE_READ_COUNT,
} from './userProfileFixtures';
import { Linked, Row } from './userProfileLinked';
import { useLinked } from './userProfileUseLinked';
import { PANE_CARD, PokeableRule, ProfileBlocks, RUNG } from './userProfilePieces';

/* ------------------------------------------------------------------------ */
/* The scenes                                                                */
/* ------------------------------------------------------------------------ */

/**
 * Would a rule pick this person up? The rung's own Check rule answer, twice:
 * once where every clause holds, once where the first one does not.
 */
export const CheckRulesScene: React.FC = () => {
  const checkLink = useLinked();
  return (
    <Scene
      title="Check Rules"
      intro="The Users tab also looks forward: would a rule pick this person up, and what happens to their access if you change their profile. Pick Check rule from the strip and choose a rule. The answer opens above her groups, with the evidence under it, because a group she is not in does not belong in the list of groups she is in. On the rung, Clear puts the answer away and you press Check rule to ask again. Here the same button does both, so you can try it without losing the frame."
      legend={[
        {
          text: (
            <Row n={1} bind={checkLink}>
              Qualifies: every clause holds against her profile and the rule is active. Under the
              verdict, each group the rule fills carries Member or Not a member, and she already
              holds this one.
            </Row>
          ),
        },
        {
          text: (
            <Row n={2} bind={checkLink}>
              Does not match: the ledger marks the clause that failed. Her employee type is
              FULL_TIME and this rule wants CONTRACTOR, so the three country clauses beside it never
              get a say.
            </Row>
          ),
        },
      ]}
      outro="Check group asks the same question the other way round: pick a group, and the panel runs every rule that feeds it. If she is already in the group, or the group is owned by an app, it says that first."
    >
      <div className={RUNG}>
        <Marker n={1} align="top">
          <Linked n={1} bind={checkLink}>
            <PokeableRule rule={githubRule} verdict={qualifies} />
          </Linked>
        </Marker>
        <Marker n={2} align="top">
          <Linked n={2} bind={checkLink}>
            <PokeableRule rule={emeaContractorsRule} verdict={doesNotMatch} />
          </Linked>
        </Marker>
      </div>
    </Scene>
  );
};

/**
 * The Profile pane, edited and saved. The one scene in this chapter that keeps
 * its frame: the save confirm is a `Modal`, and a modal needs a box to open
 * inside (`Stage`).
 */
export const ProfileEditsScene: React.FC = () => {
  const [saved, setSaved] = useState('Engineering');
  const [department, setDepartment] = useState('Engineering');
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [flash, setFlash] = useState(0);
  const reduced = useReducedMotion();
  const editLink = useLinked();

  const cells: Readonly<Record<string, AttributeEditCell>> = useMemo(
    () => cellsFor(department, saved, setDepartment),
    [department, saved],
  );

  const changes: DraftChange[] =
    department === saved
      ? []
      : [
          {
            name: 'department',
            label: 'Department',
            beforeDisplay: saved,
            afterDisplay: department,
            afterRaw: department,
            changesSignIn: false,
          },
        ];

  /**
   * Confirming writes nothing. The frame takes the draft as its new baseline so
   * the row settles, leaves edit mode the way a real save does, and flashes the
   * card once to say so. Under reduced motion the flash is skipped outright
   * rather than played at 1ms.
   */
  const confirm = () => {
    setSaved(department);
    setConfirming(false);
    setEditing(false);
    if (!reduced) setFlash((count) => count + 1);
  };

  const editControls: ProfileEditControls = {
    canEdit: true,
    isEditing: editing,
    changeCount: changes.length,
    hasInvalid: false,
    onBeginEdit: () => setEditing(true),
    onCancelEdit: () => {
      setDepartment(saved);
      setEditing(false);
    },
    onSave: () => setConfirming(true),
  };

  return (
    <Scene
      title="Profile Edits"
      stageLabel="Users, profile"
      intro={`Open the Profile pane and press Edit. ${EDITABLE_COUNT} of the ${ATTRIBUTE_COUNT} rows become fields, and the strip along the top starts counting the ones you moved. Type Sales over Engineering, then press Save.`}
      legend={[
        {
          text: (
            <Row n={1} bind={editLink}>
              The strip counts what is on screen and how much of it rules read. In edit mode it
              swaps Edit for the change count, Cancel and Save, and Save stays off until a value
              differs from the one Okta holds.
            </Row>
          ),
        },
        {
          text: (
            <Row n={2} bind={editLink}>
              Department carries a chip saying {DEPARTMENT_RULE_COUNT} rules read it, so this edit
              can move her group access. Login never becomes a field: Workday masters it for her,
              and the row names the owner rather than greying out in silence.
            </Row>
          ),
        },
      ]}
      outro="Save writes nothing on its own. The confirm quotes both values, calls the write live against Okta, and offers Analyze blast radius, which names the groups she would gain and lose before you decide. Confirming here settles the row and flashes the card; your org is untouched."
      minHeight={560}
    >
      <div className={`relative ${PANE_CARD}`}>
        {flash > 0 ? (
          <span
            key={flash}
            aria-hidden="true"
            data-testid="guide-save-flash"
            className="pointer-events-none absolute inset-0 animate-affirm-flash rounded-md border"
          />
        ) : null}
        <Marker n={1} align="top">
          <Linked n={1} bind={editLink}>
            <UserProfilePaneHeader
              shown={ATTRIBUTE_COUNT}
              total={ATTRIBUTE_COUNT}
              ruleReadCount={RULE_READ_COUNT}
              edit={editControls}
            />
          </Linked>
        </Marker>
        <Marker n={2} align="top">
          <Linked n={2} bind={editLink}>
            <ProfileBlocks department={saved} cells={editing ? cells : undefined} />
          </Linked>
        </Marker>
      </div>
      <ProfileSaveModal
        changes={confirming ? changes : null}
        userName={`${amara.profile.firstName} ${amara.profile.lastName}`}
        onCancel={() => setConfirming(false)}
        onConfirm={confirm}
        isSaving={false}
        report={notComputed}
        onAnalyze={noop}
        isAnalyzing={false}
        resolveGroupName={resolveGroupName}
        groupContext={groupContext}
      />
    </Scene>
  );
};

/**
 * The account verbs behind More. Framed: each of them opens a confirm, and a
 * confirm is a `Modal`.
 */
export const PasswordResetScene: React.FC = () => {
  const [tierOpen, setTierOpen] = useState(true);
  const [pendingAction, setPendingAction] = useState<LifecycleAction | null>(null);
  const accountLink = useLinked();
  return (
    <Scene
      title="Password Reset"
      stageLabel="Users, More"
      intro="The verbs that change the account itself sit behind More on the strip, apart from the everyday ones. Press Reset password and the confirm asks what should happen before it asks for a value."
      legend={[
        {
          text: (
            <Row n={1} bind={accountLink}>
              More opens one tier inside the strip, and the account verbs sit under Account state:
              Reset password, then Suspend user alone on its row with what it costs, Blocks sign-in
              until reversed, beside the button. The band says once that each one asks to confirm.
            </Row>
          ),
        },
      ]}
      outro="The reset confirm offers four operations, each with its consequence in one sentence: a reset link, a lasting password, a one-time password, or a value Okta generates. Pick one and the sentence changes with it, and so does the button you press. A generated value is shown to you once. Okta does not announce a password change to the person, so tell them yourself."
      minHeight={460}
    >
      <Marker n={1} align="top">
        <Linked n={1} bind={accountLink}>
          <UserActionBar
            user={amara}
            onCompare={noop}
            onAddToGroup={noop}
            onCheckRule={noop}
            onWhyNotMember={noop}
            isLoadingMemberships={false}
            tierOpen={tierOpen}
            onTierOpenChange={setTierOpen}
            isLifecycleLoading={false}
            pendingLifecycleAction={pendingAction}
            onRequestLifecycleAction={setPendingAction}
            onCancelLifecycleAction={() => setPendingAction(null)}
            onConfirmLifecycleAction={() => setPendingAction(null)}
            sticky={false}
          />
        </Linked>
      </Marker>
    </Scene>
  );
};
