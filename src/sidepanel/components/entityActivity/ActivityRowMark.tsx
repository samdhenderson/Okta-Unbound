/**
 * @module sidepanel/components/entityActivity/ActivityRowMark
 * @description The 16px mark column of an Activity row, which carries its rank without paint
 * alone: the alert glyph for a refusal, a bar down the row's edge for a notable event, the
 * kind's glyph otherwise.
 *
 * @remarks
 * - The bar is absolutely positioned: put the mark inside a `relative` row. Rank is also said in
 *   words (the row's accessible name starts `Refused.` or `Notable.`), so the mark is decorative.
 *
 * @see docs/activity.md
 */
import React from 'react';
import Icon, { type IconType } from '../shared/Icon';
import type { ActivityKind } from '../../activity/activitySentences';
import type { RowRank } from './activityRow';

/** The glyph per kind. */
const KIND_ICON: Record<ActivityKind, IconType> = {
  membership: 'users',
  access: 'app',
  lifecycle: 'bolt',
  account: 'user',
  factors: 'shield',
  signin: 'key',
  settings: 'settings',
  rules: 'filter',
  policies: 'lock',
  other: 'list',
};

/** Props for {@link ActivityRowMark}. */
export interface ActivityRowMarkProps {
  rank: RowRank;
  kind: ActivityKind;
  /** A one-line row centres its glyph instead of sitting under the first line. */
  compact?: boolean;
}

/** The mark column. */
const ActivityRowMark: React.FC<ActivityRowMarkProps> = ({ rank, kind, compact = false }) => (
  <>
    {rank === 'notable' && (
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-neutral-900" />
    )}
    <span className={`flex w-4 shrink-0 justify-center ${compact ? '' : 'pt-0.5'}`}>
      {rank === 'refused' ? (
        <Icon type="alert" size="sm" className="text-danger" />
      ) : (
        <Icon
          type={KIND_ICON[kind]}
          size="sm"
          className={rank === 'routine' ? 'text-neutral-500' : 'text-neutral-600'}
        />
      )}
    </span>
  </>
);

export default React.memo(ActivityRowMark);
