/**
 * @module sidepanel/components/shared/BrandMark
 * @description The Unbound mark, bound to its rules: 18 keys that rest as a **U** and roll into
 * a ring whenever the mark is in motion. Product code renders this rather than `KeyMark`.
 *
 * @remarks
 * - Give it a `role` and a `state`; the rules (`brandMarkRules`) pick the formation and colour.
 *   At rest it is the U. Syncing, loading, processing, detecting and throttled are the ring,
 *   rolling or rippling. No Okta tab is the dot, pulled in from the ring. Determinate progress is
 *   the ring with lit keys.
 * - `shape="ring"` makes the still ring the rest shape instead: the small icon on an action that
 *   opens an Okta tab.
 * - Motion is withheld below 24px, under `prefers-reduced-motion`, under an ancestor's
 *   `data-motion="off"`, and when `still` is set. A still mark shows the still form of its shape
 *   (the U, the ring, or the dot) and keeps its colour.
 */
import React, { useCallback, useEffect, useState } from 'react';
import IconButton from './IconButton';
import KeyMark from './KeyMark';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  type MarkRole,
  type MarkStates,
  type MarkTone,
  resolveMark,
  stillFormation,
} from './brandMarkRules';

/** Named sizes: `icon` 16px, `inline` 20px, `action` 28px, `masthead` 34px, `seal` 40px. */
export type BrandMarkSize = 'icon' | 'inline' | 'action' | 'masthead' | 'seal';

/** The rest shape: the U (the brand), or the ring (an action that opens an Okta tab). */
export type BrandMarkShape = 'u' | 'ring';

/** The rest colourway: ink, primary, or white for a primary or dark surface. */
export type BrandMarkColorway = 'ink' | 'primary' | 'inverse';

/** Optical offset in px: `-1` when the mark leads a text column. */
export type BrandMarkNudge = -1 | 0 | 1;

interface BrandMarkCommonProps {
  /** The rest shape. Defaults to `u`; `ring` is the still Okta-action icon. */
  shape?: BrandMarkShape;
  /** Determinate progress, 0–1, for `progress` (loading) and `activity` (processing). */
  value?: number | null;
  /** Overrides the role's default size. */
  size?: BrandMarkSize;
  /** The colour at rest. A status tone (failed, throttled…) overrides it. Defaults to `ink`. */
  colorway?: BrandMarkColorway;
  /** Optical px offset; `-1` lines the mark up with a text column. */
  nudge?: BrandMarkNudge;
  /** Forces the still mark: colour, shape and the dot only, no motion. */
  still?: boolean;
  /**
   * Hides the mark from assistive technology, for a mark beside text that
   * already says what it means (an icon in a labelled control).
   */
  decorative?: boolean;
  /** Extra classes on the outermost element (layout only). */
  className?: string;
}

/** Passing `onClick` makes the mark a button, which then needs an accessible name. */
type BrandMarkClickProps =
  | {
      /** Makes the mark a button. */
      onClick?: undefined;
      /**
       * Accessible name. Without `onClick` the mark is an image named "Unbound" unless this is
       * set.
       */
      ariaLabel?: string;
    }
  | {
      /** Makes the mark a button. */
      onClick: () => void;
      /** Accessible name; required with `onClick`. */
      ariaLabel: string;
    };

/** One role with its own state list; omitted, the mark is the seal at rest. */
type BrandMarkRoleProps =
  | { role?: undefined; state?: undefined }
  | {
      [R in MarkRole]: {
        /** What the mark reports: `seal`, `action`, `progress`, `activity` or `empty`. */
        role: R;
        /** The role's current state. Absent rests on the rest shape. */
        state?: MarkStates[R];
      };
    }[MarkRole];

/** Props for {@link BrandMark}. */
export type BrandMarkProps = BrandMarkRoleProps & BrandMarkCommonProps & BrandMarkClickProps;

const sizeClasses: Record<BrandMarkSize, string> = {
  icon: 'size-4',
  inline: 'size-5',
  action: 'size-7',
  masthead: 'size-8.5',
  seal: 'size-10',
};

