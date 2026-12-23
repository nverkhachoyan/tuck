import { describe, expect, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../document/document";
import {
	groupLayers,
	renameLayer,
	renameLayerGroup,
	selectionTitle,
	setLayerFlag,
} from "../layerEdits";
import { addTextLayer } from "../text/textEdits";

// Four text layers, the first three grouped.
function stack() {
	let document = createBlankDocument(800, 600, "#ffffff");
	for (const content of ["one", "two", "three", "four"]) {
		document = addTextLayer(document, content);
	}
	const [a, b, c, d] = document.layers.map((layer) => layer.id);
	const grouped = groupLayers(document, [a, b, c]);
	return { document: grouped.document, groupId: grouped.groupId, a, b, c, d };
}

const title = (document: EditorDocument, ids: readonly string[]) =>
	selectionTitle(
		document,
		document.layers.filter((layer) => ids.includes(layer.id)),
	);

const locked = (document: EditorDocument, ...ids: string[]) =>
	ids.reduce((next, id) => setLayerFlag(next, id, "locked", true), document);

describe("selectionTitle", () => {
	test("is one layer's given name, or else its kind", () => {
		const { document, a, d } = stack();
		expect(title(document, [d])).toBe("Text");
		expect(title(renameLayer(document, d, "Red box"), [d])).toBe("Red box");
		// Inside a group, it's still the layer that's named.
		expect(title(document, [a])).toBe("Text");
	});

	test("is the name of the group the layers make up", () => {
		const { document, groupId, a, b, c } = stack();
		expect(title(document, [a, b, c])).toBe("Group 1");
		const renamed = renameLayerGroup(document, groupId ?? "", "Labels");
		expect(title(renamed, [a, b, c])).toBe("Labels");
	});

	test("counts part of a group, and a group with another layer", () => {
		const { document, a, b, c, d } = stack();
		expect(title(document, [a, b])).toBe("2 layers");
		expect(title(document, [a, b, c, d])).toBe("4 layers");
		expect(title(locked(document, d), [a, b, c, d])).toBe("4 layers");
		expect(title(document, [a, d])).toBe("2 layers");
	});

	test("takes a group as whole without its locked layers", () => {
		const { document, a, b, c } = stack();
		const partly = locked(document, a);
		expect(title(partly, [b, c])).toBe("Group 1");
		expect(title(partly, [a, b, c])).toBe("Group 1");
		expect(title(partly, [a, b])).toBe("2 layers");
	});

	test("names a wholly locked group only when all of it is selected", () => {
		const { document, a, b, c } = stack();
		const all = locked(document, a, b, c);
		expect(title(all, [a, b, c])).toBe("Group 1");
		expect(title(all, [a, b])).toBe("2 layers");
	});
});
