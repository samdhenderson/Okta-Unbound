import React from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OktaIntentProvider, useOktaIntent, usePointingAtOkta } from './OktaIntentContext';

/** One Okta action: a real control wearing the intent handlers. */
const Action: React.FC<{ label: string }> = ({ label }) => {
  const intent = useOktaIntent();
  return (
    <a href="#okta" {...intent}>
      {label}
    </a>
  );
};

/** States the flag in text, the way the panel-top mark reads it. */
const Flag: React.FC = () => <output>{usePointingAtOkta() ? 'ring' : 'u'}</output>;

const renderTree = (actions: string[]) =>
  render(
    <OktaIntentProvider>
      {actions.map((label) => (
        <Action key={label} label={label} />
      ))}
      <Flag />
    </OktaIntentProvider>,
  );

describe('OktaIntentContext', () => {
  it('is pointing while an action is hovered, and not after the pointer leaves', () => {
    renderTree(['Open in Okta']);
    const link = screen.getByRole('link', { name: 'Open in Okta' });
    expect(screen.getByRole('status')).toHaveTextContent('u');
    fireEvent.pointerEnter(link);
    expect(screen.getByRole('status')).toHaveTextContent('ring');
    fireEvent.pointerLeave(link);
    expect(screen.getByRole('status')).toHaveTextContent('u');
  });

  it('is pointing while an action has focus, even after the pointer leaves it', () => {
    renderTree(['Open in Okta']);
    const link = screen.getByRole('link', { name: 'Open in Okta' });
    act(() => link.focus());
    fireEvent.pointerEnter(link);
    fireEvent.pointerLeave(link);
    expect(screen.getByRole('status')).toHaveTextContent('ring');
    act(() => link.blur());
    expect(screen.getByRole('status')).toHaveTextContent('u');
  });

  it('keeps pointing while any one of two overlapping sources is active', () => {
    renderTree(['Sign in', 'Reconnect']);
    const a = screen.getByRole('link', { name: 'Sign in' });
    const b = screen.getByRole('link', { name: 'Reconnect' });
    fireEvent.pointerEnter(a);
    act(() => b.focus());
    fireEvent.pointerLeave(a);
    expect(screen.getByRole('status')).toHaveTextContent('ring');
  });

  it('clears a source that unmounts while pointed at', () => {
    const { rerender } = renderTree(['Open in new tab']);
    fireEvent.pointerEnter(screen.getByRole('link', { name: 'Open in new tab' }));
    expect(screen.getByRole('status')).toHaveTextContent('ring');
    rerender(
      <OktaIntentProvider>
        <Flag />
      </OktaIntentProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('u');
  });

  it('does nothing without a provider', () => {
    const { result } = renderHook(() => ({ intent: useOktaIntent(), on: usePointingAtOkta() }));
    act(() => result.current.intent.onPointerEnter());
    expect(result.current.on).toBe(false);
  });
});
