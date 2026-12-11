import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	StyleSheet,
	Text,
	type TextInputInstance,
	View,
	type ViewInstance,
} from "react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import {
	NAME_MAX_LENGTH,
	type ProjectSummary,
	projectName,
} from "@/projects/projectFile";
import { NameField } from "@/ui/controls/NameField";
import { interaction } from "@/ui/interaction";
import { showAlert } from "@/ui/overlays/showAlert";
import { useTooltip } from "@/ui/overlays/Tooltip";
import {
	colorScheme,
	colors,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { ProjectThumbnail } from "./ProjectThumbnail";
import { displayLabel, formatDate } from "./projectGrid";

const nightPrint = colorScheme === "dark";
// How long a click on the name waits for a second click, which renames.
const DOUBLE_CLICK_MS = 300;

type ProjectCardProps = {
	project: ProjectSummary;
	width: number;
	order: number;
	renaming: boolean;
	opening: boolean;
	disabled: boolean;
	onOpen: (id: string) => void;
	onRename: (id: string, name: string) => void;
	onDuplicate: (id: string) => void;
	onDelete: (id: string) => void;
	onStartRename: () => void;
	onFinishRename: () => void;
	onFocusChange: (focused: boolean) => void;
	onContextMenu: (
		project: ProjectSummary,
		x: number,
		y: number,
		returnTo: RefObject<ViewInstance | null>,
	) => void;
};

export function ProjectCard({
	project,
	width,
	order,
	renaming,
	opening,
	disabled,
	onOpen,
	onRename,
	onDuplicate,
	onDelete,
	onStartRename,
	onFinishRename,
	onFocusChange,
	onContextMenu,
}: ProjectCardProps) {
	// Tracked around the card and its buttons together, so moving onto them
	// doesn't hide them.
	const [pointerOver, setPointerOver] = useState(false);
	const [keyboardFocused, setKeyboardFocused] = useState(false);
	const cardRootRef = useRef<ViewInstance>(null);
	const cardButtonRef = useRef<ViewInstance>(null);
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
	const detail = unavailable
		? "Needs a newer version of the app"
		: formatDate(project.updatedAt);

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
						const root = cardRootRef.current as unknown as HTMLElement | null;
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
						const node = cardButtonRef.current as unknown as HTMLElement | null;
						const rect = node?.getBoundingClientRect();
						const x =
							event.clientX && event.clientX > 0
								? event.clientX
								: (rect?.left ?? 0) + (rect?.width ?? 0) / 2;
						const y =
							event.clientY && event.clientY > 0
								? event.clientY
								: (rect?.top ?? 0) + 32;
						onContextMenu(project, x, y, cardButtonRef);
					},
				}
			: {}
	) as object;

	const lifted = pointerOver && !isNaming && !unavailable && !disabled;

	const showActions = () => {
		// Android shows only the first three buttons, so Cancel is
		// dropped there. Back or a tap outside closes the menu instead.
		showAlert(
			label,
			detail,
			[
				...(unavailable
					? []
					: [
							{
								text: "Rename",
								onPress: onStartRename,
							},
							{
								text: "Duplicate",
								onPress: () => onDuplicate(project.id),
							},
						]),
				{
					text: "Delete",
					style: "destructive",
					onPress: () => onDelete(project.id),
				},
				{ text: "Cancel", style: "cancel" },
			],
			{ cancelable: true },
		);
	};

	const openMore = () => {
		if (Platform.OS !== "web") {
			showActions();
			return;
		}
		const node = moreRef.current as unknown as HTMLElement | null;
		const rect = node?.getBoundingClientRect();
		onContextMenu(
			project,
			rect?.left ?? 0,
			(rect?.bottom ?? 0) + 4,
			cardButtonRef,
		);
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

	return (
		<Animated.View
			ref={cardRootRef}
			entering={FadeInDown.delay(order * 45).duration(420)}
			style={{ width }}
			onPointerEnter={(event) => {
				if (event.nativeEvent.pointerType === "mouse") setPointerOver(true);
			}}
			onPointerLeave={() => setPointerOver(false)}
			{...webFocusProps}
		>
			<Pressable
				ref={cardButtonRef}
				disabled={disabled || unavailable}
				onPress={(event) => {
					if (isNaming) {
						nameInputRef.current?.focus();
						return;
					}
					if (!pressName(event)) onOpen(project.id);
				}}
				onLongPress={() => {
					if (Platform.OS === "web") {
						if (pointerOver) return;
						const node = cardButtonRef.current as unknown as HTMLElement | null;
						const rect = node?.getBoundingClientRect();
						onContextMenu(
							project,
							(rect?.left ?? 0) + (rect?.width ?? 0) / 2,
							(rect?.bottom ?? 0) - 8,
							cardButtonRef,
						);
						return;
					}
					showActions();
				}}
				{...webContextMenuProps}
				accessibilityRole="button"
				accessibilityLabel={`${label}, ${detail}`}
				accessibilityState={{
					disabled: disabled || unavailable,
					busy: opening,
				}}
				accessibilityHint={
					isNaming ? "Edits the project name" : "Opens the project"
				}
				style={styles.card}
			>
				{(state) => {
					const { pressed } = interaction(state);
					return (
						<>
							<View
								style={[
									styles.print,
									{ height: width },
									nightPrint && styles.printNight,
									webTransition,
									lifted && styles.printLifted,
									(pressed || opening) && !isNaming && styles.printPressed,
								]}
							>
								<ProjectThumbnail
									url={unavailable ? null : project.thumbnail}
									unavailable={unavailable}
									size={width}
								/>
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
									<Text ref={nameRef} style={styles.label} numberOfLines={1}>
										{label}
									</Text>
									<Text style={styles.date} numberOfLines={1}>
										{detail}
									</Text>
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
					{unavailable ? (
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
					)}
					<Text style={styles.date} numberOfLines={1}>
						{detail}
					</Text>
				</View>
			)}
			{(pointerOver || keyboardFocused) && !disabled && !isNaming && (
				<Animated.View entering={ZoomIn.duration(160)} style={styles.badges}>
					<CardButton
						buttonRef={moreRef}
						icon="ellipsis-horizontal"
						tooltipLabel="More"
						label={`${label} actions`}
						onPress={openMore}
					/>
				</Animated.View>
			)}
		</Animated.View>
	);
}

function CardButton({
	buttonRef,
	icon,
	tooltipLabel,
	label,
	onPress,
}: {
	buttonRef: RefObject<ViewInstance | null>;
	icon: ComponentProps<typeof Ionicons>["name"];
	tooltipLabel: string;
	label: string;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(tooltipLabel);
	return (
		<>
			<View ref={buttonRef}>
				<Pressable
					{...anchor}
					hitSlop={6}
					onPress={onPress}
					accessibilityRole="button"
					accessibilityLabel={label}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.cardButton,
							webTransition,
							(hovered || pressed) && styles.cardButtonHovered,
						];
					}}
				>
					<Ionicons name={icon} size={15} color={colors.textPrimary} />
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
		borderWidth: 1,
		borderColor: colors.borderStrong,
	},
	printLifted: {
		transform: [{ translateY: -2 }],
		boxShadow: `0 2px 3px ${colors.shadow}, 0 12px 22px -6px ${colors.shadow}`,
	},
	printPressed: {
		opacity: 0.8,
	},
	openingOverlay: {
		...StyleSheet.absoluteFill,
		alignItems: "center",
		justifyContent: "center",
	},
	openingBadge: {
		width: 34,
		height: 34,
		borderRadius: 17,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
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
	// Where the caption sits in the card, with room for the field's padding.
	editingCaption: {
		marginTop: 6,
	},
	badges: {
		position: "absolute",
		top: 8,
		right: 8,
		flexDirection: "row",
		gap: 6,
	},
	cardButton: {
		width: 30,
		height: 30,
		borderRadius: 15,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
	},
	cardButtonHovered: {
		backgroundColor: colors.surfacePressed,
	},
});
