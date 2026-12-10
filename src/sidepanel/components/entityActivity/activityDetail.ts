/**
 * @module sidepanel/components/entityActivity/activityDetail
 * @description The detail sheet's sections, derived from one event: what happened, the
 * outcome, who, to what, from where, Okta's verdicts, the ids and pivots, and the raw type.
 *
 * @remarks
 * - Pure. A fact the event did not carry is `null` or an empty list, never a placeholder, so
 *   the sheet states "Not logged" only where the spec asks and omits the rest.
 * - Every link and pivot is gated here: an Okta link needs an origin that is an Okta host and
 *   an id that is one URL-safe token; an id that could close a filter literal offers no pivot
 *   and no in-panel open.
 * - An app has no Okta link: its Admin Console route needs the app type key an event lacks.
 *
 * @see docs/activity.md
 * @see docs/claims.md
 */
import type { ActivityItem } from '../../activity/activityItems';
import type { Sentence } from '../../activity/activitySentences';
import { ACTOR_CLASS_LABELS, attributionEvidenceText, outcomeText } from './activityCopy';
import type { ActivityPivot } from '../../activity/activityScope';
import { isSafeEntityId, isSafeIp, isSafeScope, pivotScope } from '../../activity/activityScope';
import type { FacetKey } from '../../activity/activityFilterModel';
import { OUTCOME_WORD } from '../../activity/outcome';
import {
  behaviorVerdicts,
  changedAttributes,
  deviceOf,
  entityLabel,
  placeOf,
  riskLevel,
  threatSuspected,
  verifiedWith,
  type BehaviorVerdict,
} from '../../activity/digest/eventFacts';
import type { EntityType } from '../../contexts/NavigationContext';
import { oktaAdminEntityUrl, type OktaAdminTarget } from '../../../shared/utils/oktaUrl';

/** A target `type` the panel names with a noun, and what it can open. */
interface TypeInfo {
  noun: string;
  entityType: EntityType | null;
  facet: FacetKey | null;
}

/** The `type` values Okta uses for what an event touches, as the panel names them. */
const TYPE_INFO: Readonly<Record<string, TypeInfo>> = {
  User: { noun: 'Person', entityType: 'user', facet: 'user' },
  UserGroup: { noun: 'Group', entityType: 'group', facet: 'group' },
  AppInstance: { noun: 'App', entityType: 'app', facet: 'app' },
  Policy: { noun: 'Policy', entityType: null, facet: null },
  PolicyRule: { noun: 'Policy rule', entityType: null, facet: null },
  Token: { noun: 'Token', entityType: null, facet: null },
  NetworkZone: { noun: 'Zone', entityType: null, facet: null },
  Role: { noun: 'Role', entityType: null, facet: null },
};

/** A value that carries something: not blank and not Okta's `unknown` or `null` placeholder. */
function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  return lower === 'unknown' || lower === 'null' ? null : trimmed;
}

/** Who or what an event names: the actor or one target. */
export interface DetailEntity {
  name: string | null;
  id: string | null;
  /** The id when it is safe to open in the panel; otherwise `null`. */
  navId: string | null;
  entityType: EntityType | null;
  /** The facet a value menu filters on; `null` when the type has none. */
  facet: FacetKey | null;
  /** The value the menu filters by (a safe id); `null` offers no menu. */
  menuValue: string | null;
  /** Set only when an Okta link can be built correctly. */
  okta: OktaAdminTarget | null;
}

/** The actor and how the panel attributed it. */
export interface DetailActor extends DetailEntity {
  login: string | null;
  /** The class chip's word; `null` when the panel did not classify the actor. */
  classLabel: string | null;
  /** Why it was attributed so; `null` where the class chip says it all. */
  evidence: string | null;
}

/** One target. */
export interface DetailTarget extends DetailEntity {
  /** The panel's noun for the type; `null` when it maps none. */
  noun: string | null;
  /** The type as Okta wrote it, shown only when the panel maps none. */
  rawType: string | null;
}

/** Where the event came from. */
export interface DetailSource {
  ip: string | null;
  /** Whether the IP may open the value menu. */
  ipMenu: boolean;
  place: string | null;
  device: string | null;
  network: string | null;
  zone: string | null;
}

/** One verdict Okta gave, as a label and a value. */
export interface DetailVerdict {
  label: string;
  value: string;
}