const SIZE_PX: Record<BrandMarkSize, number> = {
  icon: 16,
  inline: 20,
  action: 28,
  masthead: 34,
  seal: 40,
};

const ROLE_SIZE: Record<MarkRole, BrandMarkSize> = {
  seal: 'seal',
  action: 'action',
  progress: 'seal',
  activity: 'action',
  empty: 'seal',
};

const toneClasses: Record<MarkTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  muted: 'text-neutral-400',
};

const colorwayClasses: Record<BrandMarkColorway, string> = {
  ink: 'text-neutral-900',
  primary: 'text-primary',
  inverse: 'text-white',
};

const nudgeClasses: Record<BrandMarkNudge, string> = {
  [-1]: '-translate-x-px',
  0: '',
  1: 'translate-x-px',
};

/** Below this size the mark never animates. */
const MIN_ANIMATED_PX = 24;

/** How long `synced` shows green before the rest colour, ms. A dwell, not a transition. */
const FLASH_MS = 1500;

/** True for {@link FLASH_MS} after `state` becomes `synced`. */
function useSyncedFlash(state: string | undefined): boolean {
  const [seen, setSeen] = useState(state);
  const [flash, setFlash] = useState(false);
  // Adjusted during render, so the green lands on the frame the state turns `synced`.
  if (seen !== state) {
    setSeen(state);
    setFlash(state === 'synced');
  }
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(false), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  return flash;
}

/**
 * The rule-bound Unbound mark. Without `onClick` it is an image named
 * "Unbound" (or `ariaLabel`), or hidden when `decorative`. With `onClick` it is
 * an icon button named by `ariaLabel` that turns brand on hover.
 */
const BrandMark: React.FC<BrandMarkProps> = (props) => {
  const role: MarkRole = props.role ?? 'seal';
  const { state, value, shape = 'u', colorway = 'ink', nudge = 0, className = '' } = props;
  const size = props.size ?? ROLE_SIZE[role];
  const reduced = useReducedMotion();
  // Storybook (and any host) can withhold motion with an ancestor's `data-motion="off"`.
  const [motionOff, setMotionOff] = useState(false);
  const wrapRef = useCallback((el: Element | null) => {
    if (el) setMotionOff(el.closest('[data-motion="off"]') != null);
  }, []);
  const flash = useSyncedFlash(state);

  const still = reduced || motionOff || props.still === true || SIZE_PX[size] < MIN_ANIMATED_PX;
  const rule = resolveMark(role, state, value, shape === 'ring' ? 'logo' : 'u');
  const formation = still ? stillFormation(rule.formation) : rule.formation;
  const params = still ? undefined : rule.params;

  const interactive = props.onClick != null && state !== 'offline';
  const tone = rule.flash && !flash ? null : rule.tone;
  const color = tone
    ? toneClasses[tone]
    : `${colorwayClasses[colorway]} ${interactive && colorway === 'ink' ? 'group-hover:text-primary' : ''}`;

  const named = !props.onClick && !props.decorative;
  const mark = (
    <span
      ref={wrapRef}
      role={named ? 'img' : undefined}
      aria-label={named ? (props.ariaLabel ?? 'Unbound') : undefined}
      aria-hidden={props.decorative ? true : undefined}
      className={`relative inline-flex shrink-0 overflow-visible ${sizeClasses[size]} ${nudgeClasses[nudge]} ${props.onClick ? '' : className}`}
    >
      <KeyMark
        formation={formation}
        params={params}
        lit={rule.lit}
        snap={still}
        className={`size-full ${color}`}
      />
    </span>
  );

  if (!props.onClick) return mark;

  return (
    <IconButton
      variant="bare"
      label={props.ariaLabel}
      title={interactive ? props.ariaLabel : undefined}
      onClick={interactive ? props.onClick : undefined}
      disabled={!interactive}
      className={`group shrink-0 overflow-visible ${className}`}
    >
      {mark}
    </IconButton>
  );
};

export default BrandMark;
