import {
	Fill,
	Group,
	LinearGradient,
	Rect,
	type SkImage,
} from "react-native-skia";
import {
	type DocumentBackground,
	gradientEndpoints,
} from "../document/background";
import type { EditorDocument } from "../document/document";
import type { Layer } from "../layers/layer";
import { toTransformList } from "../layers/layerTransform";
import { LayerView } from "./LayerView";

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
			<LayersRenderScene layers={document.layers} images={images} />
		</Group>
	);
}

function DocumentBackgroundFill({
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
}: {
	layers: readonly Layer[];
	images: Map<string, SkImage>;
}) {
	return layers.map((layer) =>
		layer.hidden ? null : (
			<Group key={layer.id} transform={toTransformList(layer.transform)}>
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
				/>
			</Group>
		),
	);
}
