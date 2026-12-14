import { useMemo } from "react";
import { Path } from "react-native-skia";
import type { TextRect } from "./caretLayout.ts";

export type SelectionHighlightProps = {
	rects: readonly TextRect[];
	color?: string;
	opacity?: number;
	/**
	 * Maximum sub-pixel gap (in layout units) between adjacent line rects to
	 * bridge so CanvasKit `kTight` rounding leaves no hairline seams (default `1`).
	 */
	seamBridge?: number;
};

// One SVG path string so overlapping line boxes fill once and Skia owns/frees
// the native path cleanly on web without leaking CanvasKit handles.
export function SelectionHighlight({
	rects,
	color = "rgba(88, 166, 255, 0.4)",
	opacity,
	seamBridge = 1,
}: SelectionHighlightProps) {
	const path = useMemo(() => {
		if (rects.length === 0) return "";
		let d = "";
		for (let i = 0; i < rects.length; i++) {
			const { x, y, width, height } = rects[i];
			let h = height;
			if (seamBridge > 0) {
				// Scan past sibling rects on the same line (e.g. BiDi runs) to bridge to the next line.
				const bottom = y + height;
				for (let j = i + 1; j < rects.length; j++) {
					const gap = rects[j].y - bottom;
					if (gap <= 0) continue;
					if (gap <= seamBridge) h += gap;
					break;
				}
			}
			d += `M${x} ${y}h${width}v${h}h${-width}z`;
		}
		return d;
	}, [rects, seamBridge]);

	if (!path) return null;
	return <Path path={path} color={color} opacity={opacity} />;
}
