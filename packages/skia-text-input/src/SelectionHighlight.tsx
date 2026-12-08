import { Path } from "react-native-skia";
import type { TextRect } from "./caretLayout.ts";

// One path, so neighboring lines' boxes don't darken where they meet. As a string,
// Skia builds and frees it as it draws.
export function SelectionHighlight({
	rects,
	color = "rgba(88, 166, 255, 0.4)",
}: {
	rects: readonly TextRect[];
	color?: string;
}) {
	const path = rects
		.map(
			({ x, y, width, height }) => `M${x} ${y}h${width}v${height}h${-width}z`,
		)
		.join("");
	return <Path path={path} color={color} />;
}
