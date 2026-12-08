import { useMemo } from "react";
import { Platform } from "react-native";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import {
	type Box,
	type GroupTransformChange,
	type Transform,
	transformAbout,
} from "../../document/geometry";
import type { ResizeMode } from "./handleGeometry";

// `LiveTransform.activeId` while several layers are selected.
export const SELECTION_GROUP_ID = "__selection_group__";

const NO_GROUP_IDS: readonly string[] = [];
const NO_TRANSFORMS: readonly Transform[] = [];

// What gestures write each frame and the active layer, or group, draws from; the
// document gets only the result. A sync leaves whatever `heldId` holds alone.
export type LiveTransform = {
	activeId: SharedValue<string | null>;
	heldId: SharedValue<string | null>;
	groupIds: SharedValue<readonly string[]>;
	// The members' document transforms, in `groupIds`' order.
	groupTransforms: SharedValue<readonly Transform[]>;
	groupStartX: SharedValue<number>;
	groupStartY: SharedValue<number>;
	x: SharedValue<number>;
	y: SharedValue<number>;
	scaleX: SharedValue<number>;
	scaleY: SharedValue<number>;
	rotation: SharedValue<number>;
	// The selection box, as the UI thread can't lay out text to measure it.
	halfWidth: SharedValue<number>;
	halfHeight: SharedValue<number>;
	resizeMode: SharedValue<ResizeMode>;
	// The document's lines a drag has snapped onto, vertical at x = `guideX`.
	guideX: SharedValue<number | null>;
	guideY: SharedValue<number | null>;
};

export function useLiveTransform(): LiveTransform {
	const activeId = useSharedValue<string | null>(null);
	const heldId = useSharedValue<string | null>(null);
	const groupIds = useSharedValue<readonly string[]>(NO_GROUP_IDS);
	const groupTransforms = useSharedValue<readonly Transform[]>(NO_TRANSFORMS);
	const groupStartX = useSharedValue(0);
	const groupStartY = useSharedValue(0);
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	const scaleX = useSharedValue(1);
	const scaleY = useSharedValue(1);
	const rotation = useSharedValue(0);
	const halfWidth = useSharedValue(0);
	const halfHeight = useSharedValue(0);
	const resizeMode = useSharedValue<ResizeMode>("none");
	const guideX = useSharedValue<number | null>(null);
	const guideY = useSharedValue<number | null>(null);
	return useMemo(
		() => ({
			activeId,
			heldId,
			groupIds,
			groupTransforms,
			groupStartX,
			groupStartY,
			x,
			y,
			scaleX,
			scaleY,
			rotation,
			halfWidth,
			halfHeight,
			resizeMode,
			guideX,
			guideY,
		}),
		[
			activeId,
			heldId,
			groupIds,
			groupTransforms,
			groupStartX,
			groupStartY,
			x,
			y,
			scaleX,
			scaleY,
			rotation,
			halfWidth,
			halfHeight,
			resizeMode,
			guideX,
			guideY,
		],
	);
}

export type LiveLayerState = {
	transform: Transform;
	box: Box;
	resizeMode: ResizeMode;
};

function writeLayer(live: LiveTransform, layer: LiveLayerState) {
	"worklet";
	live.x.value = layer.transform.x;
	live.y.value = layer.transform.y;
	live.scaleX.value = layer.transform.scaleX;
	live.scaleY.value = layer.transform.scaleY;
	live.rotation.value = layer.transform.rotation;
	live.halfWidth.value = layer.box.halfWidth;
	live.halfHeight.value = layer.box.halfHeight;
	live.resizeMode.value = layer.resizeMode;
}

function clearGroup(live: LiveTransform) {
	"worklet";
	live.groupIds.value = NO_GROUP_IDS;
	live.groupTransforms.value = NO_TRANSFORMS;
}

function applySync(
	live: LiveTransform,
	id: string | null,
	layer: LiveLayerState | undefined,
	groupIds: readonly string[],
	groupTransforms: readonly Transform[],
) {
	"worklet";
	const held =
		id !== null && id === live.heldId.value && id === live.activeId.value;
	if (!held) {
		if (id && layer) {
			writeLayer(live, layer);
			if (id === SELECTION_GROUP_ID) {
				live.groupStartX.value = layer.transform.x;
				live.groupStartY.value = layer.transform.y;
				live.groupIds.value = groupIds;
				live.groupTransforms.value = groupTransforms;
			} else {
				clearGroup(live);
			}
		} else {
			clearGroup(live);
		}
	}
	live.activeId.value = id;
}

// Syncs live values atomically on the UI thread, writing `groupTransforms` with
// the group reset so member derived values do not flash their pre-commit pose.
export function syncLiveTransform(
	live: LiveTransform,
	id: string | null,
	layer: LiveLayerState | undefined,
	groupIds: readonly string[] = NO_GROUP_IDS,
	groupTransforms: readonly Transform[] = NO_TRANSFORMS,
) {
	// On web, scheduleOnUI waits a frame while direct calls land immediately.
	if (Platform.OS === "web")
		applySync(live, id, layer, groupIds, groupTransforms);
	else scheduleOnUI(applySync, live, id, layer, groupIds, groupTransforms);
}

// Claims a layer picked on the UI thread before the selection reaches React.
export function holdLayer(
	live: LiveTransform,
	id: string,
	layer: LiveLayerState,
) {
	"worklet";
	writeLayer(live, layer);
	clearGroup(live);
	live.activeId.value = id;
	live.heldId.value = id;
}

export function readLiveTransform(live: LiveTransform): Transform {
	"worklet";
	return {
		x: live.x.value,
		y: live.y.value,
		scaleX: live.scaleX.value,
		scaleY: live.scaleY.value,
		rotation: live.rotation.value,
	};
}

export function readLiveBox(live: LiveTransform): Box {
	"worklet";
	return { halfWidth: live.halfWidth.value, halfHeight: live.halfHeight.value };
}

export function liveGroupChange(live: LiveTransform): GroupTransformChange {
	"worklet";
	const startX = live.groupStartX.value;
	const startY = live.groupStartY.value;
	return {
		pivot: { x: startX, y: startY },
		dx: live.x.value - startX,
		dy: live.y.value - startY,
		scale: live.scaleX.value,
		rotation: live.rotation.value,
	};
}

// Group members derive from `groupTransforms` rather than their closure's
// `transform`, which lags behind a layout-effect sync by one passive effect.
export function liveTransformOf(
	live: LiveTransform,
	id: string,
	transform: Transform,
): Transform {
	"worklet";
	const active = live.activeId.value;
	if (active === id) return readLiveTransform(live);
	if (active === SELECTION_GROUP_ID) {
		const index = live.groupIds.value.indexOf(id);
		if (index >= 0) {
			const base = live.groupTransforms.value[index] ?? transform;
			return transformAbout(base, liveGroupChange(live));
		}
	}
	return transform;
}

export function liveBoxOf(live: LiveTransform, id: string, box: Box): Box {
	"worklet";
	return live.activeId.value === id ? readLiveBox(live) : box;
}
