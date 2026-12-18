import { useRef, useState } from "react";
import { useWindowDimensions, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { compactControls } from "@/ui/theme";
import { useKeyboardOverlap } from "@/ui/useKeyboardOverlap";
import { ZOOM_PILL_CLEARANCE } from "../canvas/viewport/ZoomPill";
import { PANEL_GAP, useDockInset } from "./Dock";
import { LAYERS_SIDEBAR_INSET } from "./layersPanel/LayersPanel";

// Icon tiles with room around them; smaller where controls are sized for a
// mouse.
export const RAIL_WIDTH = compactControls ? 48 : 56;
export const INSPECTOR_WIDTH = 288;

// Layers sit in a sidebar instead of a bottom sheet at this width.
const SIDEBAR_MIN_WIDTH = 900;
// The palette, options bar, and docked panel replace the bottom dock at
// this width.
const WIDE_MIN_WIDTH = 1024;

export function editorFrame(windowWidth: number) {
	return {
		layersBeside: windowWidth >= SIDEBAR_MIN_WIDTH,
		wide: windowWidth >= WIDE_MIN_WIDTH,
	};
}

/**
 * Phone canvas insets: `coveredBottom - trayInset` stays strictly equal to
 * `barInset` so switching idle tabs, selecting layers, or opening tool trays
 * never shifts the fitted photo.
 */
export function phoneLayoutInsets({
	barInset,
	trayHeight,
	layersBeside,
	layersOpen,
}: {
	barInset: number;
	trayHeight: number;
	layersBeside: boolean;
	layersOpen: boolean;
}) {
	const coveredBottom = barInset + trayHeight;
	const coveredRight = layersBeside && layersOpen ? LAYERS_SIDEBAR_INSET : 0;
	return {
		dockInset: barInset,
		trayInset: trayHeight,
		coveredBottom,
		coveredRight,
		windowInset: {
			left: 0,
			right: coveredRight,
			bottom: coveredBottom,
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
 * they cover. A wide window's rail and inspector sit beside the stage, so
 * they cover none of it, and no tool changes the canvas's frame there.
 * - `layersOpen`: whether the layers sidebar covers the canvas's right side (900–1023 points).
 * - `typing`: fits the document above the keyboard (`stageRef`), floating the phone's dock above it too.
 */
export function useEditorLayout({
	typing,
	layersOpen,
}: {
	typing: boolean;
	layersOpen: boolean;
}) {
	const { width: windowWidth } = useWindowDimensions();
	const { bottom: safeBottom } = useSafeAreaInsets();
	const { wide, layersBeside } = editorFrame(windowWidth);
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
		return {
			wide,
			layersBeside,
			stageRef,
			keyboardOverlap,
			dockKeyboardOverlap,
			dockInset: 0,
			setTrayHeight,
			trayInset: 0,
			coveredBottom,
			coveredRight: 0,
			// Window-level notices clear the rail, inspector, and wide zoom pill.
			windowInset: {
				left: RAIL_WIDTH,
				right: INSPECTOR_WIDTH,
				bottom: coveredBottom + ZOOM_PILL_CLEARANCE,
			},
		};
	}

	const insets = phoneLayoutInsets({
		barInset,
		trayHeight,
		layersBeside,
		layersOpen,
	});
	return {
		wide,
		layersBeside,
		stageRef,
		keyboardOverlap,
		dockKeyboardOverlap,
		setTrayHeight,
		...insets,
	};
}
