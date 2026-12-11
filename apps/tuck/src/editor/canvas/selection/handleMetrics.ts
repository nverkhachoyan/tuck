import { Platform } from "react-native";
import type { Box, Point, Transform } from "../../document/geometry";
import {
	CORNERS,
	type Handle,
	handleAt,
	type ResizeMode,
} from "./handleGeometry";

// All sizes are in screen pixels so handles stay constant at any zoom.
type HandleMetrics = {
	size: number;
	hitRadius: number;
	knobOffset: number;
};

export const hasFinePointer =
	Platform.OS === "web" &&
	typeof window !== "undefined" &&
	window.matchMedia("(pointer: fine)").matches;

export const handleMetrics: HandleMetrics = hasFinePointer
	? { size: 9, hitRadius: 8, knobOffset: 22 }
	: // 22pt hit radius = half of the 44pt minimum touch target.
		{ size: 10, hitRadius: 22, knobOffset: 30 };

const CORNERS_AND_KNOB: readonly Handle[] = [...CORNERS, "rotate"];
const ENDS: readonly Handle[] = ["left", "right"];

// Hides handles on boxes too small to leave room to drag: corners need 1
// target (2*hitRadius) on each side, and side/endpoint pairs need 2 targets.
export function shownHandles(
	box: Box,
	scaleX: number,
	scaleY: number,
	viewScale: number,
	mode: ResizeMode,
): readonly Handle[] {
	"worklet";
	const target = 2 * handleMetrics.hitRadius;
	const width = 2 * box.halfWidth * scaleX * viewScale;
	const height = 2 * box.halfHeight * scaleY * viewScale;
	if (mode === "endpoints") return width >= target * 2 ? ENDS : [];
	const resizable = mode !== "none";
	const handles: Handle[] =
		Math.min(width, height) >= target ? [...CORNERS_AND_KNOB] : [];
	if (resizable && height >= target * 2) handles.push("top", "bottom");
	if (resizable && width >= target * 2) handles.push("left", "right");
	return handles;
}

export function handleUnder(
	transform: Transform,
	box: Box,
	mode: ResizeMode,
	point: Point,
	viewScale: number,
): Handle | null {
	"worklet";
	return handleAt(
		transform,
		box,
		point,
		handleMetrics.hitRadius / viewScale,
		handleMetrics.knobOffset / viewScale,
		shownHandles(box, transform.scaleX, transform.scaleY, viewScale, mode),
	);
}
