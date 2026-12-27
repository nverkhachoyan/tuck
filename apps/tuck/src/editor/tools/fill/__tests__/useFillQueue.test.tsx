import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { createDocumentFromImage } from "@/editor/document/document";
import { neutralAdjustments } from "@/editor/layers/image/adjustments";
import type { ImageLayer } from "@/editor/layers/image/image";
import { useStore } from "@/editor/store";
import { selectCanRedo, selectCanUndo } from "@/editor/store/selectors";
import { type FillMark, fillMark } from "../fillBrush";
import { type FillFiles, fillFiles } from "../fillSelection";
import { useFillQueue } from "../useFillQueue";

jest.mock("@/ui/overlays/showAlert");
jest.mock("../fillSelection", () => ({
	drawCutPixels: async () => new Uint8Array(),
	fillFiles: jest.fn(),
	NothingToFillFrom: class extends Error {},
}));
jest.mock("../../../detection/subjectDetection", () => ({
	closeHoleFiller: () => {},
	findBoxedObject: async () => null,
	prepareObjectSelection: () => {},
	releaseObjectSelection: () => {},
	settleObjectSelection: () => {},
	withHoleFiller: (use: (paint: unknown) => unknown) => use(null),
}));
jest.mock("../../../render/decodedImages", () => ({
	decodedImages: {
		acquire: () => ({ decoded: Promise.resolve(), release: () => {} }),
	},
}));

const EMPTY = "file:///empty.png";
const SELECTION = "file:///selection.png";
const CUT = "file:///cut.png";
const REVEALED = "file:///revealed.png";
const brighter = { ...neutralAdjustments, brightness: 0.3 };

const { actions } = useStore.getState();
const image = () => useStore.getState().document?.layers[0] as ImageLayer;
const heals = () => image().fills?.map(({ uri }) => uri) ?? [];
const canUndo = () => selectCanUndo(useStore.getState());
const canRedo = () => selectCanRedo(useStore.getState());

let finishFills: ((files: FillFiles) => void)[] = [];

beforeEach(() => {
	finishFills = [];
	jest.mocked(fillFiles).mockImplementation(
		() =>
			new Promise((resolve) => {
				finishFills.push(resolve);
			}),
	);
	actions.openDocument(
		createDocumentFromImage("file:///photo.jpg", 400, 200, true),
		"project",
	);
});

const markAt = (x: number) =>
	fillMark(image(), {
		type: "pen",
		width: 10,
		points: [x, 100, x + 10, 100],
	}) as FillMark;

/** Brushes Heal at each of `at`, far enough apart to be filled one by one. */
async function startHeals(...at: number[]) {
	const { result } = await renderHook(() => useFillQueue(async (uri) => uri));
	await act(async () => {
		for (const x of at) result.current.enqueue(markAt(x));
	});
	const finishHeal = async (index: number, mask?: string) => {
		await waitFor(() => expect(finishFills).toHaveLength(index + 1));
		await act(async () =>
			finishFills[index]({
				fill: { uri: `heal-${index}`, x: 0, y: 0, width: 10, height: 10 },
				mask,
			}),
		);
		await waitFor(() =>
			expect(result.current.marks).toHaveLength(at.length - index - 1),
		);
	};
	return { result, finishHeal };
}

// As Cut does, which starts an uncut photo with nothing selected.
function openCut() {
	actions.beginToolSession(true);
	if (image().mask === undefined) actions.setMask(image().id, EMPTY);
	actions.startToolSessionHere();
}

const select = (mask = SELECTION) => actions.setMask(image().id, mask);

