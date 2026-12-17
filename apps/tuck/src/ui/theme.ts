import {
	Appearance,
	Platform,
	type TextStyle,
	type ViewStyle,
} from "react-native";
import { readPreference } from "@/platform/preferenceStore";

export type ThemeSetting = "system" | "light" | "dark";

// Also read by `+html.tsx`'s inline script as `tuck:theme` in localStorage.
export const THEME_PREFERENCE = "theme";

function parseThemeSetting(saved: unknown): ThemeSetting {
	return saved === "light" || saved === "dark" ? saved : "system";
}

export const themeSetting = parseThemeSetting(readPreference(THEME_PREFERENCE));

// Picked at launch, as styles read `colors` once: changing the setting reloads the
// app. The keyboard, alerts, and status bar are pinned to the same scheme.
export const colorScheme: "light" | "dark" =
	themeSetting !== "system"
		? themeSetting
		: Appearance.getColorScheme() === "dark"
			? "dark"
			: "light";
if (Platform.OS !== "web") Appearance.setColorScheme(colorScheme);

const day = {
	// Bars, panels, and screen backgrounds: the chrome. The launch screen in
	// `app.json` repeats it, and night's.
	background: "#F7F7F5",
	// Second-tier chrome, such as a bar under the header.
	chrome2: "#F0F0EC",
	// The mat: the table behind the canvas and home's prints.
	canvasWell: "#C8CBC7",
	// Trays, sheets, and cards floating over the canvas.
	surface: "#F9F9F7",
	surfaceHover: "#EFEFEA",
	surfacePressed: "#E5E6E1",
	// Tonal fill for borderless secondary buttons and panel actions.
	controlFill: "#EAEBE7",
	controlFillHover: "#E0E1DD",
	controlFillPressed: "#D6D8D3",
	// Recessed segmented-control track and raised paper thumb.
	segmentTrack: "#E8E9E5",
	segmentThumb: "#FFFFFF",
	// Secondary buttons sitting straight on the mat, lifting cleanly off `canvasWell`.
	matSurface: "#F7F7F5",
	matSurfaceHover: "#EFEFEA",
	matSurfacePressed: "#E5E6E1",
	// Text fields, and what stands for an empty color or canvas.
	field: "#FFFFFF",
	// Translucent overlay for borderless controls over any background.
	hoverOverlay: "rgba(24, 25, 26, 0.06)",
	pressedOverlay: "rgba(24, 25, 26, 0.11)",
	border: "rgba(24, 25, 26, 0.08)",
	// Whisper edge for floating cards, popovers, dialogs, fields, and prints.
	cardEdge: "rgba(24, 25, 26, 0.09)",
	borderStrong: "#C9CBC6",
	textPrimary: "#18191A",
	textSecondary: "#5A5E5B",
	// Disabled controls and decoration only; too faint for readable text.
	textTertiary: "#8C908C",
	// Secondary text set straight on the mat, where `textSecondary` falls
	// under 4.5:1.
	textOnMat: "#4A4E4B",
	// Solid fill for primary actions.
	primary: "#18191A",
	primaryHover: "#2E3031",
	primaryPressed: "#424446",
	onPrimary: "#F7F7F5",
	// Highlighter swipe behind chosen items and the wordmark.
	highlight: "#FFD21F",
	onHighlight: "#18191A",
	// Drop target and confirmation tint.
	highlightSoft: "rgba(255, 210, 31, 0.28)",
	highlightBorder: "#E5BA00",
	// Selected options and controls (chips, active tool options).
	selectedFill: "#E2E4DF",
	// The selected layer's row.
	rowSelected: "rgba(24, 25, 26, 0.1)",
	// The selected layer, and anything else drawn over the photo.
	selection: "#2F6BFF",
	selectionSoft: "rgba(47, 107, 255, 0.16)",
	selectionBorder: "rgba(47, 107, 255, 0.55)",
	onSelection: "#FFFFFF",
	// A chosen color's ring (`RingChoice`). Other choices are highlighted.
	chosen: "#18191A",
	// Hairline border around swatches so white and black both stay visible.
	swatchRing: "rgba(0, 0, 0, 0.2)",
	danger: "#D92D20",
	dangerHover: "#C2261A",
	dangerPressed: "#A82016",
	dangerSoft: "rgba(217, 45, 32, 0.1)",
	// The rulers along the mat, and lines on it: the document-pixel grid, and section rules (a seam matches the mat).
	ruler: "#BBBEBA",
	rulerInk: "#2F3230",
	grid: "rgba(24, 26, 25, 0.12)",
	gridMinor: "rgba(24, 26, 25, 0.05)",
	// Dims the canvas behind modal overlays.
	scrim: "rgba(0, 0, 0, 0.45)",
	// Lighter scrim behind sheets where the canvas stays visible.
	sheetScrim: "rgba(0, 0, 0, 0.22)",
	// Both lighter than the mat, so a transparent canvas reads as one.
	checkerDark: "#D5D7D3",
	checkerLight: "#EEEFEC",
	shadow: "rgba(0, 0, 0, 0.16)",
};

