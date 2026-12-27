/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	jest,
	test,
} from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { HiddenTextInputHandle } from "@tuck/skia-text-input";
import { Platform } from "react-native";
import { Skia, type SkTypefaceFontProvider } from "react-native-skia";
import { writePreference } from "@/platform/preferenceStore";
import { createBlankDocument } from "../../../document/document";
import { createShapeLayer } from "../../../layers/shape/shape";
import {
	createTextLayer,
	defaultTextStyle,
	textFontFamily,
	textFonts,
	textFontWeights,
} from "../../../layers/text/text";
import { useStore } from "../../../store";
import { useTextTool } from "../useTextTool";

let mockProvider: SkTypefaceFontProvider;

jest.mock("../../../render/fonts", () => ({
	getFontProvider: () => mockProvider,
}));

type Listener = (event: Record<string, unknown>) => void;

function makeFakeWindow() {
	const capture = new Map<string, Set<Listener>>();
	return {
		matchMedia: () => ({ matches: false }),
		addEventListener(
			type: string,
			listener: Listener,
			options?: boolean | AddEventListenerOptions,
		) {
			const isCap =
				typeof options === "boolean" ? options : Boolean(options?.capture);
			if (!isCap) return;
			const set = capture.get(type) ?? new Set<Listener>();
			set.add(listener);
			capture.set(type, set);
		},
		removeEventListener(
			type: string,
			listener: Listener,
			options?: boolean | AddEventListenerOptions,
		) {
			const isCap =
				typeof options === "boolean" ? options : Boolean(options?.capture);
			if (!isCap) return;
			capture.get(type)?.delete(listener);
		},
		dispatch(type: string, event: Record<string, unknown>) {
			for (const listener of [...(capture.get(type) ?? [])]) {
				listener(event);
			}
		},
	};
}

const originalOS = Platform.OS;
const savedWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
let fakeWindow = makeFakeWindow();

function setPlatform(os: typeof Platform.OS) {
	Object.defineProperty(Platform, "OS", {
		value: os,
		configurable: true,
		writable: true,
	});
}

beforeAll(() => {
	const data = Skia.Data.fromBytes(
		new Uint8Array(
			readFileSync(
				resolve(__dirname, "../../../../../assets/fonts/Inter-Regular.ttf"),
			),
		),
	);
	const typeface = Skia.Typeface.MakeFromData(data);
	assert.ok(typeface);
	mockProvider = Skia.TypefaceFontProvider.Make();
	for (const font of textFonts) {
		for (const weight of textFontWeights) {
			mockProvider.registerFont(typeface, textFontFamily(font, weight));
		}
	}
});

beforeEach(() => {
	writePreference("textStyle", undefined);
	fakeWindow = makeFakeWindow();
	setPlatform("web");
	Object.defineProperty(globalThis, "window", {
		value: fakeWindow,
		configurable: true,
		writable: true,
	});
});

afterAll(() => {
	setPlatform(originalOS);
	if (savedWindow) Object.defineProperty(globalThis, "window", savedWindow);
	else Reflect.deleteProperty(globalThis, "window");
});

function makeInputHandle() {
	const focus = jest.fn();
	const handle: HiddenTextInputHandle = {
		focus,
		blur: jest.fn(),
		select: jest.fn(),
		selectAll: jest.fn(),
		applyEdit: jest.fn(),
		isFocused: () => true,
		getSelection: () => ({ start: 0, end: 0 }),
	};
	return { handle, focus };
}

function makeTextDocument() {
	const base = createBlankDocument(1000, 1000, "#FFFFFF");
	const textLayer = createTextLayer(base, "Hello world", defaultTextStyle);
	const shapeLayer = createShapeLayer(
		"rectangle",
		{ x: 500, y: 500, rotation: 0, width: 200, height: 100 },
		{
			color: "#000000",
			strokeWidth: 4,
			fillMode: "filled",
		},
	);
	const document = { ...base, layers: [textLayer, shapeLayer] };
	useStore.getState().actions.openDocument(document, null);
	return { document, textLayer, shapeLayer };
}

