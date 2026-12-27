/// <reference types="node" />
import {
	afterAll,
	beforeEach,
	describe,
	expect,
	jest,
	test,
} from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import type { ReactNode } from "react";
import type { ViewInstance } from "react-native";

type FakeElement = {
	isConnected: boolean;
	focus: jest.Mock;
	getBoundingClientRect: () => DOMRect;
	querySelectorAll: (selector: string) => FakeElement[];
	contains: (node: unknown) => boolean;
	addEventListener?: ReturnType<typeof makeRegistry>["addEventListener"];
	removeEventListener?: ReturnType<typeof makeRegistry>["removeEventListener"];
};

type RefTarget = { current: FakeElement | null };

let mockLayerEl: FakeElement | null = null;
let mockCardEl: FakeElement | null = null;

jest.mock("react-dom", () => ({
	createPortal: (children: ReactNode) => children,
}));

jest.mock("react-native", () => {
	const React = require("react");
	const actual = jest.requireActual("react-native") as Record<string, unknown>;
	const MockView = React.forwardRef(
		(
			props: { role?: string; children?: ReactNode },
			ref: ((v: unknown) => void) | RefTarget | null,
		) => {
			const assigned = React.useRef(null) as { current: FakeElement | null };
			if (assigned.current === null) {
				assigned.current = props.role === "dialog" ? mockCardEl : mockLayerEl;
			}
			React.useImperativeHandle(ref, () => assigned.current);
			return React.createElement(actual.View, props, props.children);
		},
	);
	return new Proxy(actual, {
		get(target, prop, receiver) {
			if (prop === "View") return MockView;
			return Reflect.get(target, prop, receiver);
		},
	});
});

import { Popover } from "../Popover.web";

type Listener = (event: FakeKeyEvent) => void;
type FakeKeyEvent = {
	key: string;
	shiftKey?: boolean;
	repeat?: boolean;
	isComposing?: boolean;
	keyCode?: number;
	target: unknown;
	defaultPrevented: boolean;
	propagationStopped: boolean;
	preventDefault: () => void;
	stopPropagation: () => void;
};

const savedGlobals = new Map<string, PropertyDescriptor | undefined>();
function setGlobal(name: string, value: unknown) {
	if (!savedGlobals.has(name)) {
		savedGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	}
	Object.defineProperty(globalThis, name, {
		value,
		configurable: true,
		writable: true,
	});
}

function makeRegistry() {
	const capture = new Map<string, Set<Listener>>();
	const bubble = new Map<string, Set<Listener>>();
	const bucket = (useCapture?: boolean | AddEventListenerOptions) => {
		const isCap =
			typeof useCapture === "boolean"
				? useCapture
				: Boolean(useCapture?.capture);
		return isCap ? capture : bubble;
	};
	return {
		capture,
		bubble,
		addEventListener(
			type: string,
			listener: Listener,
			options?: boolean | AddEventListenerOptions,
		) {
			const map = bucket(options);
			const set = map.get(type) ?? new Set<Listener>();
			set.add(listener);
			map.set(type, set);
		},
		removeEventListener(
			type: string,
			listener: Listener,
			options?: boolean | AddEventListenerOptions,
		) {
			bucket(options).get(type)?.delete(listener);
		},
	};
}

let activeElement: FakeElement | null = null;
let fakeWindowReg = makeRegistry();
let fakeDocumentReg = makeRegistry();
let fakeBodyReg = makeRegistry();
let fakeBody: FakeElement;

function makeEl(
	contained: () => FakeElement[] = () => [],
	queryFocusables: () => FakeElement[] = () => [],
): FakeElement {
	const el: FakeElement = {
		isConnected: true,
		focus: jest.fn(() => {
			activeElement = el;
		}),
		getBoundingClientRect: () =>
			({ left: 10, top: 10, width: 100, height: 40 }) as DOMRect,
		querySelectorAll: () => queryFocusables(),
		contains: (node) =>
			node === el || contained().includes(node as FakeElement),
	};
	return el;
}

function makeKeyEvent(
	key: string,
	overrides: Partial<FakeKeyEvent> = {},
): FakeKeyEvent {
	const event: FakeKeyEvent = {
		key,
		target: fakeBody,
		defaultPrevented: false,
		propagationStopped: false,
		preventDefault() {
			event.defaultPrevented = true;
		},
		stopPropagation() {
			event.propagationStopped = true;
		},
		...overrides,
	};
	return event;
}

function dispatchKey(
	type: "keydown" | "keyup",
	key: string,
	overrides: Partial<FakeKeyEvent> = {},
	reactBodyHandler?: (event: FakeKeyEvent) => void,
) {
	const event = makeKeyEvent(key, overrides);
	for (const listener of [...(fakeWindowReg.capture.get(type) ?? [])]) {
		listener(event);
		if (event.propagationStopped) return event;
	}
	// React's delegated listener sits on document.body ahead of useEffect listeners.
	// Calling event.stopPropagation() there stops bubbling above body, not other
	// listeners registered on document.body itself.
	reactBodyHandler?.(event);
	for (const listener of [...(fakeBodyReg.bubble.get(type) ?? [])]) {
		listener(event);
	}
	if (event.propagationStopped) return event;
	for (const listener of [...(fakeDocumentReg.bubble.get(type) ?? [])]) {
		listener(event);
	}
	if (event.propagationStopped) return event;
	for (const listener of [...(fakeWindowReg.bubble.get(type) ?? [])]) {
		listener(event);
	}
	return event;
}

