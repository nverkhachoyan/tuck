import { useRef, useState } from "react";
import { useWindowDimensions, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { compactControls } from "@/ui/theme";
import { useKeyboardOverlap } from "@/ui/useKeyboardOverlap";
import { ZOOM_PILL_CLEARANCE } from "../canvas/viewport/ZoomPill";
import { PANEL_GAP, useDockInset } from "./Dock";

// Icon tiles with room around them; smaller where controls are sized for a
// mouse.
export const RAIL_WIDTH = compactControls ? 48 : 56;
export const INSPECTOR_WIDTH = 288;
export const FLOATING_INSPECTOR_MARGIN = 12;
// How far from the stage's right edge overlays clear the 744–1023 pt floating
// inspector card.
export const FLOATING_INSPECTOR_INSET =
	INSPECTOR_WIDTH + FLOATING_INSPECTOR_MARGIN * 2;

export const INSPECTOR_OPEN_KEY = "inspectorOpen";

// Open by default on docked desktop/iPad windows unless collapsed on purpose.
export function parseInspectorOpen(saved: unknown): boolean {
	return saved !== false;
}

// The rail, options bar, and inspector replace the phone dock at iPad mini
// portrait width and above; the inspector docks beside the stage at 1024 pt
// and slides over the right edge of the stage between 744 and 1023 pt.
const WIDE_MIN_WIDTH = 744;
const INSPECTOR_DOCKED_MIN_WIDTH = 1024;

export function editorFrame(windowWidth: number) {
	return {
		wide: windowWidth >= WIDE_MIN_WIDTH,
		inspectorDocked: windowWidth >= INSPECTOR_DOCKED_MIN_WIDTH,
	};
}

/**
 * Phone canvas insets (< 744 pt): `coveredBottom - trayInset` stays strictly
 * equal to `barInset` so switching idle tabs, selecting layers, or opening tool
 * trays never shifts the fitted photo.
 */
export function phoneLayoutInsets({
	barInset,
	trayHeight,
}: {
	barInset: number;
	trayHeight: number;
}) {
	const coveredBottom = barInset + trayHeight;
	return {
		dockInset: barInset,
		trayInset: trayHeight,
		coveredBottom,
		coveredRight: 0,
		windowInset: {
			left: 0,
			right: 0,
			bottom: coveredBottom,
		},
	};
}

/**
 * Wide canvas insets (≥ 744 pt): window-level notices clear the rail (when not
 * in Zen), the docked or floating inspector (when open), and the bottom zoom
 * pill. Only the floating 744–1023 pt inspector covers the stage itself
 * (`coveredRight`), leaving the fitted photo still.
 */
export function wideLayoutInsets({
	inspectorDocked,
	inspectorOpen,
	zen,
	coveredBottom,
}: {
	inspectorDocked: boolean;
	inspectorOpen: boolean;
	zen: boolean;
	coveredBottom: number;
}) {
	const showRail = !zen;
	const showDockedInspector = !zen && inspectorDocked && inspectorOpen;
	const showFloatingInspector = !zen && !inspectorDocked && inspectorOpen;
	const coveredRight = showFloatingInspector ? FLOATING_INSPECTOR_INSET : 0;
	return {
		coveredRight,
		windowInset: {
			left: showRail ? RAIL_WIDTH : 0,
			right: showDockedInspector ? INSPECTOR_WIDTH : coveredRight,
			bottom: coveredBottom + ZOOM_PILL_CLEARANCE,
		},
	};
}

export type EditorLayout = ReturnType<typeof useEditorLayout>;

/** Whether the window takes the wide editor's layout. */
export function useWideWindow(): boolean {
	return editorFrame(useWindowDimensions().width).wide;
}

/**
 * Where the editor's parts go for the window, and how much of the canvas
 * they cover. A docked wide window's rail and inspector sit beside the stage,
 * while a 744–1023 pt window floats the inspector over the right edge without
 * refitting the canvas.
 * - `typing`: fits the document above the keyboard (`stageRef`), floating the phone's dock above it too.
 * - `dockedInspectorOpen` / `floatingInspectorOpen`: inspector visibility for ≥ 1024 pt and 744–1023 pt.
 * - `zen`: hides rail, options bar, inspector, and rulers on wide windows.
 */
export function useEditorLayout({
	typing,
	dockedInspectorOpen,
	floatingInspectorOpen,
	zen,
}: {
	typing: boolean;
	dockedInspectorOpen: boolean;
	floatingInspectorOpen: boolean;
	zen: boolean;
}) {
	const { width: windowWidth } = useWindowDimensions();
	const { bottom: safeBottom } = useSafeAreaInsets();
	const { wide, inspectorDocked } = editorFrame(windowWidth);
	const inspectorOpen = inspectorDocked
		? dockedInspectorOpen
		: floatingInspectorOpen;
	const stageRef = useRef<ViewInstance>(null);
	const keyboardOverlap = useKeyboardOverlap(stageRef, true);
	// Only canvas text editing lifts the phone dock and refits the photo above
	// the keyboard; tray and inspector fields avoid the keyboard on their own so
	// the photo holds still behind them.
	const dockKeyboardOverlap = typing ? keyboardOverlap : 0;
	const barInset = useDockInset(dockKeyboardOverlap);
	// An open tray's height on a phone. The photo holds still under it rather
	// than refitting (`trayInset`), while notices and canvas controls sit above it.
	const [trayHeight, setTrayHeight] = useState(0);

	if (wide) {
		const coveredBottom = Math.max(
			safeBottom,
			dockKeyboardOverlap > 0 ? dockKeyboardOverlap + PANEL_GAP : 0,
		);
		const wideInsets = wideLayoutInsets({
			inspectorDocked,
			inspectorOpen,
			zen,
			coveredBottom,
		});
		return {
			wide,
			inspectorDocked,
			inspectorOpen,
			stageRef,
			keyboardOverlap,
			dockKeyboardOverlap,
			dockInset: 0,
			setTrayHeight,
			trayInset: 0,
			coveredBottom,
			...wideInsets,
		};
	}

	const insets = phoneLayoutInsets({
		barInset,
		trayHeight,
	});
	return {
		wide,
		inspectorDocked,
		inspectorOpen: false,
		stageRef,
		keyboardOverlap,
		dockKeyboardOverlap,
		setTrayHeight,
		...insets,
	};
}
