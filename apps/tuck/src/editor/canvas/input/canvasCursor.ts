import { Platform, type ViewStyle } from "react-native";
import type { Handle } from "../selection/handleGeometry";

export type CanvasCursor =
	| "default"
	| "crosshair"
	| "text"
	| "move"
	| "copy"
	| "grab"
	| "pointer"
	| "ew-resize"
	| "nwse-resize"
	| "ns-resize"
	| "nesw-resize"
	| "rotate";

const RESIZE_CURSORS = [
	"ew-resize",
	"nwse-resize",
	"ns-resize",
	"nesw-resize",
] as const;

const HANDLE_ANGLES: Record<Exclude<Handle, "rotate" | "control">, number> = {
	"top-left": (-3 * Math.PI) / 4,
	top: -Math.PI / 2,
	"top-right": -Math.PI / 4,
	right: 0,
	"bottom-right": Math.PI / 4,
	bottom: Math.PI / 2,
	"bottom-left": (3 * Math.PI) / 4,
	left: Math.PI,
};

export function cursorForHandle(
	handle: Handle,
	rotation: number,
): CanvasCursor {
	if (handle === "rotate") return "rotate";
	if (handle === "control") return "grab";
	const degrees = ((HANDLE_ANGLES[handle] + rotation) * 180) / Math.PI;
	// Resize arrows are bidirectional, so map onto the 4 axes mod 180°.
	const axis = ((degrees % 180) + 180) % 180;
	return RESIZE_CURSORS[Math.round(axis / 45) % 4];
}

// Browsers have no rotate cursor, so this draws one, falling back to a grab hand.
const rotateIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#000" stroke-width="4"><path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M12.9 7.1H17V3"/></g><g stroke="#fff" stroke-width="2"><path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M12.9 7.1H17V3"/></g></svg>`;
const rotateCursor = `url("data:image/svg+xml,${encodeURIComponent(rotateIcon)}") 12 12, grab`;

// React Native's ViewStyle only types "auto" and "pointer" for cursor.
export function cursorStyle(cursor: CanvasCursor): ViewStyle | undefined {
	if (Platform.OS !== "web") return undefined;
	const css = cursor === "rotate" ? rotateCursor : cursor;
	return { cursor: css } as unknown as ViewStyle;
}
