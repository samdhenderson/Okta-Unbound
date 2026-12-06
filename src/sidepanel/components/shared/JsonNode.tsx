/**
 * @module sidepanel/components/shared/JsonNode
 * @description One row of the response tree in `JsonViewer`. It renders a primitive leaf, or
 * a collapsible object or array whose children are more `JsonNode`s.
 *
 * @remarks
 * - Each node keeps its own expand state. Nodes start open for the first two levels and
 *   collapsed below that, since Okta responses nest a few levels (`_embedded.users[].profile`).
 *
 * @see docs/api-explorer.md
 */
import React, { useState } from 'react';
import Icon from '../shared/Icon';

interface JsonNodeProps {
  /** Object key or array index this node is nested under; omitted for the root. */
  keyLabel?: string;
  /** The value this node renders: a primitive leaf, or an object or array to recurse into. */
  value: unknown;
  /** Nesting depth, used for indentation and the default open/collapsed state. */
  depth: number;
}

/** A single non-expandable leaf value, colored by type. */
const PrimitiveValue: React.FC<{ value: unknown }> = ({ value }) => {
  if (value === null) return <span className="text-neutral-400">null</span>;
  if (typeof value === 'string')
    return <span className="text-success-text">&quot;{value}&quot;</span>;
  if (typeof value === 'number') return <span className="text-primary">{value}</span>;
  if (typeof value === 'boolean') return <span className="text-warning-text">{String(value)}</span>;
  return <span>{String(value)}</span>;
};

/**
 * One row of a JSON tree: a primitive leaf, or a collapsible object/array whose
 * entries recurse into more `JsonNode`s.
 */
const JsonNode: React.FC<JsonNodeProps> = ({ keyLabel, value, depth }) => {
  const [isOpen, setIsOpen] = useState(depth < 2);
  const isArray = Array.isArray(value);
  const isObject = value !== null && typeof value === 'object' && !isArray;

  if (!isArray && !isObject) {
    return (
      <div
        className="flex items-baseline gap-1 py-0.5 font-mono text-xs"
        style={{ paddingLeft: depth * 12 + 16 }}
      >
        {keyLabel !== undefined && <span className="text-primary-dark">{keyLabel}:</span>}
        <PrimitiveValue value={value} />
      </div>
    );
  }

  const entries: Array<[string, unknown]> = isArray
    ? (value as unknown[]).map((item, index) => [String(index), item])
    : Object.entries(value as Record<string, unknown>);
  const [openBracket, closeBracket] = isArray ? ['[', ']'] : ['{', '}'];

  return (
    <div className="font-mono text-xs">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full items-center gap-1 rounded py-0.5 text-left hover:bg-neutral-50"
        style={{ paddingLeft: depth * 12 }}
        aria-expanded={isOpen}
      >
        <Icon
          type="chevron-right"
          size="xs"
          className={`shrink-0 transition-transform duration-(--dur-instant) ${isOpen ? 'rotate-90' : ''}`}
        />
        {keyLabel !== undefined && <span className="text-primary-dark">{keyLabel}:</span>}
        <span className="text-neutral-400">
          {openBracket}
          {!isOpen && ` ${entries.length} ${isArray ? 'items' : 'keys'} ${closeBracket}`}
        </span>
      </button>
      {isOpen && (
        <div>
          {entries.map(([entryKey, entryValue]) => (
            <JsonNode
              key={entryKey}
              keyLabel={isArray ? undefined : entryKey}
              value={entryValue}
              depth={depth + 1}
            />
          ))}
          <div className="text-neutral-400" style={{ paddingLeft: (depth + 1) * 12 }}>
            {closeBracket}
          </div>
        </div>
      )}
    </div>
  );
};

export default JsonNode;
