import Ionicons from "@expo/vector-icons/Ionicons";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import {
	Platform,
	Pressable,
	type StyleProp,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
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
	typography,
	webTransition,
} from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";
import type { HomeSort, HomeView } from "./projectGrid";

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
 * `onSearch` is given, and the select, sort, and grid or list choices.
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
						style={styles.title}
						accessibilityRole="header"
					>
						<Text style={numerals}>{selection.selectedCount}</Text> selected
					</Text>
				) : (
					<Text style={styles.selectionPrompt} accessibilityRole="header">
						Select projects
					</Text>
				)}
				<View style={styles.spacer} />
				<Pressable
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
				Recent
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
			{selection && (
				<Pressable
					disabled={!selection.canSelect || selection.disabled}
					onPress={selection.onStart}
					accessibilityRole="button"
					accessibilityLabel="Select projects"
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
					<Text style={styles.chipLabel}>Select</Text>
				</Pressable>
			)}
			<SortChip sort={sort} onSort={onSort} />
			<View
				style={styles.views}
				accessibilityRole="radiogroup"
				accessibilityLabel="View"
			>
				<ViewChoice
					icon="grid-outline"
					label="Grid"
					chosen={view === "grid"}
					onPress={() => onView("grid")}
				/>
				<ViewChoice
					icon="list-outline"
					label="List"
					chosen={view === "list"}
					onPress={() => onView("list")}
				/>
			</View>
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
			<Ionicons name="search" size={15} color={colors.textTertiary} />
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

function SortChip({
	sort,
	onSort,
}: {
	sort: HomeSort;
	onSort: (sort: HomeSort) => void;
}) {
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<ViewInstance>(null);
	const chosen = SORTS.find((option) => option.sort === sort) ?? SORTS[0];
	return (
		<>
			<Pressable
				ref={anchorRef}
				onPress={() => setOpen(true)}
				accessibilityRole="button"
				accessibilityLabel={`Sort by ${chosen.label}`}
				accessibilityState={{ expanded: open }}
				aria-expanded={open}
				aria-haspopup="menu"
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.chip,
						webTransition,
						(hovered || open) && styles.hovered,
						pressed && styles.pressed,
					];
				}}
			>
				<Text style={styles.chipLabel}>{chosen.label}</Text>
				<Ionicons name="chevron-down" size={14} color={colors.textPrimary} />
			</Pressable>
			<Popover
				anchor={anchorRef}
				open={open}
				onClose={() => setOpen(false)}
				label="Sort by"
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

function ViewChoice({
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
	const { anchor, tooltip } = useTooltip(label);
	return (
		<>
			<Pressable
				{...anchor}
				onPress={onPress}
				accessibilityRole="radio"
				accessibilityLabel={label}
				accessibilityState={{ checked: chosen }}
				aria-checked={chosen}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.choice,
						webTransition,
						chosen
							? [
									styles.choiceChosen,
									hovered && styles.choiceChosenHovered,
									pressed && styles.choiceChosenPressed,
								]
							: [hovered && styles.hovered, pressed && styles.pressed],
					];
				}}
			>
				<Ionicons
					name={icon}
					size={17}
					color={chosen ? colors.onPrimary : colors.textPrimary}
				/>
			</Pressable>
			{tooltip}
		</>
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
	count: {
		...typography.numeral,
		color: colors.textTertiary,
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
		borderColor: "transparent",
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
		backgroundColor: colors.surfacePressed,
	},
	doneChipPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
	views: {
		flexDirection: "row",
		gap: 2,
	},
	choice: {
		width: ITEM_HEIGHT + 4,
		height: ITEM_HEIGHT,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radii.small,
	},
	choiceChosen: {
		backgroundColor: colors.primary,
	},
	choiceChosenHovered: {
		backgroundColor: colors.primaryHover,
	},
	choiceChosenPressed: {
		backgroundColor: colors.primaryPressed,
	},
});
