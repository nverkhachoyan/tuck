import { type ReactNode, useLayoutEffect, useMemo } from "react";
import { Platform } from "react-native";
import {
	Circle,
	Group,
	ImageFilter,
	Line,
	Paint,
	RoundedRect,
	rect,
	rrect,
	Skia,
	type SkPath,
	type SkRect,
	type SkRRect,
	vec,
} from "react-native-skia";
import type { Point } from "../../document/geometry";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import { holdUntilDrawn } from "../../render/skiaMemory";
import { buildPath } from "../../render/strokePaths";
import {
	hasLayerShadow,
	type LayerShadow,
	shadowOpacity,
	shadowReach,
} from "../shadow";
import {
	clampLoupeCornerRadius,
	type LoupeLayer,
	type LoupeShape,
	loupeConnectorEndpoints,
	loupeCornerRadius,
	loupeReticleRadius,
	loupeShadowScale,
	loupeShowsConnector,
	loupeSource,
	loupeSubsceneTransform,
} from "./loupe";

export const LOUPE_INNER_HAIRLINE_COLOR = "rgba(0, 0, 0, 0.16)";
export const LOUPE_CONNECTOR_HALO_COLOR = "rgba(0, 0, 0, 0.25)";
export const LOUPE_RETICLE_HALO_COLOR = "rgba(0, 0, 0, 0.28)";

export function loupeLensRRect(
	shape: LoupeShape,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
): SkRRect {
	"worklet";
	const w = Math.max(0.5, halfWidth);
	const h = Math.max(0.5, halfHeight);
	if (shape === "circle") {
		return rrect(rect(-w, -h, w * 2, h * 2), w, h);
	}
	const r = clampLoupeCornerRadius(w, h, cornerRadius);
	return rrect(rect(-w, -h, w * 2, h * 2), r, r);
}

export function loupeInnerHairlineRRect(
	shape: LoupeShape,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	borderWidth: number,
): SkRRect {
	"worklet";
	const inset = borderWidth / 2;
	const w = Math.max(0.5, halfWidth - inset);
	const h = Math.max(0.5, halfHeight - inset);
	if (shape === "circle") {
		return rrect(rect(-w, -h, w * 2, h * 2), w, h);
	}
	const r = clampLoupeCornerRadius(
		w,
		h,
		Math.max(
			0,
			clampLoupeCornerRadius(halfWidth, halfHeight, cornerRadius) - inset,
		),
	);
	return rrect(rect(-w, -h, w * 2, h * 2), r, r);
}

export function loupeConnectorStrokeWidth(borderWidth: number): number {
	"worklet";
	return Math.max(1.5, borderWidth * 0.55);
}

export function loupeReticleStrokeWidth(borderWidth: number): number {
	"worklet";
	return Math.max(2, borderWidth * 0.65);
}

export function loupeConnectorPath(
	shape: LoupeShape,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	borderWidth: number,
	source: Point,
	showConnector: boolean,
): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	if (!showConnector) return buildPath(builder);
	const reticleR = loupeReticleRadius(halfWidth, halfHeight, borderWidth);
	const endpoints = loupeConnectorEndpoints(
		shape,
		halfWidth,
		halfHeight,
		cornerRadius,
		borderWidth,
		source,
		reticleR,
	);
	if (!endpoints) return buildPath(builder);
	builder
		.moveTo(endpoints.from.x, endpoints.from.y)
		.lineTo(endpoints.to.x, endpoints.to.y);
	return buildPath(builder);
}

export function loupeReticlePath(
	halfWidth: number,
	halfHeight: number,
	borderWidth: number,
	source: Point,
	showConnector: boolean,
): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	if (!showConnector) return buildPath(builder);
	const r = loupeReticleRadius(halfWidth, halfHeight, borderWidth);
	builder.addCircle(source.x, source.y, r);
	return buildPath(builder);
}

export function loupeReticleDotPath(
	borderWidth: number,
	source: Point,
	showConnector: boolean,
): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	if (!showConnector) return buildPath(builder);
	const r = Math.max(2, loupeReticleStrokeWidth(borderWidth) * 0.55);
	builder.addCircle(source.x, source.y, r);
	return buildPath(builder);
}

export function loupeLayerClipRect(
	halfWidth: number,
	halfHeight: number,
	borderWidth: number,
	source: Point,
	showConnector: boolean,
	shadow: LayerShadow | null,
): SkRect {
	"worklet";
	const halfBorder = borderWidth / 2;
	let minX = -halfWidth - halfBorder;
	let maxX = halfWidth + halfBorder;
	let minY = -halfHeight - halfBorder;
	let maxY = halfHeight + halfBorder;
	if (showConnector) {
		const reticleR = loupeReticleRadius(halfWidth, halfHeight, borderWidth);
		const pad = reticleR + loupeReticleStrokeWidth(borderWidth) + 2;
		minX = Math.min(minX, source.x - pad);
		maxX = Math.max(maxX, source.x + pad);
		minY = Math.min(minY, source.y - pad);
		maxY = Math.max(maxY, source.y + pad);
	}
	const reach = shadow
		? shadowReach(shadow, loupeShadowScale(halfWidth * 2, halfHeight * 2))
		: { left: 0, top: 0, right: 0, bottom: 0 };
	const pad = 2;
	const x = minX - reach.left - pad;
	const y = minY - reach.top - pad;
	return rect(
		x,
		y,
		maxX - minX + reach.left + reach.right + pad * 2,
		maxY - minY + reach.top + reach.bottom + pad * 2,
	);
}