const night: typeof day = {
	background: "#1E1F20",
	chrome2: "#1A1B1C",
	canvasWell: "#2B2D2C",
	surface: "#222325",
	surfaceHover: "#2A2C2E",
	surfacePressed: "#333538",
	controlFill: "#2D2F31",
	controlFillHover: "#36383B",
	controlFillPressed: "#3F4145",
	segmentTrack: "#161718",
	segmentThumb: "#35373A",
	matSurface: "#383A3D",
	matSurfaceHover: "#424448",
	matSurfacePressed: "#4B4E52",
	field: "#27292B",
	hoverOverlay: "rgba(255, 255, 255, 0.06)",
	pressedOverlay: "rgba(255, 255, 255, 0.12)",
	border: "rgba(255, 255, 255, 0.07)",
	cardEdge: "rgba(255, 255, 255, 0.08)",
	borderStrong: "#444648",
	textPrimary: "#EDEEEB",
	textSecondary: "#A6A9A6",
	textTertiary: "#737673",
	textOnMat: "#A6A9A6",
	primary: "#EDEEEB",
	primaryHover: "#FFFFFF",
	primaryPressed: "#D6D7D4",
	onPrimary: "#18191A",
	highlight: "#FFD21F",
	onHighlight: "#18191A",
	highlightSoft: "rgba(255, 210, 31, 0.16)",
	highlightBorder: "rgba(255, 210, 31, 0.6)",
	selectedFill: "#36383B",
	rowSelected: "rgba(255, 255, 255, 0.11)",
	selection: "#5B8CFF",
	selectionSoft: "rgba(91, 140, 255, 0.18)",
	selectionBorder: "rgba(91, 140, 255, 0.6)",
	onSelection: "#FFFFFF",
	chosen: "#EDEEEB",
	swatchRing: "rgba(255, 255, 255, 0.3)",
	danger: "#FF6B5E",
	dangerHover: "#FF857A",
	dangerPressed: "#E85A4E",
	dangerSoft: "rgba(255, 107, 94, 0.16)",
	ruler: "#232524",
	rulerInk: "#C4C8C3",
	grid: "rgba(237, 238, 235, 0.1)",
	gridMinor: "rgba(237, 238, 235, 0.04)",
	scrim: "rgba(0, 0, 0, 0.65)",
	sheetScrim: "rgba(0, 0, 0, 0.35)",
	checkerDark: "#363837",
	checkerLight: "#474948",
	shadow: "rgba(0, 0, 0, 0.5)",
};

export const colors = colorScheme === "dark" ? night : day;

export const radii = {
	small: 8,
	medium: 12,
	large: 20,
};

export const space = {
	xxs: 4,
	xs: 8,
	sm: 12,
	md: 16,
	lg: 24,
	xl: 32,
};

// `display` is the name `TEXT_FONTS.classic` is registered under, and
// `NUMERAL_FAMILY` the one `_layout.tsx` loads Archivo Narrow's 500 and 600
// faces as. The system font stands in until each loads: React Native Web
// expands `System` to its font stack.
export const NUMERAL_FAMILY = "ArchivoNarrow";
export const fonts = {
	display: "Anton",
	numeral: Platform.OS === "web" ? `${NUMERAL_FAMILY}, System` : NUMERAL_FAMILY,
};

// Narrow tabular figures, for a readout at its own size.
export const numerals = {
	fontFamily: fonts.numeral,
	fontVariant: ["tabular-nums"],
} satisfies TextStyle;

export const typography = {
	caption: { fontSize: 12, fontWeight: "500" },
	label: { fontSize: 13, fontWeight: "400" },
	labelStrong: { fontSize: 13, fontWeight: "600" },
	body: { fontSize: 15, fontWeight: "400" },
	bodyStrong: { fontSize: 15, fontWeight: "600" },
	title: { fontSize: 17, fontWeight: "600" },
	// A value read at a glance while it changes, like an adjustment's.
	figure: { fontSize: 28, fontWeight: "600", ...numerals },
	// Field values.
	numeral: { fontSize: 13, fontWeight: "500", ...numerals },
	// Ruler marks.
	numeralSmall: { fontSize: 10, fontWeight: "600", ...numerals },
} satisfies Record<string, TextStyle>;

export const floatingShadow =
	colorScheme === "dark"
		? "0 8px 24px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.28)"
		: "0 6px 20px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.06)";
// Lighter shadow for compact floating chrome (tooltips, pills, readouts, toasts).
export const subtleShadow =
	colorScheme === "dark"
		? "0 2px 8px rgba(0, 0, 0, 0.22)"
		: "0 1px 4px rgba(0, 0, 0, 0.08)";
// Whisper lift for raised segmented thumbs on recessed tracks.
export const thumbShadow =
	colorScheme === "dark"
		? "0 1px 2px rgba(0, 0, 0, 0.35)"
		: "0 1px 2px rgba(0, 0, 0, 0.08)";

// Sizes controls for a mouse, read once at load so styles can use it. An iPad
// reports a coarse pointer even with a trackpad.
export const compactControls =
	Platform.OS === "web" &&
	typeof matchMedia === "function" &&
	matchMedia("(pointer: fine)").matches;

// Fixed across screens so switching routes or tools never shifts content below.
export const HEADER_HEIGHT = compactControls ? 48 : 56;
// The row under a wide header: the editor's tool options, Home's sort and view.
export const OPTIONS_BAR_HEIGHT = compactControls ? 36 : 44;

// Transparency checkerboard cell size in screen pixels.
export const CHECKER_CELL = 8;

// Starts at full speed, so a hover shows on its first frame. React Native's style
// types leave out CSS transitions.
export const webTransition =
	Platform.OS === "web"
		? ({
				transitionProperty:
					"background-color, border-color, color, opacity, transform, box-shadow",
				transitionDuration: "100ms",
				transitionTimingFunction: "cubic-bezier(0, 0, 0.2, 1)",
			} as unknown as ViewStyle)
		: null;
