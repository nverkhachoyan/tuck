import { type ReactNode, useEffect, useMemo } from "react";
import {
	makeMutable,
	type SharedValue,
	startMapper,
	stopMapper,
} from "react-native-reanimated";
import {
	Group,
	Paint,
	Path,
	Picture,
	rect,
	type SkRect,
} from "react-native-skia";
import { layerBlendMode, type NonNormalBlendMode } from "../../layers/base";
import {
	hasLayerShadow,
	type ShadowReach,
	shadowReach,
} from "../../layers/shadow";
import {
	minTextWidth,
	type TextLayer,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textCaseOf,
	textLetterSpacing,
	textOutlineWidth,
	textSelectionPadding,
} from "../../layers/text/text";
import { layoutTextLayer } from "../../layers/text/textLayerLayout";
import { getTextTypeface } from "../../render/fonts";
import { liveTextPicture } from "../../render/liveText";
import type { LiveTransform } from "../selection/liveTransform";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";

/**
 * Draws a text layer from its committed `SkParagraph` layout at rest (and
 * during move, rotate, or corner scale) with zero extra Skia allocations,
 * switching to a Paragraph-free worklet `SkPicture` only while dragging its
 * left/right width handles.
 */
export function LiveText({
	layer,
	live,
}: {
	layer: TextLayer;
	live: LiveTransform;
}) {
	const {
		id,
		text,
		font,
		fontWeight,
		fontSize,
		color,
		outlineColor,
		backgroundColor,
		align,
	} = layer;
	const outlineWidth = textOutlineWidth(layer);
	const backgroundStyle = textBackgroundStyle(layer);
	const backgroundRadius = textBackgroundRadius(layer);
	const backgroundOpacity = textBackgroundOpacity(layer);
	const letterSpacing = textLetterSpacing(layer);
	const textCase = textCaseOf(layer);
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const reach = useMemo(
		() => shadowReach(shadow, fontSize),
		[shadow, fontSize],
	);
	const layout = layoutTextLayer(layer);
	const committedText = layout.text;
	const restingBg = shadow ? null : layout.background;
	const { x: padX, y: padY } = textSelectionPadding(
		fontSize,
		backgroundColor !== null,
	);
	const restingHalfWidth = layout.width / 2 + padX;
	const restingHalfHeight = layout.height / 2 + padY;
	const {
		lineHeight,
		lineCount,
		height: restingHeight,
		ascent,
		descent,
		firstBaseline,
	} = layout;
	const typeface = getTextTypeface(font, fontWeight);
	const built = useBuilt();

	// Fresh mutables per committed layout so releasing a width drag lands on the
	// new SkParagraph picture on the same frame as `SceneLayer`'s transform.
	const { picture, restingBgOpacity, lastLiveWidth } = useMemo(
		() => ({
			picture: makeMutable(committedText),
			restingBgOpacity: makeMutable(backgroundOpacity),
			lastLiveWidth: makeMutable(-1),
		}),
		[committedText, backgroundOpacity],
	);

	useEffect(() => {
		const mapperId = startMapper(
			() => {
				"worklet";
				const resizing =
					live.activeId.value === id &&
					live.resizeMode.value === "textWidth" &&
					Math.abs(live.halfWidth.value - restingHalfWidth) > 0.01;
				if (!resizing) {
					if (picture.value !== committedText) picture.value = committedText;
					if (restingBgOpacity.value !== backgroundOpacity) {
						restingBgOpacity.value = backgroundOpacity;
					}
					lastLiveWidth.value = -1;
					return;
				}
				const maxWidth = Math.max(
					minTextWidth(fontSize),
					(live.halfWidth.value - padX) * 2,
				);
				if (
					lastLiveWidth.value >= 0 &&
					Math.abs(maxWidth - lastLiveWidth.value) < 0.25
				) {
					return;
				}
				const livePic = liveTextPicture({
					text,
					font,
					fontSize,
					maxWidth,
					color,
					outlineColor,
					outlineWidth,
					backgroundColor,
					backgroundStyle,
					backgroundRadius,
					backgroundOpacity,
					shadow,
					align,
					lineHeight,
					lineCount,
					restingHeight,
					ascent,
					descent,
					firstBaseline,
					letterSpacing,
					textCase,
					typeface,
				});
				if (!livePic) return;
				lastLiveWidth.value = maxWidth;
				restingBgOpacity.value = 0;
				picture.value = noted(built, livePic);
			},
			[live.activeId, live.resizeMode, live.halfWidth],
			[
				picture as unknown as SharedValue,
				restingBgOpacity as unknown as SharedValue,
				lastLiveWidth as unknown as SharedValue,
			],
		);
		return () => {
			stopMapper(mapperId);
		};
	}, [
		live.activeId,
		live.resizeMode,
		live.halfWidth,
		id,
		text,
		font,
		fontSize,
		color,
		outlineColor,
		outlineWidth,
		backgroundColor,
		backgroundStyle,
		backgroundRadius,
		backgroundOpacity,
		shadow,
		align,
		padX,
		restingHalfWidth,
		lineHeight,
		lineCount,
		restingHeight,
		ascent,
		descent,
		firstBaseline,
		letterSpacing,
		textCase,
		typeface,
		committedText,
		built,
		picture,
		restingBgOpacity,
		lastLiveWidth,
	]);
	useFreeReplaced(built, picture);

	const opacity = layer.opacity ?? 1;
	const blendMode = layerBlendMode(layer);
	const blend: NonNormalBlendMode | undefined =
		blendMode === "normal" ? undefined : blendMode;
	const content = (
		<>
			{restingBg && backgroundColor && (
				<Path
					path={restingBg}
					color={backgroundColor}
					opacity={restingBgOpacity}
				/>
			)}
			<Picture picture={picture} />
		</>
	);
	if (opacity === 1 && !blend) return content;

	return (
		<LiveCompositedText
			id={id}
			live={live}
			restingHalfWidth={restingHalfWidth}
			restingHalfHeight={restingHalfHeight}
			reach={reach}
			opacity={opacity}
			blendMode={blend}
		>
			{content}
		</LiveCompositedText>
	);
}

