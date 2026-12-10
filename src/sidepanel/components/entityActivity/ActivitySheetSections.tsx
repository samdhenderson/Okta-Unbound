/**
 * @module sidepanel/components/entityActivity/ActivitySheetSections
 * @description The detail sheet's open sections: outcome, actor, targets, source and Okta's
 * verdicts. A section whose facts the event did not carry is not drawn.
 *
 * @remarks
 * - Pure render over {@link ActivityDetail}; every link and menu is already gated there.
 * - *Open in Okta* is an item of the value menu, offered only when the model built a target.
 *
 * @see docs/activity.md
 */
import React from 'react';
import { Badge, EntityLink } from '../shared';
import type { ActivityDetail, DetailActor, DetailEntity, DetailTarget } from './activityDetail';
import {
  NotLogged,
  SheetFact,
  SheetFacts,
  SheetSection,
  ValueMenuButton,
  type ValueMenuHandler,
} from './ActivitySheetParts';

/** What the sections that open a menu need. */
interface LinkProps {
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

/** The actor: name and class on one line with the menu, then login and evidence. */
const ActorSection: React.FC<{ actor: DetailActor } & LinkProps> = ({ actor, onValueMenu }) => {
  const label = actor.name ?? actor.id ?? 'the actor';
  return (
    <SheetSection title="Actor">
      <div data-menu-host>
        <div className="flex items-center gap-1.5 text-sm">
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
            <EntityName entity={actor} />
            {actor.classLabel && <Badge variant="neutral">{actor.classLabel}</Badge>}
          </span>
          <ValueMenuButton
            facet={actor.facet}
            value={actor.menuValue}
            label={label}
            okta={actor.okta}
            onValueMenu={onValueMenu}
          />
        </div>
      </div>
      {(actor.login || actor.evidence) && (
        <SheetFacts>
          {actor.login && <SheetFact label="Login">{actor.login}</SheetFact>}
          {actor.evidence && (
            <SheetFact label="Evidence">
              <span className="text-xs text-neutral-700">{actor.evidence}</span>
            </SheetFact>
          )}
        </SheetFacts>
      )}
    </SheetSection>
  );
};

/** One target: its noun, name and raw type when unmapped, and its menu. */
const TargetRow: React.FC<{ target: DetailTarget } & LinkProps> = ({ target, onValueMenu }) => (
  <li data-menu-host className="text-sm">
    <div className="flex items-center gap-1.5">
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
        {target.noun && <Badge variant="neutral">{target.noun}</Badge>}
        <EntityName entity={target} />
        {target.rawType && (
          <span className="font-mono text-xs text-neutral-700 break-all">{target.rawType}</span>
        )}
      </span>
      <ValueMenuButton
        facet={target.facet}
        value={target.menuValue}
        label={target.name ?? target.id ?? 'this target'}
        okta={target.okta}
        onValueMenu={onValueMenu}
      />
    </div>
  </li>
);

/** What the sections show, in order. */
export const ActivitySheetSections: React.FC<{ detail: ActivityDetail } & LinkProps> = ({
  detail,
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
          </p>
        </SheetSection>
      )}
      <ActorSection actor={detail.actor} onValueMenu={onValueMenu} />
      <SheetSection title="Targets">
        {targets.length === 0 ? (
          <NotLogged />
        ) : (
          <ul className="space-y-1">
            {targets.map((target, index) => (
              <TargetRow
                key={`${target.id ?? 'none'}-${index}`}
                target={target}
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
