/// <reference types="node" />
import {
	afterAll,
	beforeEach,
	describe,
	expect,
	jest,
	test,
} from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { Platform, type ViewInstance } from "react-native";
import {
	isEditableElement,
	isKeyboardModality,
	shouldRefocusTextInput,
	useKeepTextFocus,
	useTrackWebInputModality,
} from "../webFocus";

type Listener = (event: Record<string, unknown>) => void;

function makeTarget() {
	const capture = new Map<string, Set<Listener>>();
	return {
		capture,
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
const savedDocument = Object.getOwnPropertyDescriptor(globalThis, "document");

let fakeWindow: ReturnType<typeof makeTarget>;
let activeElement: unknown = null;

function setPlatform(os: typeof Platform.OS) {
	Object.defineProperty(Platform, "OS", {
		value: os,
		configurable: true,
		writable: true,
	});
}

beforeEach(() => {
	fakeWindow = makeTarget();
	activeElement = null;
	setPlatform("web");
	Object.defineProperty(globalThis, "window", {
		value: fakeWindow,
		configurable: true,
		writable: true,
	});
	Object.defineProperty(globalThis, "document", {
		value: {
			get activeElement() {
				return activeElement;
			},
		},
		configurable: true,
		writable: true,
	});
});

afterAll(() => {
	setPlatform(originalOS);
	if (savedWindow) Object.defineProperty(globalThis, "window", savedWindow);
	else Reflect.deleteProperty(globalThis, "window");
	if (savedDocument) {
		Object.defineProperty(globalThis, "document", savedDocument);
	} else {
		Reflect.deleteProperty(globalThis, "document");
	}
});

describe("isEditableElement", () => {
	test("recognizes inputs, textareas, selects, contentEditable, and their descendants", () => {
		expect(
			isEditableElement({ tagName: "INPUT" } as unknown as EventTarget),
		).toBe(true);
		expect(
			isEditableElement({ tagName: "textarea" } as unknown as EventTarget),
		).toBe(true);
		expect(
			isEditableElement({ tagName: "SELECT" } as unknown as EventTarget),
		).toBe(true);
		expect(
			isEditableElement({
				tagName: "DIV",
				isContentEditable: true,
			} as unknown as EventTarget),
		).toBe(true);
		expect(
			isEditableElement({
				tagName: "SPAN",
				closest: () => ({ tagName: "INPUT" }),
			} as unknown as EventTarget),
		).toBe(true);
		expect(
			isEditableElement({
				tagName: "DIV",
				closest: () => null,
			} as unknown as EventTarget),
		).toBe(false);
		expect(isEditableElement(null)).toBe(false);
	});
});

describe("useTrackWebInputModality", () => {
	test("distinguishes keyboard operation from pointer clicks and editable targets", async () => {
		const { unmount } = await renderHook(() => useTrackWebInputModality());

		expect(shouldRefocusTextInput()).toBe(true);
		expect(isKeyboardModality()).toBe(false);

		// Pure modifiers during a mouse drag keep pointer modality.
		fakeWindow.dispatch("keydown", { key: "Shift" });
		expect(shouldRefocusTextInput()).toBe(true);
		expect(isKeyboardModality()).toBe(false);

		// Keyboard navigation or activation switches to keyboard modality.
		fakeWindow.dispatch("keydown", { key: "ArrowRight" });
		expect(shouldRefocusTextInput()).toBe(false);
		expect(isKeyboardModality()).toBe(true);

		// Clicking a non-editable control switches back to pointer modality.
		fakeWindow.dispatch("pointerdown", {
			target: { tagName: "DIV", closest: () => null },
		});
		expect(shouldRefocusTextInput()).toBe(true);
		expect(isKeyboardModality()).toBe(false);

		// Clicking an editable field keeps focus on that field.
		fakeWindow.dispatch("pointerdown", { target: { tagName: "INPUT" } });
		expect(shouldRefocusTextInput()).toBe(false);
		expect(isKeyboardModality()).toBe(false);

		// Touching a slider returns to refocusing the text input.
		fakeWindow.dispatch("touchstart", {
			target: { tagName: "DIV", closest: () => null },
		});
		expect(shouldRefocusTextInput()).toBe(true);

		await act(async () => {
			await unmount();
		});
		expect(fakeWindow.capture.get("keydown")?.size ?? 0).toBe(0);
		expect(fakeWindow.capture.get("pointerdown")?.size ?? 0).toBe(0);
	});

	test("is a no-op on native platforms", async () => {
		setPlatform("ios");
		const { unmount } = await renderHook(() => useTrackWebInputModality());
		expect(shouldRefocusTextInput()).toBe(false);
		expect(isKeyboardModality()).toBe(false);
		expect(fakeWindow.capture.size).toBe(0);
		await unmount();
	});
});

describe("useKeepTextFocus", () => {
	test("prevents mousedown default on non-editable targets but allows focusing and leaving editable fields", async () => {
		const input = { tagName: "INPUT" };
		const button = { tagName: "DIV", closest: () => null };
		const container = {
			...makeTarget(),
			contains: (node: unknown) => node === input || node === button,
		};
		const ref = { current: container as unknown as ViewInstance };
		const { unmount } = await renderHook(() => useKeepTextFocus(ref, true));

		// Pressing a non-editable control while HiddenTextInput (outside container) is focused holds focus.
		activeElement = { tagName: "TEXTAREA" };
		const onButton = { target: button, preventDefault: jest.fn() };
		container.dispatch("mousedown", onButton);
		expect(onButton.preventDefault).toHaveBeenCalledTimes(1);

		// Clicking an editable input inside the container lets it receive focus.
		const onInput = { target: input, preventDefault: jest.fn() };
		container.dispatch("mousedown", onInput);
		expect(onInput.preventDefault).not.toHaveBeenCalled();

		// Clicking a non-editable control while an input inside the container is focused lets the input blur and commit.
		activeElement = input;
		const leaveInput = { target: button, preventDefault: jest.fn() };
		container.dispatch("mousedown", leaveInput);
		expect(leaveInput.preventDefault).not.toHaveBeenCalled();

		await unmount();
		expect(container.capture.get("mousedown")?.size ?? 0).toBe(0);
	});

	test("does not attach listeners on native platforms", async () => {
		setPlatform("android");
		const container = { ...makeTarget(), contains: () => false };
		const ref = { current: container as unknown as ViewInstance };
		const { unmount } = await renderHook(() => useKeepTextFocus(ref, true));
		expect(container.capture.size).toBe(0);
		await unmount();
	});
});
