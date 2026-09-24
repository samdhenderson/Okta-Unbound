/**
 * @module guide/chapters/parts/userProfile
 * @description The forward-looking half of the Users chapter, as three scenes:
 * would a rule pick this person up, what moves when you edit their profile,
 * and the account verbs behind More.
 *
 * These were a chapter of their own once, indented under Users in the
 * contents. They are scenes now, because a tab has one page in the guide and
 * a second job on that tab is a scene on it. The Users chapter renders them
 * after its own two (`chapters/users.tsx`); nothing else imports this file.
 *
 * Every frame is a real leaf component fed fixtures from the demo org, under
 * the frame rule (`docs/guide.md`): nothing here, or anything it imports,
 * reaches the API, storage, or `chrome`.
 *
 * Every frame is built the way the rung builds it, so a reader recognises the
 * thing they are looking at. The Profile pane is one card holding the real
 * `UserProfilePaneHeader` over the real category blocks, the way
 * `UserProfilePane` stacks them; a checked rule is the card `DetailSection`
 * draws around `RuleUserReport`; the account verbs are the rung's own
 * `UserActionBar` with its **More** tier open, so the reset confirm is reached
 * by pressing the button that opens it rather than by a box drawn here. The
 * only part of the pane this chapter leaves out is its attribute filter row,
 * which acts on rows a frame of five attributes does not need to narrow.
 *
 * The frames are poke-able: edit mode, the draft, the open modals and the
 * cleared reports live in each scene as local state, and every write goes to a
 * `noop`. One builder (`cellsFor`) makes the edit cells, and the figure the
 * copy states is counted from it rather than typed out.
 *
 * Motion in this file is all response, none of it arrival: the shell already
 * brings the stage and the legend in. What is added here answers the reader's
 * own pointer. Hovering a legend row tints the element it describes, and the
 * other way round (`useLinked`); Clear folds a report away and Check again
 * brings it back (`.disclose`, so the frame never jumps); confirming the save
 * flashes the profile card once. Nothing moves a marker's target on its own.
 *
 * Two of the three scenes keep a frame, and both for the same reason: they
 * open a `Modal`, which needs a box to be centred in.
 */
import React, { useCallback, useId, useMemo, useState } from 'react';
import Scene from '../../shell/Scene';
import { Marker } from '../../shell/Callout';
import { Badge, Button, Eyebrow } from '../../../sidepanel/components/shared';
import RuleUserReport from '../../../sidepanel/components/qualification/RuleUserReport';
import UserProfileAttributeList from '../../../sidepanel/components/users/UserProfileAttributeList';
import UserProfilePaneHeader, {
  type ProfileEditControls,
} from '../../../sidepanel/components/users/UserProfilePaneHeader';
import ProfileSaveModal from '../../../sidepanel/components/users/ProfileSaveModal';
import UserActionBar from '../../../sidepanel/components/users/UserActionBar';
import { buildAttributeBlocks } from '../../../sidepanel/components/users/profileAttributeBlocks';
import type { AttributeDescriptor } from '../../../sidepanel/components/users/profileAttributes';
import type { ProfileRuleReads } from '../../../sidepanel/components/users/profileRuleReads';
import type { DraftChange } from '../../../sidepanel/components/users/profileDraft';
import type { AttributeEditCell } from '../../../sidepanel/hooks/useProfileEdit';
import type { LifecycleAction } from '../../../sidepanel/hooks/useUserLifecycleActions';
import { useReducedMotion } from '../../../sidepanel/hooks/useReducedMotion';
import type { ProfileDisplayConfig } from '../../../shared/storage/profileDisplayStore';
import type { BlastRadiusReport } from '../../../shared/membership/blastRadiusTypes';
import { assessRuleForUser } from '../../../shared/membership/qualification';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import type { MembershipRule, OktaUser } from '../../../shared/types';
import { DEMO_COMPARISON_PAIR, demoUsersById } from '../../../sidepanel/demo/users';
import { demoUserGroups, GROUP } from '../../../sidepanel/demo/memberships';
import { currentGroupsById } from '../../../sidepanel/demo/snapshot';
import { fakeId } from '../../../sidepanel/demo/org';

/** The person every scene follows: the demo org's hero engineer. */
const amara: OktaUser = demoUsersById.get(DEMO_COMPARISON_PAIR.left)!;

/** Every group Amara is in today, named. A rule check needs the whole list. */
const groupContext: RuleGroupContext = (demoUserGroups().get(amara.id) ?? []).map((id) => ({
  id,
  name: currentGroupsById().get(id)?.profile?.name ?? id,
}));

