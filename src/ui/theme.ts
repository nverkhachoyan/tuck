import {
	Appearance,
	Platform,
	type TextStyle,
	type ViewStyle,
} from "react-native";
import { readPreference } from "@/platform/preferenceStore";
import { compactControls } from "./density";

export type ThemeSetting = "system" | "light" | "dark";

// Also read by `+html.tsx`'s inline script as `tuck:theme` in localStorage.
export const THEME_PREFERENCE = "theme";

function parseThemeSetting(saved: unknown): ThemeSetting {
	return saved === "light" || saved === "dark" ? saved : "system";
}

export const themeSetting = parseThemeSetting(readPreference(THEME_PREFERENCE));

// Picked once at launch since styles read `colors` at creation, so changing the setting reloads the app.
// Native controls (keyboard, alerts, status bar) are pinned to the same scheme so they match.
export const colorScheme: "light" | "dark" =
	themeSetting !== "system"
		? themeSetting
		: Appearance.getColorScheme() === "dark"
			? "dark"
			: "light";
if (Platform.OS !== "web") Appearance.setColorScheme(colorScheme);

const day = {
	// Bars, dock, and screen backgrounds.
	background: "#FFFFFF",
	// Table surround behind the canvas.
	canvasWell: "#E2E3E6",
	// Trays, sheets, and cards floating over the canvas.
	surface: "#FFFFFF",
	surfaceHover: "#F2F3F5",
	surfacePressed: "#E7E8EB",
	// Translucent overlay for borderless controls over any background.
	hoverOverlay: "rgba(0, 0, 0, 0.05)",
	pressedOverlay: "rgba(0, 0, 0, 0.1)",
	border: "#E1E2E6",
	borderStrong: "#C8CACF",
	textPrimary: "#000000",
	textSecondary: "#5D5F66",
	// Disabled controls and decoration only; too faint for readable text.
	textTertiary: "#9A9CA3",
	// Solid fill for primary actions.
	primary: "#000000",
	primaryHover: "#26272B",
	primaryPressed: "#3A3B40",
	onPrimary: "#FFFFFF",
	// Highlighter swipe behind chosen items and the wordmark.
	highlight: "#FFE433",
	onHighlight: "#000000",
	// Drop target and confirmation tint.
	highlightSoft: "rgba(255, 228, 51, 0.28)",
	highlightBorder: "#E8C800",
	// Selected layers and overlays drawn over the photo (snap guides, detection regions).
	selection: "#2F6BFF",
	selectionSoft: "rgba(47, 107, 255, 0.16)",
	selectionBorder: "rgba(47, 107, 255, 0.55)",
	onSelection: "#FFFFFF",
	// Ring around a chosen color (`RingChoice`); other choices use `ui/controls/Highlight.tsx`.
	chosen: "#000000",
	// Hairline border around swatches so white and black both stay visible.
	swatchRing: "rgba(0, 0, 0, 0.2)",
	danger: "#D92D20",
	dangerHover: "#C2261A",
	dangerPressed: "#A82016",
	dangerSoft: "rgba(217, 45, 32, 0.1)",
	// Dims the canvas behind modal overlays.
	scrim: "rgba(0, 0, 0, 0.45)",
	// Lighter scrim behind sheets where the canvas stays visible.
	sheetScrim: "rgba(0, 0, 0, 0.22)",
	checkerDark: "#D3D5D9",
	checkerLight: "#EDEEF0",
	shadow: "rgba(0, 0, 0, 0.16)",
};

const night: typeof day = {
	background: "#17181B",
	canvasWell: "#2B2C30",
	surface: "#202125",
	surfaceHover: "#2A2B30",
	surfacePressed: "#34353A",
	hoverOverlay: "rgba(255, 255, 255, 0.07)",
	pressedOverlay: "rgba(255, 255, 255, 0.13)",
	border: "#2E3035",
	borderStrong: "#45474D",
	textPrimary: "#F3F3F1",
	textSecondary: "#9A9CA3",
	textTertiary: "#64666D",
	primary: "#F3F3F1",
	primaryHover: "#FFFFFF",
	primaryPressed: "#D9D9D7",
	onPrimary: "#000000",
	highlight: "#FFE433",
	onHighlight: "#000000",
	highlightSoft: "rgba(255, 228, 51, 0.16)",
	highlightBorder: "rgba(255, 228, 51, 0.6)",
	selection: "#5B8CFF",
	selectionSoft: "rgba(91, 140, 255, 0.18)",
	selectionBorder: "rgba(91, 140, 255, 0.6)",
	onSelection: "#FFFFFF",
	chosen: "#F3F3F1",
	swatchRing: "rgba(255, 255, 255, 0.3)",
	danger: "#FF5A4F",
	dangerHover: "#FF766D",
	dangerPressed: "#E6463B",
	dangerSoft: "rgba(255, 90, 79, 0.16)",
	scrim: "rgba(0, 0, 0, 0.65)",
	sheetScrim: "rgba(0, 0, 0, 0.35)",
	checkerDark: "#36373C",
	checkerLight: "#48494F",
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

export const typography = {
	caption: { fontSize: 12, fontWeight: "500" },
	label: { fontSize: 13, fontWeight: "400" },
	labelStrong: { fontSize: 13, fontWeight: "600" },
	body: { fontSize: 15, fontWeight: "400" },
	bodyStrong: { fontSize: 15, fontWeight: "600" },
	title: { fontSize: 17, fontWeight: "600" },
	// Tabular figures for live-updating readouts like adjustment values.
	figure: { fontSize: 28, fontWeight: "600", fontVariant: ["tabular-nums"] },
} satisfies Record<string, TextStyle>;

export const floatingShadow = `0 10px 28px ${colors.shadow}`;
// Fainter shadow for panels resting beside the canvas (rail and inspector).
export const restingShadow =
	colorScheme === "dark"
		? "0 8px 24px rgba(0, 0, 0, 0.35)"
		: "0 1px 3px rgba(0, 0, 0, 0.06), 0 8px 24px rgba(0, 0, 0, 0.06)";

// Display headings match `TEXT_FONTS.classic`; controls keep the system font.
export const fonts = {
	display: "Anton",
};

// Fixed across screens so switching routes or tools never shifts content below.
export const HEADER_HEIGHT = compactControls ? 48 : 56;

// Transparency checkerboard cell size in screen pixels.
export const CHECKER_CELL = 8;

// Eases hover and press changes on web; React Native's style types omit CSS transition properties.
export const webTransition =
	Platform.OS === "web"
		? ({
				transitionProperty:
					"background-color, border-color, color, opacity, transform, box-shadow",
				transitionDuration: "100ms",
				transitionTimingFunction: "cubic-bezier(0, 0, 0.2, 1)",
			} as unknown as ViewStyle)
		: null;
