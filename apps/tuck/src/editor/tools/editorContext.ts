import { createContext, useContext } from "react";
import type { SharedValue } from "react-native-reanimated";

/**
 * What a tool's views read from the editor around them, rather than from
 * their own tool.
 * - `customColor`: the last color picked from a picker, which every custom
 *   swatch keeps.
 * - `recentColors`: persisted MRU custom/eyedropper colors (up to 6).
 * - `documentColors`: normalized custom colors currently visible in the project.
 * - `startEyedropper`: picks a color from the canvas, handing it to `apply`.
 * - `trayOpen`: whether the phone's tray of tool options is open.
 * - `bottomInset`: what a tray over the dock clears.
 * - `rightInset`: what floating chrome on the stage's right covers (the
 *   744–1023 pt inspector), cleared by trays and Crop's stage.
 * - `wide`: whether the window is wide, with a rail and an options bar in
 *   place of the dock.
 * - `rulers`: whether the canvas shows its rulers, for a tool's `renderStage`.
 * - `canvasTouched`: whether a finger is on the canvas.
 * - `cancel`: the open tool's Cancel.
 * - `previewUri`: the smaller preview for an image layer's URI, when there
 *   is one, for a tool's `renderStage` (Crop's), and `previewLongSide` its
 *   longer side at most, in pixels.
 * - `paste`: pastes the copied layers, or null while none are copied.
 */
type QuickPhotoActions = {
	find: () => void;
	removeBg?: () => void;
	removeBgBusy: boolean;
};

export type EditorContextValue = {
	customColor: string | null;
	setCustomColor: (color: string) => void;
	recentColors: readonly string[];
	documentColors: readonly string[];
	startEyedropper: (apply: (color: string) => void) => void;
	trayOpen: boolean;
	toggleTray: () => void;
	closeTray: () => void;
	bottomInset: number;
	rightInset?: number;
	wide: boolean;
	rulers: boolean;
	canvasTouched?: SharedValue<boolean>;
	cancel: () => void;
	previewUri?: (uri: string) => string | null;
	previewLongSide?: number;
	paste: (() => Promise<void>) | null;
	quickPhotoActions: QuickPhotoActions | null;
};

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditorContext(): EditorContextValue {
	const context = useContext(EditorContext);
	if (!context) throw new Error("A tool's view needs the editor around it.");
	return context;
}

/**
 * A color control whose colors go to `apply`: a color from its picker,
 * which becomes the custom color too, and the eyedropper, for a color from
 * the canvas.
 */
export function useColorTarget(apply: (color: string) => void) {
	const {
		customColor,
		setCustomColor,
		recentColors,
		documentColors,
		startEyedropper,
	} = useEditorContext();
	return {
		customColor,
		recentColors,
		documentColors,
		onPickCustom: (color: string) => {
			apply(color);
			setCustomColor(color);
		},
		onEyedropper: () => startEyedropper(apply),
	};
}
