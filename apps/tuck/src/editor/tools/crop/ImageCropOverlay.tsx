import { useCallback, useMemo } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Group, Path, Rect, Skia } from "react-native-skia";
import { colors } from "@/ui/theme";
import {
	SELECTION_HALO,
	SELECTION_HALO_PX,
	SELECTION_STROKE_PX,
} from "../../canvas/selection/SelectionOverlay";
import { noted, useBuilt, useFreeReplaced } from "../../canvas/useFreeReplaced";
import { toLayerSpace } from "../../document/geometry";
import { type ImageLayer, imageChromeHeight } from "../../layers/image/image";
import { imageContentOffset } from "../../layers/image/imageCrop";
import { LayerContent } from "../../layers/LayerContent";
import { buildPath } from "../../render/strokePaths";
import type { ImageCropController } from "./useImageCropTool";

const FRAME_STROKE_PX = 1.5;
const GRID_STROKE_PX = 1;
const HANDLE_STROKE_PX = 3;
const HANDLE_LENGTH_PX = 18;

/**
 * Draws the full uncropped photo at the layer's z-order with a 45% crop-outside
 * scrim clipped to the image's own extent.
 */
export function ImageCropDraftView({
	controller,
	uri,
}: {
	controller: ImageCropController;
	uri?: string;
}) {
	const { layer, draft } = controller;
	const handleImageError = useCallback((error: unknown) => {
		console.warn("Couldn't load image for crop", error);
	}, []);
	const rawUncropped = useMemo<ImageLayer | null>(() => {
		if (!layer) return null;
		const {
			crop: _crop,
			chrome: _chrome,
			cornerRadius: _radius,
			borderColor: _borderColor,
			borderWidth: _borderWidth,
			shadow: _shadow,
			shapeMask: _shapeMask,
			flippedY: _flippedY,
			...rest
		} = layer;
		return { ...rest, flipped: false };
	}, [layer]);

	const restingTransform = layer?.transform;
	const width = layer?.width ?? 1;
	const height = layer?.height ?? 1;
	const flipped = layer?.flipped ?? false;
	const flippedY = layer?.flippedY === true;
	const chrome = layer?.chrome;
	const shapeMask = layer?.shapeMask;

	// Shifts and scales from SceneLayer's resting transform to the live draft pose.
	const localDelta = useDerivedValue(() => {
		if (!restingTransform) return [{ translateX: 0 }, { translateY: 0 }];
		const current = draft.value;
		const delta = toLayerSpace(restingTransform, {
			x: current.x,
			y: current.y,
		});
		return [
			{ translateX: delta.x },
			{ translateY: delta.y },
			{ scaleX: current.scaleX / restingTransform.scaleX },
			{ scaleY: current.scaleY / restingTransform.scaleY },
		];
	}, [restingTransform, draft]);

	const frameRect = useDerivedValue(() => {
		const crop = draft.value.crop;
		const headerHeight = imageChromeHeight({
			width,
			height,
			crop,
			chrome,
			shapeMask,
		});
		const vw = crop.width * width;
		const vh = crop.height * height;
		return Skia.XYWHRect(-vw / 2, (headerHeight - vh) / 2, vw, vh);
	}, [draft, width, height, chrome, shapeMask]);

	const fullImageTransform = useDerivedValue(() => {
		const crop = draft.value.crop;
		const headerHeight = imageChromeHeight({
			width,
			height,
			crop,
			chrome,
			shapeMask,
		});
		const offset = imageContentOffset({ width, height, crop });
		return [
			{ translateY: headerHeight / 2 },
			{ scaleX: flipped ? -1 : 1 },
			{ scaleY: flippedY ? -1 : 1 },
			{ translateX: offset.x },
			{ translateY: offset.y },
		];
	}, [draft, width, height, flipped, flippedY, chrome, shapeMask]);

	if (!layer || !rawUncropped) return null;

	return (
		<Group transform={localDelta}>
			<Group transform={fullImageTransform}>
				<LayerContent
					layer={rawUncropped}
					uri={uri ?? layer.uri}
					onImageError={handleImageError}
				/>
			</Group>
			<Group clip={frameRect} invertClip>
				<Group transform={fullImageTransform}>
					<Rect
						x={-width / 2}
						y={-height / 2}
						width={width}
						height={height}
						color={colors.scrim}
					/>
				</Group>
			</Group>
		</Group>
	);
}

