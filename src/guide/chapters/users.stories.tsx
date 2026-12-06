import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import UsersChapter from './users';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Users chapter, in the shell, rail on Users. */
const meta = {
  title: 'Components/User guide/Chapters/Users',
  component: UsersChapter,
  decorators: [withGuideShell('users')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof UsersChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chapter as a reader sees it. */
export const Default: Story = {};

/**
 * The show, played through: the still is the Groups pane with the VPN row
 * open on its two candidate rules, and the last caption under the stage. The
 * headless runner loads no motion scale, so the still is up at once; the play
 * is the gate for the pose.
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = canvasElement.querySelector<HTMLElement>('[data-show-state]');
    await expect(show).not.toBeNull();
    if (!show) return;
    const stage = within(show);
    await expect(stage.getByTestId('guide-caption')).toHaveTextContent(
      'Two rules could have put her in VPN Access. The panel names both rather than picking one.',
    );
    // The search is gone: she has been opened.
    await expect(stage.queryByRole('textbox')).not.toBeInTheDocument();
    // Four rows, and only the VPN row is open, on both of its rules.
    const vpn = stage.getByRole('button', { name: /VPN Access/ });
    await expect(vpn).toHaveAttribute('aria-expanded', 'true');
    await expect(stage.getByRole('button', { name: /Engineering Staff/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(stage.getByText('Engineers get VPN')).toBeInTheDocument();
    await expect(stage.getByText('Seattle gets VPN')).toBeInTheDocument();
  },
};

/**
 * The search frame is live: typing narrows the page of matches, and the count
 * line above them answers for the rows on screen.
 */
export const SearchNarrowed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const field = await canvas.findByRole('textbox');
    // Opens on "Ama", which matches every Yamamoto in the demo org too.
    await expect(canvas.getByText('Amara Okonkwo')).toBeInTheDocument();
    await expect(canvas.getByText('Viktor Yamamoto')).toBeInTheDocument();

    await userEvent.clear(field);
    await userEvent.type(field, 'okonkwo');

    // The Yamamotos are gone and a name only this query reaches is on screen.
    await expect(canvas.queryByText('Viktor Yamamoto')).not.toBeInTheDocument();
    await expect(canvas.getByText('Jolene Okonkwo')).toBeInTheDocument();
  },
};

/** Clearing the field puts the panel's pre-search screen back. */
export const SearchCleared: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    await expect(canvas.queryByText('Amara Okonkwo')).not.toBeInTheDocument();
    await expect(canvas.getByText('User Membership Tracing')).toBeInTheDocument();
  },
};

/**
 * The field stands in the panel's own strip, under the verb that opens the
 * report of who was refused or locked out today.
 */
export const SearchInTheStrip: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const strip = within(canvas.getByTestId('users-list-action-bar'));
    await expect(strip.getByRole('textbox', { name: 'Search users' })).toBeInTheDocument();
    await expect(
      strip.getByRole('button', { name: 'View refusals and lockouts' }),
    ).toBeInTheDocument();
  },
};

/** A membership row opens on click and shows its evidence; the frame holds it. */
export const RowOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const row = await canvas.findByRole('button', { name: /VPN Access/ });
    await userEvent.click(row);
    await expect(row).toHaveAttribute('aria-expanded', 'true');
  },
};

/* ------------------------------------------------------------------------ */
/* The forward-looking scenes (`parts/userProfile`)                          */
/* ------------------------------------------------------------------------ */

/** Puts the Profile pane into edit mode and drafts Sales into Department. */
async function draftSales(canvas: ReturnType<typeof readerCanvas>): Promise<void> {
  await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
  const field = canvas.getByLabelText('Department');
  await userEvent.clear(field);
  await userEvent.type(field, 'Sales');
}

/**
 * The three scenes that were the "Does this user qualify?" chapter, now on
 * this page: one match, one non-match, the profile at rest, the account verbs
 * behind More. Each checked rule is titled one rank under its scene, so the
 * outline reads chapter, scene, rule and never jumps back up inside a frame.
 */
