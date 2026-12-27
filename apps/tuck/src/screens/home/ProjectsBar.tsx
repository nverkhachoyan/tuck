import Ionicons from "@expo/vector-icons/Ionicons";
import {
	type ComponentProps,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	type StyleProp,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { MenuList, MenuRow } from "@/ui/controls/Menu";
import { handleEscapeKeyPress, interaction } from "@/ui/interaction";
import { Popover } from "@/ui/overlays/Popover";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	NUMERAL_FAMILY,
	numerals,
	OPTIONS_BAR_HEIGHT,
	radii,
	space,
	thumbShadow,
	typography,
	webTransition,
} from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";
import {
	GRID_PADDING,
	type HomeFilter,
	type HomeSort,
	type HomeView,
} from "./projectGrid";

// Matches the editor's context bar items.
const ITEM_HEIGHT = compactControls ? 28 : 32;

const SORTS: {
	sort: HomeSort;
	label: string;
	icon: ComponentProps<typeof Ionicons>["name"];
}[] = [
	{ sort: "edited", label: "Last edited", icon: "time-outline" },
	{ sort: "created", label: "Created", icon: "calendar-outline" },
	{ sort: "name", label: "Name", icon: "text-outline" },
];

const SORT_TITLES: Record<HomeSort, string> = {
	edited: "Recent",
	created: "Created",
	name: "Name",
};

const noOutline =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

/** Selection actions strip over Home's projects while multi-selecting. */
export function ProjectsSelectionBar({
	selectedCount,
	allSelected,
	canSelect,
	disabled,
	onToggleAll,
	onDelete,
	onDone,
}: {
	selectedCount: number;
	allSelected: boolean;
	canSelect: boolean;
	disabled: boolean;
	onToggleAll: () => void;
	onDelete: () => void;
	onDone: () => void;
}) {
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	const deleteEnabled = selectedCount > 0 && !disabled;
	return (
		<View style={styles.bar}>
			{selectedCount > 0 ? (
				<Text
					key={String(numeralsReady)}
					numberOfLines={1}
					style={[styles.title, styles.selectionTitle]}
					accessibilityRole="header"
				>
					<Text style={numerals}>{selectedCount}</Text> selected
				</Text>
			) : (
				<Text
					numberOfLines={1}
					style={[styles.selectionPrompt, styles.selectionTitle]}
					accessibilityRole="header"
				>
					Select
				</Text>
			)}
			<View style={styles.spacer} />
			<Pressable
				hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
				disabled={!canSelect || disabled}
				onPress={onToggleAll}
				accessibilityRole="button"
				accessibilityLabel={
					allSelected ? "Clear selection" : "Select all projects"
				}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.chip,
						webTransition,
						hovered && styles.hovered,
						pressed && styles.pressed,
						(!canSelect || disabled) && styles.chipDisabled,
					];
				}}
			>
				<Text style={styles.chipLabel}>
					{allSelected ? "Clear" : "Select all"}
				</Text>
			</Pressable>
			<Pressable
				hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
				disabled={!deleteEnabled}
				onPress={onDelete}
				accessibilityRole="button"
				accessibilityLabel={
					selectedCount === 1
						? "Delete 1 project"
						: `Delete ${selectedCount} projects`
				}
				accessibilityState={{ disabled: !deleteEnabled }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.chip,
						webTransition,
						deleteEnabled && hovered && styles.hovered,
						deleteEnabled && pressed && styles.pressed,
						!deleteEnabled && styles.chipDisabled,
					];
				}}
			>
				<Ionicons
					name="trash-outline"
					size={15}
					color={deleteEnabled ? colors.danger : colors.textTertiary}
				/>
				<Text
					style={[
						styles.chipLabel,
						deleteEnabled ? styles.dangerLabel : styles.disabledLabel,
					]}
				>
					Delete
				</Text>
			</Pressable>
			<Pressable
				hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
				onPress={onDone}
				accessibilityRole="button"
				accessibilityLabel="Done selecting"
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.chip,
						styles.doneChip,
						webTransition,
						hovered && styles.doneChipHovered,
						pressed && styles.doneChipPressed,
					];
				}}
			>
				<Text style={styles.chipLabel}>Done</Text>
			</Pressable>
		</View>
	);
}

