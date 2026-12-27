import { Fragment, type ReactNode, useMemo, useState } from "react";
import { PixelRatio, Platform } from "react-native";
import {
	type DerivedValue,
	useAnimatedReaction,
	useDerivedValue,
} from "react-native-reanimated";
import {
	BlurMask,
	Fill,
	Group,
	Rect,
	rect,
	type SkRect,
} from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { colorScheme, colors } from "@/ui/theme";
import type { EditorDocument } from "../document/document";
import type { Size } from "../document/geometry";
import { LayerContent } from "../layers/LayerContent";
import {
	firstBesideCanvas,
	isClippedToCanvas,
	type Layer,
} from "../layers/layer";
import { layersToCopy } from "../layers/layerEdits";
import { toTransformList } from "../layers/layerTransform";
import { loupeSceneLayers } from "../layers/loupe/loupe";
import { isLine } from "../layers/shape/shape";
import { DocumentBackgroundFill } from "../render/DocumentRenderScene";
import { backdropReads, redactionReach } from "../render/redactionFilters";
import { CanvasBackground } from "./CanvasBackground";
import type { LiveAdjustment } from "./input/canvasInput";
import { useResting } from "./live/useResting";
import { type CanvasRegion, RegionOutline } from "./RegionOutline";
import { SceneLayer } from "./SceneLayer";
import { layerBounds } from "./selection/layerBounds";
import {
	type BoundLineSources,
	type LiveTransform,
	SELECTION_GROUP_ID,
} from "./selection/liveTransform";
import {
	ConnectorPortsOverlay,
	GroupMemberOutlines,
	SelectionHandles,
	SelectionOutline,
	SnapGuides,
	useScreenPixels,
} from "./selection/SelectionOverlay";
import type { SpacingGuide } from "./selection/snapping";
import type { LiveMarquee } from "./selection/useMarqueeGesture";
import { SyncErase } from "./strokes/eraseFades";
import { FollowStrokes } from "./strokes/FollowStrokes";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import { DIMMED_OPACITY, type LiveStroke } from "./strokes/strokeTypes";
import type { ShownViewport } from "./viewport/shownViewport";

// Canvas drop shadows in screen pixels; dark mode adds a hairline edge so a
// black canvas stays visible.
const CONTACT_OFFSET_PX = 1;
const CONTACT_BLUR_PX = 1.5;
const LIFT_OFFSET_PX = 8;
const LIFT_BLUR_PX = 14;
const EDGE_PX = 1;
// In device pixels, unlike the shadows. A clip's soft edge must clear the pixels the
// canvas ends in, or the photo shows through what covers it there.
const OUTSET_PX = 1.5;
const showEdge = colorScheme === "dark";

// `render` draws `layer` in place of the document's, or on top when it `isNew`.
export type SceneDraft = {
	layer: Layer;
	isNew: boolean;
	render: (viewScale: DerivedValue<number>, uri?: string) => ReactNode;
	// Drawn in document space above all layers and the canvas mat (e.g. crop handles).
	renderOverlay?: (viewScale: DerivedValue<number>) => ReactNode;
};

type EditorSceneProps = {
	document: EditorDocument;
	selectedLayerId: string | null;
	// Locked ones too.
	selectedLayers: readonly Layer[];
	draft: SceneDraft | null;
	viewScale: DerivedValue<number>;
	// Optional viewport for device-pixel-aligned redaction isolation; defaults to
	// origin (0, 0) at `viewScale` when omitted (e.g. unit tests without pan).
	shownViewport?: ShownViewport;
	// Settled scale avoids redrawing the checkerboard on every frame of a zoom.
	settledScale: number;
	live: LiveTransform;
	measureGuides?: DerivedValue<readonly SpacingGuide[]>;
	stroke: LiveStroke | null;
	outlinedLayer: Layer | null;
	groupMembers: readonly Layer[];
	marquee: LiveMarquee;
	adjusting: LiveAdjustment | null;
	cuttingOutId: string | null;
	// Faded, on screen only. Must be stable between renders.
	dimmedIds: ReadonlySet<string>;
	regions: readonly CanvasRegion[];
	// Must be stable so image layers do not re-decode on every render.
	onImageError: (error: unknown) => void;
	previewUri?: (uri: string) => string | null;
	fullImageIds?: ReadonlySet<string>;
};

