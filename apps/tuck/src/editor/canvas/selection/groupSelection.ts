import type { LiveLayerState } from "./liveTransform.ts";
import type { GroupMember } from "./transformGestureMath.ts";

// Several layers selected together, `members` in `ids`' order.
export type GroupFrame = {
	ids: readonly string[];
	members: readonly GroupMember[];
	state: LiveLayerState;
};

type Group = Pick<GroupFrame, "ids">;

function selectedWithin(group: Group, selectedIds: readonly string[]): boolean {
	"worklet";
	return (
		selectedIds.length > 0 && selectedIds.every((id) => group.ids.includes(id))
	);
}

/**
 * The group that a tap or drag on layer `id` selects, or null for the layer
 * alone: it's in no group, or the selection is already within its group.
 */
export function groupAt<G extends Group>(
	groups: readonly G[],
	id: string,
	selectedIds: readonly string[],
): G | null {
	"worklet";
	const group = groups.find(({ ids }) => ids.includes(id));
	return group && !selectedWithin(group, selectedIds) ? group : null;
}

/**
 * What adding layer `id` to the selection, or taking it out, does it to: its
 * whole group, or the layer alone once only some of that group is selected.
 */
export function idsToToggle(
	groups: readonly Group[],
	id: string,
	selectedIds: readonly string[],
): readonly string[] {
	const group = groups.find(({ ids }) => ids.includes(id));
	if (!group) return [id];
	const partly =
		selectedWithin(group, selectedIds) && selectedIds.length < group.ids.length;
	return partly ? [id] : group.ids;
}
