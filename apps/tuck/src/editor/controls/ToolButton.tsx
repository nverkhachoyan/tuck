import {
	Children,
	createContext,
	isValidElement,
	type ReactNode,
	type RefObject,
	useContext,
	useState,
} from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	type TextStyle,
	View,
	type ViewInstance,
} from "react-native";
import { hapticTick } from "@/platform/haptics";
import { fadeTo } from "@/ui/color/gradient";
import { Highlight } from "@/ui/controls/Highlight";
import { chosenOnWeb, interaction, pressAtOnce } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { ToolGlyph } from "./ToolGlyph";
import type { ToolIcon } from "./toolList";

const TOOL_WIDTH = 56;
const ROW_GAP = 12;

// Shrinks long labels to fit phone grid cells on native. Web ignores
// `adjustsFontSizeToFit` and would clip them, so there they run past the cell.
const oneLine =
	Platform.OS === "web"
		? undefined
		: ({
				numberOfLines: 1,
				adjustsFontSizeToFit: true,
				minimumFontScale: 0.8,
			} as const);
const unwrapped =
	Platform.OS === "web"
		? ({ whiteSpace: "nowrap" } as unknown as TextStyle)
		: null;

// In a column, tooltips go beside the tools rather than over the next one down.
const InRail = createContext(false);

