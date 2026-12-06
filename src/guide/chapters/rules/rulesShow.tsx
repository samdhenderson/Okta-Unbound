/**
 * @module guide/chapters/rules/rulesShow
 * @description The Rules chapter's show: the stage each beat draws and the beats themselves.
 * @see docs/guide.md
 */
import type { ShowSpec } from '../../shell/ChapterPage';
import { impactSummary } from './rulesFixtures';
import { ShowStage } from './rulesFrames';

/** The still's line, said for the number the preview measured. */
const STILL_CAPTION = `Deactivate measures before it writes: ${impactSummary.totalHeldSolely} ${
  impactSummary.totalHeldSolely === 1 ? 'person is' : 'people are'
} held by this rule alone. Nobody is removed; they stay.`;

/**
 * The beats. Holds are multiples of `--dur-tell`: the list is read in two and
 * each ledger pose in three before the finished preview stays. The preview is
 * the still on purpose: the chapter's point is that a rule verb measures
 * before it writes.
 */
export const SHOW: ShowSpec = {
  stageLabel: 'Rules',
  minHeight: 740,
  beats: [
    {
      caption: 'Every rule is one row: its name, its status, and its condition in plain words.',
      hold: 2,
    },
    {
      caption:
        'Open one and check it against Tomas. Every clause gets a verdict, and so does the rule.',
      hold: 3,
    },
    {
      caption: 'Switch to Amara. GitHub turns to a match, and the contractor rule turns away.',
      hold: 3,
    },
    { caption: STILL_CAPTION },
  ],
  render: (beat) => <ShowStage beat={beat} />,
};
