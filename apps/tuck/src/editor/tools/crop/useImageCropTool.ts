import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type DerivedValue,
	type SharedValue,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import type { CanvasCursor } from "../../canvas/input/canvasCursor";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import { handleMetrics } from "../../canvas/selection/handleMetrics";
import { layerBounds } from "../../canvas/selection/layerBounds";
import {
	type Point,
	type Size,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../../document/geometry";
import {
	canCropImage,
	heldPixelsShift,
	type ImageFrameChrome,
	type ImageLayer,
	imageChromeHeight,
} from "../../layers/image/image";
import {
	clampImageCrop,
	coverCrop,
	type ImageCrop,
	imageCrop,
	isFullCrop,
	MIN_IMAGE_CROP_PIXELS,
} from "../../layers/image/imageCrop";
import type { ImageShapeMask } from "../../layers/image/shapeMask";
import { useStore } from "../../store";
import type { ToolEnv } from "../toolEnv";
import { type CropHandle, cropHandleAt } from "./cropDrag";
import { type AspectId, aspectRatio } from "./cropOptions";
import {
	dragImageCropWithSnap,
	withCropRatio,
	zoomImageCrop,
} from "./imageCropDrag";

const FULL_CROP: ImageCrop = { x: 0, y: 0, width: 1, height: 1 };
const SNAP_PX = 10;
const MAX_SLIDER_ZOOM = 8;
const WHEEL_SETTLE_MS = 120;

const RESIZE_CURSORS: readonly CanvasCursor[] = [
	"ew-resize",
	"nwse-resize",
	"ns-resize",
	"nesw-resize",
];

type CropLayerMeta = {
	width: number;
	height: number;
	flipped: boolean;
	flippedY: boolean;
	transform: Transform;
	chrome: ImageFrameChrome | null | undefined;
	shapeMask: ImageShapeMask | null | undefined;
};

type ImageCropDraft = {
	crop: ImageCrop;
	x: number;
	y: number;
	scaleX: number;
	scaleY: number;
};

export type ImageCropController = {
	layer: ImageLayer | null;
	draft: SharedValue<ImageCropDraft>;
	dragging: SharedValue<boolean>;
	size: DerivedValue<Size>;
	aspect: AspectId;
	pickAspect: (id: AspectId) => void;
	// Current zoom multiplier relative to cover fit (>= 1).
	zoom: number;
	maxZoom: number;
	previewZoom: (zoom: number) => void;
	commitZoom: (zoom: number) => void;
	endZoomPreview: () => void;
	changed: boolean;
	reset: () => void;
	done: () => void;
	canvasInput: CanvasInput | null;
};

function metaOf(layer: ImageLayer): CropLayerMeta {
	return {
		width: layer.width,
		height: layer.height,
		flipped: layer.flipped,
		flippedY: layer.flippedY === true,
		transform: layer.transform,
		chrome: layer.chrome,
		shapeMask: layer.shapeMask,
	};
}

function initialDraftOf(layer: ImageLayer): ImageCropDraft {
	return {
		crop: imageCrop(layer) ?? FULL_CROP,
		x: layer.transform.x,
		y: layer.transform.y,
		scaleX: layer.transform.scaleX,
		scaleY: layer.transform.scaleY,
	};
}

function handleAngle(handle: CropHandle): number {
	"worklet";
	switch (handle) {
		case "top-left":
			return (-3 * Math.PI) / 4;
		case "top":
			return -Math.PI / 2;
		case "top-right":
			return -Math.PI / 4;
		case "right":
			return 0;
		case "bottom-right":
			return Math.PI / 4;
		case "bottom":
			return Math.PI / 2;
		case "bottom-left":
			return (3 * Math.PI) / 4;
		case "left":
			return Math.PI;
		default:
			return 0;
	}
}

function cropCursorFor(handle: string, rotation: number): CanvasCursor {
	"worklet";
	if (handle === "move") return "grab";
	const degrees =
		((handleAngle(handle as CropHandle) + rotation) * 180) / Math.PI;
	const axis = ((degrees % 180) + 180) % 180;
	return RESIZE_CURSORS[Math.round(axis / 45) % 4];
}

function mapFlippedHandle(
	handle: CropHandle,
	flipped: boolean,
	flippedY: boolean,
): CropHandle {
	"worklet";
	if (handle === "move" || (!flipped && !flippedY)) return handle;
	const hasLeft = handle.includes("left");
	const hasRight = handle.includes("right");
	const hasTop = handle.includes("top");
	const hasBottom = handle.includes("bottom");
	const side = hasLeft
		? flipped
			? "right"
			: "left"
		: hasRight
			? flipped
				? "left"
				: "right"
			: "";
	const end = hasTop
		? flippedY
			? "bottom"
			: "top"
		: hasBottom
			? flippedY
				? "top"
				: "bottom"
			: "";
	if (end && side) return `${end}-${side}` as CropHandle;
	return (end || side || "move") as CropHandle;
}

function draftHeaderHeight(meta: CropLayerMeta, crop: ImageCrop): number {
	"worklet";
	return imageChromeHeight({
		width: meta.width,
		height: meta.height,
		crop,
		chrome: meta.chrome,
		shapeMask: meta.shapeMask,
	});
}

// Mirrors `withImageCrop(..., "pixels")` so unchanged pixels stay fixed on screen.
export function applyCropPixels(
	start: ImageCropDraft,
	nextCrop: ImageCrop,
	meta: CropLayerMeta,
): ImageCropDraft {
	"worklet";
	const clamped = isFullCrop(nextCrop)
		? FULL_CROP
		: clampImageCrop(nextCrop, { width: meta.width, height: meta.height });
	const shift = heldPixelsShift(
		{ ...meta, crop: start.crop },
		{ ...meta, crop: clamped },
	);
	const pos = toDocumentSpace(
		{
			...meta.transform,
			x: start.x,
			y: start.y,
			scaleX: start.scaleX,
			scaleY: start.scaleY,
		},
		shift,
	);
	return {
		crop: clamped,
		x: pos.x,
		y: pos.y,
		scaleX: start.scaleX,
		scaleY: start.scaleY,
	};
}

// A new crop and scale with the middle of the photo's frame left where it was.
// A window bar's size on canvas follows both, so the card's middle moves.
export function reframedDraft(
	current: ImageCropDraft,
	crop: ImageCrop,
	scaleX: number,
	scaleY: number,
	meta: CropLayerMeta,
): ImageCropDraft {
	"worklet";
	const at = {
		...meta.transform,
		x: current.x,
		y: current.y,
		scaleX: current.scaleX,
		scaleY: current.scaleY,
	};
	const middle = toDocumentSpace(at, {
		x: 0,
		y: draftHeaderHeight(meta, current.crop) / 2,
	});
	const { x, y } = toDocumentSpace(
		{ ...at, x: middle.x, y: middle.y, scaleX, scaleY },
		{ x: 0, y: -draftHeaderHeight(meta, crop) / 2 },
	);
	return { crop, x, y, scaleX, scaleY };
}

function cropZoomMetrics(
	crop: ImageCrop,
	image: Size,
): { zoom: number; maxZoom: number } {
	const pw = crop.width * image.width;
	const ph = crop.height * image.height;
	if (!(pw > 0 && ph > 0 && image.width > 0 && image.height > 0)) {
		return { zoom: 1, maxZoom: 1 };
	}
	const cover = coverCrop(image, { width: pw, height: ph }, { x: 0.5, y: 0.5 });
	const zoom = Math.max(1, cover.width / crop.width);
	const minW = Math.min(image.width, MIN_IMAGE_CROP_PIXELS);
	const minH = Math.min(image.height, MIN_IMAGE_CROP_PIXELS);
	const rawMax = Math.min(
		(cover.width * image.width) / minW,
		(cover.height * image.height) / minH,
	);
	const maxZoom = Math.max(1, zoom, Math.min(rawMax, MAX_SLIDER_ZOOM));
	return { zoom, maxZoom };
}

function zoomDraftAt(
	current: ImageCropDraft,
	factor: number,
	docFocal: Point,
	meta: CropLayerMeta,
	ratioValue: number | null,
): { draft: ImageCropDraft; inside: boolean } {
	"worklet";
	const local = toLayerSpace(
		{
			...meta.transform,
			x: current.x,
			y: current.y,
			scaleX: current.scaleX,
			scaleY: current.scaleY,
		},
		docFocal,
	);
	const headerHeight = draftHeaderHeight(meta, current.crop);
	const vw = current.crop.width * meta.width;
	const vh = current.crop.height * meta.height;
	const left = -vw / 2;
	const top = (headerHeight - vh) / 2;
	const inside =
		local.x >= left &&
		local.x <= left + vw &&
		local.y >= top &&
		local.y <= top + vh;
	if (!(vw > 0 && vh > 0)) return { draft: current, inside };
	const fx = (local.x - left) / vw;
	const fy = (local.y - top) / vh;
	const ux = meta.flipped ? 1 - fx : fx;
	const uy = meta.flippedY ? 1 - fy : fy;
	const nextCrop = zoomImageCrop(
		current.crop,
		factor,
		{ x: ux, y: uy },
		{
			image: { width: meta.width, height: meta.height },
			ratio: ratioValue,
			minPixels: MIN_IMAGE_CROP_PIXELS,
		},
	);
	if (nextCrop === current.crop) return { draft: current, inside };
	// Scale the layer inversely with the crop shrink so the frame stays fixed on canvas.
	const scaleFactor = current.crop.width / nextCrop.width;
	return {
		draft: reframedDraft(
			current,
			nextCrop,
			current.scaleX * scaleFactor,
			current.scaleY * scaleFactor,
			meta,
		),
		inside,
	};
}

const EMPTY_META: CropLayerMeta = {
	width: 1,
	height: 1,
	flipped: false,
	flippedY: false,
	transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
	chrome: undefined,
	shapeMask: undefined,
};

const EMPTY_DRAFT: ImageCropDraft = {
	crop: FULL_CROP,
	x: 0,
	y: 0,
	scaleX: 1,
	scaleY: 1,
};

/**
 * In-place image crop session: holds the draft crop + shifted transform in a
 * UI-thread shared value for 60 fps handle drags, pan, and pinch, committing a
 * single `editor/cropImage` step on Done.
 */
export function useImageCropTool({
	openedFromLayer,
}: ToolEnv): ImageCropController {
	const { cropImage } = useStore((state) => state.actions);
	const target =
		openedFromLayer?.type === "image" &&
		!openedFromLayer.hidden &&
		canCropImage(openedFromLayer)
			? openedFromLayer
			: null;

	const [seededLayer, setSeededLayer] = useState<ImageLayer | null>(target);
	const initial = useMemo(
		() => (target ? initialDraftOf(target) : EMPTY_DRAFT),
		[target],
	);
	const draft = useSharedValue<ImageCropDraft>(initial);
	const meta = useSharedValue<CropLayerMeta>(
		target ? metaOf(target) : EMPTY_META,
	);
	const dragging = useSharedValue(false);
	const ratio = useSharedValue<number | null>(null);
	const activeHandle = useSharedValue<CropHandle | null>(null);
	const dragStartDraft = useSharedValue<ImageCropDraft>(initial);
	const snapped = useSharedValue(0);

	const [settledCrop, setSettledCrop] = useState<ImageCrop>(initial.crop);
	const [aspect, setAspect] = useState<AspectId>("free");

	const sliderBaseRef = useRef<{ draft: ImageCropDraft; zoom: number } | null>(
		null,
	);
	const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	useEffect(() => () => clearTimeout(wheelTimerRef.current), []);

	if (seededLayer !== target) {
		setSeededLayer(target);
		setSettledCrop(initial.crop);
		setAspect("free");
	}

	useLayoutEffect(() => {
		draft.value = initial;
		meta.value = target ? metaOf(target) : EMPTY_META;
		ratio.value = null;
		dragging.value = false;
		activeHandle.value = null;
		dragStartDraft.value = initial;
		snapped.value = 0;
		sliderBaseRef.current = null;
	}, [
		target,
		initial,
		draft,
		meta,
		ratio,
		dragging,
		activeHandle,
		dragStartDraft,
		snapped,
	]);

	const settleFromDraft = useCallback(() => {
		setSettledCrop(draft.value.crop);
	}, [draft]);

	const size = useDerivedValue<Size>(() => {
		const m = meta.value;
		const c = draft.value.crop;
		return {
			width: c.width * m.width,
			height: c.height * m.height,
		};
	});

	const { zoom, maxZoom } = useMemo(
		() =>
			target
				? cropZoomMetrics(settledCrop, {
						width: target.width,
						height: target.height,
					})
				: { zoom: 1, maxZoom: 1 },
		[target, settledCrop],
	);

	const pickAspect = useCallback(
		(id: AspectId) => {
			if (!target) return;
			const imageSize = { width: target.width, height: target.height };
			const nextRatio = aspectRatio(id, imageSize);
			setAspect(id);
			ratio.value = nextRatio;
			if (nextRatio === null) return;
			const current = draft.value;
			const nextCrop = withCropRatio(current.crop, nextRatio, imageSize);
			const unzoomed = reframedDraft(
				current,
				current.crop,
				target.transform.scaleX,
				target.transform.scaleY,
				metaOf(target),
			);
			const nextDraft = applyCropPixels(unzoomed, nextCrop, metaOf(target));
			draft.value = nextDraft;
			setSettledCrop(nextDraft.crop);
		},
		[target, ratio, draft],
	);

	const previewZoom = useCallback(
		(nextZoom: number) => {
			if (!target) return;
			const imageSize = { width: target.width, height: target.height };
			if (!sliderBaseRef.current) {
				const current = draft.value;
				sliderBaseRef.current = {
					draft: current,
					zoom: cropZoomMetrics(current.crop, imageSize).zoom,
				};
			}
			const base = sliderBaseRef.current;
			const factor = nextZoom / base.zoom;
			const nextCrop = zoomImageCrop(
				base.draft.crop,
				factor,
				{ x: 0.5, y: 0.5 },
				{
					image: imageSize,
					ratio: ratio.value,
					minPixels: MIN_IMAGE_CROP_PIXELS,
				},
			);
			const scaleFactor = base.draft.crop.width / nextCrop.width;
			draft.value = reframedDraft(
				base.draft,
				nextCrop,
				base.draft.scaleX * scaleFactor,
				base.draft.scaleY * scaleFactor,
				metaOf(target),
			);
		},
		[target, draft, ratio],
	);

	const commitZoom = useCallback(
		(nextZoom: number) => {
			if (!target) return;
			const imageSize = { width: target.width, height: target.height };
			const base = sliderBaseRef.current ?? {
				draft: draft.value,
				zoom: cropZoomMetrics(draft.value.crop, imageSize).zoom,
			};
			sliderBaseRef.current = null;
			const factor = nextZoom / base.zoom;
			const nextCrop = zoomImageCrop(
				base.draft.crop,
				factor,
				{ x: 0.5, y: 0.5 },
				{
					image: imageSize,
					ratio: ratio.value,
					minPixels: MIN_IMAGE_CROP_PIXELS,
				},
			);
			const scaleFactor = base.draft.crop.width / nextCrop.width;
			draft.value = reframedDraft(
				base.draft,
				nextCrop,
				base.draft.scaleX * scaleFactor,
				base.draft.scaleY * scaleFactor,
				metaOf(target),
			);
			setSettledCrop(nextCrop);
		},
		[target, draft, ratio],
	);

	const endZoomPreview = useCallback(() => {
		const base = sliderBaseRef.current;
		sliderBaseRef.current = null;
		if (base) draft.value = base.draft;
	}, [draft]);

	const reset = useCallback(() => {
		if (!target) return;
		const unzoomed = reframedDraft(
			draft.value,
			draft.value.crop,
			target.transform.scaleX,
			target.transform.scaleY,
			metaOf(target),
		);
		const nextDraft = isFullCrop(initial.crop)
			? initial
			: applyCropPixels(unzoomed, FULL_CROP, metaOf(target));
		draft.value = nextDraft;
		setSettledCrop(FULL_CROP);
		setAspect("free");
		ratio.value = null;
	}, [target, initial, draft, ratio]);

	const done = useCallback(() => {
		if (!target) return;
		const final = draft.value;
		cropImage(
			target.id,
			isFullCrop(final.crop) ? null : final.crop,
			{
				x: final.x,
				y: final.y,
				scaleX: final.scaleX,
				scaleY: final.scaleY,
			},
			layerBounds,
		);
	}, [target, draft, cropImage]);

	const canvasInput = useMemo<CanvasInput | null>(() => {
		if (!target) return null;
		const hitTest = (docPoint: Point, viewScale: number): string | null => {
			"worklet";
			const m = meta.value;
			const current = draft.value;
			const local = toLayerSpace(
				{
					...m.transform,
					x: current.x,
					y: current.y,
					scaleX: current.scaleX,
					scaleY: current.scaleY,
				},
				docPoint,
			);
			const headerHeight = draftHeaderHeight(m, current.crop);
			const vw = current.crop.width * m.width;
			const vh = current.crop.height * m.height;
			const sx = viewScale * Math.abs(current.scaleX);
			const sy = viewScale * Math.abs(current.scaleY);
			const top = (headerHeight - vh) / 2;
			return cropHandleAt(
				{
					left: (-vw / 2) * sx,
					top: top * sy,
					right: (vw / 2) * sx,
					bottom: (top + vh) * sy,
				},
				{ x: local.x * sx, y: local.y * sy },
				handleMetrics.hitRadius,
			);
		};

		const cursorFor = (handle: string): CanvasCursor => {
			"worklet";
			return cropCursorFor(handle, meta.value.transform.rotation);
		};

		const onDragBegin = (handle: string) => {
			"worklet";
			activeHandle.value = handle as CropHandle;
			dragStartDraft.value = draft.value;
			snapped.value = 0;
			dragging.value = true;
		};

		const onDragUpdate = (docDx: number, docDy: number, viewScale: number) => {
			"worklet";
			const grabbed = activeHandle.value;
			if (grabbed === null) return;
			const m = meta.value;
			const start = dragStartDraft.value;
			const cos = Math.cos(-m.transform.rotation);
			const sin = Math.sin(-m.transform.rotation);
			const localDx = (docDx * cos - docDy * sin) / start.scaleX;
			const localDy = (docDx * sin + docDy * cos) / start.scaleY;
			const imageDx = m.flipped ? -localDx : localDx;
			const imageDy = m.flippedY ? -localDy : localDy;
			const imageHandle = mapFlippedHandle(grabbed, m.flipped, m.flippedY);
			const layerScale = Math.min(
				Math.abs(start.scaleX),
				Math.abs(start.scaleY),
			);
			const tolerance = SNAP_PX / Math.max(1e-4, viewScale * layerScale);
			const result = dragImageCropWithSnap(
				start.crop,
				imageHandle,
				imageDx,
				imageDy,
				{
					image: { width: m.width, height: m.height },
					ratio: ratio.value,
					minPixels: MIN_IMAGE_CROP_PIXELS,
					tolerance,
				},
			);
			if (result.snapped & ~snapped.value) scheduleOnRN(hapticTick);
			snapped.value = result.snapped;
			draft.value =
				grabbed === "move"
					? {
							crop: result.crop,
							x: start.x,
							y: start.y,
							scaleX: start.scaleX,
							scaleY: start.scaleY,
						}
					: applyCropPixels(start, result.crop, m);
		};

		const onDragEnd = () => {
			"worklet";
			activeHandle.value = null;
			dragging.value = false;
			scheduleOnRN(settleFromDraft);
		};

		const onZoomBegin = () => {
			"worklet";
			dragging.value = true;
		};

		const onZoomUpdate = (factor: number, docFocal: Point) => {
			"worklet";
			const result = zoomDraftAt(
				draft.value,
				factor,
				docFocal,
				meta.value,
				ratio.value,
			);
			draft.value = result.draft;
		};

		const onZoomEnd = () => {
			"worklet";
			dragging.value = false;
			scheduleOnRN(settleFromDraft);
		};

		const onWheelZoom = (factor: number, docFocal: Point): boolean => {
			const result = zoomDraftAt(
				draft.value,
				factor,
				docFocal,
				meta.value,
				ratio.value,
			);
			if (!result.inside) return false;
			draft.value = result.draft;
			clearTimeout(wheelTimerRef.current);
			wheelTimerRef.current = setTimeout(settleFromDraft, WHEEL_SETTLE_MS);
			return true;
		};

		return {
			type: "imageCrop",
			crop: {
				hitTest,
				cursorFor,
				onDragBegin,
				onDragUpdate,
				onDragEnd,
				onZoomBegin,
				onZoomUpdate,
				onZoomEnd,
				onWheelZoom,
			},
		};
	}, [
		target,
		meta,
		draft,
		activeHandle,
		dragStartDraft,
		snapped,
		dragging,
		ratio,
		settleFromDraft,
	]);

	return {
		layer: target,
		draft,
		dragging,
		size,
		aspect,
		pickAspect,
		zoom,
		maxZoom,
		previewZoom,
		commitZoom,
		endZoomPreview,
		changed: !isFullCrop(settledCrop),
		reset,
		done,
		canvasInput,
	};
}