// Only one thing is ever highlighted, by `selected`. `marked` (the rail's open
// tool) and `open` (a button whose tray is open) show by a bold label alone.
// `chosenFill="ink"` fills a chosen tile with ink instead of the highlighter.
export function ToolButton({
	label,
	icon,
	glyph,
	shortcut,
	tone = "default",
	disabled = false,
	selected,
	marked,
	open,
	busy = false,
	compact = false,
	singleLine = false,
	spotlight = false,
	buttonRef,
	hasFlyout = false,
	large = false,
	opensCard = false,
	chosenFill = "highlight",
	onFlyout,
	onPress,
}: {
	label: string;
	icon: ToolIcon;
	// Drawn in place of `icon`, and given its color when it's a function.
	glyph?: ReactNode | ((ink: string) => ReactNode);
	shortcut?: string;
	tone?: "default" | "danger";
	disabled?: boolean;
	selected?: boolean;
	marked?: boolean;
	open?: boolean;
	busy?: boolean;
	compact?: boolean;
	singleLine?: boolean;
	// Subtle tonal fill (`colors.selectedFill`) for high-value tools (e.g. Find, Remove BG).
	spotlight?: boolean;
	buttonRef?: RefObject<ViewInstance | null>;
	hasFlyout?: boolean;
	// Fits a `PenGlyph`, with its label only for a screen reader.
	large?: boolean;
	// Marks a chosen tile that another tap opens options for.
	opensCard?: boolean;
	chosenFill?: "highlight" | "ink";
	onFlyout?: () => void;
	onPress: () => void;
}) {
	const inRail = useContext(InRail);
	const small = inRail && compactControls;
	// The rail shows icons alone, with the key letter in a corner on the web;
	// the label is for the tooltip and a screen reader.
	const iconOnly = inRail;
	const hasTooltip = Boolean(shortcut || iconOnly);
	const { anchor, tooltip } = useTooltip(
		label,
		shortcut,
		inRail ? "right" : "below",
	);
	const inactive = disabled || busy;
	const danger = tone === "danger";
	const highlighted = (!!selected && !marked) || (iconOnly && !!marked);
	const inked = highlighted && chosenFill === "ink";
	const swiped = highlighted && !inked;
	const chosen = !!selected || !!marked;
	const ink = danger
		? colors.danger
		: inked
			? colors.onPrimary
			: colors.textPrimary;

	const markerInk = inked
		? colors.onPrimary
		: swiped || chosen
			? colors.textPrimary
			: colors.textTertiary;

	const handlePress = () => {
		if (hasFlyout && onFlyout && chosen) {
			onFlyout();
			return;
		}
		onPress();
	};

	const handleLongPress = () => {
		if (hasFlyout && onFlyout && !inactive) {
			hapticTick();
			onFlyout();
		}
	};

	const webContextMenu = (
		Platform.OS === "web" && hasFlyout && onFlyout
			? {
					onContextMenu: (event: { preventDefault?: () => void }) => {
						event.preventDefault?.();
						onFlyout();
					},
				}
			: {}
	) as object;

	return (
		<>
			<Pressable
				{...(hasTooltip ? anchor : undefined)}
				// The tooltip's anchor and a popover's share this pressable.
				ref={(node: ViewInstance | null) => {
					if (hasTooltip && anchor.ref) anchor.ref.current = node;
					if (buttonRef) buttonRef.current = node;
				}}
				{...pressAtOnce}
				{...webContextMenu}
				hitSlop={8}
				disabled={inactive}
				onPress={handlePress}
				onLongPress={hasFlyout ? handleLongPress : undefined}
				delayLongPress={350}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{
					disabled: inactive,
					busy,
					selected: chosen,
					expanded: open,
				}}
				aria-expanded={open}
				{...chosenOnWeb(
					selected === undefined && marked === undefined ? undefined : chosen,
				)}
				style={[
					styles.container,
					compact && styles.compact,
					small && styles.small,
					iconOnly && styles.iconOnly,
					large && styles.large,
					disabled && styles.disabled,
				]}
			>
				{(state) => {
					const { pressed, hovered } = interaction(state);
					const lit = !inactive && (hovered || pressed);
					return (
						<>
							{swiped && (
								<Highlight
									style={
										iconOnly ? styles.railHighlight : !large && styles.highlight
									}
								/>
							)}
							<View
								style={[
									styles.tile,
									compact && styles.compactTile,
									iconOnly && styles.railTile,
									small && styles.smallTile,
									large && styles.largeTile,
									webTransition,
									inked
										? [
												styles.tileInk,
												lit && styles.tileInkHovered,
												!inactive && pressed && styles.tileInkPressed,
											]
										: spotlight
											? [
													styles.tileSpotlight,
													lit && styles.tileSpotlightHovered,
													!inactive && pressed && styles.tileSpotlightPressed,
												]
											: [
													lit &&
														(danger ? styles.tileDanger : styles.tileHovered),
													!inactive && pressed && styles.tilePressed,
												],
								]}
							>
								{busy ? (
									<ActivityIndicator color={ink} />
								) : (
									((typeof glyph === "function" ? glyph(ink) : glyph) ?? (
										<ToolGlyph
											icon={icon}
											size={small ? 19 : iconOnly ? 22 : 24}
											color={ink}
										/>
									))
								)}
								{Platform.OS === "web" && iconOnly && shortcut && (
									<Text
										style={[
											styles.railKey,
											{
												color: highlighted
													? ink
													: spotlight
														? colors.textSecondary
														: colors.textTertiary,
											},
										]}
										accessible={false}
									>
										{shortcut}
									</Text>
								)}
								{hasFlyout && !busy && (
									<View
										style={[
											iconOnly
												? styles.railFlyoutMarker
												: [
														styles.flyoutMarker,
														small && styles.smallFlyoutMarker,
													],
											iconOnly
												? { borderTopColor: markerInk }
												: { borderBottomColor: markerInk },
										]}
									/>
								)}
							</View>
							{opensCard && (
								<View
									style={[
										styles.cardMarker,
										{ borderBottomColor: markerInk },
										open && styles.cardMarkerOpen,
									]}
								/>
							)}
							{!iconOnly && !large && (
								<Text
									{...((compact || singleLine) && oneLine)}
									style={[
										styles.label,
										(compact || singleLine) && unwrapped,
										compact && styles.compactLabel,
										inRail && styles.railLabel,
										small && styles.smallLabel,
										swiped && styles.labelSelected,
										(open || marked) && styles.labelOpen,
									]}
								>
									{label}
								</Text>
							)}
						</>
					);
				}}
			</Pressable>
			{hasTooltip && tooltip}
		</>
	);
}

export function ToolGrid({ children }: { children: ReactNode }) {
	const tools = Children.toArray(children);
	const columns = Math.min(6, Math.ceil(tools.length / 2));
	return (
		<View style={styles.grid}>
			{tools.map((tool) => (
				<View
					key={isValidElement(tool) ? tool.key : null}
					style={[styles.cell, { width: `${100 / columns}%` }]}
				>
					{tool}
				</View>
			))}
		</View>
	);
}

