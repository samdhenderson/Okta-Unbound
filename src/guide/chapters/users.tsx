/**
 * @module guide/chapters/users
 * @description The Users chapter, and the exemplar every other chapter copies.
 *
 * Five scenes: search a person, read every group they are in and why, then the
 * three that look forward (`parts/userProfile`), which were a chapter of their
 * own until the contents went flat. Each scene is a real leaf component fed
 * fixtures, under the frame rule (`docs/guide.md`): nothing here, or anything
 * it imports, reaches the API, storage, or `chrome`.
 *
 * Nothing in a frame here wears chrome the panel does not wear, and neither of
 * this file's two frames wears a box: both lists are `ListRow` cards, which
 * the panel stands straight on the tab's canvas with `--sp-rung` between them,
 * so they stand straight on the page here too.
 *
 * Both frames are poke-able. The search field is the panel's own controlled
 * input, in the panel's own strip (`UsersListActionBar`), over a local filter of
 * the demo org, so typing narrows the list and the
 * count line answers for the page it is on, cap and all. The Groups pane's
 * disclosure is state in this file, so a reader opens a row the way they would
 * in the panel.
 *
 * The show runs the same journey in five poses: an empty field, "Ama" arriving
 * in it, the capped page of hits cascading, the Groups pane landing row by row
 * once she is opened, and the VPN row unfolding on the two rules that tie.
 * Every pose is the same leaf component the scenes below use, fed the same
 * fixtures; a beat only changes which props are live.
 */
import React, { useMemo, useState } from 'react';
import ChapterPage, { type ShowSpec } from '../shell/ChapterPage';
import Scene from '../shell/Scene';
import { CheckRulesScene, PasswordResetScene, ProfileEditsScene } from './parts/userProfile';
import { Marker } from '../shell/Callout';
import Assemble from '../show/Assemble';
import { useTyped } from '../show/useTyped';
import UserSearchBar from '../../sidepanel/components/users/UserSearchBar';
import UsersListActionBar from '../../sidepanel/components/users/UsersListActionBar';
import UserSearchResults from '../../sidepanel/components/users/UserSearchResults';
import GroupMembershipRow from '../../sidepanel/components/users/GroupMembershipRow';
import { EmptyState } from '../../sidepanel/components/shared';
import { userDisplayName } from '../../shared/utils/userDisplay';
import type { GroupMembership, MembershipRule, OktaUser } from '../../shared/types';
import { DEMO_COMPARISON_PAIR, demoUsers, demoUsersById } from '../../sidepanel/demo/users';
import { DEMO_ORIGIN } from '../../sidepanel/demo/org';

/** The person every scene follows: the demo org's staff engineer. */
const amara: OktaUser = demoUsersById.get(DEMO_COMPARISON_PAIR.left)!;

/** What the show types, and what the reader scene opens on. */
const TYPED_QUERY = 'Ama';

/** One page of search results, the size Okta's user search hands back capped. */
const PAGE_SIZE = 4;

/** Name and email, the fields a user search matches on. */
const haystack = (user: OktaUser): string =>
  `${userDisplayName(user)} ${user.profile.email ?? ''}`.toLowerCase();

/**
 * One search, answered from the demo org: the matches, capped at a page, and
 * whether the cap held anyone back. Both scenes and the show run this, so the
 * count line on screen is always about the rows beside it.
 */
function searchPage(query: string): { rows: OktaUser[]; total: number } {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return { rows: [], total: 0 };
  const all = demoUsers.filter((user) => haystack(user).includes(needle));
  return { rows: all.slice(0, PAGE_SIZE), total: all.length };
}

const typedPage = searchPage(TYPED_QUERY);

const rule = (id: string, name: string, conditionExpression: string): MembershipRule => ({
  id,
  name,
  status: 'ACTIVE',
  conditionExpression,
});

/** A rule put her here, and every clause of it checks out against her profile. */
const byRule: GroupMembership = {
  group: {
    id: '00gFAKE00000000000101',
    type: 'OKTA_GROUP',
    profile: { name: 'Engineering Staff', description: 'Everyone in Engineering' },
  },
  membershipType: 'RULE_BASED',
  attribution: 'exact',
  rules: [rule('0prFAKE00000000000101', 'Engineers', 'user.department == "Engineering"')],
};

/** Someone added her by hand. No rule targets this group. */
const byHand: GroupMembership = {
  group: {
    id: '00gFAKE00000000000102',
    type: 'OKTA_GROUP',
    profile: { name: 'Incident Commanders' },
  },
  membershipType: 'DIRECT',
  attribution: 'exact',
  rules: [],
};