/** Group id to name, for the rule's target rows. */
const groupNames = new Map<string, string>(groupContext.map((group) => [group.id, group.name]));

const resolveGroupName = (id: string) => groupNames.get(id);

/** Two of the demo org's rules, in the shape the rung hands to a check. */
const githubRule: MembershipRule = {
  id: '0prFAKE00000000000003',
  name: 'Engineering into GitHub (excludes contractors)',
  status: 'ACTIVE',
  conditionExpression: 'user.department == "Engineering" && user.employeeType != "CONTRACTOR"',
  groupIds: [fakeId('00g', GROUP.githubEngineering)],
};

const emeaContractorsRule: MembershipRule = {
  id: '0prFAKE00000000000005',
  name: 'EMEA contractors',
  status: 'ACTIVE',
  conditionExpression:
    'user.employeeType == "CONTRACTOR" && (user.countryCode == "GB" || user.countryCode == "DE" || user.countryCode == "IE")',
  groupIds: [fakeId('00g', GROUP.contractorsEmea)],
};

const subject = { user: amara, groupContext };
const qualifies = assessRuleForUser(githubRule, subject, groupNames);
const doesNotMatch = assessRuleForUser(emeaContractorsRule, subject, groupNames);

const attribute = (
  name: string,
  label: string,
  kind: AttributeDescriptor['kind'],
  value: string,
  mono = false,
): AttributeDescriptor => ({
  key: kind === 'system' ? name : `profile.${name}`,
  name,
  label,
  kind,
  value,
  raw: value,
  isEmpty: value === '',
  ...(mono ? { mono: true } : {}),
});

/**
 * The block of Amara's profile every frame shows, with Department carrying
 * whatever value is saved at that point.
 */
const attributesWith = (department: string): AttributeDescriptor[] => [
  attribute('login', 'Login', 'base', amara.profile.login),
  attribute('id', 'User ID', 'system', amara.id, true),
  attribute('department', 'Department', 'base', department),
  attribute('title', 'Title', 'base', 'Staff Engineer'),
  attribute('employeeType', 'Employee Type', 'base', 'FULL_TIME'),
];

/** Attribute name to the demo rules that read it. */
const ruleReads: ProfileRuleReads = {
  department: ['Engineering by department', 'Engineering into GitHub', 'Datadog engineers'],
  employeeType: ['Engineering into GitHub', 'EMEA contractors', 'AMER contractors'],
};

/**
 * An admin who has filed these attributes into two of the pane's categories.
 * The pane reads a configuration like this one from the admin's own settings,
 * so the frame shows the blocks and the order a configured org has rather than
 * the single Uncategorized block a fresh install starts with.
 */
const displayConfig: ProfileDisplayConfig = {
  layout: 'rows',
  showApiNames: false,
  showRuleChips: true,
  showEmpty: false,
  categories: [
    { key: 'identity', name: 'Identity' },
    { key: 'organization', name: 'Organization' },
  ],
  assign: {
    login: 'identity',
    id: 'identity',
    department: 'organization',
    title: 'organization',
    employeeType: 'organization',
  },
  attrOrder: ['login', 'id', 'department', 'title', 'employeeType'],
  hidden: {},
};

/** The pane's own derivation, so the frame's blocks are the rung's blocks. */
const blocksWith = (department: string) =>
  buildAttributeBlocks(attributesWith(department), displayConfig, ruleReads, {
    filter: '',
    onlyRuleRead: false,
  });

/** How many attributes the frame shows, and how many a granting rule reads. */
const ATTRIBUTE_COUNT = attributesWith('Engineering').length;
const RULE_READ_COUNT = attributesWith('Engineering').filter(
  (item) => ruleReads[item.name]?.length,
).length;

/** No analysis has been asked for; the modal offers it. */
const notComputed: BlastRadiusReport = {
  status: 'not-computed',
  groups: [],
  rules: [],
  counts: { added: 0, removed: 0, notPredicted: 0, starts: 0, stops: 0, undetermined: 0 },
  cascades: [],
};

const noop = () => {};

/**
 * The pane's edit cells for one draft, in the shape `useProfileEdit` hands them
 * to the rung: Department is the value a reader moves, Title and Employee Type
 * are editable and untouched, Login is mastered by Workday, and User ID is a
 * system field. One builder, so the show and the reader scene cannot drift.
 *
 * @param draft - The Department value on screen right now.
 * @param baseline - The Department value Okta holds, which decides `dirty`.
 * @param onDepartmentChange - Where a keystroke in Department goes.
 */
