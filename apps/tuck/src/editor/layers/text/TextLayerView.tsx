import { Group, Paint, Path, Picture } from "react-native-skia";
import { layerBlendMode, type NonNormalBlendMode } from "../base";
import { hasLayerShadow, shadowReach } from "../shadow";
import { type TextLayer, textBackgroundOpacity } from "./text";
import { layoutTextLayer, textLayerBounds } from "./textLayerLayout";

/**
 * Draws a text layer in its own space, centered on the origin. Callers
 * position it with the layer's transform, and the screen fit is applied
 * above that, so this never deals with screen coordinates.
 */
export function TextLayerView({ layer }: { layer: TextLayer }) {
	const { background, text } = layoutTextLayer(layer);
	const hasShadow = hasLayerShadow(layer.shadow);
	const bgOpacity = textBackgroundOpacity(layer);
	const content = (
		<>
			{!hasShadow && background && layer.backgroundColor && (
				<Path
					path={background}
					color={layer.backgroundColor}
					opacity={bgOpacity}
				/>
			)}
			<Picture picture={text} />
		</>
	);
	const opacity = layer.opacity ?? 1;
	const blendMode = layerBlendMode(layer);
	const blend: NonNormalBlendMode | undefined =
		blendMode === "normal" ? undefined : blendMode;
	if (opacity === 1 && !blend) return content;
	// The box and outline sit under the fill, so the text fades/blends as one in
	// a layer (a picture ignores a Group's opacity). The clip is outside it,
	// since a Group saves its layer before its own clip.
	const bounds = textLayerBounds(layer);
	const reach = shadowReach(hasShadow ? layer.shadow : null, layer.fontSize);
	return (
		<Group
			clip={{
				x: -bounds.halfWidth - reach.left,
				y: -bounds.halfHeight - reach.top,
				width: bounds.halfWidth * 2 + reach.left + reach.right,
				height: bounds.halfHeight * 2 + reach.top + reach.bottom,
			}}
		>
			<Group
				layer={
					<Paint
						opacity={opacity < 1 ? opacity : undefined}
						blendMode={blend}
					/>
				}
			>
				{content}
			</Group>
		</Group>
	);
}
