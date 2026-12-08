import {
	BackdropFilter,
	ImageFilter,
	Picture,
	Rect,
	rect,
	type SkImage,
} from "react-native-skia";
import { redactionFilter } from "../../render/redactionFilters";
import {
	maskedRedactionPicture,
	strokesPicture,
} from "../../render/redactionPictures";
import type { RedactionLayer } from "./redaction";

export function RedactionLayerView({
	layer,
	mask,
}: {
	layer: RedactionLayer;
	mask?: SkImage;
}) {
	if (layer.shape === "strokes") {
		return <Picture picture={strokesPicture(layer)} />;
	}
	if (layer.shape === "mask") {
		return mask ? (
			<Picture picture={maskedRedactionPicture(layer, mask)} />
		) : null;
	}
	const box = rect(
		-layer.width / 2,
		-layer.height / 2,
		layer.width,
		layer.height,
	);
	return layer.effect.type === "solid" ? (
		<Rect rect={box} color={layer.effect.color} />
	) : (
		<BackdropFilter
			clip={box}
			filter={
				<ImageFilter filter={redactionFilter(layer.effect, layer.transform)} />
			}
		/>
	);
}
