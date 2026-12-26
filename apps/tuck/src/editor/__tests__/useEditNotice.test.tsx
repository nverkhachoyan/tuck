import { beforeEach, describe, expect, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { createBlankDocument } from "../document/document";
import { createTextLayer } from "../layers/text/text";
import { useStore } from "../store";
import { useEditNotice } from "../useEditNotice";

const blank = createBlankDocument(100, 100, null);
const layerNamed = (id: string, locked = false) => ({
	...createTextLayer(blank, id),
	id,
	locked,
});
const actions = () => useStore.getState().actions;
const ids = () => useStore.getState().document?.layers.map(({ id }) => id);

// The delete a button still has from a render before the last stroke landed.
async function noticeBefore(land: () => void) {
	const { document } = useStore.getState();
	if (!document) throw new Error("no document");
	const hook = await renderHook(() => useEditNotice(document));
	const held = hook.result.current;
	await act(async () => land());
	return { hook, held };
}

beforeEach(() => {
	actions().openDocument(
		{ ...blank, layers: [layerNamed("older"), layerNamed("locked", true)] },
		null,
	);
	actions().selectLayer("older");
});

describe("Delete, when a stroke landed since the last render", () => {
	test.each(["deleteSelected", "deleteDrawn"] as const)(
		"%s takes the newest one",
		async (remove) => {
			const { held } = await noticeBefore(() =>
				actions().addTextLayer("newest"),
			);
			await act(async () => held[remove]());
			expect(ids()).toEqual(["older", "locked"]);
		},
	);

	test("leaves the locked layers of a selection", async () => {
		const { held } = await noticeBefore(() =>
			actions().selectLayers(["older", "locked"]),
		);
		await act(async () => held.deleteSelected());
		expect(ids()).toEqual(["locked"]);
	});
});
