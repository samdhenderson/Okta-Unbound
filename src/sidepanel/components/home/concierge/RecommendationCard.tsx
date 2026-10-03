/**
 * @module sidepanel/components/home/concierge/RecommendationCard
 * @description One of the concierge's questions: what it asks, and either what
 * it will spend or what the reader still chooses. The whole row is the button.
 */
import React, { useId } from 'react';
import Icon, { type IconType } from '../../shared/Icon';
import ListRow from '../../shared/ListRow';
import StretchedButton from '../../shared/StretchedButton';

/** Props for {@link RecommendationCard}. */
export interface RecommendationCardProps {
  /** The question, or the pin, in words. */
  text: string;
  /** What it will spend, or what is left to choose. */
  how: string;
  /** Its glyph. */
  icon: IconType;
  /** Choose it. */
  onChoose: () => void;
}

/**
 * Render the card.
 *
 * @param props - See {@link RecommendationCardProps}.
 */
const RecommendationCard: React.FC<RecommendationCardProps> = ({ text, how, icon, onChoose }) => {
  const howId = useId();
  return (
    <ListRow className="relative">
      <StretchedButton label={text} describedBy={howId} onClick={onChoose} />
      <div className="flex items-center gap-3 min-w-0">
        <span
          aria-hidden="true"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-light text-primary-text"
        >
          <Icon type={icon} size="md" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-neutral-900">{text}</p>
          <p id={howId} className="text-xs text-neutral-600">
            {how}
          </p>
        </div>
        <Icon type="chevron-right" size="sm" className="shrink-0 text-neutral-400" />
      </div>
    </ListRow>
  );
};

export default RecommendationCard;
