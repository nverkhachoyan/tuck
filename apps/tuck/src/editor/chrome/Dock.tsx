import { type ReactNode, useRef } from "react";
import {
	Platform,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import Animated, { Easing, FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TextButton } from "@/ui/controls/TextButton";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import { colors, compactControls, space, typography } from "@/ui/theme";
import { useKeepTextFocus } from "../canvas/input/useEditTextGesture";
import { BarButton } from "../controls/BarControls";
import type { LayerAction } from "../controls/toolList";
import { LayersButton, type LayersToggle } from "./HeaderActions";
import { type ModeActionProps, modeActionButtons } from "./modeActions";

// At the default text size. The hybrid idle dock (tabs + tool strip) and active
// tool panels (content + 44 pt footer) both share this exact 144 pt budget so
// switching tabs, selecting layers, or opening tools never shifts the canvas.
const TAB_ROW_HEIGHT = 50;
const TOOL_ROW_HEIGHT = 94;
const FOOTER_HEIGHT = 44;
// Android's line heights for tab + caption labels; iOS's are shorter.
const TAB_LINE = 18;
const CAPTION_LINE = 16;
// Wide enough for the text panel's tabs and actions side by side.
const DOCK_MAX_WIDTH = 520;
const DOCK_MARGIN = 10;
const KEYBOARD_GAP = 8;
// How far the dock reaches into the home indicator's area, still clear of the
// indicator itself. Android's navigation bar fills its whole inset.
const HOME_INDICATOR_OVERLAP = Platform.OS === "android" ? 0 : 8;
// The narrowest phone, at the default text size, whose footer fits a selection's
// action beside its title (widened when the thumb-arc Layers button shares the right).
const ACTION_AND_TITLE_WIDTH = 386;
const ACTION_LAYERS_AND_TITLE_WIDTH = 426;
export const PANEL_GAP = compactControls ? space.xs : space.sm;
const PANEL_IN = FadeIn.duration(220).easing(Easing.bezier(0.2, 0, 0, 1));
const PANEL_OUT = FadeOut.duration(120);

/** Pure height calculation so tests can assert constant dock height up to `MAX_TEXT_SCALE`. */
export function dockHeights(fontScale: number) {
	const growth = Math.min(Math.max(fontScale, 1), MAX_TEXT_SCALE) - 1;
	const tabs = TAB_ROW_HEIGHT + Math.ceil(TAB_LINE * growth);
	const toolRow = TOOL_ROW_HEIGHT + 2 * Math.ceil(CAPTION_LINE * growth);
	return { dock: tabs + toolRow, tabs, toolRow };
}

/**
 * The dock's heights, which grow with text scale up to `MAX_TEXT_SCALE`.
 * Every dock panel shares `dock`, so the fitted canvas never shifts when the
 * idle tab, selection, or open tool changes.
 */
function useDockHeights() {
	const { fontScale } = useWindowDimensions();
	return dockHeights(fontScale);
}

// Distance from the canvas bottom to the top of the dock, including any
// keyboard overlap (`useKeyboardOverlap`).
export function useDockInset(keyboardOverlap = 0): number {
	const { bottom } = useSafeAreaInsets();
	const { dock } = useDockHeights();
	return dockBottom(bottom, keyboardOverlap) + dock;
}

function dockBottom(safeAreaBottom: number, keyboardOverlap = 0) {
	if (keyboardOverlap > 0) return keyboardOverlap + KEYBOARD_GAP;
	return Math.max(DOCK_MARGIN, safeAreaBottom - HOME_INDICATOR_OVERLAP);
}

export function Dock({
	activeChromePanel,
	footer,
	keyboardOverlap = 0,
	rightInset = 0,
	keepFocus = false,
	children,
}: {
	activeChromePanel: string;
	footer?: ReactNode;
	keyboardOverlap?: number;
	rightInset?: number;
	keepFocus?: boolean;
	children: ReactNode;
}) {
	const { bottom } = useSafeAreaInsets();
	const { dock: height } = useDockHeights();
	const dockRef = useRef<ViewInstance>(null);
	useKeepTextFocus(dockRef, keepFocus);
	const panelKey =
		activeChromePanel === "pen" || activeChromePanel === "eraser"
			? "draw"
			: activeChromePanel;
	return (
		<View
			ref={dockRef}
			style={[
				styles.bar,
				keyboardOverlap > 0 && { bottom: keyboardOverlap },
				{
					paddingBottom: dockBottom(bottom, keyboardOverlap) - keyboardOverlap,
					paddingRight: rightInset,
				},
			]}
		>
			<View style={[styles.column, { height }]}>
				<View style={styles.content}>
					<Animated.View
						key={panelKey}
						entering={PANEL_IN}
						exiting={PANEL_OUT}
						style={[StyleSheet.absoluteFill, styles.panel]}
					>
						{children}
					</Animated.View>
				</View>
				{footer}
			</View>
		</View>
	);
}

// A filled Done ("Redact 5 chosen") takes the title's room, since the
// highlighted tool already says where you are.
export function DockFooter({
	title,
	selectionAction,
	layers,
	...actions
}: {
	title: string;
	selectionAction?: LayerAction;
	layers?: LayersToggle;
} & ModeActionProps) {
	const { cancel, done, doneIsText, remove } = modeActionButtons(
		actions,
		"dock",
	);
	const { width, fontScale } = useWindowDimensions();
	const doneIsPhrase =
		actions.doneVariant === "primary" &&
		actions.doneLabel !== undefined &&
		actions.doneLabel !== "Done";
	const minTitleWidth = layers
		? ACTION_LAYERS_AND_TITLE_WIDTH
		: ACTION_AND_TITLE_WIDTH;
	const titleFits =
		!selectionAction ||
		width >= minTitleWidth * Math.min(fontScale, MAX_TEXT_SCALE);
	return (
		<View style={styles.footer}>
			{/* Equal ends center the title; without one, the phrase needs the room. */}
			<View style={doneIsPhrase ? styles.footerStart : styles.footerEnd}>
				{cancel}
				{remove}
				{actions.onReset && (
					<View style={styles.textButton}>
						<TextButton label="Reset" onPress={actions.onReset} />
					</View>
				)}
				{selectionAction && <BarButton {...selectionAction} />}
			</View>
			{!doneIsPhrase && titleFits && (
				<Text style={styles.title} numberOfLines={1} accessibilityRole="header">
					{title}
				</Text>
			)}
			<View style={[styles.footerEnd, styles.footerEndRight]}>
				{layers && <LayersButton {...layers} variant="dock" />}
				{done && doneIsText ? (
					<View style={styles.textButton}>{done}</View>
				) : (
					done
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	// Down to the screen's edge, under the home indicator, so nothing shows
	// beneath it.
	bar: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		backgroundColor: colors.background,
	},
	column: {
		width: "100%",
		maxWidth: DOCK_MAX_WIDTH,
		alignSelf: "center",
	},
	content: {
		flex: 1,
	},
	panel: {
		flexDirection: "row",
	},
	footer: {
		height: FOOTER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: 8,
	},
	footerStart: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
	},
	footerEnd: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
	},
	footerEndRight: {
		justifyContent: "flex-end",
	},
	// A text button's box reaches past its label, which at the footer's end
	// would put it off the screen.
	textButton: {
		marginHorizontal: space.xs,
	},
	title: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		textAlign: "center",
		paddingHorizontal: space.xs,
		flexShrink: 1,
	},
});
