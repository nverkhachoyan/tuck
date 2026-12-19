import type { LiveLayerState } from "./liveTransform";
import type { GroupMember } from "./transformGestureMath";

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

function drilledWithin(group: Group, selectedIds: readonly string[]): boolean {
	"worklet";
	return (
		selectedWithin(group, selectedIds) && selectedIds.length < group.ids.length
	);
}

/**
 * The group that a single tap or drag on layer `id` selects, or null for the
 * layer alone: it's in no group, or the selection is already drilled into a
 * strict subset of its group. When the whole group is selected, a single tap
 * keeps the whole group selected; double-tapping drills down via
 * `isInSelectedGroup`.
 */
export function groupAt<G extends Group>(
	groups: readonly G[],
	id: string,
	selectedIds: readonly string[],
): G | null {
	"worklet";
	const group = groups.find(({ ids }) => ids.includes(id));
	return group && !drilledWithin(group, selectedIds) ? group : null;
}

/**
 * Whether `id` belongs to a group whose whole membership is currently selected,
 * so a double-tap/double-click on `id` drills down to select `id` alone.
 */
export function isInSelectedGroup(
	groups: readonly Group[],
	id: string,
	selectedIds: readonly string[],
): boolean {
	"worklet";
	const group = groups.find(({ ids }) => ids.includes(id));
	return (
		group !== undefined &&
		selectedWithin(group, selectedIds) &&
		selectedIds.length === group.ids.length
	);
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
