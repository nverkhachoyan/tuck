import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import {
	Circle,
	ClipOp,
	Group,
	Picture,
	Rect,
	RoundedRect,
	Skia,
	type SkPicture,
	TextAlign as SkTextAlign,
} from "react-native-skia";
import { splitEmojiRuns } from "../../render/emojiRuns";
import {
	fallbackFonts,
	fallbackFontsVersion,
	onFallbackFonts,
} from "../../render/fallbackFonts";
import { getFontProvider } from "../../render/fonts";
import { holdUntilDrawn } from "../../render/skiaMemory";
import { textFontFamily } from "../text/text";
import { CHROME_PALETTE, TRAFFIC_LIGHTS } from "./chromePalette";
import type { ImageFrameChrome } from "./image";

type ChromeBarProps = {
	chrome: ImageFrameChrome;
	box: { x: number; y: number; width: number; height: number };
	headerHeight: number;
};

export function ImageChromeBar({ chrome, box, headerHeight }: ChromeBarProps) {
	const { scale } = chrome;
	if (scale === undefined) {
		return (
			<UnscaledChromeBar
				chrome={chrome}
				box={box}
				headerHeight={headerHeight}
			/>
		);
	}
	// Every size in the bar has pixel limits, so all of it is scaled at once.
	return (
		<Group transform={[{ scale }]}>
			<UnscaledChromeBar
				chrome={chrome}
				box={{
					x: box.x / scale,
					y: box.y / scale,
					width: box.width / scale,
					height: box.height / scale,
				}}
				headerHeight={headerHeight / scale}
			/>
		</Group>
	);
}

function UnscaledChromeBar({ chrome, box, headerHeight }: ChromeBarProps) {
	const palette = CHROME_PALETTE[chrome.theme];
	const centerY = box.y + headerHeight / 2;
	const hairline = Math.max(1, headerHeight * 0.035);
	const lightR = Math.max(2.5, Math.min(headerHeight * 0.12, 6));
	const lightGap = lightR * 2.7;
	const lightsStart = box.x + Math.max(headerHeight * 0.45, lightR * 3);
	const lightsEnd = lightsStart + lightGap * 2 + lightR;
	const textMargin = Math.max(lightR * 2, 8);
	const centeredHalfWidth = Math.max(
		0,
		Math.min(box.width / 2 - textMargin, -lightsEnd - textMargin),
	);
	const pillHeight = Math.max(4, headerHeight * 0.5);
	const pillWidth =
		chrome.style === "browser"
			? Math.min(box.width * 0.46, centeredHalfWidth * 2)
			: 0;
	const pillStroke = Math.max(1, headerHeight * 0.03);
	const textMaxWidth =
		chrome.style === "browser"
			? Math.max(0, pillWidth - pillHeight * 0.6)
			: centeredHalfWidth * 2;
	const fontSize = Math.max(8, Math.round(headerHeight * 0.4 * 10) / 10);

	return (
		<>
			<Rect
				x={box.x}
				y={box.y}
				width={box.width}
				height={headerHeight}
				color={palette.bar}
			/>
			{TRAFFIC_LIGHTS.map((color, index) => (
				<Circle
					key={color}
					cx={lightsStart + index * lightGap}
					cy={centerY}
					r={lightR}
					color={color}
				/>
			))}
			{chrome.style === "browser" && pillWidth > 0 && (
				<>
					<RoundedRect
						x={-pillWidth / 2}
						y={centerY - pillHeight / 2}
						width={pillWidth}
						height={pillHeight}
						r={pillHeight / 2}
						color={palette.pill}
					/>
					<RoundedRect
						x={-pillWidth / 2}
						y={centerY - pillHeight / 2}
						width={pillWidth}
						height={pillHeight}
						r={pillHeight / 2}
						style="stroke"
						strokeWidth={pillStroke}
						color={palette.pillBorder}
					/>
				</>
			)}
			{chrome.title && textMaxWidth > 4 && (
				<ImageChromeTitle
					title={chrome.title}
					color={palette.text}
					fontSize={fontSize}
					maxWidth={textMaxWidth}
					barY={box.y}
					headerHeight={headerHeight}
				/>
			)}
			<Rect
				x={box.x}
				y={box.y + headerHeight - hairline}
				width={box.width}
				height={hairline}
				color={palette.divider}
			/>
		</>
	);
}

function recordChromeTitlePicture(
	title: string,
	color: string,
	fontSize: number,
	maxWidth: number,
	barY: number,
	headerHeight: number,
): SkPicture | null {
	let fontProvider: ReturnType<typeof getFontProvider>;
	try {
		fontProvider = getFontProvider();
	} catch {
		return null;
	}
	const builder = Skia.ParagraphBuilder.Make(
		{ textAlign: SkTextAlign.Center, maxLines: 1, ellipsis: "…" },
		fontProvider,
	);
	const { families, emojiFamily } = fallbackFonts({
		text: title,
		font: "sans",
	});
	const baseFamily = textFontFamily("sans");
	const baseStyle = {
		color: Skia.Color(color),
		fontFamilies: [baseFamily, ...families],
		fontSize,
	};
	if (emojiFamily) {
		const emojiStyle = {
			...baseStyle,
			fontFamilies: [emojiFamily, baseFamily, ...families],
		};
		for (const run of splitEmojiRuns(title)) {
			builder.pushStyle(run.emoji ? emojiStyle : baseStyle);
			builder.addText(run.text);
			builder.pop();
		}
	} else {
		builder.pushStyle(baseStyle);
		builder.addText(title);
	}
	const paragraph = builder.build();
	builder.dispose?.();
	const recorder = Skia.PictureRecorder();
	try {
		paragraph.layout(maxWidth);
		const height = Math.max(fontSize, paragraph.getHeight());
		const originX = -maxWidth / 2;
		const originY = barY + (headerHeight - height) / 2;
		const bounds = Skia.XYWHRect(originX, barY, maxWidth, headerHeight);
		const canvas = recorder.beginRecording(bounds);
		canvas.save();
		canvas.clipRect(bounds, ClipOp.Intersect, true);
		paragraph.paint(canvas, originX, originY);
		canvas.restore();
		return recorder.finishRecordingAsPicture();
	} finally {
		paragraph.dispose();
		recorder.dispose();
	}
}

function ImageChromeTitle({
	title,
	color,
	fontSize,
	maxWidth,
	barY,
	headerHeight,
}: {
	title: string;
	color: string;
	fontSize: number;
	maxWidth: number;
	barY: number;
	headerHeight: number;
}) {
	const fallbackVersion = useSyncExternalStore(
		onFallbackFonts,
		fallbackFontsVersion,
		fallbackFontsVersion,
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: fallbackVersion triggers re-record when fallback fonts load.
	const picture = useMemo(
		() =>
			recordChromeTitlePicture(
				title,
				color,
				fontSize,
				maxWidth,
				barY,
				headerHeight,
			),
		[title, color, fontSize, maxWidth, barY, headerHeight, fallbackVersion],
	);
	useLayoutEffect(
		() =>
			Platform.OS === "web" && picture ? holdUntilDrawn(picture) : undefined,
		[picture],
	);
	return picture ? <Picture picture={picture} /> : null;
}
