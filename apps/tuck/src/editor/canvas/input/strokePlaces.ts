import { useState } from "react";
import { makeMutable, type SharedValue } from "react-native-reanimated";

type StrokePlace = {
	id: SharedValue<number>;
	points: SharedValue<number[]>;
	shares: SharedValue<number[]>;
};

// Stroke `id` is in `places[id % places.length]`, and stays there until the one
// that many later takes it.
export type StrokePlaces = readonly StrokePlace[];

// More strokes than the canvas falls behind by, since one that loses its place
// before the document has it isn't drawn until then.
const PLACES = 12;

export function useStrokePlaces(): StrokePlaces {
	const [places] = useState(() =>
		Array.from({ length: PLACES }, () => ({
			id: makeMutable(0),
			points: makeMutable<number[]>([]),
			shares: makeMutable<number[]>([]),
		})),
	);
	return places;
}

export function placeStroke(
	places: StrokePlaces,
	id: number,
	points: number[],
	shares: number[],
) {
	"worklet";
	if (places.length === 0) return;
	const place = places[id % places.length];
	if (place.id.value !== id) place.id.value = id;
	// Set by force, as the arrays grow in place. Worklets of their own, since Android
	// can deliver a touch to the JS thread while React updates the gesture.
	place.points.modify(() => {
		"worklet";
		return points;
	}, true);
	if (shares.length === 0 && place.shares.value.length === 0) return;
	place.shares.modify(() => {
		"worklet";
		return shares;
	}, true);
}
