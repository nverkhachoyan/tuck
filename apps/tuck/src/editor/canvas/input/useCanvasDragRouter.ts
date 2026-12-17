import { useMemo } from "react";
import { Platform } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { handleMetrics } from "../selection/handleMetrics";
import type { LayerTarget } from "../selection/hitTest";
import {
	type LiveTransform,
	readLiveBox,
	readLiveTransform,
} from "../selection/liveTransform";
import type { DocumentViewport } from "../viewport/viewport";
import type { CanvasInput, InputRules } from "./canvasInput";
import {
	type ActiveSelection,
	canDrawMarquee,
	canOneFingerPan,
	type DragOwner,
	dragOwnerAt,
	dragPolicyFor,
} from "./dragRouter";

export function useCanvasDragRouter({
	input,
	rules,
	panning,
	sizesBrush,
	live,
	viewport,
	sharedTargets,
	altHeld,
	shiftHeld,
}: {
	input: CanvasInput;
	rules: InputRules;
	panning: boolean;
	sizesBrush: boolean;
	live: LiveTransform;
	viewport: DocumentViewport;
	sharedTargets: SharedValue<readonly LayerTarget[]>;
	altHeld: SharedValue<boolean>;
	shiftHeld: SharedValue<boolean>;
}) {
	const inputType = input.type;
	const marquee = input.type === "select" ? input.marquee : undefined;
	const box = input.type === "select" ? input.box : undefined;
	const { oneFinger, selection } = rules;

	// Memoize on primitives so hover cursor updates don't rebuild RNGH gestures.
	const policy = useMemo(
		() =>
			dragPolicyFor(
				{ type: inputType, marquee, box },
				{ oneFinger, selection },
				{ panning, isWeb: Platform.OS === "web", sizesBrush },
			),
		[inputType, marquee, box, oneFinger, selection, panning, sizesBrush],
	);

	const ownerAt = useMemo(
		() =>
			(screenX: number, screenY: number): DragOwner => {
				"worklet";
				const id = live.activeId.value;
				const activeSelection: ActiveSelection | null =
					id === null
						? null
						: {
								id,
								groupIds: live.groupIds.value,
								transform: readLiveTransform(live),
								box: readLiveBox(live),
								resizeMode: live.resizeMode.value,
								controlMode: live.controlMode.value,
								control: { x: live.controlX.value, y: live.controlY.value },
								endpointHalfLength:
									live.resizeMode.value === "endpoints"
										? live.endpointHalfLength.value
										: undefined,
							};
				return dragOwnerAt(
					policy,
					{ x: screenX, y: screenY },
					viewport,
					activeSelection,
					sharedTargets.value,
					{ alt: altHeld.value, shift: shiftHeld.value },
					handleMetrics,
				);
			},
		[altHeld, live, policy, sharedTargets, shiftHeld, viewport],
	);

	const shouldTakeTransform = useMemo(
		() => (screenX: number, screenY: number) => {
			"worklet";
			return ownerAt(screenX, screenY) === "transform";
		},
		[ownerAt],
	);

	const shouldTakeMarquee = useMemo(
		() => (screenX: number, screenY: number) => {
			"worklet";
			return ownerAt(screenX, screenY) === "marquee";
		},
		[ownerAt],
	);

	const oneFingerPanAllowed = canOneFingerPan(policy);
	const shouldTakeOneFingerPan = useMemo(
		() =>
			oneFingerPanAllowed
				? (screenX: number, screenY: number) => {
						"worklet";
						return ownerAt(screenX, screenY) === "pan";
					}
				: null,
		[oneFingerPanAllowed, ownerAt],
	);

	const shouldTakeStroke = useMemo(
		() => (screenX: number, screenY: number) => {
			"worklet";
			return ownerAt(screenX, screenY) === "stroke";
		},
		[ownerAt],
	);

	const shouldTakeBrushSize = useMemo(
		() => (screenX: number, screenY: number) => {
			"worklet";
			return ownerAt(screenX, screenY) === "brushSize";
		},
		[ownerAt],
	);

	return {
		showsBox: canDrawMarquee(policy),
		shouldTakeTransform,
		shouldTakeMarquee,
		shouldTakeOneFingerPan,
		shouldTakeStroke,
		shouldTakeBrushSize,
	};
}
