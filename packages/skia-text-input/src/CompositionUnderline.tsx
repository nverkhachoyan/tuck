import { useMemo } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Path } from "react-native-skia";
import type { TextRect } from "./caretLayout.ts";

export type CompositionUnderlineProps = {
	rects: readonly TextRect[];
	/** One screen pixel in local canvas units (default `1`). */
	pixel?: DerivedValue<number> | number;
	color?: string;
	/** Underline thickness in screen pixels (default `1.5`). */
	thickness?: number;
};

function isSharedNumber(
	value: DerivedValue<number> | number,
): value is DerivedValue<number> {
	return typeof value === "object" && value !== null && "value" in value;
}

/**
 * Draws an underline beneath active IME composition (marked text) ranges on a
 * Skia canvas.
 */
export function CompositionUnderline({
	rects,
	pixel = 1,
	color = "rgba(10, 132, 255, 0.85)",
	thickness = 1.5,
}: CompositionUnderlineProps) {
	const sharedPixel = isSharedNumber(pixel) ? pixel : null;
	const plainPixel = sharedPixel ? 1 : (pixel as number);

	const strokeWidth = useDerivedValue(
		() => thickness * (sharedPixel ? sharedPixel.value : plainPixel),
		[sharedPixel, plainPixel, thickness],
	);

	const path = useMemo(() => {
		if (rects.length === 0) return "";
		return rects
			.map(({ x, y, width, height }) => `M${x} ${y + height}h${width}`)
			.join("");
	}, [rects]);

	if (!path) return null;
	return (
		<Path
			path={path}
			color={color}
			style="stroke"
			strokeWidth={strokeWidth}
			strokeCap="round"
		/>
	);
}