/** A pivot on offer. */
export interface DetailPivot {
  pivot: ActivityPivot;
  text: string;
}

/** The sheet's sections. */
export interface ActivityDetail {
  /** The sentence to lead with: the attempt phrase when the event was refused. */
  sentence: Sentence;
  badge: { word: string; tone: 'danger' | 'neutral' } | null;
  when: { at: number; iso: string } | null;
  /** `null` when the event carries no result: no word is drawn, none is assumed. */
  outcome: {
    word: string;
    reason: string | null;
    refused: boolean;
  } | null;
  actor: DetailActor;
  targets: DetailTarget[];
  /** `null` for a background job, which has no client. */
  source: DetailSource | null;
  verdicts: DetailVerdict[];
  request: {
    transactionId: string | null;
    sessionId: string | null;
    pivots: DetailPivot[];
  };
  raw: { eventType: string; result: string | null; severity: string | null; changed: string[] };
}

/** What the caller wires. */
export interface DetailOptions {
  /** Whether the pane handles pivots. */
  offerPivots?: boolean;
  /** Group-rule names by id, for the rule evidence line. */
  ruleNames?: ReadonlyMap<string, string>;
  /** The pivot this pane already is, so it is not offered again. */
  currentPivot?: Pick<ActivityPivot, 'by' | 'id'>;
}

/** Build the link target when the origin and id allow a correct URL, else `null`. */
function oktaTargetOf(
  origin: string | null,
  entityType: EntityType | null,
  id: string | null,
): OktaAdminTarget | null {
  if (!id || (entityType !== 'user' && entityType !== 'group')) return null;
  const target: OktaAdminTarget = { type: entityType, id };
  return oktaAdminEntityUrl(origin, target) ? target : null;
}

/** The parts every named entity shares. */
function entityOf(
  origin: string | null,
  type: string | null | undefined,
  id: string | null | undefined,
  name: string | null,
): DetailEntity & { info: TypeInfo | null } {
  // Own keys only: an Okta-supplied `type` such as "constructor" must not walk the prototype.
  const info =
    type && Object.prototype.hasOwnProperty.call(TYPE_INFO, type) ? TYPE_INFO[type] : null;
  const safeId = isSafeEntityId(id) ? id : null;
  const entityType = info?.entityType ?? null;
  return {
    info,
    name,
    id: id ?? null,
    navId: entityType ? safeId : null,
    entityType,
    facet: info?.facet ?? null,
    menuValue: info?.facet ? safeId : null,
    okta: oktaTargetOf(origin, entityType, safeId),
  };
}

const BEHAVIORS = [
  ['device', 'New device', 'Yes', 'No'],
  ['place', 'New place', 'Yes', 'No'],
  ['ip', 'New IP', 'Yes', 'No'],
  ['velocity', 'Velocity', 'Flagged', 'Not flagged'],
] as const;

/** One behaviour verdict as words; Okta's "could not decide" is stated as that. */
function verdictWords(v: BehaviorVerdict, yes: string, no: string): string {
  return v === 'new' ? yes : v === 'known' ? no : "Okta couldn't tell";
}

/** Okta's verdicts, only the keys the event carries. */
function verdictsOf(item: ActivityItem): DetailVerdict[] {
  const { event } = item;
  const rows: DetailVerdict[] = [];
  const risk = riskLevel(event);
  if (risk) rows.push({ label: 'Risk', value: risk.charAt(0) + risk.slice(1).toLowerCase() });
  const behaviors = behaviorVerdicts(event);
  if (behaviors) {
    for (const [key, label, yes, no] of BEHAVIORS) {
      const v = behaviors[key];
      if (v) rows.push({ label, value: verdictWords(v, yes, no) });
    }
  }
  const threat = threatSuspected(event);
  if (threat !== null) rows.push({ label: 'Threat suspected', value: threat ? 'Yes' : 'No' });
  const factor = verifiedWith(event);
  if (factor) rows.push({ label: 'Factor', value: factor });
  return rows;
}

/** The source facts, or `null` for a job. */
function sourceOf(item: ActivityItem): DetailSource | null {
  const { event } = item;
  if (event.transaction?.type === 'JOB') return null;
  const ip = clean(event.client?.ipAddress);
  const security = event.securityContext;
  const network = [clean(security?.isp), clean(security?.asOrg), security?.isProxy ? 'Proxy' : null]
    .filter((part, i, all): part is string => part !== null && all.indexOf(part) === i)
    .join(' · ');
  return {
    ip,
    ipMenu: ip !== null && isSafeIp(ip),
    place: placeOf(event),
    device: deviceOf(event),
    network: network || null,
    zone: clean(event.client?.zone),
  };
}