const cellsFor = (
  draft: string,
  baseline: string,
  onDepartmentChange: (value: string) => void,
): Readonly<Record<string, AttributeEditCell>> => ({
  login: {
    name: 'login',
    editability: {
      editable: false,
      reason: 'account-mastered',
      explanation: 'Workday owns this attribute for this user, so Okta will not accept an edit.',
      source: 'Workday',
    },
    dirty: false,
  },
  department: {
    name: 'department',
    editability: { editable: true, control: 'text', required: false },
    draft,
    dirty: draft !== baseline,
    onChange: onDepartmentChange,
  },
  title: {
    name: 'title',
    editability: { editable: true, control: 'text', required: false },
    dirty: false,
    onChange: noop,
  },
  employeeType: {
    name: 'employeeType',
    editability: {
      editable: true,
      control: 'select',
      required: false,
      options: [
        { value: 'FULL_TIME', label: 'Full time' },
        { value: 'CONTRACTOR', label: 'Contractor' },
        { value: 'INTERN', label: 'Intern' },
      ],
    },
    dirty: false,
    onChange: noop,
  },
  id: {
    name: 'id',
    editability: {
      editable: false,
      reason: 'system',
      explanation: 'This is a system field, not a profile attribute, so it cannot be edited here.',
    },
    dirty: false,
  },
});

/** How many of the rows Edit turns into fields, counted from the cells themselves. */
const EDITABLE_COUNT = Object.values(cellsFor('Engineering', 'Engineering', noop)).filter(
  (cell) => cell.editability.editable,
).length;

/** How many rules read Department, counted from the map the chips are drawn from. */
const DEPARTMENT_RULE_COUNT = ruleReads.department?.length ?? 0;

/**
 * The rung's card. `UserDetailPanel` draws this box around the Profile pane and
 * `DetailSection` draws it around a checked rule, so both frames use it and
 * neither adds a second one inside.
 */
const CARD = 'rounded-md border border-neutral-200 bg-white';

/**
 * The Profile pane's card. `UserDetailPanel` clips it, so the rule between two
 * category blocks stops at the corner instead of crossing it. Nothing else is
 * added: the blocks sit straight on the card, as they do on the rung.
 */
const PANE_CARD = `${CARD} overflow-hidden`;

/** The gap between two cards on a rung, as the rung sets it. */
const RUNG = 'flex flex-col gap-(--sp-rung)';

/*
 * The linked-hover surface. `data-hot` on the wrapper drives three things:
 * the wrapped element's outline, the legend row's tint (its own class, below),
 * and the marker dot, which `Marker` renders as the wrapper's next sibling. That
 * last one is reached with a sibling variant rather than a prop, so the shell's
 * contract stays as it is; if `Marker` ever moves its dot, the dot simply stops
 * lighting and nothing else breaks. All three settle over `--dur-instant`, the
 * colour step, and collapse under reduced motion with every other transition.
 */
const LINKED_FRAME =
  'rounded-md outline outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:outline-primary/40 ' +
  '[&+span]:transition-shadow [&+span]:duration-(--dur-instant) [&[data-hot=true]+span]:ring-4 [&[data-hot=true]+span]:ring-primary/25';

const LINKED_ROW =
  '-mx-2 -my-1 block rounded-md px-2 py-1 transition-colors duration-(--dur-instant) ease-(--ease-standard) data-[hot=true]:bg-primary-light/60';

/**
 * One hot number per scene, shared by the frame side and the legend side.
 * Pointer enter and leave on either side set it; keyboard focus inside a frame
 * counts too, so a reader tabbing through a form sees the same row light.
 */
function useLinked() {
  const [hot, setHot] = useState<number | null>(null);
  const bind = useCallback(
    (n: number) => ({
      'data-hot': hot === n ? 'true' : 'false',
      onPointerEnter: () => setHot(n),
      onPointerLeave: () => setHot((current) => (current === n ? null : current)),
      onFocusCapture: () => setHot(n),
      onBlurCapture: () => setHot((current) => (current === n ? null : current)),
    }),
    [hot],
  );
  return bind;
}

type Bind = ReturnType<typeof useLinked>;

/** The frame side of a link: wraps the marked element. */
const Linked: React.FC<{ n: number; bind: Bind; children: React.ReactNode }> = ({
  n,
  bind,
  children,
}) => (
  <div {...bind(n)} className={LINKED_FRAME}>
    {children}
  </div>
);

