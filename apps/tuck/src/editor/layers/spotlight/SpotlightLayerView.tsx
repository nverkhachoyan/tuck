import { useLayoutEffect, useMemo } from "react";
import { Platform } from "react-native";
import {
	FillType,
	Group,
	Oval,
	Path,
	RoundedRect,
	rect,
	rrect,
	Skia,
	type SkPath,
} from "react-native-skia";
import {
	type Size,
	type Transform,
	toLayerSpace,
} from "../../document/geometry";
import { holdUntilDrawn } from "../../render/skiaMemory";
import { buildPath } from "../../render/strokePaths";
import {
	clampSpotlightCornerRadius,
	type SpotlightLayer,
	type SpotlightShape,
	spotlightBorderWidth,
	spotlightCornerRadius,
} from "./spotlight";

// Document-space bleed past the canvas rect so rotated edges never show a
// sub-pixel seam; the outer scene Group clips cleanly to the canvas rect.
const VEIL_PAD = 2;

export function spotlightVeilPath(
	shape: SpotlightShape,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	transform: Transform,
	canvasWidth: number,
	canvasHeight: number,
): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	if (
		canvasWidth <= 0 ||
		canvasHeight <= 0 ||
		transform.scaleX === 0 ||
		transform.scaleY === 0
	) {
		return buildPath(builder);
	}
	const c0 = toLayerSpace(transform, { x: -VEIL_PAD, y: -VEIL_PAD });
	const c1 = toLayerSpace(transform, {
		x: canvasWidth + VEIL_PAD,
		y: -VEIL_PAD,
	});
	const c2 = toLayerSpace(transform, {
		x: canvasWidth + VEIL_PAD,
		y: canvasHeight + VEIL_PAD,
	});
	const c3 = toLayerSpace(transform, {
		x: -VEIL_PAD,
		y: canvasHeight + VEIL_PAD,
	});
	builder
		.moveTo(c0.x, c0.y)
		.lineTo(c1.x, c1.y)
		.lineTo(c2.x, c2.y)
		.lineTo(c3.x, c3.y)
		.close();

	if (halfWidth > 0 && halfHeight > 0) {
		const box = Skia.XYWHRect(
			-halfWidth,
			-halfHeight,
			halfWidth * 2,
			halfHeight * 2,
		);
		if (shape === "ellipse") {
			builder.addOval(box);
		} else {
			const radius = clampSpotlightCornerRadius(
				halfWidth,
				halfHeight,
				cornerRadius,
			);
			if (radius > 0) {
				builder.addRRect(Skia.RRectXY(box, radius, radius));
			} else {
				builder.addRect(box);
			}
		}
	}
	builder.setFillType(FillType.EvenOdd);
	return buildPath(builder);
}

export function SpotlightLayerView({
	layer,
	canvasSize,
}: {
	layer: SpotlightLayer;
	canvasSize: Size;
}) {
	const opacity = layer.opacity ?? 1;
	const halfWidth = layer.width / 2;
	const halfHeight = layer.height / 2;
	const radius = spotlightCornerRadius(layer);
	const borderWidth = spotlightBorderWidth(layer);
	const borderColor = borderWidth > 0 ? (layer.borderColor ?? null) : null;
	const { x, y, scaleX, scaleY, rotation } = layer.transform;
	const veilPath = useMemo(
		() =>
			spotlightVeilPath(
				layer.shape,
				halfWidth,
				halfHeight,
				radius,
				{ x, y, scaleX, scaleY, rotation },
				canvasSize.width,
				canvasSize.height,
			),
		[
			layer.shape,
			halfWidth,
			halfHeight,
			radius,
			x,
			y,
			scaleX,
			scaleY,
			rotation,
			canvasSize.width,
			canvasSize.height,
		],
	);
	useLayoutEffect(
		() => (Platform.OS === "web" ? holdUntilDrawn(veilPath) : undefined),
		[veilPath],
	);

	if (opacity <= 0) return null;

	const cutoutRect = rect(-halfWidth, -halfHeight, layer.width, layer.height);
	const veilOpacity = layer.dimOpacity * opacity;

	return (
		<Group>
			<Path path={veilPath} color={layer.dimColor} opacity={veilOpacity} />
			{borderColor !== null &&
				(layer.shape === "ellipse" ? (
					<Oval
						rect={cutoutRect}
						style="stroke"
						strokeWidth={borderWidth}
						color={borderColor}
						opacity={opacity}
					/>
				) : (
					<RoundedRect
						rect={rrect(cutoutRect, radius, radius)}
						style="stroke"
						strokeWidth={borderWidth}
						color={borderColor}
						opacity={opacity}
					/>
				))}
		</Group>
	);
}
