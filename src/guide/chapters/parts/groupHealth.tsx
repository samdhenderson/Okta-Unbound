/**
 * @module guide/chapters/parts/groupHealth
 * @description A group's Insights tab, as three scenes: who is protected,
 * whether the profiles agree, and the one move that fixes them.
 *
 * @remarks
 * - A tab has one page in the guide and a second job on that tab is a scene on it, so these are
 *   scenes of the Groups chapter. It renders them after its own four (`chapters/groups.tsx`);
 *   nothing else imports this file.
 * - All three stand on the same Engineering group: the settled MFA scan, two attribute cards
 *   (one with drift, one with blanks), and the action strip that carries the filtered cohort
 *   into the bulk profile verb. Every piece is a real leaf component or a shared primitive fed
 *   static fixtures, under the frame rule (`docs/guide.md`): nothing here, or anything it
 *   imports, reaches the API, storage, or `chrome`.
 * - Two scenes compose shared primitives by hand. The pane's own `GroupMfaCoverageSection`
 *   imports the scan hook, which reaches the API facade and the entity cache; `GroupActionBar`
 *   imports the undo manager, which names `chrome.storage`. Neither can stand inside a frame, so
 *   the MFA scene builds the same two cards from `InsightCard`, `SpreadBar` and `Badge`, and the
 *   last scene hands `ActionBar` the same descriptors the group's strip declares.
 * - Nothing here draws chrome the pane does not, and none of the three scenes draws a frame: the
 *   scan row sits straight on the page, the way `GroupMfaCoverageSection` lays it out on the
 *   canvas, and the strip paints its own card through `.dock-band`. The gaps are the pane's own:
 *   `space-y-3` inside the MFA section, `--sp-rung` between stacked cards. The strip's tier is
 *   cropped to the cohort verb, since the rest of it belongs to the Groups chapter.
 * - A marker and its legend row light together. `Target` tags the element a `Marker` wraps, and
 *   `Linked` wraps the scene with `:has()` rules keyed on that tag, so hovering (or focusing
 *   into) a marked element tints its legend row, and hovering the row rings the element and
 *   haloes its dot. Nothing moves, and the shell's prop contracts stay as they are.
 * - The count lines inside an opened card cascade in behind the disclosure, one beat apart,
 *   keyed on `InsightCard`'s own `data-open` state. Both motions are CSS and collapse under
 *   reduced motion through the shell's `--guide-motion` switch and the blanket freeze in
 *   `tailwind.css`.
 *
 * @see docs/guide.md
 */
import React from 'react';
import Scene from '../../shell/Scene';
import { Marker } from '../../shell/Callout';
import { Badge, InsightCard } from '../../../sidepanel/components/shared';
import AttributeHealthCard from '../../../sidepanel/components/groups/detail/AttributeHealthCard';
import { attributeSignals } from '../../../sidepanel/components/members/memberAnalytics';
import { pluralNoun } from '../../../shared/utils/plural';
import {
  department,
  dominantValue,
  departmentTally,
  enrollment,
  factorTypes,
  feedingRuleName,
  feedingRules,
  mfaResults,
  noFactors,
  scannedLabel,
  singleFactor,
  state,
  stateBlanks,
  strayCount,
  strayValue,
} from './groupHealthFixtures';
import { CountLine, Linked, Name, Target } from './groupHealthLinked';
import { EnrollmentCard, ScanRow, Strip } from './groupHealthParts';

/* ------------------------------------------------------------------------ */
/* The scenes                                                                */
/* ------------------------------------------------------------------------ */