/** Two rules could have put her here, and nothing on file separates them. */
const twoCandidates: GroupMembership = {
  group: { id: '00gFAKE00000000000103', type: 'OKTA_GROUP', profile: { name: 'VPN Access' } },
  membershipType: 'RULE_BASED',
  attribution: 'ambiguous',
  rules: [
    rule('0prFAKE00000000000102', 'Engineers get VPN', 'user.department == "Engineering"'),
    rule('0prFAKE00000000000103', 'Seattle gets VPN', 'user.city == "Seattle"'),
  ],
};

/** The application owns this membership; Okta only mirrors it. */
const byApp: GroupMembership = {
  group: { id: '00gFAKE00000000000104', type: 'APP_GROUP', profile: { name: 'GitHub Enterprise' } },
  membershipType: 'RULE_BASED',
  attribution: 'exact',
  rules: [],
};

const memberships = [byRule, byHand, twoCandidates, byApp];

const noop = () => {};

/** Props for {@link SearchStrip}. */
interface SearchStripProps {
  /** The text in the field. */
  query: string;
  /** Called with the new text on every keystroke. */
  onChange: (query: string) => void;
  /** Empties the field. */
  onClear: () => void;
}

/**
 * The search rung's strip as the panel draws it: the field in the band's sub-row
 * and, above it, the one verb, which opens the report of who was refused or
 * locked out today. That page reads the System Log, which the guide never does,
 * so here the verb goes nowhere. Not docked: the guide's page has no header to
 * dock under.
 */
const SearchStrip: React.FC<SearchStripProps> = ({ query, onChange, onClear }) => (
  <UsersListActionBar
    sticky={false}
    onOpenReport={noop}
    search={
      <UserSearchBar
        searchQuery={query}
        onSearchChange={onChange}
        onClear={onClear}
        isSearching={false}
        showClearButton={query.length > 0}
      />
    }
  />
);

/* ------------------------------------------------------------------------ */
/* The show                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * The show's hits, under ids of their own. `UserSearchResults` derives each
 * row's name id from `user.id`, and the reader's search scene is on the page
 * while the show's hits cascade in; two rows sharing one DOM id would break the
 * `aria-describedby` that ties a row's button to its name. The show selects
 * nobody, so the id is only a key and a DOM id here.
 */
const showHits: OktaUser[] = typedPage.rows.map((user) => ({ ...user, id: `show-${user.id}` }));

/**
 * The search rung, as the show poses it. The field is the panel's own
 * controlled input fed a string that arrives one character at a time from the
 * beat that types; the page of hits mounts on the next beat and cascades the
 * way it does in the panel, the list's own stagger doing the landing.
 */
const SearchPose: React.FC<{ beat: number }> = ({ beat }) => {
  const query = useTyped(TYPED_QUERY, beat >= 1);
  return (
    <div className="space-y-(--sp-rung)">
      <SearchStrip query={query} onChange={noop} onClear={noop} />
      {beat >= 2 ? (
        <UserSearchResults
          results={showHits}
          truncated={typedPage.total > showHits.length}
          onSelectUser={noop}
        />
      ) : null}
    </div>
  );
};

/**
 * The Groups pane after she is opened: four rows land one at a time, then the
 * VPN row unfolds on the last beat. `Assemble` indexes its direct children, and
 * each `GroupMembershipRow` is one, so the rows cascade with no wrapper around
 * them. The disclosure is a prop, so the beat is the only state and the row
 * animates its own opening.
 */
const GroupsPose: React.FC<{ beat: number }> = ({ beat }) => (
  <Assemble className="space-y-(--sp-rung)">
    {memberships.map((membership) => (
      <GroupMembershipRow
        key={membership.group.id}
        membership={membership}
        user={amara}
        isCurrentGroup={false}
        expanded={beat >= 4 && membership.group.id === twoCandidates.group.id}
        onToggle={noop}
        oktaOrigin={DEMO_ORIGIN}
        proofEnabled={false}
        onProve={noop}
      />
    ))}
  </Assemble>
);

/**
 * Five beats, holds summing to ten tells (five seconds). Every figure a caption
 * quotes is read from the same search the frame renders, so the words and the
 * count line cannot disagree. The frame's floor is the height of the last pose,
 * four rows with the VPN row open on two rule cards, so no beat moves the
 * frame. Opening a person replaces the search with her Groups pane, the way it
 * does in the panel.
 */
