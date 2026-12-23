import Ionicons from "@expo/vector-icons/Ionicons";
import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Image,
	Platform,
	Pressable,
	StyleSheet,
	type TextInputInstance,
	View,
	type ViewInstance,
} from "react-native";
import {
	NAME_MAX_LENGTH,
	type ProjectSummary,
	projectName,
} from "@/projects/projectFile";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { NameField } from "@/ui/controls/NameField";
import { interaction, isMac } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colorScheme,
	colors,
	NUMERAL_FAMILY,
	numerals,
	radii,
	space,
	subtleShadow,
	typography,
	webTransition,
} from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";
import { displayLabel, formatDate, isTemplate } from "./projectGrid";

const nightPrint = colorScheme === "dark";
// How long a click on the name waits for a second click, which renames.
const DOUBLE_CLICK_MS = 300;
const ROW_PRINT = 40;

export type ProjectMenuAnchor =
	| { type: "ref"; ref: RefObject<ViewInstance | null> }
	| { type: "point"; x: number; y: number };

type ProjectItemProps = {
	project: ProjectSummary;
	renaming: boolean;
	opening: boolean;
	disabled: boolean;
	selecting: boolean;
	selected: boolean;
	alwaysShowMore?: boolean;
	useSheet?: boolean;
	onOpen: (id: string) => void;
	onRename: (id: string, name: string) => void;
	onDuplicate: (id: string) => void;
	onDelete: (id: string) => void;
	onToggleSelect: (id: string) => void;
	onRangeSelect: (id: string, additive: boolean) => void;
	onEnterSelect: (id: string) => void;
	onStartRename: () => void;
	onFinishRename: () => void;
	onFocusChange: (focused: boolean) => void;
	onContextMenu: (
		project: ProjectSummary,
		anchor: ProjectMenuAnchor,
		returnTo: RefObject<ViewInstance | null>,
	) => void;
	onActionSheet: (project: ProjectSummary) => void;
};

export function ProjectCard({
	width,
	height,
	showLayerCount = false,
	...props
}: ProjectItemProps & {
	width: number;
	height?: number;
	showLayerCount?: boolean;
}) {
	const item = useProjectItem(props);
	const { project, opening, renaming, selected } = props;
	const frameHeight = height ?? width;
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	const layerCount =
		showLayerCount && project.status === "ready" && project.layerCount > 1
			? project.layerCount
			: null;
	// The checkbox and More button take the print's top corners.
	const badgeLeft = item.showCheckbox ? 36 : 6;
	const badgeRight = item.showMore ? 42 : 6;
	return (
		<View {...item.rootProps} style={{ width }}>
			<Pressable {...item.pressProps} style={styles.card}>
				{(state) => {
					const { pressed } = interaction(state);
					return (
						<>
							<View
								style={[
									styles.print,
									{ height: frameHeight },
									nightPrint && styles.printNight,
									webTransition,
									item.lifted && styles.printLifted,
									(pressed || opening) && !item.isNaming && styles.printPressed,
								]}
							>
								<ProjectThumbnail
									url={project.status === "ready" ? project.thumbnail : null}
									unavailable={item.unavailable}
									width={width}
									height={frameHeight}
								/>
								{layerCount !== null && (
									<View
										pointerEvents="none"
										style={[styles.layerPill, { maxWidth: width - 12 }]}
									>
										<Ionicons
											name="layers-outline"
											size={11}
											color={colors.textSecondary}
										/>
										<Text
											key={String(numeralsReady)}
											numberOfLines={1}
											style={styles.layerPillText}
										>
											<Text style={numerals}>{layerCount}</Text> layers
										</Text>
									</View>
								)}
								{item.isTemplate && (
									<View
										pointerEvents="none"
										style={[
											styles.templatePill,
											{
												left: badgeLeft,
												maxWidth: width - badgeLeft - badgeRight,
											},
										]}
									>
										<Text numberOfLines={1} style={styles.templatePillText}>
											Template
										</Text>
									</View>
								)}
								{selected && (
									<View pointerEvents="none" style={styles.printSelectedRing} />
								)}
								{opening && (
									<View style={styles.openingOverlay}>
										<View style={styles.openingBadge}>
											<ActivityIndicator
												size="small"
												color={colors.textPrimary}
											/>
										</View>
									</View>
								)}
							</View>
							{!renaming && (
								<View style={styles.caption}>
									<Text
										ref={item.nameRef}
										style={styles.label}
										numberOfLines={1}
									>
										{item.label}
									</Text>
									<Detail item={item} />
								</View>
							)}
						</>
					);
				}}
			</Pressable>
			{/* Beside the card rather than in it, so a press on the field is the
			    field's alone. */}
			{renaming && (
				<View style={[styles.caption, styles.editingCaption]}>
					{item.nameField}
					<Detail item={item} />
				</View>
			)}
			{item.showCheckbox && (
				<View style={styles.selectBadge}>
					<SelectCheckbox
						selected={selected}
						label={item.spokenName}
						onSurface
						onPress={item.pressCheckbox}
					/>
				</View>
			)}
			{item.showMore && (
				<View style={styles.badges}>
					<MoreButton item={item} />
				</View>
			)}
		</View>
	);
}

