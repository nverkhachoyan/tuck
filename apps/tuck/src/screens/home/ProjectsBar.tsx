import Ionicons from "@expo/vector-icons/Ionicons";
import { type ComponentProps, useEffect, useRef, useState } from "react";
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
import { interaction } from "@/ui/interaction";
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

type SelectionBar = {
	active: boolean;
	selectedCount: number;
	allSelected: boolean;
	canSelect: boolean;
	disabled: boolean;
	onStart: () => void;
	onToggleAll: () => void;
	onDelete: () => void;
	onDone: () => void;
};

/**
 * The strip over Home's projects: how many there are, a search field when
 * `onSearch` is given, and a single options menu for selecting, view, and sort.
 * Swaps in-place for selection actions while selecting projects.
 */
export function ProjectsBar({
	count,
	search,
	onSearch,
	sort,
	onSort,
	view,
	onView,
	selection,
}: {
	count: number;
	search?: string;
	onSearch?: (search: string) => void;
	sort: HomeSort;
	onSort: (sort: HomeSort) => void;
	view: HomeView;
	onView: (view: HomeView) => void;
	selection?: SelectionBar;
}) {
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	if (selection?.active) {
		const deleteEnabled = selection.selectedCount > 0 && !selection.disabled;
		return (
			<View style={styles.bar}>
				{selection.selectedCount > 0 ? (
					<Text
						key={String(numeralsReady)}
						numberOfLines={1}
						style={[styles.title, styles.selectionTitle]}
						accessibilityRole="header"
					>
						<Text style={numerals}>{selection.selectedCount}</Text> selected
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
					disabled={!selection.canSelect || selection.disabled}
					onPress={selection.onToggleAll}
					accessibilityRole="button"
					accessibilityLabel={
						selection.allSelected ? "Clear selection" : "Select all projects"
					}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.chip,
							webTransition,
							hovered && styles.hovered,
							pressed && styles.pressed,
							(!selection.canSelect || selection.disabled) &&
								styles.chipDisabled,
						];
					}}
				>
					<Text style={styles.chipLabel}>
						{selection.allSelected ? "Clear" : "Select all"}
					</Text>
				</Pressable>
				<Pressable
					hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
					disabled={!deleteEnabled}
					onPress={selection.onDelete}
					accessibilityRole="button"
					accessibilityLabel={
						selection.selectedCount === 1
							? "Delete 1 project"
							: `Delete ${selection.selectedCount} projects`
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
					onPress={selection.onDone}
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
	return (
		<View style={styles.bar}>
			<Text style={styles.title} accessibilityRole="header">
				{SORT_TITLES[sort]}
			</Text>
			<Text
				key={String(numeralsReady)}
				style={styles.count}
				accessibilityLabel={`${count} ${count === 1 ? "project" : "projects"}`}
			>
				{count}
			</Text>
			{onSearch && <SearchField value={search ?? ""} onChange={onSearch} />}
			<View style={styles.spacer} />
			<OptionsMenu
				sort={sort}
				onSort={onSort}
				view={view}
				onView={onView}
				selection={selection}
			/>
		</View>
	);
}

export function SearchField({
	value,
	onChange,
	autoFocus = false,
	style,
}: {
	value: string;
	onChange: (value: string) => void;
	autoFocus?: boolean;
	style?: StyleProp<ViewStyle>;
}) {
	const [focused, setFocused] = useState(false);
	const inputRef = useRef<TextInputInstance>(null);
	// Web's own `autoFocus` skips `onFocus`. Native's is the one that opens the
	// keyboard: on Android this effect runs before the field is on screen.
	useEffect(() => {
		if (Platform.OS === "web" && autoFocus) inputRef.current?.focus();
	}, [autoFocus]);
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
					if (event.nativeEvent.key === "Escape" && value) onChange("");
				}}
				placeholder="Search"
				placeholderTextColor={colors.textTertiary}
				accessibilityLabel="Search projects"
				autoCorrect={false}
				autoCapitalize="none"
				returnKeyType="search"
				style={[styles.input, noOutline]}
			/>
			{value !== "" && (
				<Pressable
					hitSlop={8}
					onPress={() => onChange("")}
					accessibilityRole="button"
					accessibilityLabel="Clear search"
				>
					<Ionicons name="close-circle" size={16} color={colors.textTertiary} />
				</Pressable>
			)}
		</View>
	);
}

