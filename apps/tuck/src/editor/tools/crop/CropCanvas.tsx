import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import {
	type LayoutChangeEvent,
	Platform,
	StyleSheet,
	View,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import {
	type DerivedValue,
	type SharedValue,
	useAnimatedReaction,
	useDerivedValue,
} from "react-native-reanimated";
import { Canvas, Fill, Group, Path, Skia } from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { colors } from "@/ui/theme";
import {
	AnimatedGradientBackground,
	CanvasBackground,
} from "../../canvas/CanvasBackground";
import { ReportShown } from "../../canvas/CanvasCover";
import {
	type CanvasCursor,
	cursorStyle,
} from "../../canvas/input/canvasCursor";
import { AnimatedLoupe } from "../../canvas/live/AnimatedLoupe";
import { LiveShape, type ShapePose } from "../../canvas/live/LiveShape";
import { layerBounds } from "../../canvas/selection/layerBounds";
import {
	type LiveTransform,
	useLiveTransform,
} from "../../canvas/selection/liveTransform";
import {
	SELECTION_HALO,
	SELECTION_HALO_PX,
	SELECTION_STROKE_PX,
} from "../../canvas/selection/SelectionOverlay";
import { noted, useBuilt, useFreeReplaced } from "../../canvas/useFreeReplaced";
import { useFullImageIds } from "../../canvas/useFullImageIds";
import { useLayerFilesDecoded } from "../../canvas/useLayerFilesDecoded";
import { type RulerReading, RulerStrips } from "../../canvas/viewport/Rulers";
import { RULER_DEPTH } from "../../canvas/viewport/rulerTicks";
import type { DocumentViewport } from "../../canvas/viewport/viewport";
import { isLinearGradientBackground } from "../../document/background";
import {
	mirrorsWithFrame,
	type PhotoPlacement,
	turnsWithPhoto,
} from "../../document/framing";
import type { Point, Size } from "../../document/geometry";
import type { ImageLayer } from "../../layers/image/image";
import { LayerContent } from "../../layers/LayerContent";
import type { Layer } from "../../layers/layer";
import { toTransformList } from "../../layers/layerTransform";
import type { LoupeLayer } from "../../layers/loupe/loupe";
import { lineFrame } from "../../layers/shape/elbowRoute";
import {
	type BoxShape,
	calloutTail,
	isLine,
	type LineShape,
	lineBend,
	lineEndTip,
	lineStartTip,
} from "../../layers/shape/shape";
import { buildPath } from "../../render/strokePaths";
import { useEditorContext } from "../editorContext";
import { CropControls, useCropControlsHeight } from "./CropDock";
import type { CropHandle } from "./cropDrag";
import {
	type CropState,
	cropAngle,
	cropDocumentScale,
	cropSpaceLine,
	cropSpacePoint,
	cropSpaceTransform,
} from "./cropGeometry";
import { useCropGesture } from "./useCropGesture";
import type { CropController } from "./useCropTool";

const FRAME_STROKE_PX = 1;
const HANDLE_STROKE_PX = 3;
const HANDLE_LENGTH_PX = 18;

const CURSORS: Record<CropHandle, CanvasCursor> = {
	"top-left": "nwse-resize",
	"bottom-right": "nwse-resize",
	"top-right": "nesw-resize",
	"bottom-left": "nesw-resize",
	left: "ew-resize",
	right: "ew-resize",
	top: "ns-resize",
	bottom: "ns-resize",
	move: "move",
};

// Long enough for a phone to upload the photo for a canvas that has just mounted.
const FRAMES_TO_SURELY_SHOW = 30;

/**
 * Canvas replacement and phone controls while Crop is open. None of these views has a
 * color: the first frame Skia draws hides the editor's canvas, and until then that
 * stays in sight.
 */
export function CropStage({
	controller,
	coveredBottom,
	onShown,
}: {
	controller: CropController;
	coveredBottom: number;
	onShown: () => void;
}) {
	const controlsHeight = useCropControlsHeight(controller);
	const [drawn, setDrawn] = useState(false);
	const handleDrawn = useCallback(() => setDrawn(true), []);
	return (
		<View style={[styles.stage, { paddingBottom: coveredBottom }]}>
			<View style={styles.container}>
				<CropCanvas
					controller={controller}
					below={coveredBottom + controlsHeight}
					onDrawn={handleDrawn}
					onShown={onShown}
				/>
			</View>
			<CropControls controller={controller} hidden={!drawn} />
		</View>
	);
}

/**
 * The crop tool's canvas: the photo in crop space, turned and flipped as
 * it'll be, with the document's other layers where they'll land. Outside the
 * box is dimmed; inside it shows the canvas's background where the photo
 * doesn't reach. With no locked photo, nothing is drawn for the anchor.
 * Reaches `below` past its own bottom, to hide the whole stage in one frame.
 */
function CropCanvas({
	controller,
	below,
	onDrawn,
	onShown,
}: {
	controller: CropController;
	below: number;
	onDrawn: () => void;
	onShown: () => void;
}) {
	const {
		previewUri,
		previewLongSide,
		rulers,
		rightInset = 0,
	} = useEditorContext();
	const {
		document,
		anchor,
		crop,
		settledCrop,
		viewport,
		ratio,
		dragging,
		// What's on screen, in crop space, and screen pixels per crop unit,
		// once the view has settled: the checkerboard is drawn for these.
		visible,
		viewScale,
		turnLayers,
		area,
		setArea,
		settle: onDragEnd,
	} = controller;
	const { background } = document;
	const [size, setSize] = useState({ width: 0, height: 0 });
	const [cursor, setCursor] = useState<CanvasCursor>("default");
	const photoSize = useMemo(
		() => ({ width: anchor.width, height: anchor.height }),
		[anchor.width, anchor.height],
	);

	const handleLayout = (event: LayoutChangeEvent) => {
		const { width, height } = event.nativeEvent.layout;
		setSize({ width, height });
	};

	useLayoutEffect(() => {
		if (size.width === 0) return;
		const depth = rulers ? RULER_DEPTH : 0;
		setArea({
			x: depth,
			y: depth,
			width: Math.max(0, size.width - depth - rightInset),
			height: Math.max(0, size.height - depth),
		});
	}, [size, rulers, rightInset, setArea]);

	const handleHover = useCallback(
		(handle: CropHandle | null) =>
			setCursor(handle === null ? "default" : CURSORS[handle]),
		[],
	);

	const gesture = useCropGesture({
		crop,
		viewport,
		area,
		photo: photoSize,
		ratio,
		dragging,
		onEnd: onDragEnd,
		onHover: handleHover,
	});

	const viewTransform = useDerivedValue(() => {
		const { scale, offsetX, offsetY } = viewport.value;
		return [{ translateX: offsetX }, { translateY: offsetY }, { scale }];
	});
	const box = useDerivedValue(() => {
		const { x, y, width, height } = crop.value.box;
		return Skia.XYWHRect(x, y, width, height);
	});
	// Mirrored here rather than by the layer, since flipping doesn't render.
	const photoTransform = useDerivedValue(() => [
		{ rotate: cropAngle(crop.value) },
		{ scaleX: crop.value.flipped ? -1 : 1 },
	]);
	// Without the anchor's layer, which worklets needn't copy.
	const from = useMemo(
		() => ({
			transform: anchor.transform,
			flipped: anchor.flipped,
			headerHeight: anchor.headerHeight,
		}),
		[anchor.transform, anchor.flipped, anchor.headerHeight],
	);
	// Never dragged: `LiveShape` draws each pose over the layer at rest.
	const live = useLiveTransform();
	const photo = anchor.layer;
	const unflipped = useMemo(
		() => (photo ? { ...photo, flipped: false } : null),
		[photo],
	);
	const handleImageError = useCallback((error: unknown) => {
		console.warn("Couldn't load an image layer", error);
	}, []);

	// Without loupes, which magnify nothing here.
	const placedLayers = useMemo(
		() =>
			document.layers
				.filter((layer) => layer.type !== "loupe")
				.map((layer) => ({
					...layer,
					transform: cropSpaceTransform(
						layer.transform,
						anchor,
						settledCrop,
						turnsWithPhoto(layer, turnLayers),
						mirrorsWithFrame(layer),
					),
				})),
		[document.layers, anchor, settledCrop, turnLayers],
	);
	// Web's previews are large enough to crop with.
	const fullImageIds = useFullImageIds(
		placedLayers,
		{ previewUri, previewLongSide },
		Platform.OS !== "web" && viewScale > 0
			? {
					viewScale,
					visibleDocument: visible,
					visibleFrame: visible,
					drawnArea: visible,
				}
			: null,
	);
	const uriOf = (layer: ImageLayer) =>
		fullImageIds.has(layer.id)
			? layer.uri
			: (previewUri?.(layer.uri) ?? layer.uri);
	const decoded = useLayerFilesDecoded(document.layers, uriOf, viewScale > 0);
	// The shared view gets its first fit some time after React's. What mounts before
	// then draws its first frame from a view without a scale.
	const [placed, setPlaced] = useState(false);
	useAnimatedReaction(
		() => viewport.value.scale > 0,
		(now, before) => {
			if (now && !before) scheduleOnRN(setPlaced, true);
		},
		[viewport],
	);
	const drawable = decoded && placed;

	return (
		<GestureDetector gesture={gesture}>
			<View
				style={[styles.container, cursorStyle(cursor)]}
				onLayout={handleLayout}
			>
				{/* Drawn once the view has a size: on web, Skia can miss redraws
				    asked for while its surface is still being set up. */}
				{/* sRGB, like export's offscreen surface: filters and adjustments
				    work in the canvas's color space, so a P3 one would look stronger. */}
				<Canvas
					// Skia's web canvas takes no array of styles.
					style={{ ...styles.canvas, bottom: -below }}
					colorSpace="srgb"
				>
					{drawable && (
						<Group transform={viewTransform}>
							<Group clip={box}>
								{isLinearGradientBackground(background) ? (
									<AnimatedGradientBackground
										bounds={box}
										background={background}
									/>
								) : (
									<CanvasBackground
										bounds={visible}
										background={background}
										viewScale={viewScale}
									/>
								)}
							</Group>
							{document.layers.map((layer) =>
								layer.hidden ? null : layer === photo && unflipped ? (
									<Group key={layer.id} transform={photoTransform}>
										<LayerContent
											layer={unflipped}
											uri={uriOf(unflipped)}
											onImageError={handleImageError}
										/>
									</Group>
								) : layer.type === "shape" && isLine(layer) ? (
									<CropLine
										key={layer.id}
										layer={layer}
										layers={document.layers}
										anchor={from}
										crop={crop}
										turnLayers={turnLayers}
										live={live}
									/>
								) : (
									<CropLayer
										key={layer.id}
										layer={layer}
										uri={layer.type === "image" ? uriOf(layer) : undefined}
										anchor={from}
										crop={crop}
										turn={turnsWithPhoto(layer, turnLayers)}
										live={live}
										onImageError={handleImageError}
									/>
								),
							)}
							{/* Only over what's drawn, so the empty space around the photo
							    keeps the screen's color. */}
							<Group clip={box} invertClip>
								<Fill color={colors.scrim} blendMode="srcATop" />
							</Group>
							<CropFrame crop={crop} viewport={viewport} dragging={dragging} />
						</Group>
					)}
					{rulers && drawable && (
						<CropRulers
							crop={crop}
							viewport={viewport}
							photoScale={anchor.transform.scaleX}
							view={size}
						/>
					)}
					{drawable && (
						<>
							{/* Beneath the rest, but last, since the scrim is only for what's
							    drawn by then. The editor stage's color, so nothing jumps in
							    shade entering the tool. */}
							<Fill color={colors.canvasWell} blendMode="dstOver" />
							<ReportShown onShown={onDrawn} />
							<ReportShown onShown={onShown} frames={FRAMES_TO_SURELY_SHOW} />
						</>
					)}
				</Canvas>
			</View>
		</GestureDetector>
	);
}

/** A layer where it'll land once the crop is applied. */
function CropLayer({
	layer,
	uri,
	anchor,
	crop,
	turn,
	live,
	onImageError,
}: {
	layer: Layer;
	uri?: string;
	anchor: PhotoPlacement & { headerHeight: number };
	crop: SharedValue<CropState>;
	turn: boolean;
	live: LiveTransform;
	onImageError: (error: unknown) => void;
}) {
	const mirrors = mirrorsWithFrame(layer);
	const transform = useDerivedValue(() => {
		const mirror = mirrors && crop.value.flipped !== anchor.flipped ? -1 : 1;
		return [
			...toTransformList(
				cropSpaceTransform(layer.transform, anchor, crop.value, turn, mirrors),
			),
			{ scaleX: mirror },
		];
	}, [layer.transform, anchor, turn, mirrors]);

	return (
		<Group transform={transform}>
			{layer.type === "loupe" && layer.source ? (
				<CropLoupe
					layer={layer}
					source={layer.source}
					anchor={anchor}
					crop={crop}
					turn={turn}
				/>
			) : layer.type === "shape" && layer.shape === "callout" ? (
				<CropCallout
					layer={layer as BoxShape}
					anchor={anchor}
					crop={crop}
					turn={turn}
					live={live}
				/>
			) : (
				<LayerContent layer={layer} uri={uri} onImageError={onImageError} />
			)}
		</Group>
	);
}

// The source stays on its spot of the photo, which in the loupe's own space
// moves as the crop turns the photo under it.
function CropLoupe({
	layer,
	source,
	anchor,
	crop,
	turn,
}: {
	layer: LoupeLayer;
	source: Point;
	anchor: PhotoPlacement & { headerHeight: number };
	crop: SharedValue<CropState>;
	turn: boolean;
}) {
	const { width, height, transform } = layer;
	const halfWidth = useDerivedValue(() => width / 2, [width]);
	const halfHeight = useDerivedValue(() => height / 2, [height]);
	const moved = useDerivedValue(
		() => cropSpacePoint(source, transform, anchor, crop.value, turn),
		[source, transform, anchor, crop, turn],
	);
	return (
		<AnimatedLoupe
			layer={layer}
			halfWidth={halfWidth}
			halfHeight={halfHeight}
			source={moved}
		/>
	);
}

// The tail's tip stays on its spot of the photo, as a loupe's source does.
function CropCallout({
	layer,
	anchor,
	crop,
	turn,
	live,
}: {
	layer: BoxShape;
	anchor: PhotoPlacement & { headerHeight: number };
	crop: SharedValue<CropState>;
	turn: boolean;
	live: LiveTransform;
}) {
	const tip = useMemo(
		() => calloutTail(layer.width / 2, layer.height / 2, layer),
		[layer],
	);
	const pose = useDerivedValue<ShapePose>(
		() => ({
			halfLength: 0,
			bend: 0,
			startTip: "none",
			endTip: "none",
			frame: lineFrame(layer),
			tail: cropSpacePoint(tip, layer.transform, anchor, crop.value, turn),
		}),
		[tip, layer, anchor, crop, turn],
	);
	return <LiveShape layer={layer} live={live} pose={pose} />;
}

// A line's ends stay on their spots, which changes its geometry, not only where
// it is, and what it's attached to moves too.
function CropLine({
	layer,
	layers,
	anchor,
	crop,
	turnLayers,
	live,
}: {
	layer: LineShape;
	layers: readonly Layer[];
	anchor: PhotoPlacement & { headerHeight: number };
	crop: SharedValue<CropState>;
	turnLayers: boolean;
	live: LiveTransform;
}) {
	const [start, end] = useMemo(
		() =>
			[layer.startBinding, layer.endBinding].map((binding) => {
				const target = layers.find(({ id }) => id === binding?.layerId);
				return target
					? {
							transform: target.transform,
							box: layerBounds(target),
							turn: turnsWithPhoto(target, turnLayers),
						}
					: null;
			}),
		[layer, layers, turnLayers],
	);
	const next = useDerivedValue(
		() => cropSpaceLine(layer, anchor, crop.value, start, end),
		[layer, anchor, crop, start, end],
	);
	const transform = useDerivedValue(() =>
		toTransformList(next.value.transform),
	);
	const pose = useDerivedValue<ShapePose>(() => ({
		halfLength: next.value.length / 2,
		bend: lineBend(next.value),
		startTip: lineStartTip(next.value),
		endTip: lineEndTip(next.value.shape, next.value),
		frame: lineFrame(next.value),
		tail: null,
	}));
	return (
		<Group transform={transform}>
			<LiveShape layer={layer} live={live} pose={pose} />
		</Group>
	);
}

// Measured in the new canvas's pixels, from the box's top left.
function CropRulers({
	crop,
	viewport,
	photoScale,
	view,
}: {
	crop: SharedValue<CropState>;
	viewport: DerivedValue<DocumentViewport>;
	photoScale: number;
	view: Size;
}) {
	const reading = useDerivedValue<RulerReading>(() => {
		const { scale, offsetX, offsetY } = viewport.value;
		const { box } = crop.value;
		const width = box.width * photoScale;
		const height = box.height * photoScale;
		return {
			viewport: {
				scale: cropDocumentScale(scale, photoScale),
				offsetX: offsetX + box.x * scale,
				offsetY: offsetY + box.y * scale,
			},
			documentSize: { width, height },
			selection: { x: { from: 0, to: width }, y: { from: 0, to: height } },
		};
	});
	return <RulerStrips reading={reading} view={view} />;
}

function CropFrame({
	crop,
	viewport,
	dragging,
}: {
	crop: SharedValue<CropState>;
	viewport: DerivedValue<DocumentViewport>;
	dragging: SharedValue<boolean>;
}) {
	const scale = useDerivedValue(() => viewport.value.scale);
	const built = useBuilt();
	const paths = useDerivedValue(() => {
		const { x, y, width, height } = crop.value.box;
		const right = x + width;
		const bottom = y + height;
		const frame = Skia.PathBuilder.Make();
		frame.addRect(Skia.XYWHRect(x, y, width, height));
		if (dragging.value) {
			for (const third of [1 / 3, 2 / 3]) {
				frame.moveTo(x + width * third, y);
				frame.lineTo(x + width * third, bottom);
				frame.moveTo(x, y + height * third);
				frame.lineTo(right, y + height * third);
			}
		}

		const handles = Skia.PathBuilder.Make();
		const length = Math.min(
			HANDLE_LENGTH_PX / scale.value,
			width / 3,
			height / 3,
		);
		for (const [cx, cy, sx, sy] of [
			[x, y, 1, 1],
			[right, y, -1, 1],
			[right, bottom, -1, -1],
			[x, bottom, 1, -1],
		]) {
			handles.moveTo(cx, cy + sy * length);
			handles.lineTo(cx, cy);
			handles.lineTo(cx + sx * length, cy);
		}
		const middleX = x + width / 2;
		const middleY = y + height / 2;
		handles.moveTo(middleX - length / 2, y);
		handles.lineTo(middleX + length / 2, y);
		handles.moveTo(middleX - length / 2, bottom);
		handles.lineTo(middleX + length / 2, bottom);
		handles.moveTo(x, middleY - length / 2);
		handles.lineTo(x, middleY + length / 2);
		handles.moveTo(right, middleY - length / 2);
		handles.lineTo(right, middleY + length / 2);
		return {
			frame: noted(built, buildPath(frame)),
			handles: noted(built, buildPath(handles)),
		};
	});
	const frame = useDerivedValue(() => paths.value.frame);
	const handles = useDerivedValue(() => paths.value.handles);
	useFreeReplaced(built, frame, handles);
	const frameWidth = useDerivedValue(() => FRAME_STROKE_PX / scale.value);
	const handleWidth = useDerivedValue(() => HANDLE_STROKE_PX / scale.value);
	const frameHalo = useDerivedValue(() => SELECTION_HALO_PX / scale.value);
	// Leaves the same dark margin as the selection's halo does around its line.
	const handleHalo = useDerivedValue(
		() =>
			(HANDLE_STROKE_PX + SELECTION_HALO_PX - SELECTION_STROKE_PX) /
			scale.value,
	);

	return (
		<>
			<Path
				path={frame}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={frameHalo}
			/>
			<Path
				path={frame}
				color="rgba(255, 255, 255, 0.8)"
				style="stroke"
				strokeWidth={frameWidth}
			/>
			<Path
				path={handles}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={handleHalo}
				strokeCap="square"
			/>
			<Path
				path={handles}
				color="#FFFFFF"
				style="stroke"
				strokeWidth={handleWidth}
				strokeCap="square"
			/>
		</>
	);
}

const styles = StyleSheet.create({
	stage: {
		...StyleSheet.absoluteFill,
	},
	container: {
		flex: 1,
	},
	canvas: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		pointerEvents: "none",
	},
});
