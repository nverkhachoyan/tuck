import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useEffect, useState } from "react";
import { Image, PixelRatio, StyleSheet, View } from "react-native";
import { colors, radii } from "@/ui/theme";
import { assertNever } from "../../document/assertNever";
import type { DrawingLayer } from "../../layers/drawing/drawing";
import type { Layer } from "../../layers/layer";
import type { RedactionEffect } from "../../layers/redaction/redaction";
import { renderMarkThumbnail } from "../../render/markThumbnail";
import { SHAPE_ICONS, SHAPE_NAMES } from "../../shell/shapeIcons";
import { markName, markTile } from "./layerListEntries";

export function LayerThumbnail({ layer }: { layer: Layer }) {
	switch (layer.type) {
		case "image":
			return <Image source={{ uri: layer.uri }} style={styles.thumbnail} />;
		case "text":
			return <IconThumbnail icon="format-text" />;
		case "drawing":
			return <MarkThumbnail layer={layer} />;
		case "redaction":
			return <IconThumbnail icon={REDACTION_ICONS[layer.effect.type]} />;
		case "shape":
			return <IconThumbnail icon={SHAPE_ICONS[layer.shape]} />;
		default:
			return assertNever(layer);
	}
}

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

const REDACTION_ICONS: Record<RedactionEffect["type"], IconName> = {
	solid: "square-rounded",
	blur: "blur",
	pixelate: "checkerboard",
};

const REDACTION_LABELS: Record<RedactionEffect["type"], string> = {
	solid: "Redaction",
	blur: "Blur",
	pixelate: "Pixelate",
};

function IconThumbnail({ icon }: { icon: IconName }) {
	return (
		<View style={styles.thumbnail}>
			<MaterialCommunityIcons
				name={icon}
				size={20}
				color={colors.textPrimary}
			/>
		</View>
	);
}

// A mark's picture of its ink, with the "draw" icon until it's ready, or if
// it can't be drawn.
function MarkThumbnail({ layer }: { layer: DrawingLayer }) {
	const [picture, setPicture] = useState<string | null>(null);
	useEffect(() => {
		let current = true;
		const pixels = styles.thumbnail.width * PixelRatio.get();
		renderMarkThumbnail(layer, pixels).then((uri) => {
			if (current) setPicture(uri);
		});
		return () => {
			current = false;
		};
	}, [layer]);
	return picture ? (
		<Image
			source={{ uri: picture }}
			style={[
				styles.thumbnail,
				{
					backgroundColor: markTile(layer, [
						colors.surfaceHover,
						colors.primary,
					]),
				},
			]}
		/>
	) : (
		<IconThumbnail icon="draw" />
	);
}

export function layerLabel(layer: Layer): string {
	if (layer.type === "text") return layer.text.replace(/\s+/g, " ");
	if (layer.type === "drawing") return markName(layer);
	return layerKindName(layer);
}

/** What kind of layer `layer` is, as the selection's footer names it. */
export function layerKindName(layer: Layer): string {
	switch (layer.type) {
		case "image":
			return layer.sticker ? "Sticker" : "Photo";
		case "text":
			return "Text";
		case "drawing":
			return "Drawing";
		case "redaction":
			return REDACTION_LABELS[layer.effect.type];
		case "shape":
			return SHAPE_NAMES[layer.shape];
		default:
			return assertNever(layer);
	}
}

const styles = StyleSheet.create({
	thumbnail: {
		width: 36,
		height: 36,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surfaceHover,
	},
});
