type PanCallbacks = Partial<
	Record<
		| "onTouchesDown"
		| "onBegin"
		| "onActivate"
		| "onUpdate"
		| "onDeactivate"
		| "onFinalize",
		(event: object) => void
	>
>;

const PRESS = 100;

type Drag = {
	// How far the finger is from its press on each axis.
	to: number;
	// How far it was once the pan activated, where `translation` starts.
	from?: number;
	press?: number;
	canceled?: boolean;
	fingers?: number;
};

/** Plays a pan's callbacks as Gesture Handler sends them. */
function player(pan: object, { press = PRESS, from = 0 }: Partial<Drag>) {
	const callbacks = pan as PanCallbacks;
	const at = (travel: number, translation: number, pointers = 1) => ({
		x: press + travel,
		y: press + travel,
		absoluteX: press + travel,
		absoluteY: press + travel,
		translationX: translation,
		translationY: translation,
		numberOfPointers: pointers,
	});
	return {
		press: (fingers = 1) => {
			callbacks.onTouchesDown?.({ numberOfTouches: 1 });
			callbacks.onBegin?.(at(0, 0));
			if (fingers > 1) callbacks.onTouchesDown?.({ numberOfTouches: fingers });
		},
		activate: (travel: number) =>
			callbacks.onActivate?.(at(travel, travel - from)),
		update: (travel: number) => callbacks.onUpdate?.(at(travel, travel - from)),
		lift: (travel: number, canceled = false) => {
			// iOS counts no pointers once the finger is up.
			const event = { ...at(travel, travel - from, 0), canceled };
			callbacks.onDeactivate?.(event);
			callbacks.onFinalize?.(event);
		},
	};
}

/** A drag whose moves arrive with its lift, as on iOS behind a slow frame. */
export function unseenDrag(
	pan: object,
	{ to, from = to / 2, press, canceled, fingers }: Drag,
) {
	const { press: begin, activate, lift } = player(pan, { press, from });
	begin(fingers);
	activate(to);
	lift(to, canceled);
}

/** The same on Android, where an update repeats the activation at `from`. */
export function echoedDrag(
	pan: object,
	{ to, from = to / 2, press, canceled, fingers }: Drag,
) {
	const { press: begin, activate, update, lift } = player(pan, { press, from });
	begin(fingers);
	activate(from);
	update(from);
	lift(to, canceled);
}

/** A drag that activates at `from`, has an update at `to` and lifts at `end`. */
export function lateDrag(
	pan: object,
	{ to, from = 0, end = to, press, fingers }: Drag & { end?: number },
) {
	const { press: begin, activate, update, lift } = player(pan, { press, from });
	begin(fingers);
	activate(from);
	update(from);
	update(to);
	lift(end);
}