export function ProjectRow(props: ProjectItemProps) {
	const item = useProjectItem(props);
	const { project, opening, disabled, renaming, selecting, selected } = props;
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	const size = item.size && (
		<Text key={String(numeralsReady)} style={styles.rowSize} numberOfLines={1}>
			{item.size}
		</Text>
	);
	return (
		<View
			{...item.rootProps}
			style={[
				styles.row,
				webTransition,
				selected ? styles.rowSelected : item.lifted && styles.rowHovered,
			]}
		>
			{selecting && (
				<SelectCheckbox
					selected={selected}
					label={item.spokenName}
					onPress={item.pressCheckbox}
				/>
			)}
			<Pressable
				{...item.pressProps}
				style={[styles.rowButton, renaming && styles.rowButtonNaming]}
			>
				{(state) => {
					const { pressed } = interaction(state);
					return (
						<>
							<View
								style={[
									styles.print,
									styles.rowPrint,
									nightPrint && styles.printNight,
									(pressed || opening) && !item.isNaming && styles.printPressed,
								]}
							>
								<ProjectThumbnail
									url={project.status === "ready" ? project.thumbnail : null}
									unavailable={item.unavailable}
									width={ROW_PRINT}
									height={ROW_PRINT}
								/>
								{opening && (
									<View style={styles.openingOverlay}>
										<ActivityIndicator
											size="small"
											color={colors.textPrimary}
										/>
									</View>
								)}
							</View>
							{!renaming && (
								<>
									<View style={styles.rowCaption}>
										<View style={styles.rowTitle}>
											<Text
												ref={item.nameRef}
												style={[styles.label, styles.rowTitleLabel]}
												numberOfLines={1}
											>
												{item.label}
											</Text>
											{item.isTemplate && (
												<View style={styles.rowTemplatePill}>
													<Text
														numberOfLines={1}
														style={styles.templatePillText}
													>
														Template
													</Text>
												</View>
											)}
										</View>
										<Text style={styles.date} numberOfLines={1}>
											{item.date}
										</Text>
									</View>
									{size}
								</>
							)}
						</>
					);
				}}
			</Pressable>
			{renaming && (
				<>
					<View style={[styles.rowCaption, styles.rowNaming]}>
						{item.nameField}
						<Text style={styles.date} numberOfLines={1}>
							{item.date}
						</Text>
					</View>
					{size}
				</>
			)}
			{!selecting && (
				<View style={styles.rowMore}>
					{!disabled && !item.isNaming && <MoreButton item={item} flat />}
				</View>
			)}
		</View>
	);
}

function ProjectThumbnail({
	url,
	unavailable,
	width,
	height,
}: {
	url: string | null;
	unavailable: boolean;
	width: number;
	height: number;
}) {
	const [failed, setFailed] = useState(false);
	if (!url || failed) {
		return (
			<Ionicons
				name={unavailable ? "alert-circle-outline" : "image-outline"}
				size={28}
				color={colors.textTertiary}
			/>
		);
	}
	return (
		<>
			{/* Thumbnails are PNGs only where the canvas is see-through. */}
			{url.startsWith("data:image/png") && (
				<CheckerFill
					width={width}
					height={height}
					cell={Math.max(4, Math.min(width, height) / 24)}
				/>
			)}
			<Image
				source={{ uri: url }}
				alt=""
				accessible={false}
				resizeMode="cover"
				onError={() => setFailed(true)}
				style={StyleSheet.absoluteFill}
			/>
		</>
	);
}

type ProjectItem = ReturnType<typeof useProjectItem>;