/**
 * Document-space crop outline, dragging rule-of-thirds grid, and handles in
 * `colors.selection` with a dark halo, drawn above all layers and the mat.
 */
export function ImageCropOverlay({
	controller,
	viewScale,
}: {
	controller: ImageCropController;
	viewScale: DerivedValue<number>;
}) {
	const { layer, draft, dragging } = controller;
	const width = layer?.width ?? 1;
	const height = layer?.height ?? 1;
	const rotation = layer?.transform.rotation ?? 0;
	const chrome = layer?.chrome;
	const shapeMask = layer?.shapeMask;

	const groupTransform = useDerivedValue(() => {
		const current = draft.value;
		return [
			{ translateX: current.x },
			{ translateY: current.y },
			{ rotate: rotation },
		];
	}, [draft, rotation]);

	const built = useBuilt();
	const paths = useDerivedValue(() => {
		const current = draft.value;
		const crop = current.crop;
		const scaleX = Math.abs(current.scaleX);
		const scaleY = Math.abs(current.scaleY);
		const headerHeight = imageChromeHeight({
			width,
			height,
			crop,
			chrome,
			shapeMask,
		});
		const w = crop.width * width * scaleX;
		const h = crop.height * height * scaleY;
		const x = -w / 2;
		const y = ((headerHeight - crop.height * height) / 2) * scaleY;
		const right = x + w;
		const bottom = y + h;

		const frame = Skia.PathBuilder.Make();
		frame.addRect(Skia.XYWHRect(x, y, w, h));

		const grid = Skia.PathBuilder.Make();
		if (dragging.value) {
			for (const third of [1 / 3, 2 / 3]) {
				grid.moveTo(x + w * third, y);
				grid.lineTo(x + w * third, bottom);
				grid.moveTo(x, y + h * third);
				grid.lineTo(right, y + h * third);
			}
		}

		const handles = Skia.PathBuilder.Make();
		const scale = Math.max(1e-4, viewScale.value);
		const length = Math.min(HANDLE_LENGTH_PX / scale, w / 3, h / 3);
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
		const midX = x + w / 2;
		const midY = y + h / 2;
		handles.moveTo(midX - length / 2, y);
		handles.lineTo(midX + length / 2, y);
		handles.moveTo(midX - length / 2, bottom);
		handles.lineTo(midX + length / 2, bottom);
		handles.moveTo(x, midY - length / 2);
		handles.lineTo(x, midY + length / 2);
		handles.moveTo(right, midY - length / 2);
		handles.lineTo(right, midY + length / 2);

		return {
			frame: noted(built, buildPath(frame)),
			grid: noted(built, buildPath(grid)),
			handles: noted(built, buildPath(handles)),
		};
	}, [draft, dragging, viewScale, width, height, chrome, shapeMask]);

	const frame = useDerivedValue(() => paths.value.frame);
	const grid = useDerivedValue(() => paths.value.grid);
	const handles = useDerivedValue(() => paths.value.handles);
	useFreeReplaced(built, frame, grid, handles);

	const frameWidth = useDerivedValue(
		() => FRAME_STROKE_PX / Math.max(1e-4, viewScale.value),
	);
	const frameHalo = useDerivedValue(
		() => SELECTION_HALO_PX / Math.max(1e-4, viewScale.value),
	);
	const gridWidth = useDerivedValue(
		() => GRID_STROKE_PX / Math.max(1e-4, viewScale.value),
	);
	const handleWidth = useDerivedValue(
		() => HANDLE_STROKE_PX / Math.max(1e-4, viewScale.value),
	);
	const handleHalo = useDerivedValue(
		() =>
			(HANDLE_STROKE_PX + SELECTION_HALO_PX - SELECTION_STROKE_PX) /
			Math.max(1e-4, viewScale.value),
	);

	if (!layer) return null;

	return (
		<Group transform={groupTransform}>
			<Path
				path={grid}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={frameHalo}
			/>
			<Path
				path={grid}
				color={colors.onSelection}
				opacity={0.75}
				style="stroke"
				strokeWidth={gridWidth}
			/>
			<Path
				path={frame}
				color={SELECTION_HALO}
				style="stroke"
				strokeWidth={frameHalo}
			/>
			<Path
				path={frame}
				color={colors.selection}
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
				color={colors.selection}
				style="stroke"
				strokeWidth={handleWidth}
				strokeCap="square"
			/>
		</Group>
	);
}
