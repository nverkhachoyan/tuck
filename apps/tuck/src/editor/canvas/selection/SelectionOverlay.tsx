import {
	type DerivedValue,
	type SharedValue,
	useDerivedValue,
} from "react-native-reanimated";
import {
	Group,
	Path,
	Points,
	Rect,
	rect,
	Shadow,
	Skia,
} from "react-native-skia";
import { colors } from "@/ui/theme";
import type { EditorDocument } from "../../document/document";
import { toDocumentSpace } from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { toTransformList } from "../../layers/layerTransform";
import { buildPath } from "../../render/strokePaths";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { handleSides } from "./handleGeometry";
import { handleMetrics, shownHandles } from "./handleMetrics";
import type { LayerTarget } from "./hitTest";
import { layerBounds } from "./layerBounds";
import {
	type LiveTransform,
	liveBoxOf,
	liveFrame,
	liveTransformOf,
	readLiveHandleExtras,
} from "./liveTransform";
import type { LiveMarquee } from "./useMarqueeGesture";

export const SELECTION_STROKE_PX = 1.5;
export const SELECTION_HALO_PX = 3.5;
export const SELECTION_HALO = "rgba(0, 0, 0, 0.22)";
const MEMBER_STROKE_PX = 1;
const MEMBER_HALO_PX = 2.5;

export function useScreenPixels(viewScale: DerivedValue<number>, px: number) {
	return useDerivedValue(() => px / viewScale.value, [viewScale, px]);
}

export function SelectionOutline({
	layer,
	viewScale,
}: {
	layer: Layer;
	viewScale: DerivedValue<number>;
}) {
	const halo = useScreenPixels(viewScale, SELECTION_HALO_PX);
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);
	const { transform } = layer;
	const { halfWidth, halfHeight } = layerBounds(layer);
	const w = halfWidth * transform.scaleX;
	const h = halfHeight * transform.scaleY;
	const box = rect(-w, -h, w * 2, h * 2);
	return (
		<Group transform={toTransformList({ ...transform, scaleX: 1, scaleY: 1 })}>
			<Rect
				rect={box}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={halo}
			/>
			<Rect
				rect={box}
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
		</Group>
	);
}

export function GroupMemberOutlines({
	layers,
	live,
	viewScale,
}: {
	layers: readonly Layer[];
	live: LiveTransform;
	viewScale: DerivedValue<number>;
}) {
	const halo = useScreenPixels(viewScale, MEMBER_HALO_PX);
	const outline = useScreenPixels(viewScale, MEMBER_STROKE_PX);
	return layers.map((layer) => (
		<MemberOutline
			key={layer.id}
			layer={layer}
			live={live}
			halo={halo}
			outline={outline}
		/>
	));
}

function MemberOutline({
	layer,
	live,
	halo,
	outline,
}: {
	layer: Layer;
	live: LiveTransform;
	halo: DerivedValue<number>;
	outline: DerivedValue<number>;
}) {
	const { halfWidth, halfHeight } = layerBounds(layer);
	const current = useDerivedValue(
		() => liveTransformOf(live, layer.id, layer.transform),
		[layer.id, layer.transform],
	);
	// Unscaled, so the lines keep their width; the scale moves the corners.
	const transform = useDerivedValue(() =>
		toTransformList({ ...current.value, scaleX: 1, scaleY: 1 }),
	);
	const box = useDerivedValue(() => {
		const sized = liveBoxOf(live, layer.id, { halfWidth, halfHeight });
		const w = sized.halfWidth * current.value.scaleX;
		const h = sized.halfHeight * current.value.scaleY;
		return Skia.XYWHRect(-w, -h, w * 2, h * 2);
	}, [layer.id, halfWidth, halfHeight]);
	return (
		<Group transform={transform}>
			<Rect
				rect={box}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={halo}
			/>
			<Rect
				rect={box}
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
		</Group>
	);
}

export function SnapGuides({
	document,
	viewScale,
	live,
}: {
	document: EditorDocument;
	viewScale: DerivedValue<number>;
	live: LiveTransform;
}) {
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);
	const { width, height } = document;
	const { guideX, guideY } = live;
	const built = useBuilt();
	const path = useDerivedValue(() => {
		const builder = Skia.PathBuilder.Make();
		const x = guideX.value;
		const y = guideY.value;
		if (x !== null) {
			builder.moveTo(x, 0);
			builder.lineTo(x, height);
		}
		if (y !== null) {
			builder.moveTo(0, y);
			builder.lineTo(width, y);
		}
		return noted(built, buildPath(builder));
	}, [width, height, guideX, guideY]);
	useFreeReplaced(built, path);

	return (
		<Path
			path={path}
			color={colors.selection}
			style="stroke"
			strokeWidth={outline}
		/>
	);
}

