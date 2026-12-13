import { useRef, useState } from "react";
import { useWindowDimensions, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { compactControls } from "@/ui/density";
import { useKeyboardOverlap } from "@/ui/useKeyboardOverlap";
import { ZOOM_PILL_CLEARANCE } from "../canvas/viewport/ZoomPill";
import { INSPECTOR_WIDTH, PANEL_GAP, useDockInset } from "./Dock";
import { editorFrame } from "./editorFrame";
import { LAYERS_SIDEBAR_INSET } from "./layersPanel/LayersPanel";

// Icon tiles with room around them; smaller where controls are sized for a
// mouse.
export const RAIL_WIDTH = compactControls ? 48 : 56;

/** Whether the window takes the wide editor's layout. */
export function useWideWindow(): boolean {
	return editorFrame(useWindowDimensions().width).wide;
}

/**
 * Where the editor's parts go for the window, and how much of the canvas
 * they cover. A wide window's palette and panel sit beside the stage, so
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
	// As an inspector, the dock covers none of the canvas's bottom.
	const dockInset = wide ? 0 : barInset;
	// An open tray's height. The photo holds still under it rather than
	// refitting (`trayInset`), while notices and the canvas's own controls
	// sit above it. The keyboard covers the bottom while typing.
	const [trayHeight, setTrayHeight] = useState(0);
	// How far the pulled-up dock rises over its usual height.
	const [toolsRise, setToolsRise] = useState(0);
	const coveredBottom = wide
		? Math.max(
				safeBottom,
				keyboardOverlap > 0 ? keyboardOverlap + PANEL_GAP : 0,
			)
		: dockInset + trayHeight + (toolsOpen ? toolsRise : 0);
	const sidebarRight = layersBeside && layersOpen ? LAYERS_SIDEBAR_INSET : 0;
	return {
		wide,
		layersBeside,
		stageRef,
		keyboardOverlap,
		dockInset,
		setTrayHeight,
		setToolsRise,
		// The part of `canvasInset.bottom` that the photo's fit ignores.
		trayInset: wide ? 0 : trayHeight,
		canvasInset: { left: 0, right: 0, bottom: coveredBottom },
		// What covers the canvas's right edge inside the stage, which a notice
		// over the canvas keeps clear of: an open layers sidebar.
		coveredRight: wide ? 0 : sidebarRight,
		// Where the canvas sits in the window, for notices drawn over the
		// whole editor: between the palette and the panel on a wide window,
		// above the dock and its open tray, or the wide canvas's zoom pill.
		windowInset: {
			left: wide ? RAIL_WIDTH : 0,
			right: wide ? INSPECTOR_WIDTH : sidebarRight,
			bottom: coveredBottom + (wide ? ZOOM_PILL_CLEARANCE : 0),
		},
	};
}
