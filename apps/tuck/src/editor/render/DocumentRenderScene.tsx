import {
	Fill,
	Group,
	LinearGradient,
	Rect,
	rect,
	type SkImage,
} from "react-native-skia";
import {
	type DocumentBackground,
	gradientEndpoints,
} from "../document/background";
import type { EditorDocument } from "../document/document";
import type { Size } from "../document/geometry";
import {
	firstBesideCanvas,
	isClippedToCanvas,
	type Layer,
} from "../layers/layer";
import { toTransformList } from "../layers/layerTransform";
import { loupeSceneLayers } from "../layers/loupe/loupe";
import { LayerView } from "./LayerView";
import { redactionReach } from "./redactionFilters";

/**
 * The document's background and layers in document space, with no selection
 * chrome or gesture state. `images`, by file, must be pre-decoded (see
 * `decodeImageLayers`): the offscreen renderer draws a single frame, so async
 * loaders like `useImage` would still be null.
 */
export function DocumentRenderScene({
	document,
	images,
}: {
	document: EditorDocument;
	images: Map<string, SkImage>;
}) {
	const { width, height, background } = document;
	return (
		<Group>
			{/* A new offscreen surface isn't guaranteed to start out transparent. */}
			<Fill blendMode="clear" />
			{background !== null && (
				<DocumentBackgroundFill
					width={width}
					height={height}
					background={background}
				/>
			)}
			<LayersRenderScene
				layers={document.layers}
				images={images}
				canvasSize={{ width, height }}
				background={background}
			/>
		</Group>
	);
}

export function DocumentBackgroundFill({
	width,
	height,
	background,
}: {
	width: number;
	height: number;
	background: Exclude<DocumentBackground, null>;
}) {
	if (typeof background === "string") {
		return (
			<Rect x={0} y={0} width={width} height={height} color={background} />
		);
	}
	const { start, end } = gradientEndpoints(background.angle, width, height);
	return (
		<Rect x={0} y={0} width={width} height={height}>
			<LinearGradient start={start} end={end} colors={[...background.colors]} />
		</Rect>
	);
}

/** The visible `layers` in document space, over whatever is already drawn. */
export function LayersRenderScene({
	layers,
	images,
	canvasSize,
	background,
}: {
	layers: readonly Layer[];
	images: Map<string, SkImage>;
	canvasSize?: Size;
	background?: DocumentBackground;
}) {
	const canvasClip = canvasSize
		? rect(0, 0, canvasSize.width, canvasSize.height)
		: undefined;
	return layers.map((layer, index) => {
		if (layer.hidden) return null;
		const loupeSubscene =
			layer.type === "loupe"
				? renderLoupeSubscene(
						loupeSceneLayers(layers, index),
						images,
						canvasSize,
						background,
					)
				: undefined;
		return (
			<Group
				key={`${layer.id}:${layer.type}`}
				clip={isClippedToCanvas(layer) ? canvasClip : undefined}
			>
				<Group transform={toTransformList(layer.transform)}>
					<LayerView
						layer={layer}
						image={layer.type === "image" ? images.get(layer.uri) : undefined}
						mask={
							layer.type === "image"
								? layer.mask === undefined
									? undefined
									: images.get(layer.mask)
								: layer.type === "redaction" && layer.shape === "mask"
									? images.get(layer.mask)
									: undefined
						}
						fillImages={images}
						canvasSize={canvasSize}
						loupeSubscene={loupeSubscene}
					/>
				</Group>
			</Group>
		);
	});
}

function renderLoupeSubscene(
	magnified: readonly Layer[],
	images: Map<string, SkImage>,
	canvasSize: Size | undefined,
	background: DocumentBackground | undefined,
) {
	const canvasClip = canvasSize
		? rect(0, 0, canvasSize.width, canvasSize.height)
		: undefined;
	const isolate = canvasClip !== undefined && redactionReach(magnified) > 0;
	const besideFrom = isolate ? firstBesideCanvas(magnified) : magnified.length;
	return (
		<>
			{isolate && besideFrom < magnified.length && (
				<Group clip={canvasClip} invertClip>
					<LayersRenderScene
						layers={magnified
							.slice(besideFrom)
							.filter((layer) => !isClippedToCanvas(layer))}
						images={images}
						canvasSize={canvasSize}
					/>
				</Group>
			)}
			<Group clip={isolate ? canvasClip : undefined}>
				<Group layer={isolate || undefined}>
					{background !== null && background !== undefined && canvasSize && (
						<DocumentBackgroundFill
							width={canvasSize.width}
							height={canvasSize.height}
							background={background}
						/>
					)}
					<LayersRenderScene
						layers={magnified}
						images={images}
						canvasSize={canvasSize}
					/>
				</Group>
			</Group>
		</>
	);
}