/** The legend side of a link: wraps the sentence. */
const Row: React.FC<{ n: number; bind: Bind; children: React.ReactNode }> = ({
  n,
  bind,
  children,
}) => (
  <span {...bind(n)} className={LINKED_ROW}>
    {children}
  </span>
);

/* ------------------------------------------------------------------------ */
/* The pieces both the show and the scenes frame                             */
/* ------------------------------------------------------------------------ */

/** `1 field` / `3 fields`, the count the pane puts beside a block's name. */
const fieldCount = (count: number) => (count === 1 ? '1 field' : `${count} fields`);

/**
 * The category blocks of the Profile pane, exactly as `UserProfilePane` stacks
 * them: one section per block, the admin's name for it beside the number of
 * fields it holds, and a rule between blocks rather than a card around each.
 */
const ProfileBlocks: React.FC<{
  department: string;
  cells?: Readonly<Record<string, AttributeEditCell>>;
}> = ({ department, cells }) => (
  <div>
    {blocksWith(department).map((block) => (
      <section
        key={block.key}
        aria-label={block.name}
        className="border-t border-neutral-200 p-(--sp-card) first:border-t-0"
      >
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <Eyebrow>{block.name}</Eyebrow>
          <Badge variant="neutral">{fieldCount(block.attributes.length)}</Badge>
        </div>
        <UserProfileAttributeList
          attributes={block.attributes}
          layout={displayConfig.layout}
          showApiNames={displayConfig.showApiNames}
          showRuleChips={displayConfig.showRuleChips}
          ruleReads={ruleReads}
          cells={cells}
        />
      </section>
    ))}
  </div>
);

/**
 * One checked rule, in the card the rung's own qualification surface puts it
 * in: the rule's name over the report, with Clear in the header slot.
 *
 * The heading is drawn here rather than through the shared `DetailSection`,
 * whose heading is fixed at `<h2>`: inside a scene the rule name sits under the
 * scene's `<h3>`, so it takes the next rank down and the chapter's outline stays
 * in order. In the show, where there is no scene heading above it, the same
 * title renders as a plain label and the card carries its name for the
 * accessible tree instead. The styling is the section eyebrow either way.
 */
const CheckedRule: React.FC<{
  rule: MembershipRule;
  verdict: ReturnType<typeof assessRuleForUser>;
  user: OktaUser;
  /** A scene titles the card with a heading; the show labels it. */
  titled?: boolean;
  /** The header verb. Omitted, the card renders without one. */
  actions?: React.ReactNode;
  /** Whether the report is showing. Defaults to true. */
  open?: boolean;
}> = ({ rule, verdict, user, titled = false, actions, open = true }) => {
  const headingId = useId();
  const title = `Against rule: ${rule.name}`;
  return (
    <section
      className={`${CARD} px-4 py-3`}
      aria-labelledby={titled ? headingId : undefined}
      aria-label={titled ? undefined : title}
    >
      <div className="flex items-start justify-between gap-3">
        {titled ? (
          <h4
            id={headingId}
            className="min-w-0 text-xs font-semibold uppercase tracking-wide text-neutral-600"
            style={{ fontFamily: 'var(--font-heading)' }}
          >
            {title}
          </h4>
        ) : (
          <Eyebrow className="min-w-0">{title}</Eyebrow>
        )}
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      <div className="disclose mt-3" data-open={open ? 'true' : 'false'}>
        <div inert={!open || undefined}>
          <RuleUserReport
            verdict={verdict}
            user={user}
            groupContext={groupContext}
            resolveGroupName={resolveGroupName}
          />
        </div>
      </div>
    </section>
  );
};

/**
 * A checked rule the reader can put away. Clear folds the report and swaps the
 * verb for Check again, so the strip's own Clear can be tried without losing
 * the frame.
 */
const PokeableRule: React.FC<{
  rule: MembershipRule;
  verdict: ReturnType<typeof assessRuleForUser>;
}> = ({ rule, verdict }) => {
  const [open, setOpen] = useState(true);
  return (
    <CheckedRule
      rule={rule}
      verdict={verdict}
      user={amara}
      titled
      open={open}
      actions={
        <Button variant="ghost" size="sm" onClick={() => setOpen((value) => !value)}>
          {open ? 'Clear' : 'Check again'}
        </Button>
      }
    />
  );
};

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
      outro="Check membership asks the same question the other way round: pick a group, and the panel runs every rule that feeds it. If she is already in the group, or the group is owned by an app, it says that first."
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