// Translates and rotates with the layer without scaling the Group so strokes
// and handles keep a constant on-screen size.
export function SelectionHandles({
	live,
	viewScale,
}: {
	live: LiveTransform;
	viewScale: DerivedValue<number>;
}) {
	const halo = useScreenPixels(viewScale, SELECTION_HALO_PX);
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);
	const shadowOffset = useScreenPixels(viewScale, 1);
	const shadowBlur = useScreenPixels(viewScale, 3);
	const frame = useDerivedValue(() => liveFrame(live));
	const transform = useDerivedValue(() =>
		toTransformList({ ...frame.value.transform, scaleX: 1, scaleY: 1 }),
	);

	const built = useBuilt();
	const shapes = useDerivedValue(() => {
		const lines = Skia.PathBuilder.Make();
		const handles = Skia.PathBuilder.Make();
		const control = Skia.PathBuilder.Make();
		const { box, transform: current } = frame.value;
		const w = box.halfWidth * current.scaleX;
		const h = box.halfHeight * current.scaleY;
		lines.addRect(Skia.XYWHRect(-w, -h, w * 2, h * 2));
		const scale = viewScale.value;
		const radius = (handleMetrics.size / scale) * 0.6;
		const long = radius * 3.2;
		const short = radius * 1.5;
		const extras = readLiveHandleExtras(live);
		const shown = shownHandles(
			box,
			current.scaleX,
			current.scaleY,
			scale,
			live.resizeMode.value,
			extras,
		);
		for (const handle of shown) {
			if (handle === "control") {
				const cx = live.controlX.value * current.scaleX;
				const cy = live.controlY.value * current.scaleY;
				const d = radius * 1.15;
				control
					.moveTo(cx, cy - d)
					.lineTo(cx + d, cy)
					.lineTo(cx, cy + d)
					.lineTo(cx - d, cy)
					.close();
				continue;
			}
			if (handle === "rotate") {
				const knobY = -h - handleMetrics.knobOffset / scale;
				handles.addCircle(0, knobY, radius);
				lines.moveTo(0, -h);
				lines.lineTo(0, knobY + radius);
				continue;
			}
			const sides = handleSides(handle);
			const x =
				live.resizeMode.value === "endpoints"
					? sides.x * live.endpointHalfLength.value * current.scaleX
					: sides.x * w;
			const y = live.resizeMode.value === "endpoints" ? 0 : sides.y * h;
			if (
				(sides.x !== 0 && sides.y !== 0) ||
				live.resizeMode.value === "endpoints"
			) {
				handles.addCircle(x, y, radius);
				continue;
			}
			const width = sides.x === 0 ? long : short;
			const height = sides.x === 0 ? short : long;
			handles.addRRect(
				Skia.RRectXY(
					Skia.XYWHRect(x - width / 2, y - height / 2, width, height),
					short / 2,
					short / 2,
				),
			);
		}
		return {
			lines: noted(built, buildPath(lines)),
			handles: noted(built, buildPath(handles)),
			control: noted(built, buildPath(control)),
		};
	}, [viewScale]);
	const lines = useDerivedValue(() => shapes.value.lines);
	const handles = useDerivedValue(() => shapes.value.handles);
	const control = useDerivedValue(() => shapes.value.control);
	useFreeReplaced(built, lines, handles, control);

	return (
		<Group transform={transform}>
			<Path
				path={lines}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={halo}
			/>
			<Path
				path={lines}
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
			<Path path={handles} color="#FFFFFF">
				<Shadow
					dx={0}
					dy={shadowOffset}
					blur={shadowBlur}
					color="rgba(0, 0, 0, 0.4)"
				/>
			</Path>
			<Path
				path={handles}
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
			<Path
				path={control}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={halo}
			/>
			<Path path={control} color={colors.selection}>
				<Shadow
					dx={0}
					dy={shadowOffset}
					blur={shadowBlur}
					color="rgba(0, 0, 0, 0.4)"
				/>
			</Path>
			<Path
				path={control}
				color="#FFFFFF"
				style="stroke"
				strokeWidth={outline}
			/>
		</Group>
	);
}

// Lines, not one path: Skia batches them, but retessellates a path of 200 boxes every frame.
export function CaughtOutlines({
	box,
	layers,
	viewScale,
}: {
	box: LiveMarquee;
	layers: SharedValue<readonly LayerTarget[]>;
	viewScale: DerivedValue<number>;
}) {
	const { caught } = box;
	const halo = useScreenPixels(viewScale, MEMBER_HALO_PX);
	const outline = useScreenPixels(viewScale, MEMBER_STROKE_PX);
	const edges = useDerivedValue(() => {
		const ids = new Set(caught.value);
		return layers.value.flatMap(({ id, transform, box }) => {
			if (!ids.has(id)) return [];
			const { halfWidth: w, halfHeight: h } = box;
			const a = toDocumentSpace(transform, { x: -w, y: -h });
			const b = toDocumentSpace(transform, { x: w, y: -h });
			const c = toDocumentSpace(transform, { x: w, y: h });
			const d = toDocumentSpace(transform, { x: -w, y: h });
			return [a, b, b, c, c, d, d, a];
		});
	});
	return (
		<>
			<Points
				points={edges}
				mode="lines"
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={halo}
			/>
			<Points
				points={edges}
				mode="lines"
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
		</>
	);
}

// Driven from plain shared numbers in screen pixels so no Skia path allocates per frame.
export function MarqueeBox({ box }: { box: LiveMarquee }) {
	const fillOpacity = useDerivedValue(() => (box.active.value ? 0.12 : 0));
	const strokeOpacity = useDerivedValue(() => (box.active.value ? 1 : 0));
	return (
		<>
			<Rect
				x={box.x}
				y={box.y}
				width={box.width}
				height={box.height}
				color={colors.selection}
				opacity={fillOpacity}
			/>
			<Rect
				x={box.x}
				y={box.y}
				width={box.width}
				height={box.height}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={SELECTION_HALO_PX}
				opacity={strokeOpacity}
			/>
			<Rect
				x={box.x}
				y={box.y}
				width={box.width}
				height={box.height}
				color={colors.selection}
				style="stroke"
				strokeWidth={SELECTION_STROKE_PX}
				opacity={strokeOpacity}
			/>
		</>
	);
}