const FILTERS: { filter: HomeFilter; label: string }[] = [
	{ filter: "all", label: "All" },
	{ filter: "photo", label: "Photos" },
	{ filter: "canvas", label: "Canvases" },
];

/** Compact phone mat strip: All / Photos / Canvases filter chips + Select. */
export function HomeFilterStrip({
	filter,
	onFilter,
	canSelect,
	disabled,
	onSelect,
}: {
	filter: HomeFilter;
	onFilter: (filter: HomeFilter) => void;
	canSelect: boolean;
	disabled: boolean;
	onSelect: () => void;
}) {
	const selectDisabled = !canSelect || disabled;
	return (
		<View style={styles.filterStrip}>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				style={styles.filterScroll}
				contentContainerStyle={styles.filterScrollContent}
			>
				<View
					style={styles.filterTrack}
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
			<Pressable
				hitSlop={4}
				disabled={selectDisabled}
				onPress={onSelect}
				accessibilityRole="button"
				accessibilityLabel="Select projects"
				accessibilityState={{ disabled: selectDisabled }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.selectButton,
						webTransition,
						!selectDisabled && hovered && styles.selectButtonHovered,
						!selectDisabled && pressed && styles.selectButtonPressed,
						selectDisabled && styles.chipDisabled,
					];
				}}
			>
				<Text numberOfLines={1} style={styles.chipLabel}>
					Select
				</Text>
			</Pressable>
		</View>
	);
}

export function OptionsMenu({
	sort,
	onSort,
	view,
	onView,
	selection,
	variant = "bar",
}: {
	sort: HomeSort;
	onSort: (sort: HomeSort) => void;
	view: HomeView;
	onView: (view: HomeView) => void;
	selection?: SelectionBar;
	variant?: "bar" | "header";
}) {
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<ViewInstance>(null);
	const { anchor, tooltip } = useTooltip("View options");
	return (
		<>
			<View ref={anchorRef}>
				{variant === "header" ? (
					<IconButton
						icon="options-outline"
						label="View options"
						expanded={open}
						onPress={() => setOpen((current) => !current)}
					/>
				) : (
					<Pressable
						{...anchor}
						hitSlop={6}
						onPress={() => setOpen((current) => !current)}
						accessibilityRole="button"
						accessibilityLabel="View options"
						accessibilityState={{ expanded: open }}
						aria-expanded={open}
						aria-haspopup="menu"
						style={(state) => {
							const { pressed, hovered } = interaction(state);
							return [
								styles.optionsButton,
								webTransition,
								(hovered || open) && styles.hovered,
								pressed && styles.pressed,
							];
						}}
					>
						<Ionicons
							name="options-outline"
							size={17}
							color={colors.textPrimary}
						/>
					</Pressable>
				)}
			</View>
			{variant === "bar" && !open && tooltip}
			<Popover
				anchor={anchorRef}
				open={open}
				onClose={() => setOpen(false)}
				label="View options"
				padding="compact"
			>
				<MenuList>
					{selection && (
						<>
							<MenuRow
								icon="checkmark-circle-outline"
								label="Select"
								disabled={!selection.canSelect || selection.disabled}
								onPress={() => {
									setOpen(false);
									selection.onStart();
								}}
							/>
							<View style={styles.menuDivider} />
						</>
					)}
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
				</MenuList>
			</Popover>
		</>
	);
}

function ViewSegmentOption({
	icon,
	label,
	chosen,
	onPress,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	chosen: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="radio"
			accessibilityLabel={label}
			accessibilityState={{ checked: chosen }}
			aria-checked={chosen}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.viewSegmentOption,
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
	count: {
		...typography.numeral,
		color: colors.textSecondary,
		marginRight: space.sm,
	},
	spacer: {
		flex: 1,
	},
	field: {
		width: 220,
		flexShrink: 1,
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
	optionsButton: {
		width: ITEM_HEIGHT + 4,
		height: ITEM_HEIGHT,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radii.small,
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
		flex: 1,
		height: compactControls ? 26 : 30,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 5,
		borderRadius: 6,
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
	filterOption: {
		minWidth: 44,
		height: 30,
		paddingHorizontal: 11,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 6,
		borderCurve: "continuous",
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
	selectButtonHovered: {
		backgroundColor: colors.matSurfaceHover,
	},
	selectButtonPressed: {
		backgroundColor: colors.matSurfacePressed,
		transform: [{ scale: 0.98 }],
	},
});
