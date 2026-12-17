import { Platform } from "react-native";
import type { Box, Point, Transform } from "../../document/geometry";
import {
	FINE_HANDLE_METRICS,
	type Handle,
	type HandleExtras,
	type HandleMetrics,
	handleUnderMetrics,
	type ResizeMode,
	shownHandlesFor,
	TOUCH_HANDLE_METRICS,
} from "./handleGeometry";

export const hasFinePointer =
	Platform.OS === "web" &&
	typeof window !== "undefined" &&
	window.matchMedia("(pointer: fine)").matches;

export const handleMetrics: HandleMetrics = hasFinePointer
	? FINE_HANDLE_METRICS
	: TOUCH_HANDLE_METRICS;

export function shownHandles(
	box: Box,
	scaleX: number,
	scaleY: number,
	viewScale: number,
	mode: ResizeMode,
	extras?: HandleExtras,
): readonly Handle[] {
	"worklet";
	return shownHandlesFor(
		box,
		scaleX,
		scaleY,
		viewScale,
		mode,
		handleMetrics.hitRadius,
		extras,
	);
}

export function handleUnder(
	transform: Transform,
	box: Box,
	mode: ResizeMode,
	point: Point,
	viewScale: number,
	extras?: HandleExtras,
): Handle | null {
	"worklet";
	return handleUnderMetrics(
		transform,
		box,
		mode,
		point,
		viewScale,
		handleMetrics,
		extras,
	);
}