// Where the canvas ends, and `OUTSET_PX` past it at any zoom.
function useCanvasOutset(
	{ width, height }: Size,
	viewScale: DerivedValue<number>,
): DerivedValue<SkRect> {
	const resting = useResting(
		useMemo(() => ({ width, height }), [width, height]),
	);
	const px = OUTSET_PX / PixelRatio.get();
	return useDerivedValue<SkRect>(() => {
		const outset = px / viewScale.value;
		return rect(
			-outset,
			-outset,
			resting.value.width + outset * 2,
			resting.value.height + outset * 2,
		);
	}, [resting, viewScale, px]);
}

// Device-pixel margin large enough to survive 32-bit float transforms in Skia
// while staying within 1/255 of full 8-bit alpha coverage on the edge pixel.
const SNAP_EPS = 1e-4;
const FLOAT32_INSET_PX = 0.002;

// Android records a frame in parts so that no submission has too many backdrop
// reads for an older Adreno, but it can't split a saved layer (`kReadsPerPart` in
// the react-native-skia patch). With more reads than this, the canvas draws
// without the layer, and only its cropped edges differ a little from the export.
const MAX_ISOLATED_READS_ANDROID = 32;

// Inward integer device-pixel rect of the canvas, in document space. A saved
// layer clipped to a fractional device rect has a partially transparent edge
// pixel that `TileMode.Clamp` repeats outward, weakening the edge weight.
function useSnappedCanvas(
	{ width, height }: Size,
	viewScale: DerivedValue<number>,
	shownViewport?: ShownViewport,
): DerivedValue<SkRect> {
	const resting = useResting(
		useMemo(() => ({ width, height }), [width, height]),
	);
	const dpr = PixelRatio.get();
	return useDerivedValue<SkRect>(() => {
		const { width: w, height: h } = resting.value;
		const s = shownViewport ? shownViewport.scale.value : viewScale.value;
		if (s <= 0) return rect(0, 0, w, h);
		const ox = shownViewport ? shownViewport.offsetX.value : 0;
		const oy = shownViewport ? shownViewport.offsetY.value : 0;
		const iLeft = Math.ceil(ox * dpr - SNAP_EPS);
		const iTop = Math.ceil(oy * dpr - SNAP_EPS);
		const iRight = Math.floor((ox + w * s) * dpr + SNAP_EPS);
		const iBottom = Math.floor((oy + h * s) * dpr + SNAP_EPS);
		if (iRight <= iLeft || iBottom <= iTop) return rect(0, 0, w, h);
		const left = ((iLeft + FLOAT32_INSET_PX) / dpr - ox) / s;
		const top = ((iTop + FLOAT32_INSET_PX) / dpr - oy) / s;
		const right = ((iRight - FLOAT32_INSET_PX) / dpr - ox) / s;
		const bottom = ((iBottom - FLOAT32_INSET_PX) / dpr - oy) / s;
		return rect(left, top, right - left, bottom - top);
	}, [resting, viewScale, shownViewport, dpr]);
}

