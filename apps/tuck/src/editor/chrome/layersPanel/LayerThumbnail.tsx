import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useEffect, useState } from "react";
import { Image, PixelRatio, StyleSheet, View } from "react-native";
import { colors, compactControls, radii } from "@/ui/theme";
import { ShapeGlyph } from "../../controls/ShapeGlyph";
import { assertNever } from "../../document/values";
import type { DrawingLayer } from "../../layers/drawing/drawing";
import type { ImageLayer } from "../../layers/image/image";
import {
	imageContentOffset,
	imageCrop,
	imageVisibleSize,
} from "../../layers/image/imageCrop";
import { type Layer, layerKindName } from "../../layers/layer";
import type { RedactionEffect } from "../../layers/redaction/redaction";
import { renderMarkThumbnail } from "../../render/markThumbnail";
import { markName, markTile } from "./layerListEntries";

export function LayerThumbnail({ layer }: { layer: Layer }) {
	switch (layer.type) {
		case "image":
			return <ImageThumbnail layer={layer} />;
		case "text":
			return <IconThumbnail icon="format-text" />;
		case "drawing":
			return <MarkThumbnail layer={layer} />;
		case "redaction":
			return <IconThumbnail icon={REDACTION_ICONS[layer.effect.type]} />;
		case "shape":
			return (
				<View style={styles.thumbnail}>
					<ShapeGlyph
						shape={layer.shape}
						color={layer.color}
						ink={colors.textPrimary}
						size={compactControls ? 16 : 20}
					/>
				</View>
			);
		case "spotlight":
			return <IconThumbnail icon="image-filter-center-focus" />;
		case "loupe":
			return <IconThumbnail icon="magnify" />;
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

// A crop fills the tile with its visible part, as the whole file fills it uncropped.
function ImageThumbnail({ layer }: { layer: ImageLayer }) {
	const opacity = layer.opacity ?? 1;
	if (imageCrop(layer) === null) {
		return (
			<Image
				source={{ uri: layer.uri }}
				style={[styles.thumbnail, { opacity }]}
			/>
		);
	}
	const visible = imageVisibleSize(layer);
	const offset = imageContentOffset(layer);
	const scale = THUMB_SIZE / Math.min(visible.width, visible.height);
	return (
		<View style={[styles.thumbnail, styles.cropped, { opacity }]}>
			<Image
				source={{ uri: layer.uri }}
				style={{
					position: "absolute",
					width: layer.width * scale,
					height: layer.height * scale,
					left: THUMB_SIZE / 2 + (offset.x - layer.width / 2) * scale,
					top: THUMB_SIZE / 2 + (offset.y - layer.height / 2) * scale,
				}}
			/>
		</View>
	);
}

function IconThumbnail({ icon }: { icon: IconName }) {
	return (
		<View style={styles.thumbnail}>
			<MaterialCommunityIcons
				name={icon}
				size={compactControls ? 15 : 20}
				color={colors.textPrimary}
			/>
		</View>
	);
}

// Shows the draw icon until the ink is drawn, or if it can't be.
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
	if (layer.name !== undefined && layer.name.trim().length > 0) {
		return layer.name;
	}
	if (layer.type === "text") return layer.text.replace(/\s+/g, " ");
	if (layer.type === "drawing") return markName(layer);
	return layerKindName(layer);
}

const THUMB_SIZE = compactControls ? 26 : 36;

const styles = StyleSheet.create({
	cropped: { overflow: "hidden" },
	thumbnail: {
		width: THUMB_SIZE,
		height: THUMB_SIZE,
		borderRadius: compactControls ? 6 : radii.small,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surfaceHover,
	},
});
