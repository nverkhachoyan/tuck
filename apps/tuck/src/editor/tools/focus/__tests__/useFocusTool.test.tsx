import { beforeEach, describe, expect, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { writePreference } from "@/platform/preferenceStore";
import {
	createDocumentFromImage,
	type EditorDocument,
} from "../../../document/document";
import { useStore } from "../../../store";
import {
	selectSelectedLoupe,
	selectSelectedSpotlight,
} from "../../../store/selectors";
import {
	defaultFocusSettings,
	loupeStyleFor,
	spotlightStyleFor,
} from "../focusSettings";
import {
	useFocusTool,
	useSelectedLoupeStyle,
	useSelectedSpotlightStyle,
} from "../useFocusTool";

const { actions } = useStore.getState();
const RECT = { x: 100, y: 100, width: 200, height: 100 };
const BLUE = "#0A84FF";
let projects = 0;

function current(): EditorDocument {
	const { document } = useStore.getState();
	if (!document) throw new Error("expected a document");
	return document;
}

const useOpenTool = () => {
	const document = useStore((state) => state.document) ?? current();
	return useFocusTool({ document, documentSize: document });
};

beforeEach(() => {
	writePreference("focusSettings", defaultFocusSettings);
	actions.openDocument(
		createDocumentFromImage("photo.jpg", 800, 600, true),
		`focus-${++projects}`,
	);
});

describe("a second change made before the first one renders", () => {
	const spotlight = () => selectSelectedSpotlight(useStore.getState());
	const loupe = () => selectSelectedLoupe(useStore.getState());

	for (const [name, useControls] of [
		["the tool", () => useOpenTool().spotlight],
		[
			"Properties",
			() => {
				const layer = useStore(selectSelectedSpotlight);
				if (!layer) throw new Error("expected a selected spotlight");
				return useSelectedSpotlightStyle(layer, current());
			},
		],
	] as const) {
		test(`can go back to a spotlight's first dim in ${name}`, async () => {
			actions.addSpotlight(RECT, spotlightStyleFor(defaultFocusSettings));
			const { result } = await renderHook(useControls);
			const { dimColor } = result.current.settings;
			await act(() => {
				result.current.change((now) => ({ ...now, dimColor: BLUE }));
				result.current.change((now) => ({ ...now, dimColor }));
			});
			expect(spotlight()?.dimColor).toBe(dimColor);
		});
	}

	for (const [name, useControls] of [
		["the tool", () => useOpenTool().loupe],
		[
			"Properties",
			() => {
				const layer = useStore(selectSelectedLoupe);
				if (!layer) throw new Error("expected a selected loupe");
				return useSelectedLoupeStyle(layer, current());
			},
		],
	] as const) {
		test(`can go back to a loupe's first border in ${name}`, async () => {
			actions.addLoupe(RECT, loupeStyleFor(defaultFocusSettings.loupe));
			const { result } = await renderHook(useControls);
			const { borderColor } = result.current.settings;
			await act(() => {
				result.current.change((now) => ({ ...now, borderColor: BLUE }));
				result.current.change((now) => ({ ...now, borderColor }));
			});
			expect(loupe()?.borderColor).toBe(borderColor);
		});
	}
});
