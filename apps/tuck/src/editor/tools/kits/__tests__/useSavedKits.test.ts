import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import {
	createRedactionBox,
	THUMBNAIL_DRAWING_VERSION,
} from "../../../layers/redaction/redaction";
import {
	listKits,
	loadKitPayload,
	removeKit,
	renameKit,
} from "../../../savedKits/kitStorage";
import type { SavedKit, SavedKitPayload } from "../../../savedKits/savedKits";
import { onKitSaved } from "../../../savedKits/saveKit";
import { useSavedKits } from "../useSavedKits";

jest.mock("../../../savedKits/kitStorage", () => ({
	listKits: jest.fn(),
	loadKitPayload: jest.fn(),
	removeKit: jest.fn(),
	renameKit: jest.fn(),
}));
jest.mock("../../../savedKits/saveKit", () => ({
	insertSavedKit: jest.fn(),
	onKitSaved: jest.fn(),
}));

const listMock = jest.mocked(listKits);
const loadMock = jest.mocked(loadKitPayload);
const savedMock = jest.mocked(onKitSaved);

const thumbnail = "data:image/png;base64,AAAA";

const kit = (id: string, overrides: Partial<SavedKit> = {}): SavedKit => ({
	id,
	name: id,
	width: 100,
	height: 50,
	layerCount: 1,
	usedAt: 1,
	thumbnail,
	...overrides,
});

const payload = (redacted: boolean): SavedKitPayload => ({
	version: 1,
	layers: redacted
		? [
				createRedactionBox(
					{ x: 0, y: 0, width: 10, height: 10 },
					{ type: "solid", color: "#000000" },
				),
			]
		: [],
	groups: [],
	assets: [],
});

function deferred<T>() {
	let resolve: (value: T) => void = () => {};
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

async function load(...kits: SavedKit[]) {
	listMock.mockResolvedValue(kits);
	const { result } = await renderHook(() => useSavedKits());
	return result;
}

const shown = (result: Awaited<ReturnType<typeof load>>) =>
	result.current.kits?.map(({ id, name, thumbnail }) => ({
		id,
		name,
		thumbnail,
	}));

beforeEach(() => {
	jest.clearAllMocks();
	savedMock.mockReturnValue(() => {});
	jest.mocked(renameKit).mockResolvedValue();
	jest.mocked(removeKit).mockResolvedValue();
});

describe("useSavedKits thumbnails", () => {
	test("never shows an old one of a kit with a redaction", async () => {
		const pending = deferred<SavedKitPayload>();
		loadMock.mockReturnValue(pending.promise);
		const result = await load(kit("kit-a"));
		expect(shown(result)?.[0].thumbnail).toBeUndefined();
		await act(async () => pending.resolve(payload(true)));
		expect(shown(result)?.[0].thumbnail).toBeUndefined();
	});

	test("gives back an old one when nothing is redacted", async () => {
		const pending = deferred<SavedKitPayload>();
		loadMock.mockReturnValue(pending.promise);
		const result = await load(kit("kit-a"));
		expect(shown(result)?.[0].thumbnail).toBeUndefined();
		await act(async () => pending.resolve(payload(false)));
		expect(shown(result)?.[0].thumbnail).toBe(thumbnail);
	});

	test("shows a current one without reading its kit, nor one with none", async () => {
		const result = await load(
			kit("kit-a", { drawingVersion: THUMBNAIL_DRAWING_VERSION }),
			kit("kit-b", { thumbnail: undefined }),
		);
		expect(shown(result)?.[0].thumbnail).toBe(thumbnail);
		expect(loadMock).not.toHaveBeenCalled();
	});

	test("leaves it out when the kit can't be read", async () => {
		loadMock.mockRejectedValue(new Error("This kit is missing."));
		const result = await load(kit("kit-a"));
		expect(shown(result)?.[0].thumbnail).toBeUndefined();
		expect(result.current.error).toBeNull();
	});

	test("keeps what changes while kits are being read", async () => {
		const pending = deferred<SavedKitPayload>();
		loadMock.mockReturnValue(pending.promise);
		let save: (saved: SavedKit) => void = () => {};
		savedMock.mockImplementation((listener) => {
			save = listener;
			return () => {};
		});
		const result = await load(kit("kit-a"), kit("kit-b"));
		await act(async () => {
			await result.current.rename("kit-a", "Renamed");
			await result.current.remove("kit-b");
			save(kit("kit-c", { drawingVersion: THUMBNAIL_DRAWING_VERSION }));
		});
		await act(async () => pending.resolve(payload(false)));
		expect(shown(result)).toEqual([
			{ id: "kit-c", name: "kit-c", thumbnail },
			{ id: "kit-a", name: "Renamed", thumbnail },
		]);
	});
});