function LiveCompositedText({
	id,
	live,
	restingHalfWidth,
	restingHalfHeight,
	reach,
	opacity,
	blendMode,
	children,
}: {
	id: string;
	live: LiveTransform;
	restingHalfWidth: number;
	restingHalfHeight: number;
	reach: ShadowReach;
	opacity: number;
	blendMode?: NonNormalBlendMode;
	children: ReactNode;
}) {
	const clipRect = useMemo(
		() =>
			makeMutable<SkRect>(
				rect(
					-restingHalfWidth - reach.left,
					-restingHalfHeight - reach.top,
					restingHalfWidth * 2 + reach.left + reach.right,
					restingHalfHeight * 2 + reach.top + reach.bottom,
				),
			),
		[restingHalfWidth, restingHalfHeight, reach],
	);
	useEffect(() => {
		const mapperId = startMapper(
			() => {
				"worklet";
				const w =
					live.activeId.value === id ? live.halfWidth.value : restingHalfWidth;
				const h =
					live.activeId.value === id
						? live.halfHeight.value
						: restingHalfHeight;
				const x = -w - reach.left;
				const y = -h - reach.top;
				const width = w * 2 + reach.left + reach.right;
				const height = h * 2 + reach.top + reach.bottom;
				const shown = clipRect.value;
				if (
					shown.x === x &&
					shown.y === y &&
					shown.width === width &&
					shown.height === height
				) {
					return;
				}
				clipRect.value = rect(x, y, width, height);
			},
			[live.activeId, live.halfWidth, live.halfHeight],
			[clipRect as unknown as SharedValue],
		);
		return () => {
			stopMapper(mapperId);
		};
	}, [
		live.activeId,
		live.halfWidth,
		live.halfHeight,
		id,
		restingHalfWidth,
		restingHalfHeight,
		reach,
		clipRect,
	]);
	return (
		<Group clip={clipRect}>
			<Group
				layer={
					<Paint
						opacity={opacity < 1 ? opacity : undefined}
						blendMode={blendMode}
					/>
				}
			>
				{children}
			</Group>
		</Group>
	);
}
