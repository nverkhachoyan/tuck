import { type ReactNode, useState } from "react";
import { type LiveStroke, strokeInPlace } from "./strokeTypes";

type Props = {
	stroke: LiveStroke;
	children: (stroke: LiveStroke) => ReactNode;
};

// Kept from its first render: only its shared values are drawn from, and a new
// object would start every derived value over each time another stroke lands.
function PlacedStroke({ stroke, id, children }: Props & { id: number }) {
	const [placed] = useState(() => strokeInPlace(stroke, id));
	return children(placed);
}

// Draws the strokes the canvas doesn't show in the document yet, oldest first. Keyed
// by the stroke, so one landing leaves the others as they are.
export function EachStroke({ stroke, children }: Props) {
	return stroke.places.map((_, index) => {
		const id = stroke.landedId + 1 + index;
		return (
			<PlacedStroke key={id} id={id} stroke={stroke}>
				{children}
			</PlacedStroke>
		);
	});
}
