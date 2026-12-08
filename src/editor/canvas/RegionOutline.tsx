import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Group, Path, Rect, rect, Skia } from "react-native-skia";
import { colors } from "@/ui/theme";
import { toTransformList } from "../layers/layerTransform";
import type { RedactionBoxPlacement } from "../layers/redaction/redaction";
import { buildPath } from "../render/strokePaths";
import { useScreenPixels } from "./selection/SelectionOverlay";
import { noted, useFreeReplaced, usePathsBuilt } from "./useFreeReplaced";

// Corner check mark radius in screen pixels; hidden on regions narrower than
// `MARKER_HIDDEN_BELOW_PX` so it does not cover small faces.
const MARKER_MIN_PX = 4;
const MARKER_MAX_PX = 8;
const MARKER_SHARE = 0.2;
const MARKER_HIDDEN_BELOW_PX = 12;

export type CanvasRegion = RedactionBoxPlacement & {
	sourceIndex: number;
	// Set when this is one word of the region at `sourceIndex`.
	word?: number;
	selected: boolean;
};

export function RegionOutline({
	region,
	viewScale,
}: {
	region: CanvasRegion;
	viewScale: DerivedValue<number>;
}) {
	const { width, height, transform, selected } = region;
	const box = rect(-width / 2, -height / 2, width, height);
	const built = usePathsBuilt();
	const marker = useDerivedValue(() => {
		const disc = Skia.PathBuilder.Make();
		const check = Skia.PathBuilder.Make();
		const shortSide = Math.min(width, height) * viewScale.value;
		if (shortSide >= MARKER_HIDDEN_BELOW_PX) {
			const px = Math.min(
				MARKER_MAX_PX,
				Math.max(MARKER_MIN_PX, shortSide * MARKER_SHARE),
			);
			const radius = px / viewScale.value;
			const x = width / 2 - radius * 0.2;
			const y = -height / 2 + radius * 0.2;
			disc.addCircle(x, y, radius);
			check.moveTo(x - radius * 0.42, y);
			check.lineTo(x - radius * 0.1, y + radius * 0.34);
			check.lineTo(x + radius * 0.48, y - radius * 0.34);
		}
		return {
			disc: noted(built, buildPath(disc)),
			check: noted(built, buildPath(check)),
		};
	}, [viewScale, width, height]);
	const disc = useDerivedValue(() => marker.value.disc);
	const check = useDerivedValue(() => marker.value.check);
	useFreeReplaced(built, disc, check);
	const outline = useScreenPixels(viewScale, selected ? 2 : 1.25);
	const ring = useScreenPixels(viewScale, 1.25);
	const tick = useScreenPixels(viewScale, 2);
	return (
		<Group transform={toTransformList(transform)}>
			<Rect
				rect={box}
				color={selected ? colors.selectionSoft : "rgba(0, 0, 0, 0.18)"}
			/>
			<Rect
				rect={box}
				color={selected ? colors.selection : colors.textSecondary}
				style="stroke"
				strokeWidth={outline}
			/>
			<Path path={disc} color={selected ? colors.selection : colors.surface} />
			<Path
				path={disc}
				color={selected ? colors.selection : colors.textSecondary}
				style="stroke"
				strokeWidth={ring}
			/>
			{selected && (
				<Path
					path={check}
					color={colors.onSelection}
					style="stroke"
					strokeWidth={tick}
					strokeCap="round"
					strokeJoin="round"
				/>
			)}
		</Group>
	);
}
