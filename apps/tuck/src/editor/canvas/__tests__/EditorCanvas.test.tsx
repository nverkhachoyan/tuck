import { expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import {
	type ComponentProps,
	type Ref,
	useImperativeHandle,
	useState,
} from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { flushSync } from "test-renderer";
import {
	createDocumentFromImage,
	type EditorDocument,
} from "../../document/document";
import { EditorCanvas } from "../EditorCanvas";
import { useLiveTransform } from "../selection/liveTransform";

jest.mock("../EditorScene", () => ({ EditorScene: () => null }));
jest.mock("../CanvasOverlays", () => ({ CanvasOverlays: () => null }));

// How many renders in a row may each leave an update behind before React throws.
const NESTED_UPDATE_LIMIT = 50;

const photo = createDocumentFromImage("file:///photo.jpg", 400, 200, true);

type Show = (document: EditorDocument) => void;

function PreviewedCanvas({ ref }: { ref: Ref<Show> }) {
	const [document, setDocument] = useState(photo);
	const live = useLiveTransform();
	useImperativeHandle(ref, () => setDocument, []);
	const props = {
		document,
		live,
		insets: { bottom: 0, tray: 0 },
		input: { type: "select" },
		selectedLayers: [],
		keepFocus: false,
	} as unknown as ComponentProps<typeof EditorCanvas>;
	return (
		<GestureHandlerRootView>
			<EditorCanvas {...props} />
		</GestureHandlerRootView>
	);
}

// The error loses renders React Native has queued, and the canvas then never
// draws again.
test("a long slider drag leaves no updates behind", async () => {
	let show: Show | null = null;
	await render(
		<PreviewedCanvas
			ref={(next) => {
				show = next;
			}}
		/>,
	);
	const drag = act(() => {
		for (let step = 0; step < NESTED_UPDATE_LIMIT * 2; step++) {
			const layers = photo.layers.map((layer) => ({
				...layer,
				transform: { ...layer.transform, x: step },
			}));
			flushSync(() => show?.({ ...photo, layers }));
		}
	});
	await expect(drag).resolves.toBeUndefined();
});