export function LoupeLayerView({
	layer,
	subscene,
}: {
	layer: LoupeLayer;
	subscene?: ReactNode;
}) {
	const opacity = layer.opacity ?? 1;
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const shadowScale = loupeShadowScale(layer.width, layer.height);
	const shadowAlpha = shadow ? shadowOpacity(shadow) : 0;
	const shadowFilter = useMemo(
		() =>
			shadow
				? makeDropShadowFilterRaw(
						shadow.color,
						shadow.blur,
						shadow.offsetX,
						shadow.offsetY,
						shadowAlpha,
						shadowScale,
					)
				: null,
		[
			shadow?.color,
			shadow?.blur,
			shadow?.offsetX,
			shadow?.offsetY,
			shadowAlpha,
			shadowScale,
			shadow,
		],
	);
	useLayoutEffect(
		() =>
			Platform.OS === "web" && shadowFilter
				? holdUntilDrawn(shadowFilter)
				: undefined,
		[shadowFilter],
	);

	if (opacity <= 0) return null;

	const halfWidth = layer.width / 2;
	const halfHeight = layer.height / 2;
	const radius = loupeCornerRadius(layer);
	const source = loupeSource(layer);
	const showConnector = loupeShowsConnector(layer, source);
	const subsceneMatrix = loupeSubsceneTransform(
		layer.transform,
		source,
		layer.zoom,
	);
	const lensRRect = loupeLensRRect(layer.shape, halfWidth, halfHeight, radius);
	const innerRRect = loupeInnerHairlineRRect(
		layer.shape,
		halfWidth,
		halfHeight,
		radius,
		layer.borderWidth,
	);
	const reticleR = loupeReticleRadius(halfWidth, halfHeight, layer.borderWidth);
	const connectorStroke = loupeConnectorStrokeWidth(layer.borderWidth);
	const reticleStroke = loupeReticleStrokeWidth(layer.borderWidth);
	const reticleDotR = Math.max(2, reticleStroke * 0.55);
	const endpoints = showConnector
		? loupeConnectorEndpoints(
				layer.shape,
				halfWidth,
				halfHeight,
				radius,
				layer.borderWidth,
				source,
				reticleR,
			)
		: null;

	const content = (
		<Group>
			{showConnector && endpoints && (
				<>
					<Line
						p1={vec(endpoints.from.x, endpoints.from.y)}
						p2={vec(endpoints.to.x, endpoints.to.y)}
						color={LOUPE_CONNECTOR_HALO_COLOR}
						strokeWidth={connectorStroke + 2}
						strokeCap="round"
					/>
					<Line
						p1={vec(endpoints.from.x, endpoints.from.y)}
						p2={vec(endpoints.to.x, endpoints.to.y)}
						color={layer.borderColor}
						strokeWidth={connectorStroke}
						strokeCap="round"
					/>
				</>
			)}
			{showConnector && (
				<>
					<Circle
						cx={source.x}
						cy={source.y}
						r={reticleR}
						style="stroke"
						strokeWidth={reticleStroke + 2}
						color={LOUPE_RETICLE_HALO_COLOR}
					/>
					<Circle
						cx={source.x}
						cy={source.y}
						r={reticleR}
						style="stroke"
						strokeWidth={reticleStroke}
						color={layer.borderColor}
					/>
					<Circle
						cx={source.x}
						cy={source.y}
						r={reticleDotR}
						color={layer.borderColor}
					/>
				</>
			)}
			<Group clip={lensRRect}>
				{subscene && subsceneMatrix && (
					<Group transform={subsceneMatrix}>{subscene}</Group>
				)}
			</Group>
			<RoundedRect
				rect={innerRRect}
				style="stroke"
				strokeWidth={1}
				color={LOUPE_INNER_HAIRLINE_COLOR}
			/>
			<RoundedRect
				rect={lensRRect}
				style="stroke"
				strokeWidth={layer.borderWidth}
				color={layer.borderColor}
			/>
		</Group>
	);

	if (shadowFilter) {
		const clip = loupeLayerClipRect(
			halfWidth,
			halfHeight,
			layer.borderWidth,
			source,
			showConnector,
			shadow,
		);
		return (
			<Group clip={clip}>
				<Group
					layer={
						<Paint opacity={opacity < 1 ? opacity : undefined}>
							<ImageFilter filter={shadowFilter} />
						</Paint>
					}
				>
					{content}
				</Group>
			</Group>
		);
	}

	if (opacity < 1) {
		const clip = loupeLayerClipRect(
			halfWidth,
			halfHeight,
			layer.borderWidth,
			source,
			showConnector,
			null,
		);
		return (
			<Group clip={clip}>
				<Group layer={<Paint opacity={opacity} />}>{content}</Group>
			</Group>
		);
	}

	return content;
}