const SHOW: ShowSpec = {
  stageLabel: 'Users',
  minHeight: 640,
  beats: [
    { caption: 'Start with the person. The field takes a name, a login or an email.', hold: 2 },
    { caption: 'Three letters are enough.', hold: 2 },
    {
      caption: `${typedPage.total} people matched. The line says these ${showHits.length} are one page, not the total.`,
      hold: 3,
    },
    { caption: 'Open her, and every group she is in says what put her there.', hold: 3 },
    {
      caption:
        'Two rules could have put her in VPN Access. The panel names both rather than picking one.',
    },
  ],
  render: (beat) => (beat >= 3 ? <GroupsPose beat={beat} /> : <SearchPose beat={beat} />),
};

/* ------------------------------------------------------------------------ */
/* The scenes                                                                */
/* ------------------------------------------------------------------------ */

/**
 * The search rung, poke-able: the panel's field over a local filter of the demo
 * org. Clearing the field puts the panel's own pre-search empty state back, so
 * the frame shows what a reader sees before they have typed anything.
 */
const SearchScene: React.FC = () => {
  const [query, setQuery] = useState(TYPED_QUERY);
  const page = useMemo(() => searchPage(query), [query]);
  return (
    <div className="space-y-(--sp-rung)">
      <Marker n={1}>
        <SearchStrip query={query} onChange={setQuery} onClear={() => setQuery('')} />
      </Marker>
      {page.rows.length > 0 ? (
        <Marker n={2} align="top">
          <UserSearchResults
            results={page.rows}
            truncated={page.total > page.rows.length}
            onSelectUser={noop}
          />
        </Marker>
      ) : query.trim().length === 0 ? (
        <EmptyState
          icon="user"
          title="User Membership Tracing"
          description="Search for users to analyze their group memberships and understand why they're in specific groups"
        />
      ) : null}
    </div>
  );
};

/** The Groups pane, poke-able: four memberships, four reasons, one per row. */
const GroupsScene: React.FC = () => {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (groupId: string) => setOpen((current) => (current === groupId ? null : groupId));
  return (
    <div className="space-y-(--sp-rung)">
      {memberships.map((membership, index) => (
        <Marker key={membership.group.id} n={index + 1} align="top">
          <GroupMembershipRow
            membership={membership}
            user={amara}
            isCurrentGroup={false}
            expanded={open === membership.group.id}
            onToggle={toggle}
            oktaOrigin={DEMO_ORIGIN}
            proofEnabled={false}
            onProve={noop}
          />
        </Marker>
      ))}
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* The chapter                                                               */
/* ------------------------------------------------------------------------ */

const UsersChapter: React.FC = () => (
  <ChapterPage id="users" show={SHOW}>
    <Scene
      title="Search"
      intro={`Most questions about access start with a person. The Users tab takes you from a name to every group they are in, and for each one, what put them there. Type any part of a name, a login or an email: the field below searches a demo org of ${demoUsers.length} people.`}
      legend={[
        {
          text: 'The strip. The list narrows on every keystroke in the field, and the clear button empties it and puts the starting screen back. View refusals and lockouts, above the field, opens a page of who was refused at sign-in or MFA, or locked out, across the org today.',
        },
        {
          text: 'One page of matches. The line above the rows counts what is on screen and says when Okta held the rest back, so a page is never passed off as a total. Each row carries the account status, so a deprovisioned person never reads as an active one.',
        },
      ]}
      minHeight={320}
    >
      <SearchScene />
    </Scene>

    <Scene
      title="Memberships"
      intro="Open a person and the Groups pane lists every membership with one badge and one source line. Click a row to open its evidence."
      legend={[
        {
          text: 'Rule on Engineering Staff: one rule names her, and every clause of its condition holds against her profile today.',
        },
        {
          text: 'Direct on Incident Commanders: someone added her by hand, and no rule targets this group.',
        },
        {
          text: 'Rule · 2 on VPN Access: two rules could have done it and nothing on file separates them, so the panel lists both rather than picking one. Open the row to read the pair.',
        },
        {
          text: 'App on GitHub Enterprise: the application owns this roster and Okta mirrors it, so there is no rule to name.',
        },
      ]}
      outro="An open row gives you the rule's condition checked clause by clause against the person, any apps the group also grants, and a link to the group in Okta. Where two rules tie, the row offers to ask Okta directly: one request, and the deduction is replaced by Okta's own answer."
      minHeight={280}
    >
      <GroupsScene />
    </Scene>

    <CheckRulesScene />

    <ProfileEditsScene />

    <PasswordResetScene />
  </ChapterPage>
);

export default UsersChapter;
