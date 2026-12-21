import { useEffect } from "react";
import {
	type DerivedValue,
	type SharedValue,
	useDerivedValue,
} from "react-native-reanimated";
import {
	Group,
	PaintStyle,
	Path,
	Picture,
	Points,
	Rect,
	rect,
	Shadow,
	type SkFont,
	Skia,
	type SkPicture,
	useFont,
} from "react-native-skia";
import { colors } from "@/ui/theme";
import type { EditorDocument } from "../../document/document";
import { toDocumentSpace } from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { toTransformList } from "../../layers/layerTransform";
import { connectorPortLocalPoint } from "../../layers/shape/connectorBindings";
import { connectorAnchors } from "../../layers/shape/shape";
import { holdUntilDrawn } from "../../render/skiaMemory";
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
	NO_SPACING_GUIDES,
	readLiveHandleExtras,
} from "./liveTransform";
import type { SpacingGuide } from "./snapping";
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

const SPACING_FONT_SIZE = 11;
const SPACING_CAP_PX = 4;
const SPACING_PILL_HEIGHT_PX = 16;
const SPACING_PILL_PAD_X_PX = 5;
const SPACING_PILL_RADIUS_PX = 4;
const SPACING_PILL_BASELINE_PX = 4;

function drawSpacingGuides(
	guides: readonly SpacingGuide[],
	scale: number,
	font: SkFont | null,
): SkPicture {
	"worklet";
	const recorder = Skia.PictureRecorder();
	if (guides.length === 0 || scale <= 0) {
		recorder.beginRecording(Skia.XYWHRect(0, 0, 0, 0));
		const empty = recorder.finishRecordingAsPicture();
		recorder.dispose();
		return empty;
	}
	const px = 1 / scale;
	const pad = 64 * px;
	let minX = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const guide of guides) {
		if (guide.axis === "x") {
			minX = Math.min(minX, guide.start, guide.end);
			maxX = Math.max(maxX, guide.start, guide.end);
			minY = Math.min(minY, guide.crossPosition);
			maxY = Math.max(maxY, guide.crossPosition);
		} else {
			minX = Math.min(minX, guide.crossPosition);
			maxX = Math.max(maxX, guide.crossPosition);
			minY = Math.min(minY, guide.start, guide.end);
			maxY = Math.max(maxY, guide.start, guide.end);
		}
	}
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(
			minX - pad,
			minY - pad,
			maxX - minX + pad * 2,
			maxY - minY + pad * 2,
		),
	);
	const paint = Skia.Paint();
	paint.setAntiAlias(true);
	const cap = SPACING_CAP_PX * px;

	// Halo pass underneath so brackets stay legible over bright or dark photos.
	paint.setStyle(PaintStyle.Stroke);
	paint.setColor(Skia.Color(SELECTION_HALO));
	paint.setStrokeWidth(SELECTION_HALO_PX * px);
	for (const guide of guides) {
		if (guide.axis === "x") {
			const y = guide.crossPosition;
			canvas.drawLine(guide.start, y, guide.end, y, paint);
			canvas.drawLine(guide.start, y - cap, guide.start, y + cap, paint);
			canvas.drawLine(guide.end, y - cap, guide.end, y + cap, paint);
		} else {
			const x = guide.crossPosition;
			canvas.drawLine(x, guide.start, x, guide.end, paint);
			canvas.drawLine(x - cap, guide.start, x + cap, guide.start, paint);
			canvas.drawLine(x - cap, guide.end, x + cap, guide.end, paint);
		}
	}

	// Crisp selection-blue I-bar brackets.
	paint.setColor(Skia.Color(colors.selection));
	paint.setStrokeWidth(SELECTION_STROKE_PX * px);
	for (const guide of guides) {
		if (guide.axis === "x") {
			const y = guide.crossPosition;
			canvas.drawLine(guide.start, y, guide.end, y, paint);
			canvas.drawLine(guide.start, y - cap, guide.start, y + cap, paint);
			canvas.drawLine(guide.end, y - cap, guide.end, y + cap, paint);
		} else {
			const x = guide.crossPosition;
			canvas.drawLine(x, guide.start, x, guide.end, paint);
			canvas.drawLine(x - cap, guide.start, x + cap, guide.start, paint);
			canvas.drawLine(x - cap, guide.end, x + cap, guide.end, paint);
		}
	}

	// Screen-pixel distance pills at each bracket's midpoint.
	if (font) {
		paint.setStyle(PaintStyle.Fill);
		for (const guide of guides) {
			const label = String(guide.gapPx);
			const textWidth = font.measureText(label).width;
			const pillW = textWidth + SPACING_PILL_PAD_X_PX * 2;
			const pillH = SPACING_PILL_HEIGHT_PX;
			const mx =
				guide.axis === "x"
					? (guide.start + guide.end) / 2
					: guide.crossPosition;
			const my =
				guide.axis === "x"
					? guide.crossPosition
					: (guide.start + guide.end) / 2;
			canvas.save();
			canvas.translate(mx, my);
			canvas.scale(px, px);
			paint.setColor(Skia.Color(colors.selection));
			canvas.drawRRect(
				Skia.RRectXY(
					Skia.XYWHRect(-pillW / 2, -pillH / 2, pillW, pillH),
					SPACING_PILL_RADIUS_PX,
					SPACING_PILL_RADIUS_PX,
				),
				paint,
			);
			paint.setColor(Skia.Color(colors.onSelection));
			canvas.drawText(
				label,
				-textWidth / 2,
				SPACING_PILL_BASELINE_PX,
				paint,
				font,
			);
			canvas.restore();
		}
	}

	paint.dispose();
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	return picture;
}