export function SearchField({
	value,
	onChange,
	autoFocus = false,
	inputRef: externalRef,
	shortcutHint,
	style,
}: {
	value: string;
	onChange: (value: string) => void;
	autoFocus?: boolean;
	inputRef?: RefObject<TextInputInstance | null>;
	shortcutHint?: string;
	style?: StyleProp<ViewStyle>;
}) {
	const [focused, setFocused] = useState(false);
	const internalRef = useRef<TextInputInstance>(null);
	const inputRef = externalRef ?? internalRef;
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	// Web's own `autoFocus` skips `onFocus`. Native's is the one that opens the
	// keyboard: on Android this effect runs before the field is on screen.
	useEffect(() => {
		if (Platform.OS === "web" && autoFocus) inputRef.current?.focus();
	}, [autoFocus, inputRef]);
	return (
		<View style={[styles.field, focused && styles.fieldFocused, style]}>
			<Ionicons name="search" size={15} color={colors.textSecondary} />
			<TextInput
				maxFontSizeMultiplier={MAX_TEXT_SCALE}
				ref={inputRef}
				autoFocus={Platform.OS !== "web" && autoFocus}
				value={value}
				onChangeText={onChange}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				onKeyPress={(event) => {
					handleEscapeKeyPress(event, () => {
						if (value) onChange("");
						else inputRef.current?.blur();
					});
				}}
				placeholder="Search"
				placeholderTextColor={colors.textTertiary}
				accessibilityLabel="Search projects"
				autoCorrect={false}
				autoCapitalize="none"
				returnKeyType="search"
				style={[styles.input, noOutline]}
			/>
			{value !== "" ? (
				<Pressable
					hitSlop={8}
					onPress={() => onChange("")}
					accessibilityRole="button"
					accessibilityLabel="Clear search"
				>
					<Ionicons name="close-circle" size={16} color={colors.textTertiary} />
				</Pressable>
			) : shortcutHint && !focused ? (
				<Text
					key={String(numeralsReady)}
					accessible={false}
					style={styles.shortcutHint}
				>
					{shortcutHint}
				</Text>
			) : null}
		</View>
	);
}

const FILTERS: { filter: HomeFilter; label: string }[] = [
	{ filter: "all", label: "All" },
	{ filter: "photo", label: "Photos" },
	{ filter: "canvas", label: "Canvases" },
	{ filter: "template", label: "Templates" },
];

export type HomeOptions = {
	sort: HomeSort;
	onSort: (sort: HomeSort) => void;
	view: HomeView;
	onView: (view: HomeView) => void;
	selectDisabled: boolean;
	onSelect: () => void;
};

/**
 * Mat ribbon over Home's projects: the kind filter, which fills the row on a
 * phone. Wide passes `options` to show sort, view, and `Select` on the right;
 * a phone has them in the header's `OptionsMenu`.
 */
export function HomeFilterStrip({
	filter,
	onFilter,
	options,
}: {
	filter: HomeFilter;
	onFilter: (filter: HomeFilter) => void;
	options?: HomeOptions;
}) {
	const fill = !options;
	const compact = !fill && compactControls;
	return (
		<View style={styles.filterStrip}>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				style={styles.filterScroll}
				contentContainerStyle={styles.filterScrollContent}
			>
				<View
					style={[styles.filterTrack, fill && styles.filterTrackFill]}
					accessibilityRole="radiogroup"
					accessibilityLabel="Filter projects"
				>
					{FILTERS.map((option) => {
						const chosen = option.filter === filter;
						return (
							<Pressable
								key={option.filter}
								hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
								onPress={() => onFilter(option.filter)}
								accessibilityRole="radio"
								accessibilityLabel={option.label}
								accessibilityState={{ checked: chosen }}
								aria-checked={chosen}
								style={(state) => {
									const { pressed, hovered } = interaction(state);
									return [
										styles.filterOption,
										fill && styles.filterOptionFill,
										compact && styles.ribbonOptionCompact,
										webTransition,
										chosen
											? styles.viewSegmentChosen
											: [hovered && styles.hovered, pressed && styles.pressed],
									];
								}}
							>
								<Text
									numberOfLines={1}
									style={[
										styles.viewSegmentLabel,
										!chosen && styles.viewSegmentLabelMuted,
									]}
								>
									{option.label}
								</Text>
							</Pressable>
						);
					})}
				</View>
			</ScrollView>
			{options && (
				<View style={styles.ribbonControls}>
					<SortMenuButton
						sort={options.sort}
						onSort={options.onSort}
						compact={compact}
					/>
					<View
						style={styles.filterTrack}
						accessibilityRole="radiogroup"
						accessibilityLabel="View"
					>
						<ViewSegmentOption
							icon="grid-outline"
							label="Grid"
							chosen={options.view === "grid"}
							compact={compact}
							inline
							onPress={() => options.onView("grid")}
						/>
						<ViewSegmentOption
							icon="list-outline"
							label="List"
							chosen={options.view === "list"}
							compact={compact}
							inline
							onPress={() => options.onView("list")}
						/>
					</View>
					<Pressable
						hitSlop={4}
						disabled={options.selectDisabled}
						onPress={options.onSelect}
						accessibilityRole="button"
						accessibilityLabel="Select projects"
						accessibilityState={{ disabled: options.selectDisabled }}
						style={(state) => {
							const { pressed, hovered } = interaction(state);
							return [
								styles.selectButton,
								compact && styles.ribbonButtonCompact,
								webTransition,
								!options.selectDisabled &&
									hovered &&
									styles.selectButtonHovered,
								!options.selectDisabled &&
									pressed &&
									styles.selectButtonPressed,
								options.selectDisabled && styles.chipDisabled,
							];
						}}
					>
						<Text numberOfLines={1} style={styles.chipLabel}>
							Select
						</Text>
					</Pressable>
				</View>
			)}
		</View>
	);
}

