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
import { usePhotoDrop } from "../usePhotoDrop.web";

type Listener = (event: Event) => void;

const listeners = new Map<string, Set<Listener>>();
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

class FakeHTMLElement {}
class FakeHTMLInputElement extends FakeHTMLElement {}
class FakeHTMLTextAreaElement extends FakeHTMLElement {}

const fakeWindow = {
	addEventListener: jest.fn((type: string, listener: Listener) => {
		const set = listeners.get(type) ?? new Set<Listener>();
		set.add(listener);
		listeners.set(type, set);
	}),
	removeEventListener: jest.fn((type: string, listener: Listener) => {
		listeners.get(type)?.delete(listener);
	}),
};

function emit(type: string, event: unknown) {
	for (const listener of listeners.get(type) ?? []) {
		listener(event as Event);
	}
}

async function dispatchDrop(files: File[]) {
	const event = {
		target: null,
		dataTransfer: { types: ["Files"], files, dropEffect: "" },
		preventDefault: jest.fn(),
	};
	await act(async () => {
		emit("drop", event);
	});
	return event;
}

async function dispatchPaste(files: File[]) {
	const event = {
		target: null,
		clipboardData: { files },
		preventDefault: jest.fn(),
	};
	await act(async () => {
		emit("paste", event);
	});
	return event;
}

async function flush() {
	await act(async () => {
		await Promise.resolve();
		await Promise.resolve();
	});
}

const file = (name: string, type: string, contents = "x") =>
	new File([contents], name, { type });

const imageFiles = (count: number) =>
	Array.from({ length: count }, (_, index) =>
		file(`${index}.png`, "image/png"),
	);

let nextBlob = 0;

