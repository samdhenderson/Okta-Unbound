/**
 * @module guide/chapters/groups/Verbs
 * @description The Groups chapter's verbs scene body: the action strip and the add-member dialog it opens inside the frame.
 * @see docs/guide.md
 */
import React, { useMemo, useState } from 'react';
import { Marker } from '../../shell/Callout';
import {
  ActionBar,
  Button,
  Eyebrow,
  type ActionDescriptor,
} from '../../../sidepanel/components/shared';
import AddGroupMemberModal from '../../../sidepanel/components/groups/detail/AddGroupMemberModal';
import type { OktaUser } from '../../../shared/types';
import { demoUsers } from '../../../sidepanel/demo/users';
import { userDisplayName } from '../../../shared/utils/userDisplay';
import { engineering, noop } from './fixtures';
import { HotTarget } from './hot';

/** The verbs scene: the strip, and the add-member dialog it opens inside the frame. */
export const Verbs: React.FC = () => {
  const [adding, setAdding] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [addPick, setAddPick] = useState<OktaUser | null>(null);
  const close = () => setAdding(false);

  const addResults = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return [];
    return demoUsers
      .filter((u) => `${userDisplayName(u)} ${u.profile.email}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [addQuery]);

  const actions: ActionDescriptor[] = [
    {
      id: 'add-member',
      label: 'Add',
      icon: 'plus',
      variant: 'primary',
      onClick: () => setAdding(true),
      title: 'Add a member to this group',
    },
    {
      id: 'compare',
      label: 'Compare',
      icon: 'users',
      priority: 'flex',
      onClick: noop,
      title: 'Compare this group with another group',
    },
    {
      id: 'why-not-member',
      label: 'Check user',
      icon: 'search',
      priority: 'flex',
      onClick: noop,
      title: 'Pick a user and see whether the rules feeding this group qualify them',
    },
    {
      id: 'export-members',
      label: 'Export members',
      icon: 'download',
      priority: 'tier',
      onClick: noop,
      title: "Export this group's members from the Export tab",
    },
  ];

  return (
    <>
      <Marker n={1} align="top">
        <HotTarget n={1}>
          <ActionBar
            ariaLabel={`Actions for ${engineering.name}`}
            sticky={false}
            actions={actions}
            expansion={
              /* The tier's own two levels of spacing, as `GroupActionBar`
                 nests them: `--sp-rung` between blocks, `--sp-field` inside
                 one. */
              <div className="space-y-(--sp-rung)">
                <div className="space-y-(--sp-field)">
                  <div className="flex items-center justify-between gap-2">
                    <Eyebrow>Automated intake</Eyebrow>
                    <span className="text-xs text-neutral-600">Asks to confirm</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-(--sp-field)">
                    <span className="text-xs text-danger-text">
                      Memberships a rule grants outlive the rule
                    </span>
                    <Button variant="secondary" size="sm" icon="plus" onClick={noop}>
                      Create feeding rule
                    </Button>
                  </div>
                </div>
              </div>
            }
          />
        </HotTarget>
      </Marker>
      <AddGroupMemberModal
        isOpen={adding}
        groupName={engineering.name}
        addQuery={addQuery}
        onAddQueryChange={setAddQuery}
        addResults={addResults}
        isSearchingToAdd={false}
        selectedUser={addPick}
        onSelectUser={setAddPick}
        onClearSelectedUser={() => setAddPick(null)}
        isAddingMember={false}
        onClose={close}
        onConfirm={close}
      />
    </>
  );
};
