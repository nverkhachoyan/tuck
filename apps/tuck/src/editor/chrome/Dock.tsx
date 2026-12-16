import { type ReactNode, useEffect, useRef } from "react";
import {
	Platform,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import Animated, { Easing, FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TextButton } from "@/ui/controls/TextButton";
import { compactControls } from "@/ui/density";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { BarButton } from "../shell/ContextBar";
import type { LayerAction } from "../shell/LayerActionsPanel";
import { type ModeActionProps, modeActionButtons } from "../shell/modeActions";

// Fixed height shared by every dock panel so the fitted canvas never shifts
// when the selection or open tool changes.
const CONTENT_HEIGHT = 100;
const FOOTER_HEIGHT = 44;
export const DOCK_HEIGHT = CONTENT_HEIGHT + FOOTER_HEIGHT;
// Wide enough for the text panel's tabs and actions side by side.
export const DOCK_MAX_WIDTH = 520;
const DOCK_MARGIN = 10;
const KEYBOARD_GAP = 8;
// How far the dock reaches into the home indicator's area, still clear of the
// indicator itself. Android's navigation bar fills its whole inset.
const HOME_INDICATOR_OVERLAP = Platform.OS === "android" ? 0 : 8;
export const INSPECTOR_WIDTH = 288;
// In line with the layers' rows.
const INSPECTOR_PADDING = 20;
// Two rows and the heading, however tall Properties is.
const LAYERS_MIN_HEIGHT = 200;
// The narrowest phone, at the default text size, whose footer fits a selection's
// action beside its title.
const ACTION_AND_TITLE_WIDTH = 370;
export const PANEL_GAP = compactControls ? space.xs : space.sm;
export const PANEL_IN = FadeIn.duration(220).easing(
	Easing.bezier(0.2, 0, 0, 1),
);
export const PANEL_OUT = FadeOut.duration(120);

// Distance from the canvas bottom to the top of the dock, including any
// keyboard overlap (`useKeyboardOverlap`).
export function useDockInset(keyboardOverlap = 0): number {
	const { bottom } = useSafeAreaInsets();
	return dockBottom(bottom, keyboardOverlap) + DOCK_HEIGHT;
}

export function dockBottom(safeAreaBottom: number, keyboardOverlap = 0) {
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
	// While text is typed, a press in the dock must leave the caret in the
	// hidden input.
	keepFocus?: boolean;
	children: ReactNode;
}) {
	const { bottom } = useSafeAreaInsets();
	const dockRef = useRef<ViewInstance>(null);
	useEffect(() => {
		if (!keepFocus || Platform.OS !== "web") return;
		const node = dockRef.current as unknown as HTMLElement | null;
		const keep = (event: MouseEvent) => event.preventDefault();
		node?.addEventListener("mousedown", keep, true);
		return () => node?.removeEventListener("mousedown", keep, true);
	}, [keepFocus]);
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
			<View style={styles.column}>
				<View style={footer ? styles.content : styles.fullContent}>
					<Animated.View
						key={activeChromePanel}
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

/**
 * The wide editor's right panel, docked to the window's edge: `top`, which
 * scrolls when it's tall, over what fills the rest.
 */
export function Inspector({
	top,
	children,
}: {
	top?: ReactNode;
	children: ReactNode;
}) {
	const { bottom } = useSafeAreaInsets();
	return (
		<View style={[styles.inspector, { paddingBottom: bottom }]}>
			<ScrollView style={styles.inspectorTop}>{top}</ScrollView>
			<View style={styles.inspectorMiddle}>{children}</View>
		</View>
	);
}

/** A titled part of the wide editor's right panel, with a seam under it. */
export function PanelSection({
	title,
	onReset,
	children,
}: {
	title: string;
	onReset?: () => void;
	children: ReactNode;
}) {
	return (
		<View style={styles.section}>
			<View style={styles.sectionHead}>
				<Text style={styles.sectionTitle} accessibilityRole="header">
					{title}
				</Text>
				{onReset && <TextButton label="Reset" onPress={onReset} />}
			</View>
			{children}
		</View>
	);
}

// A filled Done ("Redact 5 chosen") takes the title's room, since the
// highlighted tool already says where you are.
export function DockFooter({
	title,
	selectionAction,
	...actions
}: { title: string; selectionAction?: LayerAction } & ModeActionProps) {
	const { cancel, done, remove } = modeActionButtons(actions, "dock");
	const { width, fontScale } = useWindowDimensions();
	const doneIsPhrase =
		actions.doneVariant === "primary" &&
		actions.doneLabel !== undefined &&
		actions.doneLabel !== "Done";
	const titleFits =
		!selectionAction ||
		width >= ACTION_AND_TITLE_WIDTH * Math.min(fontScale, MAX_TEXT_SCALE);
	return (
		<View style={styles.footer}>
			{/* Equal ends center the title; without one, the phrase needs the room. */}
			<View style={doneIsPhrase ? styles.footerStart : styles.footerEnd}>
				{cancel}
				{remove}
				{actions.onReset && (
					<TextButton label="Reset" onPress={actions.onReset} />
				)}
				{selectionAction && <BarButton {...selectionAction} />}
			</View>
			{!doneIsPhrase && titleFits && (
				<Text style={styles.title} numberOfLines={1} accessibilityRole="header">
					{title}
				</Text>
			)}
			<View style={[styles.footerEnd, styles.footerEndRight]}>{done}</View>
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
		height: DOCK_HEIGHT,
		alignSelf: "center",
	},
	content: {
		height: CONTENT_HEIGHT,
	},
	fullContent: {
		height: DOCK_HEIGHT,
	},
	inspector: {
		width: INSPECTOR_WIDTH,
		backgroundColor: colors.background,
		borderLeftWidth: StyleSheet.hairlineWidth,
		borderLeftColor: colors.border,
	},
	section: {
		paddingTop: space.md,
		paddingBottom: space.md,
		gap: space.sm,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	sectionHead: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingHorizontal: INSPECTOR_PADDING,
	},
	sectionTitle: {
		...typography.bodyStrong,
		color: colors.textPrimary,
	},
	inspectorTop: {
		flexGrow: 0,
		flexShrink: 1,
	},
	inspectorMiddle: {
		flexGrow: 1,
		flexShrink: 0,
		flexBasis: LAYERS_MIN_HEIGHT,
		// Over the last section's own seam, so one shows however far it's scrolled.
		marginTop: -StyleSheet.hairlineWidth,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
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
	title: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		textAlign: "center",
		paddingHorizontal: space.xs,
		flexShrink: 1,
	},
});
