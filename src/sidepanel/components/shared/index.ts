/**
 * @module sidepanel/components/shared
 * @description The barrel for the shared design-system primitives: buttons, inputs, the
 * modal and the other reusable components.
 *
 * @remarks
 * - Import from here, not from the individual files.
 * - Reuse these primitives instead of hand-rolling `<button>`, `<input>`, `<select>` or
 *   `<textarea>`.
 * - It also re-exports the commonly used variant and data types.
 *
 * @see docs/components.md
 */

export { default as Button } from './Button';
export { default as IconButton } from './IconButton';
export { default as StretchedButton } from './StretchedButton';
export { default as FilterPill } from './FilterPill';
export { default as SortPill } from './SortPill';
export { default as CopyButton } from './CopyButton';
export { default as CopyableId } from './CopyableId';
export { default as CopyIconButton } from './CopyIconButton';
export { default as OpenInOktaLink } from './OpenInOktaLink';
export { default as TextLink } from './TextLink';
export { default as WashButton } from './WashButton';
export { default as Modal, type GuardClose } from './Modal';
export { default as Input } from './Input';
export { default as Checkbox } from './Checkbox';
export { default as Select } from './Select';
export { default as Textarea } from './Textarea';
export { default as PageHeader } from './PageHeader';
export { default as Tabs } from './Tabs';
export { default as Tooltip } from './Tooltip';
export { default as CollapsibleSection } from './CollapsibleSection';
export { default as DetailSection } from './DetailSection';
export { default as InsightCard } from './InsightCard';
export { default as SpreadBar } from './SpreadBar';
export { default as LegendItem } from './LegendItem';
export { default as ProportionRow } from './ProportionRow';
export { default as ChoiceCard } from './ChoiceCard';
export { default as DisclosureRow } from './DisclosureRow';
export { default as ActionBar } from './ActionBar';
export { default as Rung } from './Rung';
export { default as Badge } from './Badge';
export { default as HeaderSummary } from './HeaderSummary';
export { default as TimestampFacts } from './TimestampFacts';
export { default as EntityLink } from './EntityLink';
export { default as FilterToggle } from './FilterToggle';
export { default as Eyebrow } from './Eyebrow';
export { default as StableWidth } from './StableWidth';
export { default as AlertMessage } from './AlertMessage';
export { default as ReadFailureAlert } from './ReadFailureAlert';
export { default as EmptyState } from './EmptyState';
export { default as LoadingSpinner } from './LoadingSpinner';
export { default as Skeleton } from './Skeleton';
export { default as ListRow } from './ListRow';
export { default as ListCountLine } from './ListCountLine';
export { default as ListCountRow } from './ListCountRow';
export { default as ListSelectionControls } from './ListSelectionControls';
export { default as BulkTargetList } from './BulkTargetList';
export { default as SelectModeScope } from './SelectModeScope';
export { useSelectMode, useSelectModeScope } from './selectMode';
export { default as ScrollableList } from './ScrollableList';
export { default as OverlayScrollbar } from './OverlayScrollbar';
export type { OverlayScrollbarProps, ScrollInsets } from './OverlayScrollbar';
export { default as SearchDropdown } from './SearchDropdown';
export { default as Popover } from './Popover';
export { default as AnchoredPanel } from './AnchoredPanel';
export { default as Menu } from './Menu';
export { default as MenuButton } from './MenuButton';
export { default as ValueChip } from './ValueChip';
export { default as DragHandle } from './DragHandle';
export { default as SelectionChips } from './SelectionChips';
export { default as JsonViewer } from './JsonViewer';
export { default as JsonNode } from './JsonNode';
export { default as RuleExpressionText } from './RuleExpressionText';
export { default as ClauseLedger } from './ClauseLedger';
export { default as ClauseLedgerBranch, ClauseTreeNodeView } from './ClauseLedgerBranch';
export { default as ClauseLedgerClause } from './ClauseLedgerClause';
export { default as GroupReferenceChip } from './GroupReferenceChip';
export { default as RawExpressionWell } from './RawExpressionWell';
export { default as SelectionSummaryButton } from './SelectionSummaryButton';
export { default as KeyMark } from './KeyMark';
export { default as BrandMark } from './BrandMark';