function useProjectItem({
	project,
	renaming,
	opening,
	disabled,
	selecting,
	selected,
	alwaysShowMore = false,
	useSheet = false,
	onOpen,
	onRename,
	onToggleSelect,
	onRangeSelect,
	onStartRename,
	onFinishRename,
	onFocusChange,
	onContextMenu,
	onActionSheet,
}: ProjectItemProps) {
	// Tracked around the item and its buttons together, so moving onto them
	// doesn't hide them.
	const [pointerOver, setPointerOver] = useState(false);
	const [keyboardFocused, setKeyboardFocused] = useState(false);
	const rootRef = useRef<ViewInstance>(null);
	const buttonRef = useRef<ViewInstance>(null);
	const nameInputRef = useRef<TextInputInstance>(null);
	const nameRef = useRef<ViewInstance>(null);
	const moreRef = useRef<ViewInstance>(null);
	const pendingOpen = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(pendingOpen.current), []);

	const unavailable = project.status === "unavailable";
	const isNaming = renaming && !unavailable;
	const label = unavailable
		? "Unavailable project"
		: displayLabel(project.label);
	const template = isTemplate(project);
	const spokenName = template ? `${label}, template` : label;
	const date = unavailable
		? "Needs a newer version of the app"
		: formatDate(project.updatedAt);
	const size = unavailable ? null : `${project.width} × ${project.height}`;
	const spokenSize = unavailable
		? ""
		: `, ${project.width} by ${project.height}${
				project.layerCount > 1 ? `, ${project.layerCount} layers` : ""
			}`;

	const webFocusProps = (
		Platform.OS === "web"
			? {
					onFocus: (event: { nativeEvent: { target?: unknown } }) => {
						onFocusChange(true);
						const target = event.nativeEvent.target;
						if (
							target instanceof HTMLElement &&
							target.matches(":focus-visible")
						) {
							setKeyboardFocused(true);
						}
					},
					onBlur: (event: { nativeEvent: { relatedTarget?: unknown } }) => {
						const root = rootRef.current as unknown as HTMLElement | null;
						const next = event.nativeEvent.relatedTarget;
						if (!(next instanceof Node) || !root?.contains(next)) {
							setKeyboardFocused(false);
							onFocusChange(false);
						}
					},
				}
			: {}
	) as object;

	const webContextMenuProps = (
		Platform.OS === "web" && !disabled
			? {
					onContextMenu: (event: {
						preventDefault?: () => void;
						clientX?: number;
						clientY?: number;
					}) => {
						event.preventDefault?.();
						const node = buttonRef.current as unknown as HTMLElement | null;
						const rect = node?.getBoundingClientRect();
						const x =
							event.clientX && event.clientX > 0
								? event.clientX
								: (rect?.left ?? 0) + (rect?.width ?? 0) / 2;
						const y =
							event.clientY && event.clientY > 0
								? event.clientY
								: (rect?.top ?? 0) + 32;
						onContextMenu(project, { type: "point", x, y }, buttonRef);
					},
				}
			: {}
	) as object;

	const openMore = () => {
		if (useSheet) {
			onActionSheet(project);
			return;
		}
		onContextMenu(project, { type: "ref", ref: moreRef }, buttonRef);
	};

	// On the web a double-click on the name renames, so a single click there
	// waits to see whether a second follows.
	const pressName = (event: { nativeEvent: unknown }) => {
		if (Platform.OS !== "web" || unavailable) return false;
		const click = event.nativeEvent as MouseEvent;
		const name = nameRef.current as unknown as HTMLElement | null;
		if (!(click.target instanceof Node) || !name?.contains(click.target)) {
			return false;
		}
		clearTimeout(pendingOpen.current);
		if (click.detail >= 2) {
			onStartRename();
		} else if (click.detail === 1) {
			pendingOpen.current = setTimeout(
				() => onOpen(project.id),
				DOUBLE_CLICK_MS,
			);
		} else {
			return false;
		}
		return true;
	};

	const rootProps = {
		ref: rootRef,
		onPointerEnter: (event: { nativeEvent: { pointerType?: string } }) => {
			if (event.nativeEvent.pointerType === "mouse") setPointerOver(true);
		},
		onPointerLeave: () => setPointerOver(false),
		...webFocusProps,
	};

	const pressDisabled = disabled || (!selecting && unavailable);

	const pressProps = {
		ref: buttonRef,
		disabled: pressDisabled,
		onPress: (event: { nativeEvent: unknown }) => {
			if (isNaming) {
				nameInputRef.current?.focus();
				return;
			}
			if (Platform.OS === "web") {
				const click = event.nativeEvent as MouseEvent;
				const mod = isMac ? click.metaKey : click.ctrlKey;
				if (click.shiftKey) {
					onRangeSelect(project.id, mod);
					return;
				}
				if (mod) {
					onToggleSelect(project.id);
					return;
				}
			}
			if (selecting) {
				onToggleSelect(project.id);
				return;
			}
			if (!pressName(event)) onOpen(project.id);
		},
		onLongPress: () => {
			if (selecting) return;
			if (useSheet) {
				onActionSheet(project);
				return;
			}
			if (pointerOver) return;
			onContextMenu(project, { type: "ref", ref: buttonRef }, buttonRef);
		},
		...webContextMenuProps,
		accessibilityRole: (selecting ? "checkbox" : "button") as
			| "checkbox"
			| "button",
		accessibilityLabel: `${spokenName}, ${date}${spokenSize}`,
		accessibilityState: selecting
			? { checked: selected, disabled: pressDisabled, busy: opening }
			: { disabled: pressDisabled, busy: opening },
		accessibilityHint: isNaming
			? "Edits the project name"
			: selecting
				? selected
					? "Deselects the project"
					: "Selects the project"
				: template
					? "Opens a copy of the template"
					: "Opens the project",
	};

	const nameField = unavailable ? (
		<Text style={styles.label} numberOfLines={1}>
			{label}
		</Text>
	) : (
		<NameField
			inputRef={nameInputRef}
			label={label}
			accessibilityLabel={`Project name, ${label}`}
			maxLength={NAME_MAX_LENGTH}
			normalize={projectName}
			disabled={disabled}
			autoFocus={renaming}
			onRename={(name) => onRename(project.id, name)}
			onDone={onFinishRename}
		/>
	);

	return {
		rootProps,
		pressProps,
		nameRef,
		moreRef,
		nameField,
		label,
		spokenName,
		date,
		size,
		unavailable,
		isTemplate: template,
		isNaming,
		lifted:
			pointerOver && !isNaming && (!unavailable || selecting) && !disabled,
		showCheckbox:
			!disabled && !isNaming && (selecting || selected || pointerOver),
		showMore:
			(alwaysShowMore || pointerOver || keyboardFocused) &&
			!disabled &&
			!isNaming &&
			!selecting,
		openMore,
		pressCheckbox: (event: { nativeEvent: unknown }) => {
			if (Platform.OS === "web") {
				const click = event.nativeEvent as MouseEvent;
				if (click.shiftKey) {
					const mod = isMac ? click.metaKey : click.ctrlKey;
					onRangeSelect(project.id, mod);
					return;
				}
			}
			onToggleSelect(project.id);
		},
	};
}

