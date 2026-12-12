import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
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
import type { DialScale } from "../../shell/dialDrag";
import { useStore } from "../../store";
import { selectSelectedLayer } from "../../store/selectors";
import type { ToolEnv } from "../defineTool";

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
	// A sideways drag over the photo turns the dial, as the dial does.
	canvasInput: CanvasInput;
	adjusting: LiveAdjustment | null;
	// Focuses the first slider once the sliders are shown.
	reveal: () => void;
	takeReveal: () => boolean;
	revealed: number;
	// Takes the image back to neutral, while it has adjustments.
	reset: (() => void) | undefined;
};

function syncAdjustments(
	values: SharedValue<Adjustments>,
	held: SharedValue<boolean>,
	next: Adjustments,
) {
	"worklet";
	if (!held.value) values.value = next;
}

// A dial changes the values on the UI thread, with no React render, and they reach
// the document once it ends. Otherwise they follow the document, as on undo.
export function useAdjustTool({
	open,
	image,
}: Pick<ToolEnv, "open" | "image">): AdjustController {
	const selected = useStore(selectSelectedLayer);
	const layer = open ? image : selected?.type === "image" ? selected : null;
	const { setAdjustments } = useStore((state) => state.actions);
	const saved = layer?.adjustments ?? neutralAdjustments;
	const values = useSharedValue(saved);
	const held = useSharedValue(false);
	const [chosen, choose] = useState<AdjustmentKey>("brightness");

	useLayoutEffect(() => {
		// On web, worklets run on the JS thread anyway, and scheduling one there
		// waits for the next frame.
		if (Platform.OS === "web") syncAdjustments(values, held, saved);
		else scheduleOnUI(syncAdjustments, values, held, saved);
	}, [values, held, saved]);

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
	// draws them only once they're changed.
	const [touchedId, setTouchedId] = useState<string | null>(null);
	if (touchedId !== null && touchedId !== layerId) setTouchedId(null);
	const begin = useCallback(() => {
		"worklet";
		held.value = true;
		if (layerId !== undefined) scheduleOnRN(setTouchedId, layerId);
	}, [held, layerId]);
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
		held.value = false;
		scheduleOnRN(commit, values.value);
	}, [held, values, commit]);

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
	const drawn = layerId !== undefined && (open || touchedId === layerId);
	const adjusting = useMemo(
		() => (drawn ? { layerId, matrix } : null),
		[drawn, layerId, matrix],
	);
	const [revealed, setRevealed] = useState(0);
	const revealing = useRef(false);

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
		changing: held,
		open,
		canvasInput,
		adjusting,
		reveal: () => {
			revealing.current = true;
			setRevealed((count) => count + 1);
		},
		takeReveal: () => {
			const taken = revealing.current;
			revealing.current = false;
			return taken;
		},
		revealed,
		reset:
			layer?.adjustments && layerId !== undefined
				? () => setAdjustments(layerId, neutralAdjustments)
				: undefined,
	};
}
