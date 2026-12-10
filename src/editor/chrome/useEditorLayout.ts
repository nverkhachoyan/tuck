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

// Room for the chosen tool's highlight inside the rail's card, and for its
// longest label ("Remove BG", in bold) on one line. Its tools are smaller
// where controls are sized for a mouse.
export const RAIL_WIDTH = compactControls ? 70 : 84;
// How much of the canvas's sides the rail and the inspector cover, with the
// gaps around their cards.
export const RAIL_INSET = RAIL_WIDTH + 2 * PANEL_GAP;
const INSPECTOR_INSET = INSPECTOR_WIDTH + 2 * PANEL_GAP;
// How much of the canvas's bottom a tool's card covers, with its gaps.
// Constant, so opening a tool changes the frame once (docs/GOTCHAS.md,
// "No handler for tag 1").
const CARD_INSET = CARD_HEIGHT + 2 * PANEL_GAP;

/** Whether the window takes the wide editor's layout. */
export function useWideWindow(): boolean {
	const { width, height } = useWindowDimensions();
	return editorFrame(width, height).wide;
}

/**
 * Where the editor's parts go for the window, and how much of the canvas
 * they cover.
 * - `layersOpen`: opens the side panel when the window isn't tall enough to pin it.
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
	const { width: windowWidth, height: windowHeight } = useWindowDimensions();
	const { bottom: safeBottom } = useSafeAreaInsets();
	const { wide, layersBeside, inspectorPinned } = editorFrame(
		windowWidth,
		windowHeight,
	);
	// A short wide window (a 13-inch laptop) leaves the inspector closed, so
	// the photo keeps the width the panel would have taken.
	const inspector = wide && (inspectorPinned || layersOpen);
	const stageRef = useRef<ViewInstance>(null);
	const keyboardOverlap = useKeyboardOverlap(stageRef, typing);
	const barInset = useDockInset(keyboardOverlap);
	// As an inspector, the dock covers none of the canvas's bottom.
	const dockInset = wide ? 0 : barInset;
	// An open tray's height. The photo holds still under it rather than
	// refitting (`trayInset`), while notices and the canvas's own controls
	// sit above it. A wide window's card stands in the same place, with a gap
	// above and below, and like the rail and inspector, clear of the home
	// indicator. The keyboard covers the bottom while typing.
	const [trayHeight, setTrayHeight] = useState(0);
	// The stage's size, which no tool changes, so measuring it can't move
	// the canvas a second time as a tool opens.
	const [stage, setStage] = useState<Size | null>(null);
	const rightInset = inspector ? INSPECTOR_INSET : wide ? PANEL_GAP : 0;
	const cardLeft =
		wide && cardOpen && stage
			? cardBeside({
					documentSize,
					stage,
					inset: { left: RAIL_INSET, right: rightInset, bottom: safeBottom },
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
	return {
		wide,
		layersBeside,
		inspector,
		inspectorPinned,
		stageRef,
		keyboardOverlap,
		dockInset,
		setTrayHeight,
		setStage,
		cardLeft,
		// The part of `canvasInset.bottom` that the photo's fit ignores.
		trayInset: wide ? 0 : trayHeight,
		canvasInset: {
			left: wide ? RAIL_INSET : 0,
			// Clear of the inspector while it's open, and of the screen edge
			// while the rail's side is the only card on the table.
			right: rightInset,
			bottom: coveredBottom,
		},
		// What covers the canvas's right edge, which a notice over the canvas
		// keeps clear of: the inspector, or an open layers sidebar.
		coveredRight: inspector
			? INSPECTOR_INSET
			: layersBeside && layersOpen
				? LAYERS_SIDEBAR_INSET
				: undefined,
		// The dock and its open tray or card, which a notice sits above.
		coveredBottom,
	};
}
