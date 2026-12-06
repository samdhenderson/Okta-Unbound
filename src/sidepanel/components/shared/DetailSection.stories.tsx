import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import DetailSection from './DetailSection';
import Badge from './Badge';
import Button from './Button';
import FilterPill from './FilterPill';
import Input from './Input';
import EntityLink from './EntityLink';
import { NavigationProvider } from '../../contexts/NavigationContext';

/** The card-shaped section every detail view is built from. */
const meta = {
  title: 'Components/Design system/DetailSection',
  component: DetailSection,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'White card wrapper for one section of a detail view — eyebrow heading, optional ' +
          'explanation, optional header slot, body. Elevation comes from the 1px border ' +
          'alone, per the Odyssey surface model.\n\n' +
          '`title` is optional: omit it when the surrounding tab already names the content. ' +
          "`actions` takes a verb scoped to this section's data — a verb whose object is the " +
          'whole page belongs in `ActionBar`. `band` is a full-bleed slot for filter chrome, ' +
          'and `summary` is the headline fact a folded section states in place of its body.',
      },
    },
  },
  argTypes: {
    title: { description: 'Section heading, rendered as an uppercase eyebrow `<h2>`.' },
    band: { description: "Full-bleed band above the body, for a section's filter chrome." },
    description: { description: 'Optional one-line explanation under the heading.' },
    actions: { description: 'Right-aligned header node. Section-scoped verbs only.' },
    headingId: { description: "Id for the heading, for a body region's `aria-labelledby`." },
    collapsible: {
      description: 'Fold the body behind the heading. Requires `title`; the body stays mounted.',
    },
    defaultOpen: {
      description: 'Whether a `collapsible` section starts expanded. Defaults to `true`.',
    },
    itemCount: { description: 'Optional count rendered as a badge beside the title.' },
    summary: { description: "The section's headline fact, shown only while it is closed." },
    children: { description: 'Section body.' },
  },
  args: {
    title: 'App push',
    children: <p className="text-sm text-neutral-600">No push mappings for this group.</p>,
  },
} satisfies Meta<typeof DetailSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Heading and body only. */
export const Default: Story = {};

/** With the one-line explanation under the heading. */
export const WithDescription: Story = {
  args: {
    title: 'Membership source',
    description: 'Splits the current members into rule-managed and manual.',
  },
};

/** A count in the header slot — the lightest thing that slot carries. */
export const WithCountBadge: Story = {
  args: {
    title: 'Group memberships',
    actions: <Badge variant="neutral">7</Badge>,
  },
};

/** A gated action in the header slot, scoped to this section's data. */
export const WithGatedAction: Story = {
  args: {
    title: 'Membership source',
    description: 'Splits the current members into rule-managed and manual.',
    actions: (
      <Button variant="secondary" size="sm" icon="chart" onClick={fn()}>
        Analyze
      </Button>
    ),
    children: (
      <p className="text-sm text-neutral-500">
        Not analyzed yet. Reads all 412 members once, then classifies each against the rules that
        assign into this group.
      </p>
    ),
  },
};

/** Several sections stacked, which is how a detail page actually reads. */
export const Stacked: Story = {
  render: () => (
    <NavigationProvider handlers={{ rule: fn(), app: fn() }}>
      <div className="space-y-3 bg-canvas p-3">
        <DetailSection title="Rules" description="What feeds this group, and what points at it.">
          <div className="flex flex-wrap gap-2">
            <EntityLink type="rule" id="0prFAKERULE00001" name="Sales territory assignment" />
            <EntityLink type="rule" id="0prFAKERULE00002" name="Contractor onboarding" />
          </div>
        </DetailSection>
        <DetailSection title="Grants access to" actions={<Badge variant="neutral">3</Badge>}>
          <div className="flex flex-wrap gap-2">
            <EntityLink type="app" id="0oaFAKEAPP000001" name="Salesforce" />
            <EntityLink type="app" id="0oaFAKEAPP000002" name="Gong" />
            <EntityLink type="app" id="0oaFAKEAPP000003" name="Tableau" />
          </div>
        </DetailSection>
        <DetailSection title="Metadata">
          <p className="font-mono text-xs text-neutral-500">00gFAKEGROUP0001</p>
        </DetailSection>
      </div>
    </NavigationProvider>
  ),
};

/** Untitled: the shape a tab uses when its whole body is one section. */
export const Untitled: Story = {
  args: {
    title: undefined,
    children: (
      <p className="text-sm text-neutral-600">
        The pane&apos;s content starts at the top of the card, with nothing repeating the tab&apos;s
        label.
      </p>
    ),
  },
};

/** A full-bleed filter band reaching both card edges; the body below keeps its padding. */
export const WithBand: Story = {
  args: {
    title: undefined,
    band: (
      <div className="space-y-3">
        <p className="text-xs text-neutral-600">62 by rule · 38 direct</p>
        <Input
          size="sm"
          type="search"
          value=""
          onChange={fn()}
          ariaLabel="Filter members"
          placeholder="Filter members…"
        />
        <div className="flex flex-wrap gap-1.5">
          <FilterPill active onClick={fn()}>
            All 100
          </FilterPill>
          <FilterPill active={false} onClick={fn()}>
            By rule 62
          </FilterPill>
          <FilterPill active={false} onClick={fn()}>
            Direct 38
          </FilterPill>
        </div>
      </div>
    ),
    children: (
      <ul className="space-y-1.5 text-sm text-neutral-700">
        <li>Ada Lovelace</li>
        <li>Alan Turing</li>
        <li>Grace Hopper</li>
      </ul>
    ),
  },
};

