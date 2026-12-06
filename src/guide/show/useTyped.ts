/**
 * @module guide/show/useTyped
 * @description A string that arrives one character at a time.
 *
 * @remarks
 * - A value producer for a real input. The beat that "types" a query renders the same
 *   controlled field the panel uses and feeds it this value, so the field's own look, clear
 *   button and spinner all behave.
 * - One character per `--dur-quick`. Under the motion gate the whole string is there at once.
 *
 * @see docs/motion.md
 */
import { useEffect, useState } from 'react';
import { useReducedMotion } from '../../sidepanel/hooks/useReducedMotion';
import { motionAvailable, readDurToken } from './motion';

/**
 * The typed prefix of `text` so far. Starts typing when `live` turns true
 * and never rewinds; a `text` change restarts from the beginning.
 */
export function useTyped(text: string, live: boolean): string {
  const reduced = useReducedMotion();
  const animates = !reduced && motionAvailable();
  const [shown, setShown] = useState(0);

  // A new string starts over. Adjusted during render, not in an effect, so
  // the first frame of the new string is already its first character.
  const [seen, setSeen] = useState(text);
  if (text !== seen) {
    setSeen(text);
    setShown(0);
  }

  useEffect(() => {
    if (!live || !animates) return;
    const step = readDurToken('--dur-quick');
    let count = 0;
    const id = window.setInterval(() => {
      count += 1;
      setShown(count);
      if (count >= text.length) window.clearInterval(id);
    }, step);
    return () => window.clearInterval(id);
  }, [text, live, animates]);

  if (!live) return '';
  return animates ? text.slice(0, shown) : text;
}
