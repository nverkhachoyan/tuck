import type { ReactNode } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	Group,
	ImageFilter,
	Paint,
	Path,
	RoundedRect,
	type SkImageFilter,
	type SkPath,
	type SkRect,
	type SkRRect,
} from "react-native-skia";
import type { Point } from "../../document/geometry";
import {
	LOUPE_CONNECTOR_HALO_COLOR,
	LOUPE_INNER_HAIRLINE_COLOR,
	LOUPE_RETICLE_HALO_COLOR,
	loupeConnectorPath,
	loupeConnectorStrokeWidth,
	loupeInnerHairlineRRect,
	loupeLayerClipRect,
	loupeLensRRect,
	loupeReticleDotPath,
	loupeReticlePath,
	loupeReticleStrokeWidth,
} from "../../layers/loupe/LoupeLayerView";
import {
	isLoupeSourceDetached,
	type LoupeLayer,
	loupeShadowScale,
} from "../../layers/loupe/loupe";
import { hasLayerShadow, shadowOpacity } from "../../layers/shadow";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";

type AnimatedLoupeProps = {
	layer: LoupeLayer;
	halfWidth: DerivedValue<number>;
	halfHeight: DerivedValue<number>;
	source: DerivedValue<Point>;
	// What the lens magnifies, in the loupe's own space.
	lens?: ReactNode;
};

/**
 * A loupe in its own space whose size or source changes on the UI thread.
 * `LoupeLayerView` draws one that holds still.
 */
export function AnimatedLoupe(props: AnimatedLoupeProps) {
	// Remounted when a shadow comes or goes, as that changes the tree.
	const hasShadow = hasLayerShadow(props.layer.shadow);
	return (
		<AnimatedLoupeBody
			key={hasShadow ? 1 : 0}
			{...props}
			hasShadow={hasShadow}
		/>
	);
}

function AnimatedLoupeBody({
	layer,
	halfWidth,
	halfHeight,
	source,
	lens,
	hasShadow,
}: AnimatedLoupeProps & { hasShadow: boolean }) {
	const { shape, connector, borderColor, borderWidth } = layer;
	const opacity = layer.opacity ?? 1;
	const rawCornerRadius = shape === "rect" ? (layer.cornerRadius ?? 0) : 0;
	const shadow = hasShadow ? (layer.shadow ?? null) : null;
	const shadowColor = shadow?.color ?? "";
	const shadowBlur = shadow?.blur ?? 0;
	const shadowOffsetX = shadow?.offsetX ?? 0;
	const shadowOffsetY = shadow?.offsetY ?? 0;
	const shadowAlpha = shadow ? shadowOpacity(shadow) : 0;

	const showConnector = useDerivedValue(
		() => connector !== false && isLoupeSourceDetached(source.value),
		[connector, source],
	);
	const lensRRect = useDerivedValue<SkRRect>(
		() =>
			loupeLensRRect(shape, halfWidth.value, halfHeight.value, rawCornerRadius),
		[shape, halfWidth, halfHeight, rawCornerRadius],
	);
	const innerRRect = useDerivedValue<SkRRect>(
		() =>
			loupeInnerHairlineRRect(
				shape,
				halfWidth.value,
				halfHeight.value,
				rawCornerRadius,
				borderWidth,
			),
		[shape, halfWidth, halfHeight, rawCornerRadius, borderWidth],
	);

	const built = useBuilt();
	const connectorPath = useDerivedValue<SkPath>(
		() =>
			noted(
				built,
				loupeConnectorPath(
					shape,
					halfWidth.value,
					halfHeight.value,
					rawCornerRadius,
					borderWidth,
					source.value,
					showConnector.value,
				),
			),
		[
			built,
			shape,
			rawCornerRadius,
			borderWidth,
			halfWidth,
			halfHeight,
			source,
			showConnector,
		],
	);
	const reticlePath = useDerivedValue<SkPath>(
		() =>
			noted(
				built,
				loupeReticlePath(
					halfWidth.value,
					halfHeight.value,
					borderWidth,
					source.value,
					showConnector.value,
				),
			),
		[built, borderWidth, halfWidth, halfHeight, source, showConnector],
	);
	const reticleDotPath = useDerivedValue<SkPath>(
		() =>
			noted(
				built,
				loupeReticleDotPath(borderWidth, source.value, showConnector.value),
			),
		[built, borderWidth, source, showConnector],
	);
	useFreeReplaced(built, connectorPath, reticlePath, reticleDotPath);

	const shadowBuilt = useBuilt();
	const shadowScaleVal = useDerivedValue(
		() =>
			hasShadow
				? loupeShadowScale(halfWidth.value * 2, halfHeight.value * 2)
				: 0,
		[hasShadow, halfWidth, halfHeight],
	);
	const shadowFilterVal = useDerivedValue<SkImageFilter | null>(() => {
		if (!hasShadow) return null;
		return noted(
			shadowBuilt,
			makeDropShadowFilterRaw(
				shadowColor,
				shadowBlur,
				shadowOffsetX,
				shadowOffsetY,
				shadowAlpha,
				shadowScaleVal.value,
			),
		);
	}, [
		hasShadow,
		shadowBuilt,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
	]);
	useFreeReplaced(shadowBuilt, shadowFilterVal);

	const clipRect = useDerivedValue<SkRect>(
		() =>
			loupeLayerClipRect(
				halfWidth.value,
				halfHeight.value,
				borderWidth,
				source.value,
				showConnector.value,
				shadow,
			),
		[halfWidth, halfHeight, borderWidth, source, showConnector, shadow],
	);

	if (opacity <= 0) return null;

	const connectorStroke = loupeConnectorStrokeWidth(borderWidth);
	const reticleStroke = loupeReticleStrokeWidth(borderWidth);

	const content = (
		<Group>
			<Path
				path={connectorPath}
				style="stroke"
				strokeWidth={connectorStroke + 2}
				strokeCap="round"
				color={LOUPE_CONNECTOR_HALO_COLOR}
			/>
			<Path
				path={connectorPath}
				style="stroke"
				strokeWidth={connectorStroke}
				strokeCap="round"
				color={borderColor}
			/>
			<Path
				path={reticlePath}
				style="stroke"
				strokeWidth={reticleStroke + 2}
				color={LOUPE_RETICLE_HALO_COLOR}
			/>
			<Path
				path={reticlePath}
				style="stroke"
				strokeWidth={reticleStroke}
				color={borderColor}
			/>
			<Path path={reticleDotPath} color={borderColor} />
			<Group clip={lensRRect}>{lens}</Group>
			<RoundedRect
				rect={innerRRect}
				style="stroke"
				strokeWidth={1}
				color={LOUPE_INNER_HAIRLINE_COLOR}
			/>
			<RoundedRect
				rect={lensRRect}
				style="stroke"
				strokeWidth={borderWidth}
				color={borderColor}
			/>
		</Group>
	);

	if (hasShadow) {
		return (
			<Group clip={clipRect}>
				<Group
					layer={
						<Paint opacity={opacity < 1 ? opacity : undefined}>
							<ImageFilter
								filter={shadowFilterVal as DerivedValue<SkImageFilter>}
							/>
						</Paint>
					}
				>
					{content}
				</Group>
			</Group>
		);
	}

	if (opacity < 1) {
		return (
			<Group clip={clipRect}>
				<Group layer={<Paint opacity={opacity} />}>{content}</Group>
			</Group>
		);
	}

	return content;
}
