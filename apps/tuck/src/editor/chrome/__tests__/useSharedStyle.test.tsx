import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { createBlankDocument } from "../../document/document";
import {
	createRedactionBox,
	type RedactionEffect,
	type RedactionLayer,
} from "../../layers/redaction/redaction";
import { useStore } from "../../store";
import { useSelectedRedactionStyle } from "../../tools/redact/useRedactTool";
import { useSharedStyle } from "../useSharedStyle";

jest.mock("../../tools/editorContext", () => ({ useColorTarget: () => ({}) }));

const enlarged: RedactionEffect = { type: "blur", radius: 128 };
const { actions } = useStore.getState();
let projects = 0;

const redactions = () =>
	(useStore.getState().document?.layers ?? []).filter(
		(layer): layer is RedactionLayer => layer.type === "redaction",
	);
const effects = () => redactions().map(({ effect }) => effect);

beforeEach(() => {
	const at = (x: number) =>
		createRedactionBox({ x, y: 0, width: 100, height: 100 }, enlarged);
	actions.openDocument(
		{
			...createBlankDocument(1000, 1000, "#FFFFFF"),
			layers: [at(0), at(200)],
		},
		`project-${++projects}`,
	);
	actions.selectAll();
});

describe("the strength buttons of an enlarged blur", () => {
	test("shared by a selection, keep it unless another strength is picked", async () => {
		const { result } = await renderHook(() => useSharedStyle(redactions()));
		expect(result.current.effect?.value?.strength).toBe(2);
		await act(() => result.current.effect?.onPick({ strength: 2 }));
		await act(() => result.current.effect?.onPick({ effect: "blur" }));
		expect(effects()).toEqual([enlarged, enlarged]);
		expect(useStore.getState().past).toHaveLength(0);
		await act(() => result.current.effect?.onPick({ strength: 0 }));
		expect(effects()).toEqual([
			{ type: "blur", radius: 32 },
			{ type: "blur", radius: 32 },
		]);
	});

	test("shared by boxes of different heights, each keeps its own floor", async () => {
		actions.openDocument(
			{
				...createBlankDocument(1600, 1000, "#FFFFFF"),
				layers: [
					createRedactionBox(
						{ x: 0, y: 0, width: 200, height: 20 },
						{ type: "blur", radius: 16 },
					),
					createRedactionBox(
						{ x: 0, y: 100, width: 400, height: 120 },
						{ type: "blur", radius: 76.8 },
					),
				],
			},
			`project-${++projects}`,
		);
		actions.selectAll();
		const { result } = await renderHook(() => useSharedStyle(redactions()));
		expect(result.current.effect?.value?.strength).toBe(1);
		await act(() => result.current.effect?.onPick({ strength: 2 }));
		expect(effects()).toEqual([
			{ type: "blur", radius: 30 },
			{ type: "blur", radius: 144 },
		]);
	});

	test("in Properties, keep it unless another strength is picked", async () => {
		const { result } = await renderHook(() =>
			useSelectedRedactionStyle(redactions()[0], { width: 1000, height: 1000 }),
		);
		const { settings, change } = result.current;
		expect(settings.strength).toBe(2);
		await act(() => change({ ...settings, strength: 2 }));
		expect(effects()[0]).toEqual(enlarged);
		await act(() => change({ ...settings, strength: 1 }));
		expect(effects()[0]).toEqual({ type: "blur", radius: 64 });
	});

	test("shared by pixelated boxes of different heights, each keeps its own floor", async () => {
		actions.openDocument(
			{
				...createBlankDocument(1600, 1000, "#FFFFFF"),
				layers: [
					createRedactionBox(
						{ x: 0, y: 0, width: 200, height: 20 },
						{ type: "pixelate", size: 35 },
					),
					createRedactionBox(
						{ x: 0, y: 100, width: 400, height: 120 },
						{ type: "pixelate", size: 168 },
					),
				],
			},
			`project-${++projects}`,
		);
		actions.selectAll();
		const { result } = await renderHook(() => useSharedStyle(redactions()));
		expect(result.current.effect?.value?.effect).toBe("pixelate");
		expect(result.current.effect?.value?.strength).toBe(1);
		await act(() => result.current.effect?.onPick({ strength: 2 }));
		expect(effects()).toEqual([
			{ type: "pixelate", size: 55 },
			{ type: "pixelate", size: 264 },
		]);
	});
});
