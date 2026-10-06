import { describe, expect, it, vi } from 'vitest';
import type React from 'react';
import { guardDragStart, isDragFromField } from './dragGuard';

/** A minimal `dragstart` stand-in: the guard reads `target` and calls `preventDefault`. */
function dragEvent(target: EventTarget | null) {
  return { target, preventDefault: vi.fn() } as unknown as React.DragEvent<HTMLDivElement> & {
    preventDefault: ReturnType<typeof vi.fn>;
  };
}

function row(): { root: HTMLDivElement; input: HTMLInputElement; label: HTMLSpanElement } {
  const root = document.createElement('div');
  const input = document.createElement('input');
  const label = document.createElement('span');
  label.textContent = 'department';
  root.append(label, input);
  return { root, input, label };
}

describe('isDragFromField', () => {
  it('is true for a field and anything inside one', () => {
    const { input } = row();
    expect(isDragFromField(input)).toBe(true);
    const select = document.createElement('select');
    const option = document.createElement('option');
    select.append(option);
    expect(isDragFromField(option)).toBe(true);
    expect(isDragFromField(document.createElement('textarea'))).toBe(true);
  });

  it('is false for the row around the field', () => {
    const { root, label } = row();
    expect(isDragFromField(root)).toBe(false);
    expect(isDragFromField(label)).toBe(false);
  });

  it('resolves a text node to its parent element', () => {
    const { label } = row();
    expect(isDragFromField(label.firstChild)).toBe(false);
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    editable.textContent = 'note';
    expect(isDragFromField(editable.firstChild)).toBe(true);
  });

  it('is false for no target', () => {
    expect(isDragFromField(null)).toBe(false);
  });
});

describe('guardDragStart', () => {
  it('cancels a drag from a field without calling the handler', () => {
    const handler = vi.fn();
    const event = dragEvent(row().input);
    guardDragStart(handler)(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it('passes any other drag through untouched', () => {
    const handler = vi.fn();
    const event = dragEvent(row().label);
    guardDragStart(handler)(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledWith(event);
  });
});
