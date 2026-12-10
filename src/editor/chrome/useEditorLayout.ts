import { useRef, useState } from "react";
import { useWindowDimensions, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { compactControls } from "@/ui/density";
import { useKeyboardOverlap } from "@/ui/useKeyboardOverlap";
import type { Size } from "../document/geometry";
import {
	CARD_HEIGHT,
	INSPECTOR_WIDTH,
	PANEL_GAP,
	SIDE_CARD_WIDTH,
	useDockInset,
} from "./Dock";
import { cardBeside, editorFrame } from "./editorFrame";
import { LAYERS_SIDEBAR_INSET } from "./layersPanel/LayersPanel";

// Icon tiles with room around them; smaller where controls are sized for a
// mouse.
export const RAIL_WIDTH = compactControls ? 48 : 56;
// How much of the canvas's bottom a tool's card covers, with its gaps.
// Constant, so opening a tool changes the frame once (docs/GOTCHAS.md,
// "No handler for tag 1").
const CARD_INSET = CARD_HEIGHT + 2 * PANEL_GAP;

/** Whether the window takes the wide editor's layout. */
export function useWideWindow(): boolean {
	return editorFrame(useWindowDimensions().width).wide;
}

/**
 * Where the editor's parts go for the window, and how much of the canvas
 * they cover. A wide window's palette and panel sit beside the stage, so
 * they cover none of it.
 * - `layersOpen`: whether the layers sidebar covers the canvas's right side (900–1023 points).
 * - `cardOpen`: reserves a constant `CARD_INSET` at the bottom on wide screens so the photo doesn't shift as card content changes, unless the card fits beside the photo (`cardLeft`, from `cardBeside`).
 * - `documentSize`: the photo's size, which decides where the card goes.
 * - `typing`: fits the document above the keyboard (`stageRef`), floating the phone's dock above it too.
 */
export function useEditorLayout({
	typing,
	layersOpen,
	cardOpen,
	documentSize,
}: {
	typing: boolean;
	layersOpen: boolean;
	cardOpen: boolean;
	documentSize: Size;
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
	// sit above it. A wide window's card stands in the same place, with a gap
	// above and below, clear of the home indicator. The keyboard covers the
	// bottom while typing.
	const [trayHeight, setTrayHeight] = useState(0);
	// The stage's size, which no tool changes, so measuring it can't move
	// the canvas a second time as a tool opens.
	const [stage, setStage] = useState<Size | null>(null);
	const cardLeft =
		wide && cardOpen && stage
			? cardBeside({
					documentSize,
					stage,
					inset: { left: 0, right: 0, bottom: safeBottom },
					cardWidth: SIDE_CARD_WIDTH,
					gap: PANEL_GAP,
				})
			: null;
	const coveredBottom = wide
		? Math.max(
				safeBottom + (cardOpen && cardLeft === null ? CARD_INSET : 0),
				keyboardOverlap > 0 ? keyboardOverlap + PANEL_GAP : 0,
			)
		: dockInset + trayHeight;
	const sidebarRight = layersBeside && layersOpen ? LAYERS_SIDEBAR_INSET : 0;
	return {
		wide,
		layersBeside,
		stageRef,
		keyboardOverlap,
		dockInset,
		setTrayHeight,
		setStage,
		cardLeft,
		// The part of `canvasInset.bottom` that the photo's fit ignores.
		trayInset: wide ? 0 : trayHeight,
		canvasInset: { left: 0, right: 0, bottom: coveredBottom },
		// What covers the canvas's right edge inside the stage, which a notice
		// over the canvas keeps clear of: an open layers sidebar.
		coveredRight: wide ? 0 : sidebarRight,
		// Where the canvas sits in the window, for notices drawn over the
		// whole editor: between the palette and the panel on a wide window,
		// above the dock and its open tray or card.
		windowInset: {
			left: wide ? RAIL_WIDTH : 0,
			right: wide ? INSPECTOR_WIDTH : sidebarRight,
			bottom: coveredBottom,
		},
	};
}