/** A band under a titled section — both header row and band render, in that order. */
export const TitledWithBand: Story = {
  args: {
    title: 'Members',
    actions: <Badge variant="neutral">100</Badge>,
    band: <p className="text-xs text-neutral-600">62 by rule · 38 direct</p>,
    children: <p className="text-sm text-neutral-600">Roster goes here.</p>,
  },
};

/** The 360px panel floor: the band's controls wrap rather than overflowing the card. */
export const NarrowWithBand: Story = {
  args: WithBand.args,
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
};

/**
 * The 360px panel floor with a crowded header — the rule builder's Condition
 * section. The actions drop below the title and wrap among themselves; the
 * description keeps its full width. The headless runner loads no CSS, so this
 * story proves the render, not the layout: check it in a real browser.
 */
export const NarrowManyActions: Story = {
  args: {
    title: 'Condition',
    description: 'Who this rule adds. Build it clause by clause, or write the expression.',
    actions: (
      <span className="flex flex-wrap items-center gap-(--sp-inline)">
        <Button variant="ghost" size="sm" onClick={fn()}>
          Undo edit
        </Button>
        <Button variant="ghost" size="sm" onClick={fn()}>
          Redo edit
        </Button>
        <Button variant="ghost" size="sm" onClick={fn()}>
          Discard draft
        </Button>
        <span role="group" aria-label="Condition editor mode" className="flex gap-(--sp-inline)">
          <FilterPill active onClick={fn()}>
            Visual
          </FilterPill>
          <FilterPill active={false} onClick={fn()}>
            Expression
          </FilterPill>
        </span>
      </span>
    ),
    children: <p className="text-sm text-neutral-600">The clause editor goes here.</p>,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
};

/** Folded behind its heading: the body stays mounted while closed, so nothing resets. */
export const Collapsible: Story = {
  args: {
    title: 'About this group',
    collapsible: true,
    children: <p className="font-mono text-xs text-neutral-500">00gFAKEGROUP0001</p>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: /about this group/i });
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  },
};

/** The state a dashboard of sections arrives in. */
export const CollapsibleClosed: Story = {
  args: {
    ...Collapsible.args,
    defaultOpen: false,
  },
};

/** A section that folds and owns a gate button: the trigger is the heading alone. */
export const CollapsibleWithActions: Story = {
  args: {
    title: 'Attribute spread',
    description: "How each profile attribute is populated across this group's members.",
    collapsible: true,
    defaultOpen: false,
    itemCount: 11,
    actions: (
      <Button variant="secondary" size="sm" icon="chart" onClick={fn()}>
        Analyze
      </Button>
    ),
    children: <p className="text-sm text-neutral-600">The attribute cards go here.</p>,
  },
};

/** A closed section that still states its headline fact. */
export const CollapsibleWithSummary: Story = {
  args: {
    title: 'MFA coverage',
    description: "Opt-in scan of each member's enrolled MFA factors. Never runs automatically.",
    collapsible: true,
    defaultOpen: false,
    itemCount: 2,
    summary: (
      <p className="text-sm text-neutral-600">2 of 40 members have no MFA factor enrolled.</p>
    ),
    children: <p className="text-sm text-neutral-600">The coverage cards go here.</p>,
  },
};

/** The dashboard shape: three sections, all closed, each stating its own fact. */
export const ClosedStack: Story = {
  render: () => (
    <div className="space-y-3 bg-canvas p-3">
      <DetailSection
        title="Attribute spread"
        collapsible
        defaultOpen={false}
        itemCount={11}
        summary={<p className="text-sm text-neutral-600">11 attributes · 3 flagged</p>}
      >
        <p className="text-sm text-neutral-600">Attribute cards.</p>
      </DetailSection>
      <DetailSection
        title="MFA coverage"
        collapsible
        defaultOpen={false}
        itemCount={2}
        summary={
          <p className="text-sm text-neutral-600">2 of 40 members have no MFA factor enrolled.</p>
        }
      >
        <p className="text-sm text-neutral-600">Coverage cards.</p>
      </DetailSection>
      <DetailSection title="About this group" collapsible defaultOpen={false}>
        <p className="font-mono text-xs text-neutral-500">00gFAKEGROUP0001</p>
      </DetailSection>
    </div>
  ),
};

/** The summary yields to the body: it is unmounted once the section opens, not hidden. */
export const SummaryYieldsWhenOpened: Story = {
  args: {
    ...CollapsibleWithSummary.args,
    summary: <p className="text-sm text-neutral-600">Summary: 2 of 40 have no MFA factor.</p>,
    children: <p className="text-sm text-neutral-600">Body: 2 of 40 have no MFA factor.</p>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Closed: the header speaks for the section.
    expect(canvas.getByText('Summary: 2 of 40 have no MFA factor.')).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: /MFA COVERAGE/i }));

    // Open: the header line is gone from the DOM, not merely hidden.
    expect(canvas.queryByText('Summary: 2 of 40 have no MFA factor.')).toBeNull();
    expect(canvas.getByText('Body: 2 of 40 have no MFA factor.')).toBeInTheDocument();
  },
};