export function railOverflowFades({
	viewportHeight,
	contentHeight,
	scrollY,
}: {
	viewportHeight: number;
	contentHeight: number;
	scrollY: number;
}): { top: boolean; bottom: boolean } {
	if (viewportHeight <= 0 || contentHeight <= viewportHeight + 2) {
		return { top: false, bottom: false };
	}
	return {
		top: scrollY > 2,
		bottom: contentHeight - viewportHeight - scrollY > 2,
	};
}

export function ToolRow({
	vertical = false,
	footer,
	children,
}: {
	vertical?: boolean;
	// Pinned below the vertical rail's scroll area behind a hairline rule.
	footer?: ReactNode;
	children: ReactNode;
}) {
	const [width, setWidth] = useState(0);
	const [tilesWidth, setTilesWidth] = useState(0);
	const [viewportHeight, setViewportHeight] = useState(0);
	const [contentHeight, setContentHeight] = useState(0);
	const [scrollY, setScrollY] = useState(0);
	if (vertical) {
		const fades = railOverflowFades({
			viewportHeight,
			contentHeight,
			scrollY,
		});
		return (
			<InRail.Provider value={true}>
				<View style={styles.rail}>
					<View style={styles.railScrollWrap}>
						<ScrollView
							style={styles.railScroll}
							showsVerticalScrollIndicator={false}
							keyboardShouldPersistTaps="handled"
							contentContainerStyle={styles.column}
							scrollEventThrottle={16}
							onLayout={(event) => {
								const next = event.nativeEvent.layout.height;
								setViewportHeight((prev) =>
									Math.abs(prev - next) < 1 ? prev : next,
								);
							}}
							onContentSizeChange={(_w, next) =>
								setContentHeight((prev) =>
									Math.abs(prev - next) < 1 ? prev : next,
								)
							}
							onScroll={(event) =>
								setScrollY(event.nativeEvent.contentOffset.y)
							}
						>
							{children}
						</ScrollView>
						{fades.top && (
							<View pointerEvents="none" style={styles.railFadeTop} />
						)}
						{fades.bottom && (
							<View pointerEvents="none" style={styles.railFadeBottom} />
						)}
					</View>
					{footer && (
						<View style={styles.railFooter}>
							<View style={styles.railFooterRule} />
							{footer}
						</View>
					)}
				</View>
			</InRail.Provider>
		);
	}
	const count = Children.toArray(children).length;
	const tiles = tilesWidth || count * TOOL_WIDTH;
	const fit =
		width > 0
			? Math.min(1, Math.max(0, (width - tiles) / (ROW_GAP * (count + 1))))
			: 1;
	const gap = ROW_GAP * fit;
	return (
		<ScrollView
			horizontal
			showsHorizontalScrollIndicator={false}
			keyboardShouldPersistTaps="handled"
			style={styles.rowScroll}
			contentContainerStyle={styles.rowContent}
			onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
		>
			<View
				style={[styles.row, { gap, paddingHorizontal: gap }]}
				onLayout={(event) => {
					const measured = event.nativeEvent.layout.width - gap * (count + 1);
					if (Math.abs(measured - tiles) >= 1) setTilesWidth(measured);
				}}
			>
				{children}
			</View>
		</ScrollView>
	);
}

const RAIL_FADE_HEIGHT = 24;