export function EditorScene({
	document,
	selectedLayerId,
	selectedLayers,
	draft,
	viewScale,
	shownViewport,
	settledScale,
	live,
	measureGuides,
	stroke,
	outlinedLayer,
	groupMembers,
	marquee,
	adjusting,
	cuttingOutId,
	dimmedIds,
	regions,
	onImageError,
	previewUri,
	fullImageIds,
}: EditorSceneProps) {
	const draftId = draft && !draft.isNew ? draft.layer.id : null;
	const canvasSize = { width: document.width, height: document.height };
	const canvas = rect(0, 0, document.width, document.height);
	const contactOffset = useScreenPixels(viewScale, CONTACT_OFFSET_PX);
	const contactBlur = useScreenPixels(viewScale, CONTACT_BLUR_PX);
	const liftOffset = useScreenPixels(viewScale, LIFT_OFFSET_PX);
	const liftBlur = useScreenPixels(viewScale, LIFT_BLUR_PX);
	// Doubled, as the canvas clips away its inner half.
	const edge = useScreenPixels(viewScale, EDGE_PX * 2);
	const selectionOpacity = useDerivedValue(() =>
		live.activeId.value === null ||
		(marquee.active.value && marquee.replaces.value)
			? 0
			: 1,
	);
	const [duplicatingPreview, setDuplicatingPreview] = useState(false);
	useAnimatedReaction(
		() => live.duplicating.value,
		(now, before) => {
			if (now !== (before ?? false)) scheduleOnRN(setDuplicatingPreview, now);
		},
		[live],
	);
	const restingOpacity = useDerivedValue(() =>
		live.duplicating.value ? 1 : 0,
	);
	const movingIds = useMemo(() => {
		if (!duplicatingPreview || selectedLayerId === null) return null;
		if (selectedLayerId === SELECTION_GROUP_ID) {
			return new Set(groupMembers.map((member) => member.id));
		}
		return new Set([selectedLayerId]);
	}, [duplicatingPreview, selectedLayerId, groupMembers]);
	// Locked redactions copied along without moving in the drag follow on their
	// own, so the preview never uncovers what they hide.
	const followingIds = useMemo(() => {
		if (!movingIds) return null;
		return new Set(
			layersToCopy(
				document,
				selectedLayers.map((layer) => layer.id),
			).flatMap((layer) =>
				layer.locked && !movingIds.has(layer.id) ? layer.id : [],
			),
		);
	}, [movingIds, document, selectedLayers]);
	const draggedFrom = document.layers.find(
		(layer) => layer.id === selectedLayerId,
	)?.transform;
	const fromX = draggedFrom?.x ?? null;
	const fromY = draggedFrom?.y ?? null;
	const following = useDerivedValue(
		() => [
			{ translateX: live.x.value - (fromX ?? live.groupStartX.value) },
			{ translateY: live.y.value - (fromY ?? live.groupStartY.value) },
		],
		[live, fromX, fromY],
	);
	const boundLineSourcesById = useMemo(() => {
		const map = new Map<string, BoundLineSources>();
		const hasBound = document.layers.some(
			(layer) =>
				layer.type === "shape" &&
				isLine(layer) &&
				(layer.startBinding !== undefined || layer.endBinding !== undefined),
		);
		if (!hasBound) return map;
		const byId = new Map(document.layers.map((layer) => [layer.id, layer]));
		for (const layer of document.layers) {
			if (layer.type !== "shape" || !isLine(layer)) continue;
			if (!layer.startBinding && !layer.endBinding) continue;
			const startLayer = layer.startBinding
				? byId.get(layer.startBinding.layerId)
				: undefined;
			const endLayer = layer.endBinding
				? byId.get(layer.endBinding.layerId)
				: undefined;
			map.set(layer.id, {
				start:
					startLayer && layer.startBinding
						? {
								id: startLayer.id,
								anchor: layer.startBinding.anchor,
								transform: startLayer.transform,
								box: layerBounds(startLayer),
							}
						: null,
				end:
					endLayer && layer.endBinding
						? {
								id: endLayer.id,
								anchor: layer.endBinding.anchor,
								transform: endLayer.transform,
								box: layerBounds(endLayer),
							}
						: null,
			});
		}
		return map;
	}, [document.layers]);
	const pastCanvas = useCanvasOutset(canvasSize, viewScale);
	const snappedCanvas = useSnappedCanvas(canvasSize, viewScale, shownViewport);
	const besideFrom = firstBesideCanvas(document.layers);
	const newStrokeReadsBackdrop = Boolean(
		stroke?.previewsNewLayer &&
			(stroke.tool.type === "redactBox" ||
				stroke.tool.type === "redactBrush") &&
			stroke.tool.effect.type !== "solid",
	);
	// Isolate the canvas into its own layer only when a blur or pixelate
	// redaction is active so backdrop filters clamp at the canvas edge instead
	// of reading transparent mat pixels, grid lines, or cropped-away layers.
	const canIsolate =
		Platform.OS !== "android" ||
		backdropReads(document.layers) <= MAX_ISOLATED_READS_ANDROID;
	const isolateCanvas =
		canIsolate &&
		(redactionReach(document.layers) > 0 || newStrokeReadsBackdrop);
	const renderLayer = (
		layer: Layer,
		clip: SkRect | DerivedValue<SkRect> | undefined,
		loupeSubscene?: ReactNode,
		inDimmedLens = false,
	) => {
		const uri =
			layer.type === "image"
				? fullImageIds?.has(layer.id)
					? layer.uri
					: (previewUri?.(layer.uri) ?? layer.uri)
				: undefined;
		const matrix =
			adjusting?.layerId === layer.id ? adjusting.matrix : undefined;
		const selectionColor =
			cuttingOutId === layer.id ? colors.selection : undefined;
		// A faded loupe fades what its lens shows, which mustn't fade again.
		const dimmed = !inDimmedLens && dimmedIds.has(layer.id);
		const boundEndpoints = boundLineSourcesById.get(layer.id) ?? null;
		const liveNode = (
			<Group clip={clip}>
				<SceneLayer
					layer={layer}
					canvasSize={canvasSize}
					uri={uri}
					draft={
						draft && layer.id === draftId ? draft.render(viewScale, uri) : null
					}
					stroke={stroke}
					live={live}
					boundEndpoints={boundEndpoints}
					matrix={matrix}
					selectionColor={selectionColor}
					dimmed={dimmed}
					loupeSubscene={loupeSubscene}
					onImageError={onImageError}
				/>
			</Group>
		);
		if (followingIds?.has(layer.id)) {
			return (
				<Fragment key={`${layer.id}:${layer.type}`}>
					{liveNode}
					<Group clip={clip} opacity={restingOpacity}>
						<Group transform={following}>
							<Group transform={toTransformList(layer.transform)}>
								<LayerContent layer={layer} onImageError={onImageError} />
							</Group>
						</Group>
					</Group>
				</Fragment>
			);
		}
		if (!movingIds?.has(layer.id)) {
			return <Fragment key={`${layer.id}:${layer.type}`}>{liveNode}</Fragment>;
		}
		// Keeps the original visible at its starting transform while the live
		// copy moves; `restingOpacity` drops with `SyncSelection`, in the frame that
		// first draws the committed document.
		return (
			<Fragment key={`${layer.id}:${layer.type}`}>
				<Group clip={clip} opacity={restingOpacity}>
					<Group transform={toTransformList(layer.transform)}>
						<LayerContent
							layer={layer}
							canvasSize={canvasSize}
							uri={uri}
							matrix={matrix}
							selectionColor={selectionColor}
							opacity={dimmed ? DIMMED_OPACITY : undefined}
							loupeSubscene={loupeSubscene}
							onImageError={onImageError}
						/>
					</Group>
				</Group>
				{liveNode}
			</Fragment>
		);
	};
	const renderLoupeSubscene = (layer: Layer, index: number): ReactNode => {
		const magnified = loupeSceneLayers(document.layers, index);
		const isolate = canIsolate && redactionReach(magnified) > 0;
		const loupeBesideFrom = isolate
			? firstBesideCanvas(magnified)
			: magnified.length;
		const inDimmedLens = dimmedIds.has(layer.id);
		return (
			<>
				{isolate && loupeBesideFrom < magnified.length && (
					<Group clip={canvas} invertClip>
						{magnified
							.slice(loupeBesideFrom)
							.map((child) =>
								isClippedToCanvas(child)
									? null
									: renderLayer(child, undefined, undefined, inDimmedLens),
							)}
					</Group>
				)}
				<Group clip={isolate ? canvas : undefined}>
					<Group layer={isolate || undefined}>
						{document.background !== null && (
							<DocumentBackgroundFill
								width={document.width}
								height={document.height}
								background={document.background}
							/>
						)}
						{magnified.map((child) =>
							renderLayer(
								child,
								isClippedToCanvas(child) ? canvas : undefined,
								undefined,
								inDimmedLens,
							),
						)}
					</Group>
				</Group>
			</>
		);
	};
	const renderSceneLayer = (layer: Layer, index: number, inCanvas: boolean) => {
		if (layer.hidden) return null;
		if (!inCanvas && isClippedToCanvas(layer)) return null;
		const loupeSubscene =
			layer.type === "loupe" ? renderLoupeSubscene(layer, index) : undefined;
		const clip = !inCanvas
			? undefined
			: isClippedToCanvas(layer)
				? canvas
				: !isolateCanvas && layer.type === "redaction" && index < besideFrom
					? pastCanvas
					: undefined;
		return renderLayer(layer, clip, loupeSubscene);
	};

	const isolatedClip = isolateCanvas ? snappedCanvas : undefined;
	const matClip = isolateCanvas ? snappedCanvas : canvas;

	return (
		<Group>
			{isolateCanvas && besideFrom < document.layers.length && (
				<Group clip={snappedCanvas} invertClip>
					{document.layers
						.slice(besideFrom)
						.map((layer, offset) =>
							renderSceneLayer(layer, besideFrom + offset, false),
						)}
					{newStrokeReadsBackdrop &&
						stroke &&
						strokeRendererOf(stroke.tool).renderNewLayer?.(
							stroke,
							stroke.tool,
							viewScale,
							canvasSize,
						)}
				</Group>
			)}
			{document.background === null && (
				<Group clip={isolatedClip}>
					<CanvasBackground
						bounds={canvas}
						background={null}
						viewScale={settledScale}
					/>
				</Group>
			)}
			<Group clip={isolatedClip}>
				<Group layer={isolateCanvas || undefined}>
					{document.background !== null && (
						<CanvasBackground
							bounds={canvas}
							background={document.background}
							viewScale={settledScale}
						/>
					)}
					{document.layers.map((layer, index) =>
						renderSceneLayer(layer, index, true),
					)}
					{stroke?.erase && (
						<SyncErase
							key={stroke.erase.mode}
							fades={stroke.erase.fades}
							show={stroke.erase.show}
						/>
					)}
					{stroke && <FollowStrokes landedId={stroke.landedId} />}
					{newStrokeReadsBackdrop &&
						stroke &&
						strokeRendererOf(stroke.tool).renderNewLayer?.(
							stroke,
							stroke.tool,
							viewScale,
							canvasSize,
						)}
				</Group>
			</Group>
			{draft?.isNew && (
				<Group transform={toTransformList(draft.layer.transform)}>
					{draft.render(viewScale)}
				</Group>
			)}
			{!newStrokeReadsBackdrop &&
				stroke?.previewsNewLayer &&
				strokeRendererOf(stroke.tool).renderNewLayer?.(
					stroke,
					stroke.tool,
					viewScale,
					canvasSize,
				)}
			<Group clip={matClip} invertClip>
				<Fill color={colors.canvasWell} opacity={0.7} />
				{/* BlurMask on a Rect uses Skia's analytical blurred-rect shader
				    instead of an offscreen drop-shadow pass per frame. */}
				<Rect
					x={0}
					y={contactOffset}
					width={document.width}
					height={document.height}
					color={colors.shadow}
				>
					<BlurMask blur={contactBlur} style="normal" />
				</Rect>
				<Rect
					x={0}
					y={liftOffset}
					width={document.width}
					height={document.height}
					color={colors.shadow}
				>
					<BlurMask blur={liftBlur} style="normal" />
				</Rect>
				{showEdge && (
					<Rect
						rect={canvas}
						style="stroke"
						strokeWidth={edge}
						color={colors.hoverOverlay}
					/>
				)}
			</Group>
			{regions.length > 0 && (
				<Group clip={canvas}>
					{regions.map((region) => (
						<RegionOutline
							key={`${region.sourceIndex}:${region.word ?? "all"}`}
							region={region}
							viewScale={viewScale}
						/>
					))}
				</Group>
			)}
			<SnapGuides
				document={document}
				viewScale={viewScale}
				live={live}
				measureGuides={measureGuides}
			/>
			<ConnectorPortsOverlay live={live} viewScale={viewScale} />
			{outlinedLayer && (
				<SelectionOutline layer={outlinedLayer} viewScale={viewScale} />
			)}
			<Group opacity={selectionOpacity}>
				{groupMembers.length > 1 && (
					<GroupMemberOutlines
						layers={groupMembers}
						live={live}
						viewScale={viewScale}
					/>
				)}
				{/* Mounted with nothing selected too: `live` gets a new selection after
				    the tree that shows it, too late for handles that mount with it. */}
				<SelectionHandles live={live} viewScale={viewScale} />
			</Group>
			{draft?.renderOverlay?.(viewScale)}
		</Group>
	);
}
