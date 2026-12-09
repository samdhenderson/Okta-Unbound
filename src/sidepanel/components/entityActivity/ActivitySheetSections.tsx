/**
 * @module sidepanel/components/entityActivity/ActivitySheetSections
 * @description The detail sheet's open sections: outcome, actor, targets, source and Okta's
 * verdicts. A section whose facts the event did not carry is not drawn.
 *
 * @remarks
 * - Pure render over {@link ActivityDetail}; every link and menu is already gated there.
 * - Okta links are omitted, never disabled, when the model built no target.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Badge, EntityLink, OpenInOktaLink } from '../shared';
import type { ActivityDetail, DetailActor, DetailEntity, DetailTarget } from './activityDetail';
import {
  NotLogged,
  SheetFact,
  SheetFacts,
  SheetSection,
  ValueMenuButton,
  type ValueMenuHandler,
} from './ActivitySheetParts';

/** What the sections that link need. */
interface LinkProps {
  oktaOrigin: string | null;
  onValueMenu?: ValueMenuHandler;
}

/** An entity's name as a chip, plain text, or the stated absence. */
const EntityName: React.FC<{ entity: DetailEntity }> = ({ entity }) => {
  if (entity.entityType) {
    if (entity.name === null && entity.navId === null) return <NotLogged />;
    return (
      <EntityLink
        type={entity.entityType}
        name={entity.name ?? undefined}
        id={entity.navId ?? undefined}
      />
    );
  }
  return entity.name ? <span className="min-w-0 break-words">{entity.name}</span> : <NotLogged />;
};

/** The actor: name, login, class, the evidence and the ways to reach them. */
const ActorSection: React.FC<{ actor: DetailActor } & LinkProps> = ({
  actor,
  oktaOrigin,
  onValueMenu,
}) => {
  const label = actor.name ?? actor.id ?? 'the actor';
  return (
    <SheetSection title="Actor">
      <SheetFacts>
        <SheetFact label="Name">
          <EntityName entity={actor} />
          {actor.classLabel && <Badge variant="neutral">{actor.classLabel}</Badge>}
          <ValueMenuButton
            facet={actor.facet}
            value={actor.menuValue}
            label={label}
            onValueMenu={onValueMenu}
          />
        </SheetFact>
        {actor.login && <SheetFact label="Login">{actor.login}</SheetFact>}
        <SheetFact label="Evidence">
          <span className="text-xs text-neutral-700">{actor.evidence}</span>
        </SheetFact>
      </SheetFacts>
      {actor.okta && (
        <div className="pt-1">
          <OpenInOktaLink oktaOrigin={oktaOrigin} target={actor.okta} />
        </div>
      )}
    </SheetSection>
  );
};

/** One target: its noun, name, raw type when unmapped, and its links. */
const TargetRow: React.FC<{ target: DetailTarget } & LinkProps> = ({
  target,
  oktaOrigin,
  onValueMenu,
}) => (
  <li className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
    {target.noun && <Badge variant="neutral">{target.noun}</Badge>}
    <EntityName entity={target} />
    {target.rawType && (
      <span className="font-mono text-xs text-neutral-700 break-all">{target.rawType}</span>
    )}
    <ValueMenuButton
      facet={target.facet}
      value={target.menuValue}
      label={target.name ?? target.id ?? 'this target'}
      onValueMenu={onValueMenu}
    />
    {target.okta && <OpenInOktaLink oktaOrigin={oktaOrigin} target={target.okta} />}
  </li>
);

/** What the sections show, in order. */
export const ActivitySheetSections: React.FC<{ detail: ActivityDetail } & LinkProps> = ({
  detail,
  oktaOrigin,
  onValueMenu,
}) => {
  const { outcome, source, verdicts, targets } = detail;
  return (
    <>
      {outcome && (
        <SheetSection title="Outcome">
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-neutral-900">
            <span className="font-medium">{outcome.word}</span>
            {outcome.reason && <span>{`· ${outcome.reason}`}</span>}
            {outcome.showRaw && (
              <span className="font-mono text-xs text-neutral-700">{outcome.raw}</span>
            )}
          </p>
        </SheetSection>
      )}
      <ActorSection actor={detail.actor} oktaOrigin={oktaOrigin} onValueMenu={onValueMenu} />
      <SheetSection title="Targets">
        {targets.length === 0 ? (
          <NotLogged />
        ) : (
          <ul className="space-y-1">
            {targets.map((target, index) => (
              <TargetRow
                key={`${target.id ?? 'none'}-${index}`}
                target={target}
                oktaOrigin={oktaOrigin}
                onValueMenu={onValueMenu}
              />
            ))}
          </ul>
        )}
      </SheetSection>
      {source && (
        <SheetSection title="Source">
          <SheetFacts>
            <SheetFact label="From">
              {source.ip || source.place ? (
                <>
                  {source.ip && <span className="font-mono text-xs break-all">{source.ip}</span>}
                  {source.ip && source.ipMenu && (
                    <ValueMenuButton
                      facet="sourceIp"
                      value={source.ip}
                      label={source.ip}
                      onValueMenu={onValueMenu}
                    />
                  )}
                  {source.place && <span>{source.ip ? `· ${source.place}` : source.place}</span>}
                </>
              ) : (
                <NotLogged />
              )}
            </SheetFact>
            <SheetFact label="Device">{source.device ?? <NotLogged />}</SheetFact>
            {source.network && <SheetFact label="Network">{source.network}</SheetFact>}
            {source.zone && <SheetFact label="Zone">{source.zone}</SheetFact>}
          </SheetFacts>
        </SheetSection>
      )}
      {verdicts.length > 0 && (
        <SheetSection title="Okta's verdicts">
          <SheetFacts>
            {verdicts.map((v) => (
              <SheetFact key={v.label} label={v.label}>
                {v.value}
              </SheetFact>
            ))}
          </SheetFacts>
        </SheetSection>
      )}
    </>
  );
};
