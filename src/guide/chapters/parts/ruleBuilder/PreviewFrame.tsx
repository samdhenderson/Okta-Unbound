/**
 * @module guide/chapters/parts/ruleBuilder/PreviewFrame
 * @description The preview frame of the Rules chapter's builder scenes: the rung's preview section
 * over a finished group walk.
 * @see docs/guide.md
 */
import React, { useState } from 'react';
import { Marker } from '../../../shell/Callout';
import { DetailSection, FilterPill } from '../../../../sidepanel/components/shared';
import RulePreviewBody from '../../../../sidepanel/components/rules/builder/preview/RulePreviewBody';
import { SECTION_DESCRIPTION } from '../../../../sidepanel/components/rules/builder/preview/previewCopy';
import {
  GITHUB_EXPRESSION,
  githubImpact,
  nameGroup,
  pinnedPeople,
  pinnedVerdict,
  type PinnedKey,
} from '../ruleBuilderFixtures';
import { scopeView } from './previewScope';

const noop = () => {};

/** The person switch above the pinned check. */
const PersonPicker: React.FC<{ person: PinnedKey; onPick: (key: PinnedKey) => void }> = ({
  person,
  onPick,
}) => (
  <div className="flex items-center gap-2" role="group" aria-label="Check against">
    <span className="text-xs font-medium text-neutral-600">Check against</span>
    {(Object.keys(pinnedPeople) as PinnedKey[]).map((key) => (
      <FilterPill key={key} active={person === key} onClick={() => onPick(key)}>
        {pinnedPeople[key].profile.firstName}
      </FilterPill>
    ))}
  </div>
);

/** The preview section, as the rung draws it, over a finished walk of one demo group. */
export const PreviewFrame: React.FC = () => {
  const [person, setPerson] = useState<PinnedKey>('engineer');
  return (
    <div className="flex flex-col gap-(--sp-rung)">
      <PersonPicker person={person} onPick={setPerson} />
      <Marker n={1} align="top">
        <DetailSection title="Who this would catch" description={SECTION_DESCRIPTION}>
          <RulePreviewBody
            view={scopeView}
            impact={githubImpact}
            pinned={pinnedVerdict(person, GITHUB_EXPRESSION)}
            onRun={noop}
            onPickScope={noop}
            onWalkScope={noop}
            onClearScope={noop}
            onCancel={noop}
            onCheckPinned={noop}
            resolveGroupName={nameGroup}
          />
        </DetailSection>
      </Marker>
    </div>
  );
};
