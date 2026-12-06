/**
 * @module sidepanel/components/shared/CopyButton
 * @description Copy-to-clipboard button. It briefly confirms the copy by swapping its icon
 * and label.
 *
 * @remarks
 * - The text comes from `getText()` on click, so a large list is built only when copied.
 * - Clipboard failures (blocked permissions or an insecure context) fail silently and do
 *   not throw.
 *
 * @see docs/components.md
 */
import React from 'react';
import Button, { type ButtonVariant, type ButtonSize } from './Button';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';

interface CopyButtonProps {
  /** Text to copy, computed lazily on click so large lists aren't built until needed. */
  getText: () => string;
  /** Idle label, e.g. "Copy all". */
  label: string;
  /** Label shown briefly after a successful copy. */
  copiedLabel?: string;
  disabled?: boolean;
  title?: string;
  /**
   * Idle-state button variant. The confirmed state always uses `success`.
   * Defaults to `secondary`.
   */
  variant?: ButtonVariant;
  /** Button size passed through to {@link Button}. Defaults to `sm`. */
  size?: ButtonSize;
  className?: string;
  /**
   * Called once a copy has landed on the clipboard, not on a refused one. Lets a surface
   * holding a one-time value know it is safe to let go of.
   */
  onCopied?: () => void;
}

/**
 * A copy-to-clipboard button that briefly confirms the copy by swapping its icon and label
 * (to `success` styling) for ~1.5s. Wraps the shared {@link Button}.
 */
const CopyButton: React.FC<CopyButtonProps> = ({
  getText,
  label,
  copiedLabel = 'Copied',
  disabled = false,
  title,
  variant = 'secondary',
  size = 'sm',
  className,
  onCopied,
}) => {
  const { copied, copy } = useCopyToClipboard();

  const handleCopy = () => {
    void copy(getText()).then((landed) => {
      if (landed) onCopied?.();
    });
  };

  return (
    <Button
      variant={copied ? 'success' : variant}
      size={size}
      icon={copied ? 'clipboard-check' : 'clipboard'}
      onClick={handleCopy}
      disabled={disabled}
      title={title}
      className={className}
    >
      {copied ? copiedLabel : label}
    </Button>
  );
};

export default CopyButton;
