/**
 * @module guide/shell/FitBox
 * @description The box a frame is fitted into.
 *
 * Wraps a `Stage` in the element `useFitToView` measures. The box takes
 * whatever height its band gives it; the frame inside is drawn at whatever
 * scale makes it whole there. With no height imposed (a narrow page, where
 * the bands stack and flow) the box is exactly the frame's height and the
 * scale stays 1, so this costs nothing until it is needed.
 */
import React from 'react';
import { useFitToView } from './useFitToView';

export interface FitBoxProps {
  /** Layout for the box itself: how wide it is and how it sits in its band. */
  className?: string;
  /**
   * Where the contents sit in the box, and the point they shrink toward.
   * `start` keeps the leading edge still, so a column fitted this way holds
   * the same axis as the prose above it however far it is scaled down.
   * Defaults to `center`, which is what a frame wants.
   */
  align?: 'center' | 'start';
  /** The frame. One element. */
  children: React.ReactNode;
}

const FitBox: React.FC<FitBoxProps> = ({ className, align = 'center', children }) => {
  const ref = useFitToView();
  return (
    <div
      ref={ref}
      className={`guide-fit ${align === 'start' ? 'guide-fit-start ' : ''}${className ?? ''}`}
    >
      <div className="guide-fit-inner">{children}</div>
    </div>
  );
};

export default FitBox;