function SelectCheckbox({
	selected,
	label,
	onSurface = false,
	onPress,
}: {
	selected: boolean;
	label: string;
	onSurface?: boolean;
	onPress: (event: { nativeEvent: unknown }) => void;
}) {
	return (
		<Pressable
			hitSlop={11}
			onPress={onPress}
			accessibilityRole="checkbox"
			accessibilityLabel={`Select ${label}`}
			accessibilityState={{ checked: selected }}
			aria-checked={selected}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.checkbox,
					onSurface && styles.checkboxOnSurface,
					webTransition,
					selected && styles.checkboxSelected,
					!selected && (hovered || pressed) && styles.checkboxHovered,
				];
			}}
		>
			{selected && (
				<Ionicons name="checkmark" size={14} color={colors.onSelection} />
			)}
		</Pressable>
	);
}

function Detail({ item }: { item: ProjectItem }) {
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	return (
		<View style={styles.detail}>
			<Text style={[styles.date, styles.detailDate]} numberOfLines={1}>
				{item.date}
			</Text>
			{item.size && (
				<Text
					key={String(numeralsReady)}
					style={[styles.date, styles.detailSize]}
					numberOfLines={1}
				>
					{/* The web trims an ordinary space at the start of a line of text. */}
					{"\u00a0· "}
					<Text style={numeralsReady && numerals}>{item.size}</Text>
				</Text>
			)}
		</View>
	);
}