describe("a heal that finishes while Cut is open", () => {
	test("stays when Cut is canceled, and is one undo step", async () => {
		const { result, finishHeal } = await startHeals(100);
		openCut();
		await finishHeal(0);

		expect(result.current.announcement).toBe("Healed");
		expect(image().mask).toBe(EMPTY);
		expect(heals()).toEqual(["heal-0"]);
		expect(canUndo()).toBe(false);

		actions.cancelToolSession();
		expect(image().mask).toBeUndefined();
		expect(heals()).toEqual(["heal-0"]);
		expect(canUndo()).toBe(true);
		actions.undo();
		expect(heals()).toEqual([]);
		expect(canUndo()).toBe(false);
		actions.redo();
		expect(heals()).toEqual(["heal-0"]);
	});

	test("is an undo step before the cutout that Cut keeps", async () => {
		const { finishHeal } = await startHeals(100);
		openCut();
		await finishHeal(0);
		select();
		actions.commitToolSession();
		expect(image().mask).toBe(SELECTION);
		expect(heals()).toEqual(["heal-0"]);

		actions.undo();
		expect(image().mask).toBeUndefined();
		expect(heals()).toEqual(["heal-0"]);
		actions.undo();
		expect(heals()).toEqual([]);
		expect(canUndo()).toBe(false);
	});

	test("leaves the selection made so far, with its undo and redo", async () => {
		const { finishHeal } = await startHeals(100);
		openCut();
		select();
		select("file:///larger.png");
		actions.undo();
		await finishHeal(0);
		expect(image().mask).toBe(SELECTION);

		actions.redo();
		expect(image().mask).toBe("file:///larger.png");
		expect(heals()).toEqual(["heal-0"]);
		expect(canRedo()).toBe(false);
		actions.undo();
		actions.undo();
		expect(image().mask).toBe(EMPTY);
		expect(heals()).toEqual(["heal-0"]);
		expect(canUndo()).toBe(false);
	});

	test("on a cutout, shows in the cut only once Cut is canceled", async () => {
		select(CUT);
		const { finishHeal } = await startHeals(100);
		openCut();
		await finishHeal(0, REVEALED);
		expect(image().mask).toBe(CUT);
		expect(heals()).toEqual(["heal-0"]);

		actions.cancelToolSession();
		expect(image().mask).toBe(REVEALED);
		expect(heals()).toEqual(["heal-0"]);
		actions.undo();
		expect(image().mask).toBe(CUT);
		expect(heals()).toEqual([]);
	});

	test("is followed by the next one, and both stay when Cut is canceled", async () => {
		const { finishHeal } = await startHeals(100, 300);
		openCut();
		await finishHeal(0);
		await finishHeal(1);
		actions.cancelToolSession();
		expect(image().mask).toBeUndefined();
		expect(heals()).toEqual(["heal-0", "heal-1"]);

		actions.undo();
		expect(heals()).toEqual(["heal-0"]);
		actions.undo();
		expect(heals()).toEqual([]);
	});

	test("drops the redo steps from before Cut, as any edit does", async () => {
		actions.setAdjustments(image().id, brighter);
		actions.undo();
		const { finishHeal } = await startHeals(100);
		openCut();
		await finishHeal(0);
		expect(canRedo()).toBe(false);
		actions.cancelToolSession();
		expect(canRedo()).toBe(false);
		expect(heals()).toEqual(["heal-0"]);
	});
});

test("a heal that finishes after Cut kept a cutout is dropped", async () => {
	const { result, finishHeal } = await startHeals(100);
	openCut();
	select();
	actions.commitToolSession();
	await finishHeal(0);
	expect(image().mask).toBe(SELECTION);
	expect(heals()).toEqual([]);
	expect(result.current.announcement).toBeNull();
});

describe("a heal that finishes while Adjust is open", () => {
	test("stays when Adjust is canceled", async () => {
		const { finishHeal } = await startHeals(100);
		actions.beginToolSession();
		actions.setAdjustments(image().id, brighter);
		await finishHeal(0);
		expect(image().adjustments).toEqual(brighter);

		actions.cancelToolSession();
		expect(image().adjustments).toBeUndefined();
		expect(heals()).toEqual(["heal-0"]);
		actions.undo();
		expect(heals()).toEqual([]);
		expect(canUndo()).toBe(false);
	});

	test("is an undo step before the adjustment", async () => {
		const { finishHeal } = await startHeals(100);
		actions.beginToolSession();
		actions.setAdjustments(image().id, brighter);
		await finishHeal(0);
		actions.commitToolSession();
		actions.undo();
		expect(image().adjustments).toBeUndefined();
		expect(heals()).toEqual(["heal-0"]);
		actions.undo();
		expect(heals()).toEqual([]);
	});

	test("doesn't keep the next one from landing after a cancel", async () => {
		const { finishHeal } = await startHeals(100, 300);
		actions.beginToolSession();
		actions.setAdjustments(image().id, brighter);
		await finishHeal(0);
		await waitFor(() => expect(finishFills).toHaveLength(2));
		actions.cancelToolSession();
		await finishHeal(1);
		expect(heals()).toEqual(["heal-0", "heal-1"]);
	});
});

test("a heal can be undone while Heal is still open", async () => {
	actions.beginToolSession(false, "each");
	const { finishHeal } = await startHeals(100);
	await finishHeal(0);
	expect(canUndo()).toBe(true);
	actions.undo();
	expect(heals()).toEqual([]);
	actions.redo();
	actions.commitToolSession();
	expect(heals()).toEqual(["heal-0"]);
	expect(canUndo()).toBe(true);
});
