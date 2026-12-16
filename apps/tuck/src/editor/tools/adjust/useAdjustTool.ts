import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import {
	type DerivedValue,
	type SharedValue,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import type {
	CanvasInput,
	LiveAdjustment,
} from "../../canvas/input/canvasInput";
import {
	type AdjustmentKey,
	type Adjustments,
	adjustmentMatrix,
	type ColorMatrix,
	neutralAdjustments,
} from "../../layers/image/adjustments";
import type { ImageLayer } from "../../layers/image/image";
import type { DialScale } from "../../controls/dialDrag";
import { useStore } from "../../store";
import type { ToolEnv } from "../toolEnv";

// The dial counts in percent: -100 to 100 for -1 to 1.
export const ADJUST_DIAL_MAX = 100;

// A percent a step, with a tick every 5 and a long one every 25, settling on
// 0 from 2 away. A drag over the photo moves it at the same rate.
export const ADJUST_DIAL_SCALE: DialScale = {
	step: 1,
	pxPerStep: 3,
	tickEvery: 5,
	majorEvery: 25,
	snap: 2,
	wholeSteps: true,
};

export type AdjustController = {
	// The image's saved adjustments, which the dial's changes commit to.
	adjustments: Adjustments | undefined;
	matrix: DerivedValue<ColorMatrix>;
	chosen: AdjustmentKey;
	choose: (key: AdjustmentKey) => void;
	// The chosen adjustment, in the dial's percent.
	dialValue: DerivedValue<number>;
	// Every adjustment as drawn, with a change under way.
	values: SharedValue<Adjustments>;
	// Worklets bracketing a change, which `changing` is true between: to the
	// chosen adjustment, or to the one named.
	begin: () => void;
	change: (percent: number) => void;
	set: (key: AdjustmentKey, percent: number) => void;
	end: () => void;
	changing: SharedValue<boolean>;
	open: boolean;
	canvasInput: CanvasInput;
	adjusting: LiveAdjustment | null;
	// Takes the image back to neutral, while it has adjustments.
	reset: (() => void) | undefined;
};

function syncAdjustments(
	values: SharedValue<Adjustments>,
	isChanging: SharedValue<boolean>,
	next: Adjustments,
) {
	"worklet";
	if (!isChanging.value) values.value = next;
}

// A dial or slider changes the values on the UI thread, with no React render,
// and commits them to the document when the drag ends.
export function useLiveAdjustments(
	layer: ImageLayer | null,
	open: boolean,
): AdjustController {
	const { setAdjustments } = useStore((state) => state.actions);
	const savedAdjustments = layer?.adjustments ?? neutralAdjustments;
	const values = useSharedValue(savedAdjustments);
	const isChanging = useSharedValue(false);
	const [chosen, choose] = useState<AdjustmentKey>("brightness");

	useLayoutEffect(() => {
		// On web, worklets run on the JS thread anyway, and scheduling one there
		// waits for the next frame.
		if (Platform.OS === "web") {
			syncAdjustments(values, isChanging, savedAdjustments);
		} else {
			scheduleOnUI(syncAdjustments, values, isChanging, savedAdjustments);
		}
	}, [values, isChanging, savedAdjustments]);

	const matrix = useDerivedValue(() => adjustmentMatrix(values.value));
	const dialValue = useDerivedValue(
		() => values.value[chosen] * ADJUST_DIAL_MAX,
		[chosen],
	);

	const layerId = layer?.id;
	const commit = useCallback(
		(adjustments: Adjustments) => {
			if (layerId !== undefined) setAdjustments(layerId, adjustments);
		},
		[layerId, setAdjustments],
	);
	// The values sync a frame after another image is selected, so the canvas
	// draws them only once they're changed (or while the Adjust tool is open).
	const [touchedId, setTouchedId] = useState<string | null>(null);
	if (touchedId !== null && touchedId !== layerId) setTouchedId(null);
	const begin = useCallback(() => {
		"worklet";
		isChanging.value = true;
		if (layerId !== undefined) scheduleOnRN(setTouchedId, layerId);
	}, [isChanging, layerId]);
	const set = useCallback(
		(key: AdjustmentKey, percent: number) => {
			"worklet";
			values.value = { ...values.value, [key]: percent / ADJUST_DIAL_MAX };
		},
		[values],
	);
	const change = useCallback(
		(percent: number) => {
			"worklet";
			set(chosen, percent);
		},
		[set, chosen],
	);
	const end = useCallback(() => {
		"worklet";
		isChanging.value = false;
		scheduleOnRN(commit, values.value);
	}, [isChanging, values, commit]);

	const canvasInput = useMemo(
		(): CanvasInput => ({
			type: "dial",
			drag: {
				value: dialValue,
				scale: ADJUST_DIAL_SCALE,
				max: ADJUST_DIAL_MAX,
				onBegin: begin,
				onChange: change,
				onEnd: end,
			},
			imageId: layerId ?? null,
		}),
		[dialValue, begin, change, end, layerId],
	);
	const shouldPreviewOnCanvas =
		layerId !== undefined && (open || touchedId === layerId);
	const adjusting = useMemo(
		() => (shouldPreviewOnCanvas ? { layerId, matrix } : null),
		[shouldPreviewOnCanvas, layerId, matrix],
	);

	return {
		adjustments: layer?.adjustments,
		matrix,
		chosen,
		choose,
		dialValue,
		values,
		begin,
		change,
		set,
		end,
		changing: isChanging,
		open,
		canvasInput,
		adjusting,
		reset:
			layer?.adjustments && layerId !== undefined
				? () => setAdjustments(layerId, neutralAdjustments)
				: undefined,
	};
}

export function useAdjustTool({
	image,
}: Pick<ToolEnv, "image">): AdjustController {
	return useLiveAdjustments(image, true);
}
