import { useDerivedValue } from "react-native-reanimated";
import { RoundedRect } from "react-native-skia";
import type { StrokeOverlayProps } from "./strokeTypes";

const RING_PX = 1.5;

// `width` is in document units; `corner` is a fraction of `width` (0.5 = circle).
// A drag that sizes the brush (`sizing`) moves the ring to where it's shown and
// fills it with `ink`, as an outline can't show an opacity.
export function BrushRing({
	ring,
	scale,
	stroke,
	color,
	width,
	corner = 0.5,
	sizing,
	ink,
}: Omit<StrokeOverlayProps, "tool" | "selectionColor"> & {
	color: string;
	width: number;
	corner?: number;
	ink?: { color: string; opacity: number };
}) {
	// Not `ring` itself, whose hover gesture a worklet can't capture.
	const { x: hoverX, y: hoverY, shown } = ring;
	const live = sizing?.live;
	const shortSide = sizing?.shortSide ?? 0;
	// `live` holds the saved size between drags too, so the ring doesn't flash
	// the last one before a new size renders.
	const side = useDerivedValue(
		() => (live ? live.share.value * shortSide : width) * scale.value,
		[live, shortSide, width, scale],
	);
	const x = useDerivedValue(
		() => (live?.active.value ? live.x.value : hoverX.value) - side.value / 2,
		[live, hoverX, side],
	);
	const y = useDerivedValue(
		() => (live?.active.value ? live.y.value : hoverY.value) - side.value / 2,
		[live, hoverY, side],
	);
	const r = useDerivedValue(() => side.value * corner, [side, corner]);
	const strokeId = stroke?.id ?? null;
	const strokePoints = stroke?.points ?? null;
	const landedId = stroke?.landedId ?? 0;
	const opacity = useDerivedValue(() => {
		if (live?.active.value) return 1;
		const dragging =
			strokeId !== null &&
			strokePoints !== null &&
			strokeId.value > landedId &&
			strokePoints.value.length > 0;
		return shown.value && !dragging && width > 0 ? 1 : 0;
	}, [live, strokeId, strokePoints, landedId, width, shown]);
	const inkOpacity = ink?.opacity ?? 0;
	const fillOpacity = useDerivedValue(
		() => (live?.active.value ? (live.opacity.value ?? inkOpacity) : 0),
		[live, inkOpacity],
	);

	if (width <= 0) return null;
	return (
		<>
			{live && ink && (
				<RoundedRect
					x={x}
					y={y}
					width={side}
					height={side}
					r={r}
					opacity={fillOpacity}
					color={ink.color}
				/>
			)}
			<RoundedRect
				x={x}
				y={y}
				width={side}
				height={side}
				r={r}
				opacity={opacity}
				style="stroke"
				strokeWidth={RING_PX}
				color={color}
			/>
		</>
	);
}
