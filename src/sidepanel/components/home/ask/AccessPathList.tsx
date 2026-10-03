/**
 * @module sidepanel/components/home/ask/AccessPathList
 * @description Every way into an app that a user does not have: each group the
 * app is assigned to, how that group gets members, and — for a rule-fed
 * group — what each rule says about the user.
 *
 * The edges draw in one after another; a rule the user fails is the broken
 * edge and is painted `danger`. Failing clauses are tenant text, reconstructed
 * from the expression, and render escaped in a monospace well.
 */
import React from 'react';
import EntityLink from '../../shared/EntityLink';
import { feedText, verdictText } from '../../../ask/copy';
import type { AccessPath } from '../../../ask/answers';
import type { EntityRef } from '../../../ask/slots';

/** Props for {@link AccessPathList}. */
export interface AccessPathListProps {
  /** The user asked about. */
  user: EntityRef;
  /** The ways in, in the order the answer sorted them. */
  paths: AccessPath[];
}

/**
 * Render the paths.
 *
 * @param props - See {@link AccessPathListProps}.
 */
const AccessPathList: React.FC<AccessPathListProps> = ({ user, paths }) => (
  <ol className="space-y-3">
    {paths.map((path, i) => {
      const feed = feedText(path);
      return (
        <li
          key={path.group.id}
          className="word-rise space-y-1.5"
          style={{ '--i': i } as React.CSSProperties}
        >
          <EntityLink type="group" id={path.group.id} name={path.group.name} />
          {feed && <p className="text-xs text-neutral-600">{feed}</p>}
          {path.feed === 'rules' && path.rules.length > 0 && (
            <ul className="space-y-2 ms-1.5 border-s border-neutral-200">
              {path.rules.map(({ rule, verdict }) => {
                const broken = verdict.kind === 'fails';
                return (
                  <li key={rule.id} className="relative ps-3 space-y-1">
                    <span
                      aria-hidden="true"
                      className={`absolute start-0 top-2.5 w-2 h-px origin-left animate-draw ${
                        broken ? 'bg-danger' : 'bg-neutral-300'
                      }`}
                    />
                    <EntityLink type="rule" id={rule.id} name={rule.name} />
                    <p className={`text-xs ${broken ? 'text-danger-text' : 'text-neutral-600'}`}>
                      {verdictText(user, verdict)}
                    </p>
                    {verdict.kind === 'fails' && (
                      <ul className="space-y-1">
                        {verdict.clauses.map((clause) => (
                          <li
                            key={clause}
                            className="font-mono text-xs text-neutral-700 bg-canvas rounded-sm px-2 py-1 break-words"
                          >
                            {clause}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      );
    })}
  </ol>
);

export default AccessPathList;