function MoreButton({
	item,
	flat = false,
}: {
	item: ProjectItem;
	flat?: boolean;
}) {
	const { anchor, tooltip } = useTooltip("More");
	return (
		<>
			<View ref={item.moreRef}>
				<Pressable
					{...anchor}
					hitSlop={8}
					onPress={item.openMore}
					accessibilityRole="button"
					accessibilityLabel={`${item.label} actions`}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.moreButton,
							flat && styles.moreButtonFlat,
							webTransition,
							(hovered || pressed) &&
								(flat
									? styles.moreButtonFlatHovered
									: styles.moreButtonHovered),
						];
					}}
				>
					<Ionicons
						name="ellipsis-horizontal"
						size={15}
						color={colors.textPrimary}
					/>
				</Pressable>
			</View>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	card: {
		gap: space.xs,
	},
	// A print on the table, with the canvas's shadows (see `EditorScene`).
	print: {
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
		borderRadius: 3,
		backgroundColor: colors.surface,
		boxShadow: `0 1px 1.5px ${colors.shadow}, 0 8px 18px -6px ${colors.shadow}`,
	},
	printNight: {
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	printLifted: {
		transform: [{ translateY: -2 }],
		boxShadow: `0 2px 3px ${colors.shadow}, 0 12px 22px -6px ${colors.shadow}`,
	},
	printPressed: {
		opacity: 0.8,
	},
	printSelectedRing: {
		...StyleSheet.absoluteFill,
		borderRadius: 3,
		borderWidth: 2,
		borderColor: colors.selection,
	},
	layerPill: {
		position: "absolute",
		bottom: 6,
		left: 6,
		flexDirection: "row",
		alignItems: "center",
		gap: 3,
		paddingHorizontal: 6,
		paddingVertical: 2,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		boxShadow: subtleShadow,
	},
	layerPillText: {
		...typography.caption,
		color: colors.textPrimary,
		flexShrink: 1,
	},
	templatePill: {
		position: "absolute",
		top: 6,
		paddingHorizontal: 6,
		paddingVertical: 2,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		boxShadow: subtleShadow,
	},
	templatePillText: {
		...typography.caption,
		color: colors.textSecondary,
	},
	rowTitle: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	rowTitleLabel: {
		flexShrink: 1,
	},
	rowTemplatePill: {
		flexShrink: 0,
		paddingHorizontal: 6,
		paddingVertical: 1,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	openingOverlay: {
		...StyleSheet.absoluteFill,
		alignItems: "center",
		justifyContent: "center",
	},
	openingBadge: {
		width: 34,
		height: 34,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	caption: {
		gap: 2,
		paddingHorizontal: 2,
	},
	label: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	date: {
		...typography.caption,
		color: colors.textOnMat,
	},
	// The system font and the numerals font on one baseline.
	detail: {
		flexDirection: "row",
		alignItems: "baseline",
	},
	detailDate: {
		flexShrink: 1,
		minWidth: 0,
	},
	detailSize: {
		flexShrink: 0,
	},
	// Where the caption sits in the card, with room for the field's padding.
	editingCaption: {
		marginTop: 6,
	},
	selectBadge: {
		position: "absolute",
		top: 8,
		left: 8,
	},
	checkbox: {
		width: 22,
		height: 22,
		borderRadius: 6,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: 1.5,
		borderColor: colors.textTertiary,
		backgroundColor: "transparent",
	},
	checkboxOnSurface: {
		backgroundColor: colors.surface,
		boxShadow: `0 1px 3px ${colors.shadow}`,
	},
	checkboxHovered: {
		borderColor: colors.textPrimary,
	},
	checkboxSelected: {
		borderWidth: 0,
		backgroundColor: colors.selection,
	},
	badges: {
		position: "absolute",
		top: 8,
		right: 8,
	},
	moreButton: {
		width: 28,
		height: 28,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	moreButtonFlat: {
		backgroundColor: "transparent",
		borderWidth: 0,
	},
	moreButtonHovered: {
		backgroundColor: colors.surfacePressed,
	},
	moreButtonFlatHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	row: {
		width: "100%",
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
	},
	rowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	rowSelected: {
		backgroundColor: colors.rowSelected,
	},
	rowButton: {
		flexGrow: 1,
		flexShrink: 1,
		flexBasis: 0,
		minWidth: 0,
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		paddingVertical: space.xs,
	},
	rowButtonNaming: {
		flexGrow: 0,
		flexBasis: "auto",
	},
	rowPrint: {
		width: ROW_PRINT,
		height: ROW_PRINT,
		boxShadow: `0 1px 1.5px ${colors.shadow}`,
	},
	rowCaption: {
		flex: 1,
		minWidth: 0,
		gap: 2,
	},
	rowNaming: {
		paddingVertical: space.xs,
	},
	rowSize: {
		...typography.numeral,
		color: colors.textOnMat,
		textAlign: "right",
	},
	rowMore: {
		width: 30,
	},
});
