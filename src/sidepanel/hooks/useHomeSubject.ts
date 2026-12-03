/**
 * @module sidepanel/hooks/useHomeSubject
 * @description Home's subject: the user or group the reader chose, from the
 * live Okta tab, to fill Home's task rows with.
 *
 * **Nothing is read until the reader says Use here.** The Okta tab's entity is
 * only *offered* ({@link HomeSubject.offer}); naming it costs nothing because the
 * page already reported its name. Pulling a group in reads its member count and
 * type — one request through the scheduler, cache-first, only while Home is on
 * screen — so the roster rows can state their exact cost. A user is pulled in
 * with no read at all.
 *
 * **Held in memory only.** The subject is this component's state (tabs stay
 * mounted, so it survives leaving Home); nothing is written to storage. It is
 * released by Stop using, when the Okta tab goes away, and when the org origin
 * changes — a subject from one org is meaningless in another.
 *
 * **The Okta tab may move on.** While a subject is in use, the tab landing on a
 * different recognised user or group is reported as {@link HomeSubject.moved},
 * so the reader can switch with Use instead; the subject does not follow the tab
 * on its own.
 *
 * App pages are not offered: the content script does not detect a real app page
 * yet (D-214), and a policy is not a subject kind.
 */
import { useCallback, useMemo, useState } from 'react';
import { useEntityFacts } from './useEntityFacts';
import type { TabEntity } from './useHoleCandidates';
import type { EntityFactsApi } from '../entityFacts/entityFacts';
import { peek } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import type { SubjectRef } from '../components/home/spine/taskRegistry';

/** Options for {@link useHomeSubject}. */
export interface UseHomeSubjectOptions {
  /** The scheduler-routed transport the pull-in read goes through. */
  api: EntityFactsApi;
  /** The connected org; a change of origin releases the subject. */
  oktaOrigin: string | null | undefined;
  /** The Okta tab the panel drives, or `null`; losing it releases the subject. */
  targetTabId: number | null;
  /** The entity the live Okta tab is on, as the shell detected it. */
  tabEntity: TabEntity | null | undefined;
  /** Whether Home is on screen. Gates the pull-in read. */
  isActive: boolean;
}

/** What is known about a group subject, from its one read. */
export interface SubjectFacts {
  /** The read is in flight with nothing yet to show. */
  loading: boolean;
  /** The member count, or `null` until read, on a failed read, or for a user. */
  memberCount: number | null;
  /** The group's Okta type, or `null` when not read. */
  groupType: string | null;
}

/** What {@link useHomeSubject} returns. */
export interface HomeSubject {
  /** The subject in use, or `null`. */
  subject: SubjectRef | null;
  /**
   * The Okta tab's user or group, when it is one and is not already the subject:
   * what Use here (no subject) or Use instead (a subject in use) would take.
   */
  offer: SubjectRef | null;
  /** A subject is in use and the Okta tab has since moved to another user or group. */
  moved: boolean;
  /** Pulling the offer in would cost no request: a user, or a group already read. */
  offerIsFree: boolean;
  /** What is known about the subject. */
  facts: SubjectFacts;
  /** Make the offer Home's subject. */
  use: () => void;
  /** Release the subject. */
  stop: () => void;
}

/** The subject kinds a tab entity can be. */
function subjectOf(tabEntity: TabEntity | null | undefined): SubjectRef | null {
  if (!tabEntity) return null;
  const { kind, id, label } = tabEntity;
  return kind === 'user' || kind === 'group' ? { kind, id, name: label } : null;
}

/** A held subject, with the org it was taken in. */
interface Held {
  ref: SubjectRef;
  origin: string | null;
}

/**
 * Hold Home's subject.
 *
 * @param options - See {@link UseHomeSubjectOptions}.
 */
export function useHomeSubject({
  api,
  oktaOrigin,
  targetTabId,
  tabEntity,
  isActive,
}: UseHomeSubjectOptions): HomeSubject {
  const origin = oktaOrigin ?? null;
  const [held, setHeld] = useState<Held | null>(null);

  // Released the moment its tab or its org is gone, and cleared from state while
  // rendering (React's adjust-on-render pattern), so it does not come back when a
  // tab reappears.
  const valid = held !== null && targetTabId !== null && held.origin === origin;
  if (held !== null && !valid) setHeld(null);
  const subject = valid ? held.ref : null;

  const live = targetTabId === null ? null : subjectOf(tabEntity);
  const tabKey = live ? `${live.kind}:${live.id}` : null;
  const subjectKey = subject ? `${subject.kind}:${subject.id}` : null;
  const offer = live && tabKey !== subjectKey ? live : null;

  const group = subject?.kind === 'group' ? subject : null;
  const read = useEntityFacts(api, origin, group, isActive && group !== null);
  const groupFacts =
    group && read.lookup?.kind === 'found' && read.lookup.facts.kind === 'group'
      ? read.lookup.facts
      : null;

  const facts = useMemo<SubjectFacts>(
    () => ({
      loading: group !== null && read.isLoading,
      memberCount: groupFacts?.memberCount ?? null,
      groupType: groupFacts?.type ?? null,
    }),
    [group, read.isLoading, groupFacts],
  );

  const offerIsFree =
    offer === null ||
    offer.kind === 'user' ||
    peek(cacheKeys.entityFacts(origin, 'group', offer.id)) !== null;

  const use = useCallback(() => {
    if (offer) setHeld({ ref: offer, origin });
  }, [offer, origin]);
  const stop = useCallback(() => setHeld(null), []);

  return {
    subject,
    offer,
    moved: subject !== null && offer !== null,
    offerIsFree,
    facts,
    use,
    stop,
  };
}
