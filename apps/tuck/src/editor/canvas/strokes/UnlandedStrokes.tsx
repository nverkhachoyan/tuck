import { useDerivedValue } from "react-native-reanimated";
import {
	Picture,
	rect,
	type SkCanvas,
	Skia,
	type SkPicture,
} from "react-native-skia";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { type LiveStroke, unlandedStrokes } from "./strokeTypes";

// Past anything a canvas shows.
const UNBOUNDED = rect(-1_000_000, -1_000_000, 2_000_000, 2_000_000);

type Props = {
	stroke: LiveStroke;
	// A worklet that must stay the same between renders. Called with no points while
	// nothing is drawn: the GPU compiles what a paint needs the first time it's used,
	// which would hold up the first stroke by up to 0.3 s.
	draw: (canvas: SkCanvas, points: number[]) => void;
};

function Recorded({ stroke, draw }: Props) {
	const { places, landedId } = stroke;
	const built = useBuilt();
	const picture = useDerivedValue<SkPicture>(() => {
		const strokes = unlandedStrokes(places, landedId);
		const recorder = Skia.PictureRecorder();
		const canvas = recorder.beginRecording(UNBOUNDED);
		if (strokes.length === 0) draw(canvas, []);
		for (const points of strokes) draw(canvas, points);
		const recorded = recorder.finishRecordingAsPicture();
		recorder.dispose();
		return noted(built, recorded);
	}, [places, landedId, draw]);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}

// Draws the strokes the canvas doesn't show in the document yet, oldest first. One
// recording for them all, since Skia replays the nodes of an empty place too, and
// reads their shared values, in every frame.
export function UnlandedStrokes(props: Props) {
	return <Recorded key={props.stroke.landedId} {...props} />;
}