// Re-export commonly used types
export type { ButtonVariant, ButtonSize } from './Button';
export type { IconButtonVariant, IconButtonSize } from './IconButton';
export type { TextLinkTone, TextLinkSize, TextLinkWeight } from './TextLink';
export type { WashButtonProps } from './WashButton';
export type { InputSize, InputComboboxProps } from './Input';
export type { SpinnerSize } from './LoadingSpinner';
export type { SkeletonVariant, SkeletonSize } from './Skeleton';
export type {
  ListRowDensity,
  ListRowFrame,
  ListRowState,
  ListRowTone,
  ListRowAs,
  ListRowProps,
  ListRowSelection,
} from './ListRow';
export type { AlertMessageData, AlertAction } from './AlertMessage';
export type { ReadFailureAlertProps } from './ReadFailureAlert';
export type { DetailSectionProps } from './DetailSection';
export type { RungProps } from './Rung';
export type { InsightCardProps } from './InsightCard';
export type { SpreadBarProps, SpreadBarSegment } from './SpreadBar';
export type {
  ActionBarProps,
  ActionDescriptor,
  ActionPriority,
  ActionRegister,
  ActionSelectionBar,
} from './ActionBar';
export type { BadgeVariant, BadgeProps } from './Badge';
export type { EntityLinkProps } from './EntityLink';
export type { HeaderSummaryProps } from './HeaderSummary';
export type { TimestampFact, TimestampFactsProps } from './TimestampFacts';
export type { FilterToggleProps } from './FilterToggle';
export type { EyebrowProps } from './Eyebrow';
export type { ListCountLineProps } from './ListCountLine';
export type { ListCountRowProps, ListCountRowSelection, SelectAllBoundary } from './ListCountRow';
export type { ListSelectionControlsProps, ListShownSelection } from './ListSelectionControls';
export type { SelectMode, SelectModeScopeValue } from './selectMode';
export type { SelectModeScopeProps } from './SelectModeScope';
export type {
  RuleExpressionTextProps,
  RuleExpressionTone,
  GroupNameResolver,
} from './RuleExpressionText';
export type { ClauseLedgerProps } from './ClauseLedger';
export type { ClauseLedgerBranchProps, ClauseTreeNodeViewProps } from './ClauseLedgerBranch';
export type { ClauseLedgerClauseProps } from './ClauseLedgerClause';
export type { GroupReferenceChipProps } from './GroupReferenceChip';
export type { RawExpressionWellProps } from './RawExpressionWell';
export type { SelectionSummaryButtonProps } from './SelectionSummaryButton';
export type { KeyMarkProps } from './KeyMark';
export type {
  BrandMarkProps,
  BrandMarkSize,
  BrandMarkShape,
  BrandMarkColorway,
  BrandMarkNudge,
} from './BrandMark';
export type { Formation } from './keyGeometry';
export type { MarkRole, MarkStates } from './brandMarkRules';
export { stillFormation } from './brandMarkRules';
export type { UseClauseLedgerOptions, UseClauseLedgerResult } from './useClauseLedger';
export { useClauseLedger } from './useClauseLedger';
export type { StableWidthProps } from './StableWidth';
export type { StatusType, UserStatusVariant } from './status';
export { userStatusVariant } from './status';
export { typeIcon, typeNoun, capitalisedNoun, typeNounForms } from './entityKind';
export { REVEAL_ON_HOVER } from './revealOnHover';
export type { TabItem, TabsVariant, TabCountDisplay } from './Tabs';
export type { TooltipTriggerProps } from './Tooltip';
export type { PopoverProps, PopoverSection, PopoverSearch, PopoverOption } from './Popover';
export type { MenuProps, MenuAlign, MenuEntry, MenuItem, MenuDivider } from './Menu';
export type { MenuButtonProps } from './MenuButton';
export type { ValueChipProps, ValueChipVariant, ValueChipTone } from './ValueChip';
export type { DragHandleProps } from './DragHandle';
export { isDragFromField, guardDragStart } from './dragGuard';
