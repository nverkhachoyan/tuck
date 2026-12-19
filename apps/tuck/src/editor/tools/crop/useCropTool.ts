import {
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	useDerivedValue,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { rect } from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { blendViewports, fitRectToView } from "../../canvas/viewport/viewport";
import {
	DEFAULT_FRAME_BACKGROUND,
	type DocumentBackground,
} from "../../document/background";
import type { EditorDocument } from "../../document/document";
import {
	type CanvasPaddingPreset,
	canvasPaddingForSize,
	defaultFrameCornerRadius,
} from "../../document/documentEdits";
import { documentFraming, framingAnchor } from "../../document/framing";
import type { Rect, Size } from "../../document/geometry";
import { canFrameImage, type ImageStyleEdit } from "../../layers/image/image";
import { softShadow } from "../../layers/shadow";
import { useStore } from "../../store";
import type { ToolEnv } from "../toolEnv";
import {
	type CropState,
	cropAnchorCanvasSize,
	cropFraming,
	cropPixels,
	cropsEqual,
	cropViewBounds,
	flipCrop,
	matchingCropPaddingPreset,
	padCrop,
	pickRatio,
	type RatioPick,
	resetCrop,
	rotateLeft,
	sizeCrop,
	startCrop,
	straightenTo,
	turnedSize,
} from "./cropGeometry";
import {
	type AspectId,
	aspectRatio,
	turnedAspect,
	turnLayersLabel,
} from "./cropOptions";

const REFIT = { duration: 220 };
// Room around the photo and box when fitting them to the view, in screen
// pixels. The crop gesture lets the box be dragged out into it.
const CROP_INSET_PX = 20;

const NO_AREA: Rect = { x: 0, y: 0, width: 0, height: 0 };

export type CropTab = "crop" | "rotate" | "canvas";

export type CropController = ReturnType<typeof useCropTool>;

// The draft starts fresh on mount, and re-seeds if the document changes under
// it (e.g. via Undo/Redo). Only `done` writes it back, so Cancel leaves no undo step.
export function useCropTool({ document }: Pick<ToolEnv, "document">) {
	const { reframe } = useStore((state) => state.actions);
	const anchor = useMemo(() => framingAnchor(document), [document]);
	const photoSize = useMemo(
		() => ({ width: anchor.width, height: anchor.height }),
		[anchor.width, anchor.height],
	);
	const [initialCrop, setInitialCrop] = useState(() => startCrop(document));
	const crop = useSharedValue<CropState>(initialCrop);
	// The crop as React last saw it: at the end of each drag, and each button.
	const [settledCrop, setSettledCrop] = useState(initialCrop);
	const [aspect, setAspect] = useState<AspectId>("free");
	const ratio = useSharedValue<number | null>(null);
	const lastPick = useRef<RatioPick | null>(null);
	const [background, setBackground] = useState<DocumentBackground>(
		document.background,
	);
	const [frameStyle, setFrameStyle] = useState<ImageStyleEdit | null>(null);
	const [turnLayers, setTurnLayers] = useState(false);
	const [tab, setTab] = useState<CropTab>("crop");
	const dragging = useSharedValue(false);
	const straightenStart = useSharedValue<CropState>(initialCrop);
	// The part of the view clear of the rulers.
	const [area, setArea] = useState<Rect>(NO_AREA);

	const [seededDocument, setSeededDocument] =
		useState<EditorDocument>(document);
	if (seededDocument !== document) {
		setSeededDocument(document);
		const start = startCrop(document);
		setInitialCrop(start);
		setSettledCrop(start);
		setAspect("free");
		setBackground(document.background);
		setFrameStyle(null);
		setTurnLayers(false);
		setTab("crop");
	}

	const fit = useMemo(() => {
		const { scale, offsetX, offsetY } = fitRectToView(
			cropViewBounds(settledCrop, photoSize),
			area,
			CROP_INSET_PX,
		);
		return { scale, offsetX: offsetX + area.x, offsetY: offsetY + area.y };
	}, [settledCrop, photoSize, area]);
	const fitFrom = useSharedValue(fit);
	const fitTo = useSharedValue(fit);
	const fitProgress = useSharedValue(1);
	const viewport = useDerivedValue(() =>
		blendViewports(fitFrom.value, fitTo.value, fitProgress.value),
	);
	const appliedFitRef = useRef(fit);
	useEffect(() => {
		if (fit === appliedFitRef.current) return;
		appliedFitRef.current = fit;
		fitTo.value = fit;
		// The first fit, once the view has a size, is where it starts.
		if (viewport.value.scale === 0) {
			fitFrom.value = fit;
			fitProgress.value = 1;
			return;
		}
		fitFrom.value = viewport.value;
		fitProgress.value = 0;
		fitProgress.value = withTiming(1, REFIT);
	}, [fit, viewport, fitFrom, fitTo, fitProgress]);

	// A new draft's view starts fitted to it, rather than easing from the
	// last crop's.
	const jumpToFit = useEffectEvent(() => {
		appliedFitRef.current = fit;
		fitFrom.value = fit;
		fitTo.value = fit;
		fitProgress.value = 1;
	});
	useLayoutEffect(() => {
		crop.value = initialCrop;
		straightenStart.value = initialCrop;
		ratio.value = null;
		lastPick.current = null;
		dragging.value = false;
		jumpToFit();
	}, [initialCrop, crop, straightenStart, ratio, dragging]);

	const visible = useMemo(
		() =>
			fit.scale === 0
				? rect(0, 0, 0, 0)
				: rect(
						-fit.offsetX / fit.scale,
						-fit.offsetY / fit.scale,
						(area.x + area.width) / fit.scale,
						(area.y + area.height) / fit.scale,
					),
		[fit, area],
	);

	const size = useDerivedValue<Size>(() =>
		cropsEqual(initialCrop, crop.value)
			? { width: document.width, height: document.height }
			: cropPixels(crop.value, photoSize, anchor.transform.scaleX),
	);

	const settle = useCallback(() => setSettledCrop(crop.value), [crop]);
	const update = (next: CropState) => {
		crop.value = next;
		setSettledCrop(next);
	};

	const pickAspect = (id: AspectId) => {
		const value = aspectRatio(
			id,
			turnedSize(photoSize, crop.value.quarterTurns),
		);
		setAspect(id);
		ratio.value = value;
		if (value !== null) {
			lastPick.current = pickRatio(crop.value, value, lastPick.current);
			update(lastPick.current.crop);
		}
	};

	const resize = (typed: Partial<Size>) =>
		update(
			sizeCrop(crop.value, typed, {
				photo: photoSize,
				scale: anchor.transform.scaleX,
				current: size.value,
				ratio: ratio.value,
			}),
		);

	const rotate = () => {
		update(rotateLeft(crop.value));
		const turned = turnedAspect(aspect);
		if (turned) setAspect(turned);
		if (ratio.value !== null) ratio.value = 1 / ratio.value;
	};

	const flip = () => update(flipCrop(crop.value));

	const applyPadding = (preset: CanvasPaddingPreset) => {
		const base = cropAnchorCanvasSize(
			crop.value,
			photoSize,
			anchor.transform.scaleX,
		);
		const padding = canvasPaddingForSize(base, preset);
		setAspect("free");
		ratio.value = null;
		update(padCrop(crop.value, photoSize, anchor.transform.scaleX, padding));
	};

	const framePhoto = () => {
		const photo = anchor.layer;
		if (!photo) return;
		applyPadding("m");
		setFrameStyle(
			canFrameImage(photo)
				? {
						cornerRadius: defaultFrameCornerRadius(photo),
						shadow: softShadow(),
					}
				: { shadow: softShadow() },
		);
		if (background === null) {
			setBackground(DEFAULT_FRAME_BACKGROUND);
		}
	};

	const paddingPreset = useMemo(
		() =>
			anchor.layer
				? matchingCropPaddingPreset(
						settledCrop,
						photoSize,
						anchor.transform.scaleX,
					)
				: null,
		[anchor.layer, settledCrop, photoSize, anchor.transform.scaleX],
	);

	const reset = () => {
		update(resetCrop(photoSize));
		setAspect("free");
		setFrameStyle(null);
		ratio.value = null;
	};

	// An untouched crop keeps the framing, with the fill and frame that were picked.
	const done = () => {
		const final = crop.value;
		reframe(
			cropsEqual(initialCrop, final)
				? { ...documentFraming(document), background }
				: cropFraming(final, photoSize, anchor.transform.scaleX, background),
			turnLayers,
			frameStyle ?? undefined,
		);
	};

	// Straightening starts from the crop as the dial was grabbed, so turning
	// back restores it exactly.
	const straighten = useDerivedValue(() => crop.value.straighten);
	const straightenBegin = useCallback(() => {
		"worklet";
		straightenStart.value = crop.value;
		dragging.value = true;
	}, [crop, straightenStart, dragging]);
	const straightenChange = useCallback(
		(angle: number) => {
			"worklet";
			crop.value = straightenTo(straightenStart.value, angle, photoSize);
		},
		[crop, straightenStart, photoSize],
	);
	const straightenEnd = useCallback(() => {
		"worklet";
		dragging.value = false;
		scheduleOnRN(settle);
	}, [dragging, settle]);

	return {
		document,
		anchor,
		crop,
		ratio,
		dragging,
		viewport,
		visible,
		viewScale: fit.scale,
		area,
		setArea,
		size,
		settle,
		changed:
			!cropsEqual(settledCrop, resetCrop(photoSize)) || frameStyle !== null,
		aspect,
		pickAspect,
		resize,
		paddingPreset,
		applyPadding,
		frameStyle,
		framePhoto,
		background,
		setBackground,
		turnLayers,
		toggleTurnLayers: () => setTurnLayers((turn) => !turn),
		turnLabel: turnLayersLabel(document.layers),
		tab,
		setTab,
		rotate,
		flip,
		reset,
		done,
		straighten,
		straightenBegin,
		straightenChange,
		straightenEnd,
	};
}
