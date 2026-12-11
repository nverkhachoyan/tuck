import { Group, Paint, Paragraph, Path } from "react-native-skia";
import type { TextLayer } from "./text";
import { layoutTextLayer, textLayerBounds } from "./textLayerLayout";

/**
 * Draws a text layer in its own space, centered on the origin. Callers
 * position it with the layer's transform, and the screen fit is applied
 * above that, so this never deals with screen coordinates.
 */
export function TextLayerView({ layer }: { layer: TextLayer }) {
	const { background, outline, fill, width, height } = layoutTextLayer(layer);
	const content = (
		<>
			{background && layer.backgroundColor && (
				<Path path={background} color={layer.backgroundColor} />
			)}
			{outline && (
				<Paragraph
					paragraph={outline}
					x={-width / 2}
					y={-height / 2}
					width={width}
				/>
			)}
			<Paragraph
				paragraph={fill}
				x={-width / 2}
				y={-height / 2}
				width={width}
			/>
		</>
	);
	const opacity = layer.opacity ?? 1;
	if (opacity === 1) return content;
	// The box and outline sit under the fill, so the text fades as one in a
	// layer (a paragraph ignores a Group's opacity). The clip is outside it,
	// since a Group saves its layer before its own clip.
	const bounds = textLayerBounds(layer);
	return (
		<Group
			clip={{
				x: -bounds.halfWidth,
				y: -bounds.halfHeight,
				width: bounds.halfWidth * 2,
				height: bounds.halfHeight * 2,
			}}
		>
			<Group layer={<Paint opacity={opacity} />}>{content}</Group>
		</Group>
	);
}