beforeEach(() => {
	listeners.clear();
	fakeWindow.addEventListener.mockClear();
	fakeWindow.removeEventListener.mockClear();
	nextBlob = 0;
	setGlobal("window", fakeWindow);
	setGlobal("HTMLElement", FakeHTMLElement);
	setGlobal("HTMLInputElement", FakeHTMLInputElement);
	setGlobal("HTMLTextAreaElement", FakeHTMLTextAreaElement);
	jest
		.spyOn(URL, "createObjectURL")
		.mockImplementation(() => `blob:${++nextBlob}`);
	jest.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterAll(() => {
	for (const [name, descriptor] of savedGlobals) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

describe("usePhotoDrop.web", () => {
	test("drops several images as blob URLs and revokes them after onPhotos settles", async () => {
		const onPhotos = jest.fn<(uris: string[]) => Promise<void>>(async () => {});
		await renderHook(() => usePhotoDrop({ enabled: true, onPhotos }));

		await dispatchDrop([
			file("a.png", "image/png"),
			file("b.jpg", "image/jpeg"),
			file("notes.txt", "text/plain"),
		]);

		expect(onPhotos.mock.calls).toEqual([[["blob:1", "blob:2"]]]);

		await flush();
		expect(jest.mocked(URL.revokeObjectURL).mock.calls).toEqual([
			["blob:1"],
			["blob:2"],
		]);
	});

	test("pastes several images and skips non-images", async () => {
		const onPhotos = jest.fn<(uris: string[]) => Promise<void>>(async () => {});
		await renderHook(() => usePhotoDrop({ enabled: true, onPhotos }));

		const event = await dispatchPaste([
			file("one.png", "image/png"),
			file("notes.txt", "text/plain"),
			file("two.jpg", "image/jpeg"),
		]);

		expect(event.preventDefault).toHaveBeenCalledTimes(1);
		expect(onPhotos.mock.calls).toEqual([[["blob:1", "blob:2"]]]);

		await flush();
		expect(jest.mocked(URL.revokeObjectURL).mock.calls).toEqual([
			["blob:1"],
			["blob:2"],
		]);
	});

	test("caps multi-drop and multi-paste at 12 images", async () => {
		const onPhotos = jest.fn<(uris: string[]) => Promise<void>>(async () => {});
		await renderHook(() => usePhotoDrop({ enabled: true, onPhotos }));

		await dispatchDrop(imageFiles(15));
		await flush();
		expect(onPhotos.mock.calls[0]?.[0]).toHaveLength(12);
		expect(onPhotos.mock.calls[0]?.[0]?.[11]).toBe("blob:12");

		onPhotos.mockClear();
		await dispatchPaste(imageFiles(14));
		await flush();
		expect(onPhotos.mock.calls[0]?.[0]).toHaveLength(12);
		expect(jest.mocked(URL.createObjectURL)).toHaveBeenCalledTimes(24);
		expect(jest.mocked(URL.revokeObjectURL)).toHaveBeenCalledTimes(24);
	});

	test("keeps onPhoto handling the first image for Home", async () => {
		const onPhoto = jest.fn<(uri: string) => Promise<void>>(async () => {});
		await renderHook(() => usePhotoDrop({ enabled: true, onPhoto }));

		await dispatchDrop([
			file("a.png", "image/png"),
			file("b.png", "image/png"),
		]);
		expect(onPhoto.mock.calls).toEqual([["blob:1"]]);

		await flush();
		expect(jest.mocked(URL.revokeObjectURL).mock.calls).toEqual([["blob:1"]]);
	});

	test("does not revoke URLs until the callback's promise settles", async () => {
		let settle: () => void = () => {};
		const onPhotos = jest.fn<(uris: string[]) => Promise<void>>(
			() =>
				new Promise<void>((resolve) => {
					settle = resolve;
				}),
		);
		await renderHook(() => usePhotoDrop({ enabled: true, onPhotos }));

		await dispatchDrop([file("a.png", "image/png")]);
		await flush();
		expect(jest.mocked(URL.revokeObjectURL)).not.toHaveBeenCalled();

		await act(async () => {
			settle();
			await Promise.resolve();
		});
		expect(jest.mocked(URL.revokeObjectURL).mock.calls).toEqual([["blob:1"]]);
	});

	test("preserves .tuck drops for onTuckFile instead of treating them as photos", async () => {
		const onPhoto = jest.fn<(uri: string) => Promise<void>>(async () => {});
		const onPhotos = jest.fn<(uris: string[]) => Promise<void>>(async () => {});
		const onTuckFile = jest.fn<(bytes: Uint8Array) => Promise<void>>(
			async () => {},
		);
		await renderHook(() =>
			usePhotoDrop({ enabled: true, onPhoto, onPhotos, onTuckFile }),
		);

		const event = await dispatchDrop([
			file("photo.png", "image/png"),
			file("Project.TUCK", "application/octet-stream", "bytes"),
		]);
		await flush();

		expect(event.preventDefault).toHaveBeenCalledTimes(1);
		expect(onTuckFile).toHaveBeenCalledTimes(1);
		const received = onTuckFile.mock.calls[0]?.[0];
		expect(Array.from(received ?? [])).toEqual(
			Array.from(new TextEncoder().encode("bytes")),
		);
		expect(onPhotos).not.toHaveBeenCalled();
		expect(onPhoto).not.toHaveBeenCalled();
		expect(jest.mocked(URL.createObjectURL)).not.toHaveBeenCalled();
	});

	test("passes drop client coordinates to onPhotos when present", async () => {
		const onPhotos = jest.fn<
			(
				uris: string[],
				point?: { clientX: number; clientY: number },
			) => Promise<void>
		>(async () => {});
		await renderHook(() => usePhotoDrop({ enabled: true, onPhotos }));

		await act(async () => {
			emit("drop", {
				target: null,
				clientX: 320,
				clientY: 240,
				dataTransfer: {
					types: ["Files"],
					files: [file("a.png", "image/png")],
					dropEffect: "",
				},
				preventDefault: jest.fn(),
			});
		});

		expect(onPhotos.mock.calls).toEqual([
			[["blob:1"], { clientX: 320, clientY: 240 }],
		]);
		await flush();
	});

	test("does not listen while disabled", async () => {
		const onPhotos = jest.fn<(uris: string[]) => Promise<void>>(async () => {});
		const { rerender } = await renderHook(
			({ enabled }: { enabled: boolean }) =>
				usePhotoDrop({ enabled, onPhotos }),
			{ initialProps: { enabled: false } },
		);
		expect(fakeWindow.addEventListener).not.toHaveBeenCalled();

		await rerender({ enabled: true });
		expect(fakeWindow.addEventListener).toHaveBeenCalledTimes(5);
	});
});
