import { beforeEach, expect, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { writePreference } from "@/platform/preferenceStore";
import { createDocumentFromImage, findLayer } from "../../../document/document";
import { useStore } from "../../../store";
import { selectSelectedLayerId } from "../../../store/selectors";
import {
	defaultPenSettings,
	penBrushFor,
	penColor,
	withPenColor,
} from "../penSettings";
import { usePenTool } from "../usePenTool";

const { actions } = useStore.getState();

beforeEach(() => {
	writePreference("penSettings", defaultPenSettings);
	actions.openDocument(
		createDocumentFromImage("photo.jpg", 800, 600, true),
		"pen",
	);
});

async function openOnMark() {
	const { document } = useStore.getState();
	if (!document) throw new Error("expected a document");
	const points = [10, 10, 60, 60];
	actions.drawStroke(
		{ ...penBrushFor(defaultPenSettings, document), points },
		null,
	);
	const id = selectSelectedLayerId(useStore.getState());
	const mark = () => {
		const now = useStore.getState().document;
		const layer = now && findLayer(now, id);
		if (layer?.type !== "drawing") throw new Error("expected the mark");
		return layer;
	};
	const { result } = await renderHook(() => {
		const now = useStore((state) => state.document) ?? document;
		return usePenTool({
			document: now,
			documentSize: now,
			openedFromLayer: mark(),
		});
	});
	return { result, strokeOf: () => mark().strokes[0] };
}

test("a second color picked before the first renders can be the mark's own", async () => {
	const { result, strokeOf } = await openOnMark();
	const color = penColor(result.current.settings);
	await act(() => {
		result.current.change((now) => withPenColor(now, "#0A84FF"));
		result.current.change((now) => withPenColor(now, color));
	});
	expect(strokeOf()).toMatchObject({ color });
});

test("a second size dragged before the first renders can be the mark's own", async () => {
	const { result, strokeOf } = await openOnMark();
	const before = strokeOf();
	const { share, opacity, onEnd } = result.current.brushSizing;
	await act(() => {
		onEnd({ share: share * 2, opacity });
		onEnd({ share, opacity });
	});
	expect(strokeOf()).toEqual(before);
});