export function SnapGuides({
	document,
	viewScale,
	live,
	measureGuides,
}: {
	document: EditorDocument;
	viewScale: DerivedValue<number>;
	live: LiveTransform;
	measureGuides?: DerivedValue<readonly SpacingGuide[]>;
}) {
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);
	const { width, height } = document;
	const { guideX, guideY, spacingGuides } = live;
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

	const font = useFont(
		require("../../../../assets/fonts/ArchivoNarrow-SemiBold.ttf"),
		SPACING_FONT_SIZE,
	);
	useEffect(() => (font ? holdUntilDrawn(font) : undefined), [font]);
	const spacingBuilt = useBuilt();
	const spacingPicture = useDerivedValue(() => {
		const active = spacingGuides.value;
		const guides =
			active.length > 0 ? active : (measureGuides?.value ?? NO_SPACING_GUIDES);
		return noted(
			spacingBuilt,
			drawSpacingGuides(guides, viewScale.value, font),
		);
	}, [spacingGuides, measureGuides, viewScale, font]);
	useFreeReplaced(spacingBuilt, spacingPicture);

	return (
		<>
			<Path
				path={path}
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
			<Picture picture={spacingPicture} />
		</>
	);
}

const PORT_DOT_RADIUS_PX = 4.5;
const PORT_ACTIVE_RADIUS_PX = 6.5;

/** Crisp anchor port dots on the hovered connectable target during endpoint/arrow drags. */
export function ConnectorPortsOverlay({
	live,
	viewScale,
}: {
	live: LiveTransform;
	viewScale: DerivedValue<number>;
}) {
	const outline = useScreenPixels(viewScale, SELECTION_STROKE_PX);
	const halo = useScreenPixels(viewScale, SELECTION_HALO_PX);
	const built = useBuilt();
	const paths = useDerivedValue(() => {
		const inactive = Skia.PathBuilder.Make();
		const active = Skia.PathBuilder.Make();
		const portState = live.connectorPort.value;
		const scale = viewScale.value;
		if (portState !== null && scale > 0) {
			const r = PORT_DOT_RADIUS_PX / scale;
			const activeR = PORT_ACTIVE_RADIUS_PX / scale;
			const { target, activeAnchor } = portState;
			for (const anchor of connectorAnchors) {
				const pt = toDocumentSpace(
					target.transform,
					connectorPortLocalPoint(anchor, target.box),
				);
				if (anchor === activeAnchor) {
					active.addCircle(pt.x, pt.y, activeR);
				} else {
					inactive.addCircle(pt.x, pt.y, r);
				}
			}
		}
		return {
			inactive: noted(built, buildPath(inactive)),
			active: noted(built, buildPath(active)),
		};
	}, [viewScale]);
	const inactivePath = useDerivedValue(() => paths.value.inactive);
	const activePath = useDerivedValue(() => paths.value.active);
	useFreeReplaced(built, inactivePath, activePath);

	return (
		<>
			<Path path={inactivePath} color="#FFFFFF" />
			<Path
				path={inactivePath}
				color={colors.selection}
				style="stroke"
				strokeWidth={outline}
			/>
			<Path
				path={activePath}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={halo}
			/>
			<Path path={activePath} color={colors.selection} />
			<Path
				path={activePath}
				color="#FFFFFF"
				style="stroke"
				strokeWidth={outline}
			/>
		</>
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