export const ForwardScenes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await expect(canvas.getByText('Qualifies')).toBeInTheDocument();
    await expect(canvas.getByText('Does not match')).toBeInTheDocument();
    await expect(
      canvas.getByRole('heading', { level: 3, name: 'Check Rules' }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole('heading', { level: 4, name: /^Check rule:/ })).toHaveLength(
      2,
    );
    // The pane opens read-only, the way the rung opens it, and its strip states
    // what is on screen before any verb is pressed.
    await expect(canvas.getByText('5 of 5 attributes shown', { exact: false })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    // The account verbs are behind More, in the strip's open tier.
    await expect(canvas.getByRole('button', { name: 'Reset password' })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Suspend user' })).toBeInTheDocument();
  },
};

/** Save opens the confirm inside the frame, restating the change with both sides. */
export const SaveConfirmOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await draftSales(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    const dialog = await canvas.findByRole('dialog', { name: 'Save profile changes?' });
    await expect(dialog).toBeInTheDocument();
    await expect(
      within(dialog).getByText(/1 attribute on Amara Okonkwo will be overwritten/),
    ).toBeInTheDocument();
    await expect(within(dialog).getByText('Sales')).toBeInTheDocument();
    await expect(
      within(dialog).getByRole('button', { name: 'Analyze blast radius' }),
    ).toBeInTheDocument();
  },
};

/** Reset password opens the confirm; a mode that takes a value reveals the field. */
export const PasswordModePicked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Reset password' }));
    const dialog = await canvas.findByRole('dialog', { name: 'Reset Password' });
    await userEvent.selectOptions(
      within(dialog).getByRole('combobox', { name: 'What should happen' }),
      'set-and-expire',
    );
    await expect(within(dialog).getByLabelText('New password')).toBeInTheDocument();
    await expect(
      within(dialog).getByText(/makes them replace it at next sign-in/),
    ).toBeInTheDocument();
    // The button names what pressing it will do, per mode.
    await expect(
      within(dialog).getByRole('button', { name: 'Set One-Time Password' }),
    ).toBeInTheDocument();
  },
};

/**
 * The response layer, with motion on: hovering a legend row lights the element
 * it describes, Clear folds a report away and Check again brings it back, and
 * the pane's own change count follows the draft. Under motion off, the same
 * states land in one frame.
 */
export const LinkedHover: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);

    // Legend to frame: hover the first sentence, the first card goes hot.
    const firstRow = canvas.getByText(/every clause holds against her profile/).closest('span')!;
    await userEvent.hover(firstRow);
    const firstCard = canvas.getByText('Qualifies').closest('[data-hot]')!;
    await expect(firstCard).toHaveAttribute('data-hot', 'true');
    await userEvent.unhover(firstRow);
    await expect(firstCard).toHaveAttribute('data-hot', 'false');

    // Frame to legend: hover the card, the sentence goes hot.
    await userEvent.hover(firstCard);
    await expect(firstRow).toHaveAttribute('data-hot', 'true');
    await userEvent.unhover(firstCard);

    // Clear folds the report and swaps the verb; Check again restores it.
    const [clear] = canvas.getAllByRole('button', { name: 'Clear' });
    await userEvent.click(clear);
    await expect(canvas.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    await expect(canvas.getByText('Qualifies').closest('.disclose')).toHaveAttribute(
      'data-open',
      'false',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Check again' }));
    await expect(canvas.getByText('Qualifies').closest('.disclose')).toHaveAttribute(
      'data-open',
      'true',
    );

    // The pane's change count follows the draft: Save is off until one differs.
    await userEvent.click(canvas.getByRole('button', { name: 'Edit' }));
    await expect(canvas.getByText('No changes yet')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
    const field = canvas.getByLabelText('Department');
    await userEvent.clear(field);
    await userEvent.type(field, 'Sales');
    await expect(canvas.getByText('1 change')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeEnabled();

    // Cancel drops the draft and leaves edit mode, as it does on the rung.
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(canvas.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    await expect(canvas.queryByText('1 change')).not.toBeInTheDocument();
  },
};

/** Confirming the save writes nothing, settles the row on the draft, and flashes the card once. */
export const SaveConfirmed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await draftSales(canvas);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    const dialog = await canvas.findByRole('dialog', { name: 'Save profile changes?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(canvas.queryByRole('dialog')).not.toBeInTheDocument());
    // Out of edit mode, with the new value on the row and nothing left to save.
    await expect(canvas.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    await expect(canvas.getByText('Sales')).toBeInTheDocument();
    await expect(canvas.getByTestId('guide-save-flash')).toBeInTheDocument();
  },
};