const mockView = {
	zoomToArea: jest.fn(),
	fit: jest.fn(),
	visibleArea: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
};

describe("useTextTool web focus preservation", () => {
	test("keeps focus on keyboard-operated controls while refocusing after pointer clicks", async () => {
		const { document, textLayer } = makeTextDocument();
		const { result, unmount } = await renderHook(() =>
			useTextTool({
				document,
				close: jest.fn(),
				view: mockView,
				initialTextEdit: { layerId: textLayer.id },
			}),
		);
		const { handle, focus } = makeInputHandle();
		(
			result.current.inputRef as { current: HiddenTextInputHandle | null }
		).current = handle;

		// Keyboard arrow presses on a slider must not steal focus back to HiddenTextInput.
		fakeWindow.dispatch("keydown", { key: "ArrowRight" });
		await act(() => result.current.style({ lineHeight: 1.25 }));
		await act(() => result.current.style({ lineHeight: 1.3 }));
		await act(() => result.current.style({ letterSpacing: 0.05 }));
		await act(() => result.current.openPicker("color"));
		await act(() => result.current.closePicker());
		expect(focus).not.toHaveBeenCalled();
		expect(result.current.edit.target.kind).toBe("text");
		if (result.current.edit.target.kind === "text") {
			expect(result.current.edit.target.layer.lineHeight).toBe(1.3);
			expect(result.current.edit.target.layer.letterSpacing).toBe(0.05);
		}

		// Mouse click on a style control refocuses HiddenTextInput so typing continues at the caret.
		fakeWindow.dispatch("pointerdown", {
			target: { tagName: "DIV", closest: () => null },
		});
		await act(() => result.current.style({ fontWeight: "bold" }));
		expect(focus).toHaveBeenCalledTimes(1);

		await act(() => result.current.openPicker("color"));
		await act(() => result.current.closePicker());
		expect(focus).toHaveBeenCalledTimes(3);

		// Pointer click into an editable field (e.g. HexField) does not yank focus away.
		fakeWindow.dispatch("pointerdown", { target: { tagName: "INPUT" } });
		await act(() => result.current.style({ color: "#FF3B30" }));
		expect(focus).toHaveBeenCalledTimes(3);

		await unmount();
	});

	test("applies the same keyboard vs pointer focus rule to shape label style updates", async () => {
		const { document, shapeLayer } = makeTextDocument();
		const { result, unmount } = await renderHook(() =>
			useTextTool({
				document,
				close: jest.fn(),
				view: mockView,
				initialTextEdit: { layerId: shapeLayer.id },
			}),
		);
		const { handle, focus } = makeInputHandle();
		(
			result.current.inputRef as { current: HiddenTextInputHandle | null }
		).current = handle;

		// ArrowUp in numeric size field or ArrowRight on size slider keeps focus on the control.
		fakeWindow.dispatch("keydown", { key: "ArrowUp" });
		await act(() => result.current.styleShapeLabel({ fontSize: 26 }));
		await act(() => result.current.styleShapeLabel({ fontSize: 28 }));
		expect(focus).not.toHaveBeenCalled();

		// Clicking Alignment with the mouse returns focus to the hidden text input.
		fakeWindow.dispatch("pointerdown", {
			target: { tagName: "DIV", closest: () => null },
		});
		await act(() => result.current.styleShapeLabel({ align: "left" }));
		expect(focus).toHaveBeenCalledTimes(1);

		await unmount();
	});

	test("never calls inputRef.focus on native style updates", async () => {
		setPlatform("ios");
		const { document, textLayer } = makeTextDocument();
		const { result, unmount } = await renderHook(() =>
			useTextTool({
				document,
				close: jest.fn(),
				view: mockView,
				initialTextEdit: { layerId: textLayer.id },
			}),
		);
		const { handle, focus } = makeInputHandle();
		(
			result.current.inputRef as { current: HiddenTextInputHandle | null }
		).current = handle;

		await act(() => result.current.style({ fontWeight: "bold" }));
		await act(() => result.current.openPicker("color"));
		await act(() => result.current.closePicker());
		expect(focus).not.toHaveBeenCalled();

		await unmount();
	});
});