function createPopoverDom() {
	const first = makeEl();
	const second = makeEl();
	const focusables = [first, second];
	const card = makeEl(
		() => focusables,
		() => focusables,
	);
	const layer = makeEl(() => [card, ...focusables]);
	const anchor = makeEl();
	return { anchor, layer, card, first, second };
}

beforeEach(() => {
	fakeWindowReg = makeRegistry();
	fakeDocumentReg = makeRegistry();
	fakeBodyReg = makeRegistry();
	fakeBody = {
		...makeEl(),
		addEventListener: fakeBodyReg.addEventListener,
		removeEventListener: fakeBodyReg.removeEventListener,
	};
	activeElement = fakeBody;
	mockLayerEl = null;
	mockCardEl = null;

	const fakeWindow = {
		innerWidth: 1280,
		innerHeight: 800,
		matchMedia: () => ({ matches: true }),
		addEventListener: fakeWindowReg.addEventListener,
		removeEventListener: fakeWindowReg.removeEventListener,
	};
	const fakeDocument = {
		body: fakeBody,
		get activeElement() {
			return activeElement;
		},
		addEventListener: fakeDocumentReg.addEventListener,
		removeEventListener: fakeDocumentReg.removeEventListener,
	};
	setGlobal("window", fakeWindow);
	setGlobal("document", fakeDocument);
	setGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
		cb(0);
		return 1;
	});
	setGlobal("cancelAnimationFrame", () => {});
});