/** Who is protected: the settled scan, the enrollment partition, the tally. */
export const MfaCoverageScene: React.FC = () => (
  <Linked>
    <Scene
      title="MFA Coverage"
      intro="A group's Insights tab asks two questions of its members: who is protected, and whether their profiles agree with each other. It answers from the roster you already loaded. The MFA scan reads one factor list per member, and it never runs on its own: you start it, and it paces itself against your org's rate limit, so a large group takes a while and asks you to confirm first."
      legend={[
        {
          text: `The trigger. This scan has finished, so the button offers a rescan and the line beside it reads ${enrollment.scanned.toLocaleString()} of ${enrollment.total.toLocaleString()} members scanned. Before the first run that line names the cost instead: one call per member.`,
        },
        {
          text: `Enrollment is a partition. Every scanned member sits in exactly one bucket, and the badges lift the two counts worth acting on: ${noFactors.count.toLocaleString()} with no factor, ${singleFactor.count.toLocaleString()} on a single one.`,
        },
        {
          text: `Factor types is a tally over those same ${enrollment.scanned.toLocaleString()} members, so a person holding Okta Verify and SMS is counted in both rows. No bar, because these counts do not add up to the group.`,
        },
      ]}
      outro={`In the panel, every row on these cards is a button. Click the no factor bucket and you land on the Members tab filtered to those ${noFactors.count} people, with the filter named at the top of the list.`}
    >
      {/* The section's own spacing: the trigger row on the canvas, the two
          cards under it at the rung gap. */}
      <div className="space-y-3">
        <Marker n={1}>
          <Target n={1}>
            <ScanRow results={mfaResults} status="complete" />
          </Target>
        </Marker>

        <div className="grid grid-cols-1 gap-(--sp-rung)">
          <Marker n={2} align="top">
            <Target n={2}>
              <EnrollmentCard />
            </Target>
          </Marker>

          <Marker n={3} align="top">
            <Target n={3}>
              <InsightCard
                title={(titleId) => (
                  <span id={titleId} className="truncate text-sm font-semibold text-neutral-900">
                    Factor types
                  </span>
                )}
                subject="MFA factor types"
                revealName="factor list"
                badges={
                  <ul className="flex flex-wrap gap-1.5">
                    <li>
                      <Badge
                        variant="neutral"
                        title="Distinct active factor types held by at least one scanned member."
                      >
                        {factorTypes.length} {pluralNoun(factorTypes.length, 'type')} in use
                      </Badge>
                    </li>
                  </ul>
                }
                headline={
                  <p className="text-xs text-neutral-600">
                    Held across the {scannedLabel}. A member can hold more than one.
                  </p>
                }
              >
                <ul className="space-y-1">
                  {factorTypes.map((row, index) => (
                    <CountLine
                      key={row.value}
                      label={row.label}
                      count={row.count}
                      pct={row.pct}
                      index={index}
                    />
                  ))}
                </ul>
                <p className="border-t border-neutral-100 pt-2 text-xs text-neutral-500">
                  Members can hold more than one factor, so these do not sum to the group.
                </p>
              </InsightCard>
            </Target>
          </Marker>
        </div>
      </div>
    </Scene>
  </Linked>
);

/** Do the profiles agree: one card per attribute, the ranked ones first. */
export const ProfileHealthScene: React.FC = () => (
  <Linked>
    <Scene
      title="Profile Health"
      intro="Below the scan, one card per profile attribute the roster carries, ranked so the attribute most in need of attention comes first. Open a card to see its values."
      legend={[
        {
          text: `department is spelled ${department.distinct} ways: ${departmentTally}. The two strays are marked Outlier and left as they are. The second badge names the rule that reads this attribute, ${feedingRuleName}, so a stray spelling is a member it drops.`,
        },
        {
          text: `state carries no badge, so nothing about it is flagged. Its headline is the whole card until you open it: ${state.distinct} values, ${Math.round(state.fillRate)}% populated. Inside, the ${stateBlanks.toLocaleString()} blanks get a line of their own, because a blank is the absence of a value rather than one people share.`,
        },
      ]}
      outro={
        <>
          Each value row is a filter too. Click <code className="font-mono">{strayValue}</code> and
          the Members tab shows those {strayCount} people. A filter takes one value at a time, so
          the two spelled <code className="font-mono">ENGINEERING</code> wait their turn. That
          filtered roster is the cohort the next scene acts on.
        </>
      }
    >
      <div className="grid grid-cols-1 gap-(--sp-rung)">
        <Marker n={1} align="top">
          <Target n={1}>
            <AttributeHealthCard
              summary={department}
              signals={attributeSignals(department, feedingRules.length)}
              rules={feedingRules}
              defaultExpanded
            />
          </Target>
        </Marker>
        <Marker n={2} align="top">
          <Target n={2}>
            <AttributeHealthCard summary={state} signals={attributeSignals(state, 0)} rules={[]} />
          </Target>
        </Marker>
      </div>
    </Scene>
  </Linked>
);

/** The cohort verb: one filter, one attribute, every member it matched. */
export const BulkFixScene: React.FC = () => (
  <Linked>
    <Scene
      title="Bulk Fix"
      intro={
        <>
          With a filter on the Members tab, the group's action strip grows a verb scoped to exactly
          those members. Open <Name>More</Name> to find it.
        </>
      }
      legend={[
        {
          text: `Add and Compare stay in the row. Behind More sit Export members and Set attribute on ${strayCount} members, which carries its count in the label, so you know who it touches before you press it.`,
        },
      ]}
      outro={
        <>
          <Name>Set attribute</Name> sends those members to Selection&rsquo;s bulk profile verb,
          which sets one attribute to one value across all of them: department to {dominantValue},
          here, on {strayCount} people. The preflight runs first. It reads each profile, shows the
          values it is about to replace, and refuses whole if the cohort is larger than it can
          record for undo. Nothing writes until you accept what it found.
        </>
      }
      minHeight={200}
    >
      <Marker n={1} align="top">
        <Target n={1}>
          <Strip />
        </Target>
      </Marker>
    </Scene>
  </Linked>
);