function SortMenuButton({
	sort,
	onSort,
	compact,
}: {
	sort: HomeSort;
	onSort: (sort: HomeSort) => void;
	compact: boolean;
}) {
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<ViewInstance>(null);
	const { anchor, tooltip } = useTooltip("Sort projects");
	const currentLabel =
		SORTS.find((option) => option.sort === sort)?.label ?? SORT_TITLES[sort];
	return (
		<>
			<View ref={anchorRef}>
				<Pressable
					{...anchor}
					hitSlop={4}
					onPress={() => setOpen((current) => !current)}
					accessibilityRole="button"
					accessibilityLabel={`Sort projects, ${currentLabel}`}
					accessibilityState={{ expanded: open }}
					aria-expanded={open}
					aria-haspopup="menu"
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.sortButton,
							compact && styles.ribbonButtonCompact,
							webTransition,
							(hovered || open) && styles.selectButtonHovered,
							pressed && styles.selectButtonPressed,
						];
					}}
				>
					<Ionicons
						name="swap-vertical-outline"
						size={14}
						color={colors.textSecondary}
					/>
					<Text numberOfLines={1} style={styles.chipLabel}>
						{SORT_TITLES[sort]}
					</Text>
					<Ionicons
						name="chevron-down"
						size={12}
						color={colors.textSecondary}
					/>
				</Pressable>
			</View>
			{!open && tooltip}
			<Popover
				anchor={anchorRef}
				open={open}
				onClose={() => setOpen(false)}
				label="Sort projects"
				padding="compact"
			>
				<MenuList>
					{SORTS.map((option) => (
						<MenuRow
							key={option.sort}
							icon={option.icon}
							label={option.label}
							checked={option.sort === sort}
							onPress={() => {
								setOpen(false);
								onSort(option.sort);
							}}
						/>
					))}
				</MenuList>
			</Popover>
		</>
	);
}

export function OptionsMenu({
	sort,
	onSort,
	view,
	onView,
	selectDisabled,
	onSelect,
}: HomeOptions) {
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<ViewInstance>(null);
	return (
		<>
			<View ref={anchorRef}>
				<IconButton
					icon="options-outline"
					label="View options"
					expanded={open}
					onPress={() => setOpen((current) => !current)}
				/>
			</View>
			<Popover
				anchor={anchorRef}
				open={open}
				onClose={() => setOpen(false)}
				label="View options"
				padding="compact"
			>
				<MenuList>
					<View
						style={styles.viewSegment}
						accessibilityRole="radiogroup"
						accessibilityLabel="View"
					>
						<ViewSegmentOption
							icon="grid-outline"
							label="Grid"
							chosen={view === "grid"}
							onPress={() => onView("grid")}
						/>
						<ViewSegmentOption
							icon="list-outline"
							label="List"
							chosen={view === "list"}
							onPress={() => onView("list")}
						/>
					</View>
					<View style={styles.menuDivider} />
					<Text style={styles.menuSectionLabel}>Sort by</Text>
					{SORTS.map((option) => (
						<MenuRow
							key={option.sort}
							icon={option.icon}
							label={option.label}
							checked={option.sort === sort}
							onPress={() => {
								setOpen(false);
								onSort(option.sort);
							}}
						/>
					))}
					<View style={styles.menuDivider} />
					<MenuRow
						icon="checkmark-circle-outline"
						label="Select projects"
						disabled={selectDisabled}
						onPress={() => {
							setOpen(false);
							onSelect();
						}}
					/>
				</MenuList>
			</Popover>
		</>
	);
}

