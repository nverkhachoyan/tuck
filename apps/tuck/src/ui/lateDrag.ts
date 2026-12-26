// Touches held back by a slow frame arrive together. A pan can then activate far
// from its press, where `translation` starts to count, and end without an update
// for the rest: none at all on iOS, only the one that repeats the activation on
// Android.

// As far as a tap may move.
const TAP_SLOP_PX = 6;

type Position = { absoluteX: number; absoluteY: number };

type Travel = { x: number; y: number };

/** A lone finger's press, until an update has told more than the activation. */
export type Press = { x: number; y: number; activated: boolean };

/** For `onBegin`. Null with two fingers, whose midpoint jumps as one lands. */
export function pressAt(
	event: Position & { numberOfPointers: number },
): Press | null {
	"worklet";
	return event.numberOfPointers > 1
		? null
		: { x: event.absoluteX, y: event.absoluteY, activated: false };
}

/** For `onUpdate`. A pan's first update only repeats its activation. */
export function pressAfterUpdate(press: Press | null): Press | null {
	"worklet";
	return press === null || press.activated
		? null
		: { ...press, activated: true };
}

/**
 * For `onActivate`: what to add to `translation` so it counts from the press,
 * less the first `slop` pixels. That's what the pan needs to activate, or a
 * tap's by default, so a drag that activated in time is left as it is.
 */
export function lateTravel(
	press: Press | null,
	event: Position & { translationX: number; translationY: number },
	slop?: number,
): Travel {
	"worklet";
	if (press === null) return { x: 0, y: 0 };
	const ignored = slop ?? TAP_SLOP_PX;
	const past = (travel: number) =>
		Math.sign(travel) * Math.max(0, Math.abs(travel) - ignored);
	return {
		x: past(event.absoluteX - press.x) - event.translationX,
		y: past(event.absoluteY - press.y) - event.translationY,
	};
}

/** For `onDeactivate`: whether the lift is the first news since the activation. */
export function isUnseenDrag(
	press: Press | null,
	event: Position & { canceled: boolean },
): boolean {
	"worklet";
	return (
		press !== null &&
		!event.canceled &&
		Math.hypot(event.absoluteX - press.x, event.absoluteY - press.y) >
			TAP_SLOP_PX
	);
}
