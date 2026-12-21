import { type ReactNode, useLayoutEffect, useMemo } from "react";
import { Platform } from "react-native";
import {
	Group,
	ImageFilter,
	Paint,
	Rect,
	RoundedRect,
	rect,
} from "react-native-skia";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import { holdUntilDrawn } from "../../render/skiaMemory";
import type { NonNormalBlendMode } from "../base";
import { type LayerShadow, shadowOpacity, shadowReach } from "../shadow";

export function InsetImageBorder({
	box,
	radius,
	width,
	color,
}: {
	box: { x: number; y: number; width: number; height: number };
	radius: number;
	width: number;
	color: string;
}) {
	if (radius > 0) {
		// Bleed 1 px past the outer rounded clip while keeping the inner edge at
		// exact `width` so anti-aliased corner pixels show pure border color.
		const bleed = 1;
		const strokeWidth = width + bleed;
		const inset = (width - bleed) / 2;
		const innerRadius = Math.max(0, radius - width);
		const midRadius = innerRadius > 0 ? innerRadius + strokeWidth / 2 : 0;
		return (
			<RoundedRect
				x={box.x + inset}
				y={box.y + inset}
				width={box.width - inset * 2}
				height={box.height - inset * 2}
				r={midRadius}
				style="stroke"
				strokeWidth={strokeWidth}
				color={color}
			/>
		);
	}
	const inset = width / 2;
	return (
		<Rect
			x={box.x + inset}
			y={box.y + inset}
			width={box.width - width}
			height={box.height - width}
			style="stroke"
			strokeWidth={width}
			color={color}
		/>
	);
}

export function ShadowedImageGroup({
	box,
	shadow,
	scale,
	opacity,
	blendMode,
	children,
}: {
	box: { x: number; y: number; width: number; height: number };
	shadow: LayerShadow;
	scale: number;
	opacity: number;
	blendMode?: NonNormalBlendMode;
	children: ReactNode;
}) {
	const alpha = shadowOpacity(shadow);
	const filter = useMemo(
		() =>
			makeDropShadowFilterRaw(
				shadow.color,
				shadow.blur,
				shadow.offsetX,
				shadow.offsetY,
				alpha,
				scale,
			),
		[shadow.color, shadow.blur, shadow.offsetX, shadow.offsetY, alpha, scale],
	);
	useLayoutEffect(
		() => (Platform.OS === "web" ? holdUntilDrawn(filter) : undefined),
		[filter],
	);
	const reach = shadowReach(shadow, scale);
	const clip = rect(
		box.x - reach.left - 1,
		box.y - reach.top - 1,
		box.width + reach.left + reach.right + 2,
		box.height + reach.top + reach.bottom + 2,
	);
	return (
		<Group clip={clip}>
			<Group
				layer={
					<Paint
						opacity={opacity < 1 ? opacity : undefined}
						blendMode={blendMode}
					>
						<ImageFilter filter={filter} />
					</Paint>
				}
			>
				{children}
			</Group>
		</Group>
	);
}