function ViewSegmentOption({
	icon,
	label,
	chosen,
	compact = compactControls,
	inline = false,
	onPress,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	chosen: boolean;
	compact?: boolean;
	inline?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			hitSlop={inline ? { top: 6, bottom: 6, left: 2, right: 2 } : undefined}
			onPress={onPress}
			accessibilityRole="radio"
			accessibilityLabel={label}
			accessibilityState={{ checked: chosen }}
			aria-checked={chosen}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.viewSegmentOption,
					inline
						? styles.viewSegmentOptionInline
						: styles.viewSegmentOptionMenu,
					compact && styles.ribbonOptionCompact,
					webTransition,
					chosen
						? styles.viewSegmentChosen
						: [hovered && styles.hovered, pressed && styles.pressed],
				];
			}}
		>
			<Ionicons
				name={icon}
				size={14}
				color={chosen ? colors.textPrimary : colors.textSecondary}
			/>
			<Text
				numberOfLines={1}
				style={[
					styles.viewSegmentLabel,
					!chosen && styles.viewSegmentLabelMuted,
				]}
			>
				{label}
			</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	bar: {
		height: OPTIONS_BAR_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		paddingHorizontal: space.md,
		backgroundColor: colors.chrome2,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	title: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	selectionPrompt: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	selectionTitle: {
		flexShrink: 1,
	},
	spacer: {
		flex: 1,
	},
	field: {
		width: 220,
		flexShrink: 1,
		minWidth: 130,
		height: ITEM_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: 8,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.field,
	},
	fieldFocused: {
		borderColor: colors.textPrimary,
	},
	input: {
		...typography.label,
		flex: 1,
		minWidth: 0,
		height: "100%",
		// Android pads a TextInput vertically, which cuts the text at this height.
		paddingVertical: 0,
		paddingHorizontal: 0,
		color: colors.textPrimary,
	},
	shortcutHint: {
		...typography.numeral,
		color: colors.textTertiary,
	},
	chip: {
		height: ITEM_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		paddingHorizontal: 10,
		borderRadius: radii.small,
	},
	chipLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	chipDisabled: {
		opacity: 0.45,
	},
	dangerLabel: {
		color: colors.danger,
	},
	disabledLabel: {
		color: colors.textTertiary,
	},
	doneChip: {
		backgroundColor: colors.controlFill,
	},
	doneChipHovered: {
		backgroundColor: colors.controlFillHover,
	},
	doneChipPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
	menuDivider: {
		height: StyleSheet.hairlineWidth,
		marginVertical: space.xxs,
		marginHorizontal: space.xs,
		backgroundColor: colors.border,
	},
	menuSectionLabel: {
		...typography.caption,
		color: colors.textTertiary,
		paddingHorizontal: space.xs,
		paddingTop: 2,
		paddingBottom: 2,
	},
	viewSegment: {
		flexDirection: "row",
		gap: 3,
		padding: 3,
		marginHorizontal: space.xxs,
		borderRadius: radii.small,
		backgroundColor: colors.segmentTrack,
	},
	viewSegmentOption: {
		height: 30,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 5,
		borderRadius: 6,
		borderCurve: "continuous",
	},
	viewSegmentOptionMenu: {
		flex: 1,
	},
	viewSegmentOptionInline: {
		paddingHorizontal: 10,
	},
	viewSegmentChosen: {
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	viewSegmentLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	viewSegmentLabelMuted: {
		color: colors.textSecondary,
	},
	filterStrip: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		paddingHorizontal: GRID_PADDING,
		paddingTop: space.sm,
		paddingBottom: space.xxs,
	},
	filterScroll: {
		flex: 1,
		minWidth: 0,
	},
	filterScrollContent: {
		flexGrow: 1,
		alignItems: "center",
	},
	filterTrack: {
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
		padding: 3,
		borderRadius: radii.small + 2,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
	},
	filterTrackFill: {
		flexGrow: 1,
	},
	filterOption: {
		minWidth: 44,
		height: 30,
		paddingHorizontal: 11,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 6,
		borderCurve: "continuous",
	},
	// Grows from its label's width, so the padding is only the least it can have.
	filterOptionFill: {
		flexGrow: 1,
		paddingHorizontal: space.xs,
	},
	ribbonOptionCompact: {
		height: 26,
	},
	ribbonControls: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	sortButton: {
		height: 36,
		paddingHorizontal: 10,
		borderRadius: radii.small,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.matSurface,
		flexDirection: "row",
		alignItems: "center",
		gap: 5,
	},
	selectButton: {
		height: 36,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.matSurface,
		alignItems: "center",
		justifyContent: "center",
	},
	ribbonButtonCompact: {
		height: 32,
	},
	selectButtonHovered: {
		backgroundColor: colors.matSurfaceHover,
	},
	selectButtonPressed: {
		backgroundColor: colors.matSurfacePressed,
		transform: [{ scale: 0.98 }],
	},
});
