import { type ComponentProps, useEffect, useMemo } from "react";
import { Platform } from "react-native";
import {
	BackdropFilter,
	ImageFilter,
	Picture,
	Rect,
	rect,
	type SkImage,
} from "react-native-skia";
import type { Transform } from "../../document/geometry";
import { holdUntilDrawn } from "../../render/holdUntilDrawn";
import {
	type FilterEffect,
	redactionFilter,
} from "../../render/redactionFilters";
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
		<FilteredBox box={box} effect={layer.effect} transform={layer.transform} />
	);
}

export function FilteredBox({
	box,
	effect,
	transform,
}: {
	box: ComponentProps<typeof BackdropFilter>["clip"];
	effect: FilterEffect;
	transform: Transform;
}) {
	const filter = useMemo(
		() => redactionFilter(effect, transform),
		[effect, transform],
	);
	useEffect(
		() => (Platform.OS === "web" ? holdUntilDrawn(filter) : undefined),
		[filter],
	);
	return <BackdropFilter clip={box} filter={<ImageFilter filter={filter} />} />;
}