afterAll(() => {
	for (const [name, descriptor] of savedGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

describe("Popover.web keyboard handling", () => {
	test("lets an inner control handle Escape first, keeps focus inside, and closes on the second Escape", async () => {
		const dom = createPopoverDom();
		mockLayerEl = dom.layer;
		mockCardEl = dom.card;
		const onClose = jest.fn();
		const windowShortcut = jest.fn();
		fakeWindowReg.addEventListener("keydown", windowShortcut);

		const { rerender } = await render(
			<Popover
				anchor={{ current: dom.anchor as unknown as ViewInstance }}
				open
				label="Kits"
				onClose={onClose}
			>
				{null}
			</Popover>,
		);

		expect(activeElement).toBe(dom.first);

		// First Escape: RNW TextInput calls both stopPropagation() and preventDefault(),
		// and blurs to body. Popover's body listener still runs and restores focus to card.
		const first = dispatchKey(
			"keydown",
			"Escape",
			{ target: dom.first },
			(e) => {
				e.stopPropagation();
				e.preventDefault();
				activeElement = fakeBody;
			},
		);
		expect(onClose).not.toHaveBeenCalled();
		expect(first.propagationStopped).toBe(true);
		expect(windowShortcut).not.toHaveBeenCalled();
		expect(dom.card.contains(activeElement)).toBe(true);

		// Tab stays trapped inside the popover after the inner cancel.
		const tab = dispatchKey("keydown", "Tab", { target: activeElement });
		expect(tab.defaultPrevented).toBe(true);
		expect(activeElement).toBe(dom.first);
		expect(windowShortcut).not.toHaveBeenCalled();

		// Second Escape: no inner control handles it, so the popover closes.
		const second = dispatchKey("keydown", "Escape", { target: dom.first });
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(second.defaultPrevented).toBe(true);
		expect(second.propagationStopped).toBe(true);
		expect(windowShortcut).not.toHaveBeenCalled();

		// Closing restores focus to the anchor button.
		await act(async () => {
			await rerender(
				<Popover
					anchor={{ current: dom.anchor as unknown as ViewInstance }}
					open={false}
					label="Kits"
					onClose={onClose}
				>
					{null}
				</Popover>,
			);
		});
		expect(activeElement).toBe(dom.anchor);
	});

	test("does not close on an IME composition Escape and blocks window shortcuts", async () => {
		const dom = createPopoverDom();
		mockLayerEl = dom.layer;
		mockCardEl = dom.card;
		const onClose = jest.fn();
		const windowShortcut = jest.fn();
		fakeWindowReg.addEventListener("keydown", windowShortcut);

		await render(
			<Popover
				anchor={{ current: dom.anchor as unknown as ViewInstance }}
				open
				label="Kits"
				onClose={onClose}
			>
				{null}
			</Popover>,
		);

		for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
			const event = dispatchKey("keydown", "Escape", {
				target: dom.first,
				...ime,
			});
			expect(onClose).not.toHaveBeenCalled();
			expect(event.defaultPrevented).toBe(false);
			expect(event.propagationStopped).toBe(true);
			expect(windowShortcut).not.toHaveBeenCalled();
		}
	});

	test("closes nested popovers topmost-first and swallows the matching Escape keyup", async () => {
		const outer = createPopoverDom();
		const inner = createPopoverDom();
		const closeOuter = jest.fn();
		const closeInner = jest.fn();
		const dialogKeyUp = jest.fn();
		fakeDocumentReg.addEventListener("keyup", dialogKeyUp);

		mockLayerEl = outer.layer;
		mockCardEl = outer.card;
		const { rerender } = await render(
			<>
				<Popover
					anchor={{ current: outer.anchor as unknown as ViewInstance }}
					open
					label="Outer"
					onClose={closeOuter}
				>
					{null}
				</Popover>
				<Popover
					anchor={{ current: inner.anchor as unknown as ViewInstance }}
					open={false}
					label="Inner"
					onClose={closeInner}
				>
					{null}
				</Popover>
			</>,
		);

		mockLayerEl = inner.layer;
		mockCardEl = inner.card;
		await rerender(
			<>
				<Popover
					anchor={{ current: outer.anchor as unknown as ViewInstance }}
					open
					label="Outer"
					onClose={closeOuter}
				>
					{null}
				</Popover>
				<Popover
					anchor={{ current: inner.anchor as unknown as ViewInstance }}
					open
					label="Inner"
					onClose={closeInner}
				>
					{null}
				</Popover>
			</>,
		);

		dispatchKey("keydown", "Escape", { target: inner.first });
		expect(closeInner).toHaveBeenCalledTimes(1);
		expect(closeOuter).not.toHaveBeenCalled();

		// Releasing Escape does not leak to an underlying RNW Modal's keyup listener.
		dispatchKey("keyup", "Escape", { target: inner.first });
		expect(dialogKeyUp).not.toHaveBeenCalled();

		// Unmount inner; next Escape closes outer.
		await rerender(
			<>
				<Popover
					anchor={{ current: outer.anchor as unknown as ViewInstance }}
					open
					label="Outer"
					onClose={closeOuter}
				>
					{null}
				</Popover>
				<Popover
					anchor={{ current: inner.anchor as unknown as ViewInstance }}
					open={false}
					label="Inner"
					onClose={closeInner}
				>
					{null}
				</Popover>
			</>,
		);
		dispatchKey("keydown", "Escape", { target: outer.first });
		expect(closeOuter).toHaveBeenCalledTimes(1);
	});

	test("closes on Escape from a TextInput that stops propagation without preventing default", async () => {
		const dom = createPopoverDom();
		mockLayerEl = dom.layer;
		mockCardEl = dom.card;
		const onClose = jest.fn();
		const windowShortcut = jest.fn();
		fakeWindowReg.addEventListener("keydown", windowShortcut);

		await render(
			<Popover
				anchor={{ current: dom.anchor as unknown as ViewInstance }}
				open
				label="Plain"
				onClose={onClose}
			>
				{null}
			</Popover>,
		);

		dispatchKey("keydown", "Escape", { target: dom.first }, (e) => {
			e.stopPropagation();
		});
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(windowShortcut).not.toHaveBeenCalled();
	});

	test("closes on Escape from outside the popover layer before reaching underlying inputs", async () => {
		const dom = createPopoverDom();
		const outsideTextarea = makeEl();
		mockLayerEl = dom.layer;
		mockCardEl = dom.card;
		const onClose = jest.fn();
		const textareaEscape = jest.fn();
		const windowShortcut = jest.fn();
		fakeWindowReg.addEventListener("keydown", windowShortcut);

		await render(
			<Popover
				anchor={{ current: dom.anchor as unknown as ViewInstance }}
				open
				label="Text effects"
				onClose={onClose}
			>
				{null}
			</Popover>,
		);

		// IME composition Escape outside the popover reaches the textarea and leaves the popover open.
		dispatchKey(
			"keydown",
			"Escape",
			{ target: outsideTextarea, isComposing: true },
			textareaEscape,
		);
		expect(onClose).not.toHaveBeenCalled();
		expect(textareaEscape).toHaveBeenCalledTimes(1);
		expect(windowShortcut).not.toHaveBeenCalled();
		textareaEscape.mockClear();

		// Escape targeting an alert/modal above the popover yields to that modal.
		const alertButton = {
			...makeEl(),
			closest: () => ({ role: "alertdialog" }),
		};
		const modalHandler = jest.fn((e: FakeKeyEvent) => {
			e.preventDefault();
			e.stopPropagation();
		});
		dispatchKey("keydown", "Escape", { target: alertButton }, modalHandler);
		expect(onClose).not.toHaveBeenCalled();
		expect(modalHandler).toHaveBeenCalledTimes(1);

		// Plain Escape from a focused hidden textarea closes the popover first,
		// before the textarea's own Escape handler can end text editing.
		const escapeEvent = dispatchKey(
			"keydown",
			"Escape",
			{ target: outsideTextarea },
			textareaEscape,
		);
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(escapeEvent.defaultPrevented).toBe(true);
		expect(escapeEvent.propagationStopped).toBe(true);
		expect(textareaEscape).not.toHaveBeenCalled();
		expect(windowShortcut).not.toHaveBeenCalled();
	});
});
