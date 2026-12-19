import { Fragment, type ReactNode } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { BlurMask, Fill, Group, Rect, rect } from "react-native-skia";
import { colorScheme, colors } from "@/ui/theme";
import type { EditorDocument } from "../document/document";
import { assertNever } from "../document/values";
import type { Layer } from "../layers/layer";
import { toTransformList } from "../layers/layerTransform";
import { belowLoupeLayers } from "../layers/loupe/loupe";
import { DocumentBackgroundFill } from "../render/DocumentRenderScene";
import { CanvasBackground } from "./CanvasBackground";
import type { LiveAdjustment } from "./input/canvasInput";
import { type CanvasRegion, RegionOutline } from "./RegionOutline";
import { SceneLayer } from "./SceneLayer";
import { isClippedToCanvas } from "./selection/layerTargets";
import type { LiveTransform } from "./selection/liveTransform";
import {
	GroupMemberOutlines,
	SelectionHandles,
	SelectionOutline,
	SnapGuides,
	useScreenPixels,
} from "./selection/SelectionOverlay";
import type { LiveMarquee } from "./selection/useMarqueeGesture";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import type { LiveStroke } from "./strokes/strokeTypes";

// Canvas drop shadows in screen pixels; dark mode adds a hairline edge so a
// black canvas stays visible.
const CONTACT_OFFSET_PX = 1;
const CONTACT_BLUR_PX = 1.5;
const LIFT_OFFSET_PX = 8;
const LIFT_BLUR_PX = 14;
const EDGE_PX = 1;
const showEdge = colorScheme === "dark";

// `render` draws `layer` in place of the document's, or on top when it `isNew`.
export type SceneDraft = {
	layer: Layer;
	isNew: boolean;
	render: (viewScale: DerivedValue<number>) => ReactNode;
};

type EditorSceneProps = {
	document: EditorDocument;
	selectedLayerId: string | null;
	draft: SceneDraft | null;
	viewScale: DerivedValue<number>;
	// Settled scale avoids redrawing the checkerboard on every frame of a zoom.
	settledScale: number;
	live: LiveTransform;
	stroke: LiveStroke | null;
	outlinedLayer: Layer | null;
	groupMembers: readonly Layer[];
	marquee: LiveMarquee;
	adjusting: LiveAdjustment | null;
	cuttingOutId: string | null;
	// Dims every other drawing and shape, on screen only.
	dimExcept: string | null;
	regions: readonly CanvasRegion[];
	// Must be stable so image layers do not re-decode on every render.
	onImageError: (error: unknown) => void;
	previewUri?: (uri: string) => string | null;
	fullImageIds?: ReadonlySet<string>;
};

export function EditorScene({
	document,
	selectedLayerId,
	draft,
	viewScale,
	settledScale,
	live,
	stroke,
	outlinedLayer,
	groupMembers,
	marquee,
	adjusting,
	cuttingOutId,
	dimExcept,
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
		marquee.active.value && marquee.replaces.value ? 0 : 1,
	);
	const renderLayer = (layer: Layer, loupeSubscene?: ReactNode) => (
		<Group key={layer.id} clip={isClippedToCanvas(layer) ? canvas : undefined}>
			<SceneLayer
				layer={layer}
				canvasSize={canvasSize}
				uri={
					layer.type === "image"
						? fullImageIds?.has(layer.id)
							? layer.uri
							: (previewUri?.(layer.uri) ?? layer.uri)
						: undefined
				}
				draft={draft && layer.id === draftId ? draft.render(viewScale) : null}
				stroke={stroke}
				live={live}
				matrix={adjusting?.layerId === layer.id ? adjusting.matrix : undefined}
				selectionColor={
					cuttingOutId === layer.id ? colors.selection : undefined
				}
				dimmed={
					dimExcept !== null && layer.id !== dimExcept && isDimmable(layer)
				}
				loupeSubscene={loupeSubscene}
				onImageError={onImageError}
			/>
		</Group>
	);

	return (
		<Group>
			<CanvasBackground
				bounds={canvas}
				background={document.background}
				viewScale={settledScale}
			/>
			{document.layers.map((layer, index) => {
				if (layer.hidden) return null;
				const loupeSubscene =
					layer.type === "loupe" ? (
						<>
							{document.background !== null && (
								<DocumentBackgroundFill
									width={document.width}
									height={document.height}
									background={document.background}
								/>
							)}
							{belowLoupeLayers(document.layers, index).map((below) =>
								renderLayer(below),
							)}
						</>
					) : undefined;
				return renderLayer(layer, loupeSubscene);
			})}
			{draft?.isNew && (
				<Group transform={toTransformList(draft.layer.transform)}>
					{draft.render(viewScale)}
				</Group>
			)}
			{stroke?.previewsNewLayer && (
				<Fragment key={stroke.landedId}>
					{strokeRendererOf(stroke.tool).renderNewLayer?.(
						stroke,
						stroke.tool,
						viewScale,
						canvasSize,
					)}
				</Fragment>
			)}
			<Group clip={canvas} invertClip>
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
			<SnapGuides document={document} viewScale={viewScale} live={live} />
			{outlinedLayer && (
				<SelectionOutline layer={outlinedLayer} viewScale={viewScale} />
			)}
			<Group opacity={selectionOpacity}>
				{groupMembers.length > 0 && (
					<GroupMemberOutlines
						layers={groupMembers}
						live={live}
						viewScale={viewScale}
					/>
				)}
				{selectedLayerId !== null && (
					<SelectionHandles live={live} viewScale={viewScale} />
				)}
			</Group>
		</Group>
	);
}

function isDimmable(layer: Layer): boolean {
	switch (layer.type) {
		case "drawing":
		case "shape":
			return true;
		case "image":
		case "text":
		case "redaction":
		case "spotlight":
		case "loupe":
			return false;
		default:
			return assertNever(layer);
	}
}
