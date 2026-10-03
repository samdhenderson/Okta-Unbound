/**
 * The offer's phase machine: a change opens it, the countdown gathers it, a hold
 * pauses it, a quick flip-back or the panel arriving clears it, and Show here
 * hands the key over and clears.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  useHandoffOffer,
  OFFER_COUNTDOWN_MS,
  OFFER_TICK_MS,
  type HandoffOfferEntity,
  type UseHandoffOfferOptions,
} from './useHandoffOffer';

const ENG: HandoffOfferEntity = { key: '00gFAKEeng00001', name: 'engineering.all' };
const SALES: HandoffOfferEntity = { key: '00gFAKEsal00002', name: 'Sales-EMEA' };

/** Mounted with the Okta tab and the panel both on `ENG`. */
function setup(over: Partial<UseHandoffOfferOptions> = {}) {
  const onShowHere = vi.fn();
  const view = renderHook((props: UseHandoffOfferOptions) => useHandoffOffer(props), {
    initialProps: { oktaEntity: ENG, panelEntityKey: ENG.key, onShowHere, ...over },
  });
  const moveOktaTo = (oktaEntity: HandoffOfferEntity | null, panelEntityKey = ENG.key) =>
    view.rerender({ oktaEntity, panelEntityKey, onShowHere });
  return { ...view, onShowHere, moveOktaTo };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useHandoffOffer', () => {
  it('offers nothing for the entity the Okta tab is on at mount', () => {
    const { result } = setup({ panelEntityKey: null });
    expect(result.current.phase).toBe('none');
    expect(result.current.entity).toBeNull();
  });

  it('opens when the Okta tab moves to an entity the panel is not showing', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    expect(result.current.phase).toBe('open');
    expect(result.current.entity).toEqual(SALES);
    expect(result.current.remainingFraction).toBe(1);
  });

  it('does not open when the Okta tab leaves for no entity', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(null);
    expect(result.current.phase).toBe('none');
  });

  it('counts down in ticks and gathers at zero', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);

    act(() => vi.advanceTimersByTime(OFFER_COUNTDOWN_MS / 2));
    expect(result.current.phase).toBe('open');
    expect(result.current.remainingFraction).toBeCloseTo(0.5);

    act(() => vi.advanceTimersByTime(OFFER_COUNTDOWN_MS / 2));
    expect(result.current.phase).toBe('gathered');
    expect(result.current.remainingFraction).toBe(0);
    expect(result.current.entity).toEqual(SALES);
  });

  it('holds the countdown while paused and resumes where it stopped', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    act(() => vi.advanceTimersByTime(10 * OFFER_TICK_MS));
    act(() => result.current.setPaused(true));
    expect(result.current.paused).toBe(true);

    act(() => vi.advanceTimersByTime(OFFER_COUNTDOWN_MS * 2));
    expect(result.current.phase).toBe('open');
    expect(result.current.remainingFraction).toBeCloseTo(0.8);

    act(() => result.current.setPaused(false));
    act(() => vi.advanceTimersByTime(OFFER_COUNTDOWN_MS * 0.8));
    expect(result.current.phase).toBe('gathered');
  });

  it('closes with no chip on a quick flip-back to the panel’s entity', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    act(() => vi.advanceTimersByTime(OFFER_TICK_MS * 5));
    moveOktaTo(ENG);
    expect(result.current.phase).toBe('none');

    act(() => vi.advanceTimersByTime(OFFER_COUNTDOWN_MS));
    expect(result.current.phase).toBe('none');
  });

  it('restarts the countdown when the Okta tab moves on to a third entity', () => {
    const third: HandoffOfferEntity = { key: '00uFAKEjan00001', name: 'Jane Doe' };
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    act(() => vi.advanceTimersByTime(OFFER_COUNTDOWN_MS / 2));
    moveOktaTo(third);
    expect(result.current.entity).toEqual(third);
    expect(result.current.remainingFraction).toBe(1);
  });

  it('Show here hands the key to the caller and clears the offer', () => {
    const { result, moveOktaTo, onShowHere } = setup();
    moveOktaTo(SALES);
    act(() => vi.advanceTimersByTime(OFFER_COUNTDOWN_MS));
    expect(result.current.phase).toBe('gathered');

    act(() => result.current.showHere());
    expect(onShowHere).toHaveBeenCalledWith(SALES.key);
    expect(result.current.phase).toBe('none');
  });

  it('ends for good once the panel arrives at the offered entity by another route', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    moveOktaTo(SALES, SALES.key);
    expect(result.current.phase).toBe('none');

    moveOktaTo(SALES, ENG.key);
    expect(result.current.phase).toBe('none');
  });
});