/** The pivots this pane can open from the event, never the one it already is. */
function pivotsOf(item: ActivityItem, actor: DetailActor, options: DetailOptions): DetailPivot[] {
  if (!options.offerPivots) return [];
  const actorLabel = actor.name ?? actor.id ?? 'the actor';
  const candidates: DetailPivot[] = [
    {
      pivot: { by: 'transaction', id: item.transactionId ?? '', label: 'this request' },
      text: "This request's events",
    },
    {
      pivot: { by: 'session', id: item.sessionId ?? '', label: 'this session' },
      text: "This session's events",
    },
    {
      pivot: {
        by: 'actor',
        id: actor.id ?? '',
        label: actorLabel,
        actorType: item.attribution.actor.type,
      },
      text: actor.name ? `${actor.name}'s events` : "This actor's events",
    },
  ];
  return candidates.filter(({ pivot }) => {
    if (!pivot.id) return false;
    if (options.currentPivot?.by === pivot.by && options.currentPivot.id === pivot.id) return false;
    return isSafeScope(pivotScope(pivot));
  });
}

/**
 * Derive the sheet's sections from one event.
 *
 * @param item - The event as an item, from the view it was read in.
 * @param oktaOrigin - The org's origin; Okta links are built only from a valid one.
 * @param options - Whether the pane handles pivots, and which one it already is.
 */
export function deriveDetail(
  item: ActivityItem,
  oktaOrigin: string | null,
  options: DetailOptions = {},
): ActivityDetail {
  const { event, attribution, outcomeClass } = item;
  const result = event.outcome?.result ?? null;
  const refused = outcomeClass === 'refused';

  const actorBase = entityOf(
    oktaOrigin,
    attribution.actor.type,
    attribution.actor.id,
    attribution.actor.name,
  );
  const login = clean(event.actor?.alternateId);
  const actor: DetailActor = {
    name: actorBase.name,
    id: actorBase.id,
    navId: actorBase.navId,
    entityType: actorBase.entityType,
    facet: attribution.actor.id && isSafeEntityId(attribution.actor.id) ? 'actor' : null,
    menuValue: isSafeEntityId(attribution.actor.id) ? attribution.actor.id : null,
    okta: actorBase.okta,
    login: login && login !== actorBase.name ? login : null,
    classLabel:
      attribution.actorClass === 'unclassified' ? null : ACTOR_CLASS_LABELS[attribution.actorClass],
    evidence: attributionEvidenceText(attribution, options.ruleNames),
  };
  // A person's own page opens by `navId`; only a `User` actor has one.
  if (attribution.actor.type !== 'User') {
    actor.navId = null;
    actor.entityType = null;
  }

  const targets: DetailTarget[] = (event.target ?? []).map((t) => {
    const base = entityOf(oktaOrigin, t.type, t.id, entityLabel(t));
    return {
      name: base.name,
      id: base.id,
      navId: base.navId,
      entityType: base.entityType,
      facet: base.facet,
      menuValue: base.menuValue,
      okta: base.okta,
      noun: base.info?.noun ?? null,
      rawType: base.info ? null : (clean(t.type) ?? null),
    };
  });

  return {
    sentence: refused ? (item.attempt ?? item.sentence) : item.sentence,
    badge: refused
      ? { word: OUTCOME_WORD.refused, tone: 'danger' }
      : item.tier === 1 && outcomeClass !== 'other'
        ? { word: 'Notable', tone: 'neutral' }
        : null,
    when: item.at === null ? null : { at: item.at, iso: item.published },
    outcome:
      outcomeClass && result
        ? {
            word: outcomeClass === 'other' ? outcomeText(result) : OUTCOME_WORD[outcomeClass],
            reason: item.outcomeReason,
            refused,
          }
        : null,
    actor,
    targets,
    source: sourceOf(item),
    verdicts: verdictsOf(item),
    request: {
      transactionId: item.transactionId,
      sessionId: item.sessionId,
      pivots: pivotsOf(item, actor, options),
    },
    raw: {
      eventType: item.eventType,
      result,
      severity: clean(event.severity),
      changed: changedAttributes(event),
    },
  };
}