const styles = StyleSheet.create({
	rowScroll: {
		flex: 1,
	},
	rail: {
		flex: 1,
		minHeight: 0,
	},
	railScrollWrap: {
		flex: 1,
		minHeight: 0,
		overflow: "hidden",
	},
	railScroll: {
		flex: 1,
	},
	railFadeTop: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		height: RAIL_FADE_HEIGHT,
		...fadeTo("top", colors.background),
	},
	railFadeBottom: {
		position: "absolute",
		bottom: 0,
		left: 0,
		right: 0,
		height: RAIL_FADE_HEIGHT,
		...fadeTo("bottom", colors.background),
	},
	railFooter: {
		alignItems: "center",
		paddingBottom: space.xs,
		gap: space.xxs,
	},
	railFooterRule: {
		alignSelf: "stretch",
		height: StyleSheet.hairlineWidth,
		marginHorizontal: space.xs,
		backgroundColor: colors.border,
	},
	column: {
		alignItems: "center",
		gap: 2,
		paddingVertical: space.xs,
	},
	// `flex` would hold the row to the panel's width, so it would never scroll.
	rowContent: {
		flexGrow: 1,
		justifyContent: "center",
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
	},
	container: {
		minWidth: TOOL_WIDTH,
		alignItems: "center",
		gap: 6,
	},
	compact: {
		gap: 1,
	},
	small: {
		minWidth: 52,
		gap: 2,
	},
	iconOnly: {
		minWidth: 0,
		gap: 0,
	},
	large: {
		gap: 0,
	},
	grid: {
		flex: 1,
		flexDirection: "row",
		flexWrap: "wrap",
		justifyContent: "center",
		alignContent: "center",
		rowGap: 2,
		paddingHorizontal: 8,
	},
	cell: {
		alignItems: "center",
	},
	// Down past the label's descenders.
	highlight: {
		bottom: -4,
	},
	disabled: {
		opacity: 0.35,
	},
	tile: {
		width: 48,
		height: 48,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	tileHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	tileDanger: {
		backgroundColor: colors.dangerSoft,
	},
	// Two rows of these and the Tools handle fill the dock.
	compactTile: {
		width: 44,
		height: 38,
	},
	largeTile: {
		width: 64,
		height: 76,
	},
	railTile: {
		width: 40,
		height: 40,
	},
	smallTile: {
		width: 32,
		height: 32,
	},
	// Inside the tile, so the swipe stays within the rail's narrow strip.
	railHighlight: {
		top: 4,
		right: 3,
		bottom: 3,
		left: 4,
	},
	railKey: {
		...typography.numeralSmall,
		fontSize: 9,
		lineHeight: 10,
		position: "absolute",
		right: 3,
		bottom: 2,
	},
	tilePressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.92 }],
	},
	tileSpotlight: {
		backgroundColor: colors.selectedFill,
	},
	tileSpotlightHovered: {
		backgroundColor: colors.controlFillHover,
	},
	tileSpotlightPressed: {
		backgroundColor: colors.controlFillPressed,
		transform: [{ scale: 0.92 }],
	},
	tileInk: {
		backgroundColor: colors.primary,
	},
	tileInkHovered: {
		backgroundColor: colors.primaryHover,
	},
	tileInkPressed: {
		backgroundColor: colors.primaryPressed,
		transform: [{ scale: 0.92 }],
	},
	flyoutMarker: {
		position: "absolute",
		right: 3,
		bottom: 3,
		width: 0,
		height: 0,
		borderStyle: "solid",
		borderLeftWidth: 5,
		borderLeftColor: "transparent",
		borderBottomWidth: 5,
		borderRightWidth: 0,
		borderTopWidth: 0,
	},
	smallFlyoutMarker: {
		right: 2,
		bottom: 2,
		borderLeftWidth: 4,
		borderBottomWidth: 4,
	},
	// Points at the card that opens over the dock, then back down at the dock.
	cardMarker: {
		position: "absolute",
		top: 7,
		right: 6,
		width: 0,
		height: 0,
		borderStyle: "solid",
		borderLeftWidth: 4,
		borderLeftColor: "transparent",
		borderRightWidth: 4,
		borderRightColor: "transparent",
		borderBottomWidth: 5,
		borderTopWidth: 0,
	},
	cardMarkerOpen: {
		transform: [{ rotate: "180deg" }],
	},
	// At the top, clear of the key letter, pointing out of the rail.
	railFlyoutMarker: {
		position: "absolute",
		right: 2,
		top: 2,
		width: 0,
		height: 0,
		borderStyle: "solid",
		borderLeftWidth: 4,
		borderLeftColor: "transparent",
		borderTopWidth: 4,
		borderRightWidth: 0,
		borderBottomWidth: 0,
	},
	label: {
		...typography.caption,
		letterSpacing: 0.1,
		color: colors.textPrimary,
		textAlign: "center",
		// Room past the label for the highlight's rounded, tilted corners.
		paddingHorizontal: 6,
	},
	// Keeps neighbouring labels apart when one fills its cell.
	compactLabel: {
		paddingHorizontal: space.xxs / 2,
	},
	smallLabel: {
		fontSize: 11,
		lineHeight: 13,
	},
	railLabel: {
		paddingHorizontal: 0,
	},
	labelSelected: {
		color: colors.textPrimary,
	},
	labelOpen: {
		fontWeight: "700",
	},
});
