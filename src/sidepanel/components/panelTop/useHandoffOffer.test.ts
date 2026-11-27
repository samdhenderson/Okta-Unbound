/**
 * The offer's life: a change opens it, it stays open with no countdown, a quick
 * flip-back or the panel arriving clears it, a third entity replaces it, and Show
 * here hands the key over and clears.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  useHandoffOffer,
  type HandoffOfferEntity,
  type UseHandoffOfferOptions,
} from './useHandoffOffer';

const ENG: HandoffOfferEntity = { key: '00gFAKEeng00001', name: 'engineering.all' };
const SALES: HandoffOfferEntity = { key: '00gFAKEsal00002', name: 'Sales-EMEA' };

/** Long past the countdown the offer used to run, in ms. */
const A_MINUTE = 60_000;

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
  });

  it('does not open when the Okta tab leaves for no entity', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(null);
    expect(result.current.phase).toBe('none');
  });

  it('stays open with no countdown until it is acted on', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);

    act(() => vi.advanceTimersByTime(A_MINUTE));
    expect(result.current.phase).toBe('open');
    expect(result.current.entity).toEqual(SALES);
  });

  it('closes on a quick flip-back to the panel’s entity', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    moveOktaTo(ENG);
    expect(result.current.phase).toBe('none');

    act(() => vi.advanceTimersByTime(A_MINUTE));
    expect(result.current.phase).toBe('none');
  });

  it('offers the third entity when the Okta tab moves on again', () => {
    const third: HandoffOfferEntity = { key: '00uFAKEjan00001', name: 'Jane Doe' };
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    moveOktaTo(third);
    expect(result.current.phase).toBe('open');
    expect(result.current.entity).toEqual(third);
  });

  it('closes when the Okta tab leaves for no entity while it is open', () => {
    const { result, moveOktaTo } = setup();
    moveOktaTo(SALES);
    moveOktaTo(null);
    expect(result.current.phase).toBe('none');
  });

  it('Show here hands the key to the caller and clears the offer', () => {
    const { result, moveOktaTo, onShowHere } = setup();
    moveOktaTo(SALES);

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
