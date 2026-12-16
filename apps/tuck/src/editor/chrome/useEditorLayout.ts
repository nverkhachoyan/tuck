import { useRef, useState } from "react";
import { useWindowDimensions, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { compactControls } from "@/ui/density";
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
 * - `toolsOpen`: whether the phone's dock is pulled up, which the document fits above.
 * - `typing`: fits the document above the keyboard (`stageRef`), floating the phone's dock above it too.
 */
export function useEditorLayout({
	typing,
	layersOpen,
	toolsOpen,
}: {
	typing: boolean;
	layersOpen: boolean;
	toolsOpen: boolean;
}) {
	const { width: windowWidth } = useWindowDimensions();
	const { bottom: safeBottom } = useSafeAreaInsets();
	const { wide, layersBeside } = editorFrame(windowWidth);
	const stageRef = useRef<ViewInstance>(null);
	const keyboardOverlap = useKeyboardOverlap(stageRef, typing);
	const barInset = useDockInset(keyboardOverlap);
	// An open tray's height on a phone. The photo holds still under it rather
	// than refitting (`trayInset`), while notices and canvas controls sit above it.
	const [trayHeight, setTrayHeight] = useState(0);
	// How far the pulled-up phone dock rises over its usual height.
	const [toolsRise, setToolsRise] = useState(0);

	if (wide) {
		const coveredBottom = Math.max(
			safeBottom,
			keyboardOverlap > 0 ? keyboardOverlap + PANEL_GAP : 0,
		);
		return {
			wide,
			layersBeside,
			stageRef,
			keyboardOverlap,
			dockInset: 0,
			setTrayHeight,
			setToolsRise,
			trayInset: 0,
			canvasInset: { left: 0, right: 0, bottom: coveredBottom },
			coveredRight: 0,
			// Window-level notices clear the rail, inspector, and wide zoom pill.
			windowInset: {
				left: RAIL_WIDTH,
				right: INSPECTOR_WIDTH,
				bottom: coveredBottom + ZOOM_PILL_CLEARANCE,
			},
		};
	}

	const coveredBottom = barInset + trayHeight + (toolsOpen ? toolsRise : 0);
	const sidebarRight = layersBeside && layersOpen ? LAYERS_SIDEBAR_INSET : 0;
	return {
		wide,
		layersBeside,
		stageRef,
		keyboardOverlap,
		dockInset: barInset,
		setTrayHeight,
		setToolsRise,
		// The part of `canvasInset.bottom` that the photo's fit ignores.
		trayInset: trayHeight,
		canvasInset: { left: 0, right: 0, bottom: coveredBottom },
		// What covers the canvas's right edge inside the stage (an open layers
		// sidebar at 900–1023 pt), which stage notices and trays keep clear of.
		coveredRight: sidebarRight,
		windowInset: {
			left: 0,
			right: sidebarRight,
			bottom: coveredBottom,
		},
	};
}
