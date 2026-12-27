/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { layerBounds } from "../../canvas/selection/layerBounds";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
	findLayer,
} from "../../document/document";
import { type Box, toDocumentSpace } from "../../document/geometry";
import { identityTransform } from "../base";
import { assertNear, drawnAt } from "../image/__tests__/drawnAt";
import { createImageLayer, type ImageLayer } from "../image/image";
import type { SlotImage } from "../image/photoSlots";
import { duplicateLayer, flipLayer, type Layer } from "../layer";
import {
	arrangeLayers,
	canArrangeLayers,
	copyLayers,
	copyLayersWithRedactions,
	deleteLayer,
	deleteLayerGroup,
	deleteLayers,
	duplicateLayers,
	duplicateLayersAt,
	fillSlots,
	groupLayers,
	groupOfLayers,
	groupsSelectedWhole,
	LAYER_NAME_MAX_LENGTH,
	layerName,
	layersToCopy,
	layersToMove,
	moveLayerEntry,
	moveLayerInGroup,
	nudgeLayer,
	nudgeLayers,
	overlappingRedactionsAbove,
	pasteLayerStyle,
	pasteLayers,
	renameLayer,
	renameLayerGroup,
	resizeBox,
	restyleLayers,
	setControlPoint,
	setLayerFlag,
	setLayerGroupFlag,
	setLayerResizable,
	setLayersBlend,
	setLayersOpacity,
	transformLayer,
	transformLayers,
	ungroupLayers,
} from "../layerEdits";
import type { CopiedLayerStyle } from "../layerStyle";
import { addLoupe } from "../loupe/loupeEdits";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../redaction/redaction";
import { addRedactionBoxes } from "../redaction/redactionEdits";
import {
	connectorPortPoint,
	defaultLayerBox,
	lineEndpoints,
} from "../shape/connectorBindings";
import {
	type BoxShape,
	createShapeLayer,
	type LineShape,
	shapeBadgeText,
} from "../shape/shape";
import { addShape, setLineEndpoints } from "../shape/shapeEdits";
import { addSpotlight } from "../spotlight/spotlightEdits";
import { createTextLayer, type TextLayer } from "../text/text";
import { addTextLayer } from "../text/textEdits";

// The photo, locked, under an unlocked text layer.
const document = () =>
	addTextLayer(
		createDocumentFromImage("file:///photo.jpg", 4000, 3000, true),
		"Hello",
	);
const text = (document: EditorDocument) =>
	document.layers.find((layer) => layer.type === "text") as TextLayer;
const textId = (document: EditorDocument) => text(document).id;

const black = { type: "solid", color: "#000000" } as const;
const placement = { width: 40, height: 20, transform: identityTransform };
// Two found boxes in a group, over the photo and text.
const found = () =>
	addRedactionBoxes(document(), [placement, placement], black, "Faces");
const groupOf = (document: EditorDocument) => document.groups?.[0]?.id ?? "";

describe("setLayerFlag", () => {
	test("hides and locks a layer", () => {
		const start = document();
		const hidden = setLayerFlag(start, textId(start), "hidden", true);
		assert.equal(text(hidden).hidden, true);
		const locked = setLayerFlag(hidden, textId(start), "locked", true);
		assert.equal(text(locked).locked, true);
	});

	test("leaves the document be when the flag is already set", () => {
		const start = document();
		assert.equal(setLayerFlag(start, "photo", "locked", true), start);
		assert.equal(setLayerFlag(start, textId(start), "hidden", false), start);
		assert.equal(setLayerFlag(start, "gone", "hidden", true), start);
	});
});

describe("setLayerGroupFlag", () => {
	test("sets the flag on every layer in the group", () => {
		const start = found();
		const hidden = setLayerGroupFlag(start, groupOf(start), "hidden", true);
		const boxes = hidden.layers.filter((layer) => layer.type === "redaction");
		assert.equal(boxes.length, 2);
		assert.ok(boxes.every((box) => box.hidden));
		assert.equal(text(hidden).hidden, false);
	});

	test("leaves the document be when nothing in the group changes", () => {
		const start = found();
		assert.equal(
			setLayerGroupFlag(start, groupOf(start), "hidden", false),
			start,
		);
		assert.equal(setLayerGroupFlag(start, "gone", "hidden", true), start);
	});
});

describe("deleteLayer", () => {
	test("removes the layer, and it from its group", () => {
		const start = found();
		const [box] = start.groups?.[0]?.layerIds ?? [];
		const next = deleteLayer(start, box);
		assert.equal(next.layers.length, 3);
		assert.equal(next.groups?.[0]?.layerIds.length, 1);
		const emptied = deleteLayer(next, next.groups?.[0]?.layerIds[0] ?? "");
		assert.deepEqual(emptied.groups, []);
	});

	test("leaves the document be for a layer that's gone", () => {
		const start = document();
		assert.equal(deleteLayer(start, "gone"), start);
	});
});

describe("deleteLayerGroup", () => {
	test("removes the group and its layers", () => {
		const start = found();
		const next = deleteLayerGroup(start, groupOf(start));
		assert.equal(next.layers.length, 2);
		assert.deepEqual(next.groups, []);
		assert.equal(deleteLayerGroup(start, "gone"), start);
	});
});

describe("renameLayer", () => {
	test("trims and caps custom names, and clears back to undefined when empty", () => {
		const start = document();
		const id = textId(start);
		assert.equal(layerName("  Hero  "), "Hero");
		assert.equal(layerName("   "), null);
		assert.equal(layerName("x".repeat(50)), "x".repeat(LAYER_NAME_MAX_LENGTH));

		const renamed = renameLayer(start, id, "  Title banner  ");
		assert.equal(text(renamed).name, "Title banner");

		const capped = renameLayer(renamed, id, "y".repeat(60));
		assert.equal(text(capped).name, "y".repeat(LAYER_NAME_MAX_LENGTH));

		const cleared = renameLayer(capped, id, "   ");
		assert.equal(text(cleared).name, undefined);
		assert.equal("name" in text(cleared), false);
	});

	test("returns the same document for no-op or missing layer", () => {
		const start = document();
		const id = textId(start);
		assert.equal(renameLayer(start, id, "   "), start);
		assert.equal(renameLayer(start, "gone", "Title"), start);
		const renamed = renameLayer(start, id, "Title");
		assert.equal(renameLayer(renamed, id, "  Title  "), renamed);
	});
});

describe("renameLayerGroup", () => {
	test("trims the name and caps its length", () => {
		const start = found();
		const id = groupOf(start);
		const next = renameLayerGroup(start, id, "  Faces  ");
		assert.equal(next.groups?.[0].name, "Faces");
		assert.equal(next.layers, start.layers);
		const long = renameLayerGroup(start, id, "x".repeat(50));
		assert.equal(long.groups?.[0].name, "x".repeat(40));
	});

	test("leaves the document be for a blank, unchanged, or missing group", () => {
		const start = found();
		const id = groupOf(start);
		const name = start.groups?.[0].name ?? "";
		assert.equal(renameLayerGroup(start, id, "   "), start);
		assert.equal(renameLayerGroup(start, id, ` ${name} `), start);
		assert.equal(renameLayerGroup(start, "gone", "Faces"), start);
	});
});

// A stack of text layers named by their ids, bottom first. Each group is its
// layers' ids, and is named by them.
const stackOf = (ids: string, ...groups: string[]): EditorDocument => {
	const blank = createBlankDocument(100, 100, null);
	return {
		...blank,
		layers: [...ids].map((id) => ({ ...createTextLayer(blank, id), id })),
		groups: groups.map((layerIds) => ({
			id: layerIds.toUpperCase(),
			name: layerIds,
			layerIds: [...layerIds],
		})),
	};
};
const stackIds = (document: EditorDocument) =>
	document.layers.map((layer) => layer.id).join("");

describe("moveLayerEntry", () => {
	test("puts a layer directly above another, or at the bottom", () => {
		const start = stackOf("abcd");
		assert.equal(stackIds(moveLayerEntry(start, "a", "c")), "bcad");
		assert.equal(stackIds(moveLayerEntry(start, "d", "a")), "adbc");
		assert.equal(stackIds(moveLayerEntry(start, "c", null)), "cabd");
	});

	test("moves a group that's together, first or last too", () => {
		const start = stackOf("abcd", "bc");
		assert.equal(stackIds(moveLayerEntry(start, "BC", "d")), "adbc");
		assert.equal(stackIds(moveLayerEntry(start, "BC", null)), "bcad");
		const last = stackOf("abcd", "ab");
		assert.equal(stackIds(moveLayerEntry(last, "AB", "c")), "cabd");
		const first = stackOf("abcd", "cd");
		assert.equal(stackIds(moveLayerEntry(first, "CD", "a")), "acdb");
	});

	test("brings a spread-out group together, in order", () => {
		const start = stackOf("abcde", "ace");
		assert.equal(stackIds(moveLayerEntry(start, "ACE", "b")), "baced");
		assert.equal(stackIds(moveLayerEntry(start, "ACE", null)), "acebd");
	});

	test("goes above a group's topmost layer, leaving a spread-out one be", () => {
		const start = stackOf("abcde", "bd");
		assert.equal(stackIds(moveLayerEntry(start, "a", "BD")), "bcdae");
		assert.equal(stackIds(moveLayerEntry(start, "e", null)), "eabcd");
	});

	test("keeps the groups and their layers", () => {
		const start = stackOf("abcd", "bc");
		const moved = moveLayerEntry(start, "BC", null);
		assert.deepEqual(moved.groups, start.groups);
		assert.equal(moved.layers[0], start.layers[1]);
	});

	test("leaves the document be when nothing moves", () => {
		const start = stackOf("abcd", "bc");
		assert.equal(moveLayerEntry(start, "d", "BC"), start);
		assert.equal(moveLayerEntry(start, "BC", "a"), start);
		assert.equal(moveLayerEntry(start, "a", null), start);
		assert.equal(moveLayerEntry(start, "gone", "a"), start);
		assert.equal(moveLayerEntry(start, "a", "gone"), start);
	});
});

describe("moveLayerInGroup", () => {
	test("reorders a group that's together", () => {
		const start = stackOf("abcde", "bcd");
		assert.equal(stackIds(moveLayerInGroup(start, "b", "d")), "acdbe");
		assert.equal(stackIds(moveLayerInGroup(start, "d", null)), "adbce");
		assert.equal(stackIds(moveLayerInGroup(start, "d", "b")), "abdce");
	});

	test("keeps to the places a spread-out group holds", () => {
		const start = stackOf("abcdef", "ace");
		assert.equal(stackIds(moveLayerInGroup(start, "a", "e")), "cbedaf");
		assert.equal(stackIds(moveLayerInGroup(start, "e", null)), "ebadcf");
	});

	test("keeps the groups", () => {
		const start = stackOf("abcd", "bc");
		assert.deepEqual(moveLayerInGroup(start, "b", "c").groups, start.groups);
	});

	test("leaves the document be when nothing moves", () => {
		const start = stackOf("abcd", "bc");
		assert.equal(moveLayerInGroup(start, "c", "b"), start);
		assert.equal(moveLayerInGroup(start, "b", null), start);
		assert.equal(moveLayerInGroup(start, "a", "b"), start);
		assert.equal(moveLayerInGroup(start, "b", "a"), start);
		assert.equal(moveLayerInGroup(start, "gone", null), start);
	});
});

describe("transformLayer", () => {
	test("moves an unlocked layer", () => {
		const start = document();
		const transform = { ...text(start).transform, rotation: 1 };
		const next = transformLayer(start, textId(start), transform, layerBounds);
		assert.deepEqual(text(next).transform, transform);
		assert.equal(
			transformLayer(next, textId(start), { ...transform }, layerBounds),
			next,
		);
	});

	test("leaves a locked layer where it is", () => {
		const start = document();
		const photo = start.layers[0] as ImageLayer;
		const transform = { ...photo.transform, x: 0 };
		assert.equal(transformLayer(start, "photo", transform, layerBounds), start);
	});

	test("holds an aimed loupe source or callout tail on rotation/scale and moves it on pure drag", () => {
		const base = createBlankDocument(1200, 800, "#FFFFFF");
		const withLoupe = addLoupe(
			base,
			{ x: 500, y: 300, width: 160, height: 160 },
			{ source: { x: -200, y: 40 } },
		);
		const loupe = withLoupe.layers[0];
		assert.ok(loupe.type === "loupe" && loupe.source);
		const spotBefore = toDocumentSpace(loupe.transform, loupe.source);

		const rotated = transformLayer(
			withLoupe,
			loupe.id,
			{ ...loupe.transform, rotation: Math.PI / 3 },
			layerBounds,
		);
		const rotatedLoupe = findLayer(rotated, loupe.id);
		assert.ok(rotatedLoupe?.type === "loupe" && rotatedLoupe.source);
		const spotAfterRot = toDocumentSpace(
			rotatedLoupe.transform,
			rotatedLoupe.source,
		);
		assertNear(spotAfterRot, spotBefore, 0.02);

		const pinched = transformLayer(
			withLoupe,
			loupe.id,
			{
				x: loupe.transform.x + 30,
				y: loupe.transform.y - 20,
				scaleX: 1.8,
				scaleY: 1.8,
				rotation: -0.5,
			},
			layerBounds,
			{ x: 0, y: 0 },
		);
		const pinchedLoupe = findLayer(pinched, loupe.id);
		assert.ok(pinchedLoupe?.type === "loupe" && pinchedLoupe.source);
		const spotAfterPinch = toDocumentSpace(
			pinchedLoupe.transform,
			pinchedLoupe.source,
		);
		assertNear(spotAfterPinch, spotBefore, 0.02);

		const dragged = transformLayer(
			withLoupe,
			loupe.id,
			{ ...loupe.transform, x: loupe.transform.x + 90 },
			layerBounds,
		);
		const draggedLoupe = findLayer(dragged, loupe.id);
		assert.ok(draggedLoupe?.type === "loupe" && draggedLoupe.source);
		assert.deepEqual(draggedLoupe.source, loupe.source);
	});

	test("recomputes an arrow or elbow bound to an aimed callout while holding the tail on its spot", () => {
		const callout = createShapeLayer(
			"callout",
			{ x: 500, y: 350, rotation: 0, width: 180, height: 100 },
			{ color: "#FF3B30", strokeWidth: 6, tail: { x: -200, y: 60 } },
		);
		const anchor = connectorPortPoint(callout, "right", layerBounds);
		const elbow = createShapeLayer(
			"arrow",
			{
				x: (anchor.x + 850) / 2,
				y: (anchor.y + 350) / 2,
				rotation: 0,
				width: 850 - anchor.x,
				height: 0,
			},
			{
				color: "#0A84FF",
				strokeWidth: 6,
				routing: "elbow",
				startBinding: { layerId: callout.id, anchor: "right" },
			},
		);
		const startDoc: EditorDocument = {
			...createBlankDocument(1200, 800, "#FFFFFF"),
			layers: [callout, elbow],
		};
		assert.ok(callout.shape === "callout" && callout.tail);
		const tipBefore = toDocumentSpace(callout.transform, callout.tail);

		const turned = transformLayer(
			startDoc,
			callout.id,
			{ ...callout.transform, scaleX: 1.4, scaleY: 1.4, rotation: Math.PI / 4 },
			layerBounds,
		);
		const turnedCallout = findLayer(turned, callout.id) as BoxShape;
		const turnedElbow = findLayer(turned, elbow.id) as LineShape;
		assert.ok(turnedCallout.tail);
		const tipAfter = toDocumentSpace(
			turnedCallout.transform,
			turnedCallout.tail,
		);
		assertNear(tipAfter, tipBefore, 0.02);

		const expectedPort = connectorPortPoint(
			turnedCallout,
			"right",
			layerBounds,
		);
		const actualEnds = lineEndpoints(turnedElbow);
		assertNear(actualEnds.start, expectedPort, 0.05);
	});

	test("keeps group rotate/scale rigid (including locked redaction moving along) and single-layer Flip unchanged", () => {
		const callout = createShapeLayer(
			"callout",
			{ x: 400, y: 300, rotation: 0, width: 180, height: 100 },
			{ color: "#FF3B30", strokeWidth: 6, tail: { x: -160, y: 80 } },
		);
		const cover = {
			...createRedactionBox(
				{ x: 340, y: 270, width: 120, height: 60 },
				{ type: "solid", color: "#000000" },
			),
			locked: true,
		};
		const doc: EditorDocument = {
			...createBlankDocument(1200, 800, "#FFFFFF"),
			layers: [callout, cover],
			groups: [{ id: "g1", name: "Group 1", layerIds: [callout.id, cover.id] }],
		};
		// Transforming via group (`transformLayers`) rotates & scales the tail with the group.
		const groupTurned = transformLayers(
			doc,
			[callout.id],
			{
				pivot: { x: 400, y: 300 },
				dx: 0,
				dy: 0,
				scale: 1.5,
				rotation: Math.PI / 2,
			},
			layerBounds,
		);
		const movedCallout = findLayer(groupTurned, callout.id) as BoxShape;
		assert.deepEqual(movedCallout.tail, { x: -240, y: 120 });

		// Single-layer Flip still mirrors the tail as before.
		const flipped = flipLayer(callout, "horizontal") as BoxShape;
		assert.deepEqual(flipped.tail, { x: 160, y: 80 });
	});

	test("strengthens a blur redaction above an aimed loupe when the loupe is pinched larger", () => {
		const withLoupe = addLoupe(
			createBlankDocument(1200, 800, "#FFFFFF"),
			{ x: 400, y: 300, width: 160, height: 160 },
			{ source: { x: -180, y: 0 } },
		);
		const loupe = withLoupe.layers[0];
		assert.ok(loupe.type === "loupe" && loupe.source);
		const blur = createRedactionBox(
			{ x: 360, y: 260, width: 80, height: 80 },
			{ type: "blur", radius: 10 },
		);
		const doc: EditorDocument = { ...withLoupe, layers: [loupe, blur] };
		const spotBefore = toDocumentSpace(loupe.transform, loupe.source);
		const pinched = transformLayer(
			doc,
			loupe.id,
			{ ...loupe.transform, scaleX: 2, scaleY: 2 },
			layerBounds,
		);
		const nextLoupe = findLayer(pinched, loupe.id);
		const nextBlur = findLayer(pinched, blur.id);
		assert.ok(nextLoupe?.type === "loupe" && nextLoupe.source);
		assertNear(
			toDocumentSpace(nextLoupe.transform, nextLoupe.source),
			spotBefore,
			0.02,
		);
		assert.ok(
			nextBlur?.type === "redaction" &&
				nextBlur.effect.type === "blur" &&
				nextBlur.effect.radius > 10,
		);
	});
});

describe("resizeBox", () => {
	test("resizes an unlocked box", () => {
		const start = found();
		const [box] = start.groups?.[0]?.layerIds ?? [];
		const next = resizeBox(
			start,
			box,
			identityTransform,
			80,
			20,
			defaultLayerBox,
		);
		const resized = next.layers.find((layer) => layer.id === box);
		assert.equal(
			resized?.type === "redaction" && resized.shape === "box" && resized.width,
			80,
		);
	});

	test("leaves the document be for no change, no area, or a locked box", () => {
		const start = found();
		const [box] = start.groups?.[0]?.layerIds ?? [];
		assert.equal(
			resizeBox(start, box, identityTransform, 40, 20, defaultLayerBox),
			start,
		);
		assert.equal(
			resizeBox(start, box, identityTransform, 0, 20, defaultLayerBox),
			start,
		);
		const locked = setLayerFlag(start, box, "locked", true);
		assert.equal(
			resizeBox(locked, box, identityTransform, 80, 20, defaultLayerBox),
			locked,
		);
	});
});

describe("setLayerResizable", () => {
	test("lets text be resized, and leaves the document be when it can", () => {
		const start = document();
		const next = setLayerResizable(start, textId(start), true);
		assert.equal(text(next).resizable, true);
		assert.equal(setLayerResizable(next, textId(start), true), next);
	});

	test("changes only unlocked images and text", () => {
		const start = found();
		const [box] = start.groups?.[0]?.layerIds ?? [];
		assert.equal(setLayerResizable(start, box, true), start);
		assert.equal(setLayerResizable(start, "photo", true), start);
	});
});

describe("nudgeLayer", () => {
	test("moves an unlocked layer by the offset", () => {
		const start = document();
		const { x, y } = text(start).transform;
		const next = nudgeLayer(start, textId(start), 3, -4, defaultLayerBox);
		assert.equal(text(next).transform.x, x + 3);
		assert.equal(text(next).transform.y, y - 4);
	});

	test("leaves the document be for no offset or a locked layer", () => {
		const start = document();
		assert.equal(
			nudgeLayer(start, textId(start), 0, 0, defaultLayerBox),
			start,
		);
		assert.equal(nudgeLayer(start, "photo", 3, 0, defaultLayerBox), start);
	});
});

function stack() {
	let d = document();
	d = addTextLayer(d, "B");
	d = addTextLayer(d, "C");
	d = addTextLayer(d, "D");
	const [, a, b, c, dLayer] = d.layers as [
		ImageLayer,
		TextLayer,
		TextLayer,
		TextLayer,
		TextLayer,
	];
	return { document: d, a, b, c, d: dLayer };
}

describe("groupLayers", () => {
	const idsOf = (d: EditorDocument) => d.layers.map((layer) => layer.id);

	test("groups two or three layers under the next free name", () => {
		const { document: start, a, b, c, d } = stack();
		const two = groupLayers(start, [a.id, b.id]);
		assert.equal(two.document.groups?.length, 1);
		assert.deepEqual(two.document.groups?.[0], {
			id: two.groupId,
			name: "Group 1",
			layerIds: [a.id, b.id],
		});
		const three = groupLayers(two.document, [c.id, d.id, "photo"]);
		assert.deepEqual(
			three.document.groups?.map((group) => group.name),
			["Group 1", "Group 2"],
		);
		assert.deepEqual(three.document.groups?.[1]?.layerIds, [c.id, d.id]);
		const all = groupLayers(start, [a.id, b.id, c.id]);
		assert.deepEqual(all.document.groups?.[0]?.layerIds, [a.id, b.id, c.id]);
	});

	test("skips a name another group has", () => {
		const { document: start, a, b, c, d } = stack();
		const first = groupLayers(start, [a.id, b.id]).document;
		const renamed = {
			...first,
			groups: first.groups?.map((group) => ({ ...group, name: "Group 2" })),
		};
		const next = groupLayers(renamed, [c.id, d.id]).document;
		assert.equal(next.groups?.[1]?.name, "Group 1");
	});

	test("leaves out locked layers and needs two unlocked ones", () => {
		const { document: start, a, b } = stack();
		const locked = setLayerFlag(start, b.id, "locked", true);
		const result = groupLayers(locked, [a.id, b.id, "photo"]);
		assert.equal(result.document, locked);
		assert.equal(result.groupId, null);
		assert.equal(groupLayers(start, [a.id]).document, start);
		assert.equal(groupLayers(start, []).document, start);
		const grouped = groupLayers(start, [a.id, b.id]).document;
		assert.equal(groupLayers(grouped, [b.id, a.id]).document, grouped);
	});

	test("gathers the layers at the topmost one's place, in order", () => {
		const { document: start, a, b, c, d } = stack();
		const next = groupLayers(start, [a.id, c.id]).document;
		assert.deepEqual(idsOf(next), ["photo", b.id, a.id, c.id, d.id]);
		const spread = groupLayers(start, [d.id, a.id]).document;
		assert.deepEqual(idsOf(spread), ["photo", b.id, c.id, a.id, d.id]);
	});

	test("takes layers out of another group, which goes when left with one", () => {
		const { document: start, a, b, c, d } = stack();
		const first = groupLayers(start, [a.id, b.id, c.id]).document;
		const kept = groupLayers(first, [c.id, d.id]).document;
		assert.deepEqual(
			kept.groups?.map((group) => group.layerIds),
			[
				[a.id, b.id],
				[c.id, d.id],
			],
		);
		const dissolved = groupLayers(kept, [b.id, c.id]).document;
		assert.deepEqual(
			dissolved.groups?.map((group) => group.layerIds),
			[[b.id, c.id]],
		);
	});
});

describe("groupOfLayers", () => {
	test("finds the group whose unlocked layers are exactly the selection's", () => {
		const { document: start, a, b, c } = stack();
		const { document: grouped, groupId } = groupLayers(start, [a.id, b.id]);
		assert.equal(groupOfLayers(grouped, [a.id, b.id])?.id, groupId);
		assert.equal(groupOfLayers(grouped, [b.id, a.id, "photo"])?.id, groupId);
		assert.equal(groupOfLayers(grouped, [a.id]), undefined);
		assert.equal(groupOfLayers(grouped, [a.id, b.id, c.id]), undefined);
		assert.equal(groupOfLayers(grouped, ["photo"]), undefined);
	});
});

describe("groupsSelectedWhole", () => {
	const ids = (document: EditorDocument) =>
		groupsSelectedWhole(document).map((layers) =>
			layers.map((layer) => layer.id),
		);

	test("gives each group's unlocked layers, hidden ones too", () => {
		const { document: start, a, b, c } = stack();
		const { document: grouped } = groupLayers(start, [a.id, b.id, c.id]);
		assert.deepEqual(ids(grouped), [[a.id, b.id, c.id]]);
		const hidden = setLayerFlag(grouped, a.id, "hidden", true);
		assert.deepEqual(ids(hidden), [[a.id, b.id, c.id]]);
		const locked = setLayerFlag(grouped, a.id, "locked", true);
		assert.deepEqual(ids(locked), [[b.id, c.id]]);
	});

	test("leaves out a group with one unlocked layer, and Find's", () => {
		const { document: start, a, b } = stack();
		const { document: grouped } = groupLayers(start, [a.id, b.id]);
		assert.deepEqual(ids(setLayerFlag(grouped, a.id, "locked", true)), []);
		assert.deepEqual(ids(found()), []);
	});

	test("gives a Find box once it's grouped by hand", () => {
		const start = found();
		const members = [textId(start), start.layers.at(-1)?.id ?? ""];
		assert.deepEqual(ids(groupLayers(start, members).document), [members]);
	});
});

describe("ungroupLayers", () => {
	test("dissolves the group and leaves its layers where they are", () => {
		const { document: start, a, c } = stack();
		const { document: grouped, groupId } = groupLayers(start, [a.id, c.id]);
		const next = ungroupLayers(grouped, groupId ?? "");
		assert.deepEqual(next.groups, []);
		assert.equal(next.layers, grouped.layers);
		assert.equal(ungroupLayers(grouped, "gone"), grouped);
	});
});

describe("deleteLayers", () => {
	test("removes every listed layer and updates groups", () => {
		const start = found();
		const [boxA, boxB] = start.groups?.[0]?.layerIds ?? [];
		const next = deleteLayers(start, [textId(start), boxA, boxB]);
		assert.deepEqual(
			next.layers.map((layer) => layer.id),
			["photo"],
		);
		assert.deepEqual(next.groups, []);
	});

	test("returns the same document when nothing matches", () => {
		const start = document();
		assert.equal(deleteLayers(start, []), start);
		assert.equal(deleteLayers(start, ["missing"]), start);
	});
});

describe("duplicateLayers", () => {
	test("copies listed layers on top in document order and returns copy ids", () => {
		const { document: start, a, c } = stack();
		const { document: next, copyIds } = duplicateLayers(start, [c.id, a.id]);
		assert.equal(copyIds.length, 2);
		const copies = next.layers.slice(-2) as TextLayer[];
		assert.deepEqual(
			copies.map((layer) => layer.id),
			copyIds,
		);
		assert.deepEqual(
			copies.map((layer) => layer.text),
			[a.text, c.text],
		);
		assert.ok(copies[0].transform.x > a.transform.x);
		assert.ok(copies[1].transform.y > c.transform.y);
	});

	test("copies a group with its name when all its unlocked layers are duplicated", () => {
		const { document: stacked, a, b, c } = stack();
		const grouped = setLayerFlag(
			groupLayers(stacked, [a.id, b.id, c.id]).document,
			c.id,
			"locked",
			true,
		);
		const [source] = grouped.groups ?? [];
		const { document: next, copyIds } = duplicateLayers(grouped, [a.id, b.id]);
		assert.equal(next.groups?.length, 2);
		assert.equal(next.groups?.[0], source);
		assert.notEqual(next.groups?.[1].id, source.id);
		assert.equal(next.groups?.[1].name, source.name);
		assert.deepEqual(next.groups?.[1].layerIds, copyIds);
		assert.equal(groupOfLayers(next, copyIds), next.groups?.[1]);
	});

	test("keeps a found group's origin on its copy", () => {
		const start = found();
		const { document: next } = duplicateLayers(
			start,
			start.groups?.[0].layerIds ?? [],
		);
		assert.equal(next.groups?.[1].from, "find");
	});

	test("leaves copies loose for part of a group, one unlocked layer, or loose layers", () => {
		const { document: stacked, a, b, c, d } = stack();
		const grouped = groupLayers(stacked, [a.id, b.id, c.id]).document;
		const oneUnlocked = setLayerFlag(
			groupLayers(stacked, [a.id, b.id]).document,
			b.id,
			"locked",
			true,
		);
		for (const [start, ids] of [
			[grouped, [a.id, b.id, d.id]],
			[oneUnlocked, [a.id, d.id]],
			[stacked, [a.id, d.id]],
		] as const) {
			const { document: next, copyIds } = duplicateLayers(start, ids);
			assert.equal(copyIds.length, ids.length);
			assert.deepEqual(next.groups, start.groups);
		}
	});

	test("leaves locked layers out, as copying does, and out of the offset", () => {
		const { document: start, a } = stack();
		const { document: next, copyIds } = duplicateLayers(start, ["photo", a.id]);
		assert.equal(copyIds.length, 1);
		const copy = next.layers.at(-1) as TextLayer;
		assert.equal(copy.transform.x, duplicateLayer(a).transform.x);
		assert.equal(duplicateLayers(start, ["photo"]).document, start);
	});

	const blank = createBlankDocument(2000, 1500, null);
	// Alone, its copy would move 100; a small redaction's only a few.
	const photo: ImageLayer = {
		...createImageLayer(blank, "file:///photo.png", 1200, 1000, true),
		id: "placed",
		transform: { x: 900, y: 700, scaleX: 1, scaleY: 1, rotation: 0 },
	};
	const boxRedaction = createRedactionBox(
		{ x: 600, y: 500, width: 200, height: 40 },
		black,
	);
	const brushRedaction = createRedactionStrokes(
		{
			type: "pen",
			points: [600, 500, 760, 520],
			width: 30,
		},
		black,
	);

	// Every copy is its source moved by the same distance, the largest alone.
	const assertMovedTogether = (sources: readonly Layer[]) => {
		const start = { ...blank, layers: [...sources] };
		const { document: next, copyIds } = duplicateLayers(
			start,
			sources.map((layer) => layer.id),
		);
		const distance = Math.max(
			...sources.map(
				(layer) => duplicateLayer(layer).transform.x - layer.transform.x,
			),
		);
		const copies = next.layers.slice(sources.length);
		assert.equal(copies.length, copyIds.length);
		for (const [i, source] of sources.entries()) {
			assertNear(copies[i].transform, {
				x: source.transform.x + distance,
				y: source.transform.y + distance,
			});
			assert.equal(copies[i].transform.scaleX, source.transform.scaleX);
			assert.equal(copies[i].transform.rotation, source.transform.rotation);
		}
		return copies;
	};

	for (const [name, sources] of [
		["a photo and its box redaction", [photo, boxRedaction]],
		["a photo and its brushed redaction", [photo, brushRedaction]],
		["a redaction under its photo", [boxRedaction, photo]],
	] as const) {
		test(`keeps ${name} in their places`, () => {
			assertMovedTogether(sources);
		});
	}

	test("keeps an arrow on two layers of different sizes", () => {
		const badge = createShapeLayer(
			"rectangle",
			{ x: 1800, y: 700, width: 100, height: 60, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 4 },
		);
		const arrow: LineShape = {
			...(createShapeLayer(
				"arrow",
				{ x: 1625, y: 700, width: 250, height: 0, rotation: 0 },
				{ color: "#FF3B30", strokeWidth: 4 },
			) as LineShape),
			startBinding: { layerId: photo.id, anchor: "right" },
			endBinding: { layerId: badge.id, anchor: "left" },
		};
		const [photoCopy, badgeCopy, line] = assertMovedTogether([
			photo,
			badge,
			arrow,
		]);
		const { start, end } = lineEndpoints(line as LineShape);
		assertNear(start, connectorPortPoint(photoCopy, "right"));
		assertNear(end, connectorPortPoint(badgeCopy, "left"));
	});

	test("returns the same document when nothing matches", () => {
		const start = document();
		const empty = duplicateLayers(start, []);
		assert.equal(empty.document, start);
		assert.deepEqual(empty.copyIds, []);
		const missing = duplicateLayers(start, ["missing"]);
		assert.equal(missing.document, start);
		assert.deepEqual(missing.copyIds, []);
	});
});

describe("arrangeLayers", () => {
	const idsOf = (d: EditorDocument) => d.layers.map((layer) => layer.id);

	test("moves non-contiguous layers while keeping relative order and locked layers fixed", () => {
		const { document: start, a, b, c, d } = stack();
		// Order: [photo(locked), a, b, c, d]
		assert.deepEqual(idsOf(arrangeLayers(start, [a.id, c.id], "front")), [
			"photo",
			b.id,
			d.id,
			a.id,
			c.id,
		]);
		assert.deepEqual(idsOf(arrangeLayers(start, [b.id, d.id], "back")), [
			"photo",
			b.id,
			d.id,
			a.id,
			c.id,
		]);
		assert.deepEqual(idsOf(arrangeLayers(start, [a.id, c.id], "forward")), [
			"photo",
			b.id,
			a.id,
			d.id,
			c.id,
		]);
		assert.deepEqual(idsOf(arrangeLayers(start, [b.id, d.id], "backward")), [
			"photo",
			b.id,
			a.id,
			d.id,
			c.id,
		]);
	});

	test("keeps a locked layer in the middle at its index", () => {
		const { document: start, a, b, c, d } = stack();
		const withLockedMid = setLayerFlag(start, b.id, "locked", true);
		// Order: [photo(locked), a, b(locked), c, d]
		const moved = arrangeLayers(withLockedMid, [a.id], "forward");
		assert.deepEqual(idsOf(moved), ["photo", c.id, b.id, a.id, d.id]);
		assert.equal(arrangeLayers(withLockedMid, [b.id], "front"), withLockedMid);
	});

	test("returns the same document when already at the limit", () => {
		const { document: start, a, b, c, d } = stack();
		assert.equal(arrangeLayers(start, [c.id, d.id], "front"), start);
		assert.equal(arrangeLayers(start, [c.id, d.id], "forward"), start);
		assert.equal(arrangeLayers(start, [a.id, b.id], "back"), start);
		assert.equal(arrangeLayers(start, [a.id, b.id], "backward"), start);
		assert.equal(arrangeLayers(start, [], "front"), start);
		assert.equal(
			canArrangeLayers(start.layers, [c.id, d.id], "forward"),
			false,
		);
		assert.equal(
			canArrangeLayers(start.layers, [c.id, d.id], "backward"),
			true,
		);
		assert.equal(
			canArrangeLayers(start.layers, [a.id, b.id], "backward"),
			false,
		);
		assert.equal(canArrangeLayers(start.layers, [a.id, b.id], "forward"), true);
	});
});

describe("nudgeLayers", () => {
	test("nudges unlocked listed layers and ignores locked ones", () => {
		const { document: start, a, b } = stack();
		const next = nudgeLayers(
			start,
			["photo", a.id, b.id],
			10,
			-5,
			defaultLayerBox,
		);
		assert.equal(next.layers[0], start.layers[0]);
		assert.equal(next.layers[1].transform.x, a.transform.x + 10);
		assert.equal(next.layers[2].transform.y, b.transform.y - 5);
		assert.equal(next.layers[3], start.layers[3]);
	});

	test("returns the same document for zero offset or no unlocked targets", () => {
		const { document: start, a } = stack();
		assert.equal(nudgeLayers(start, [a.id], 0, 0, defaultLayerBox), start);
		assert.equal(nudgeLayers(start, ["photo"], 5, 5, defaultLayerBox), start);
		assert.equal(nudgeLayers(start, [], 5, 5, defaultLayerBox), start);
	});
});

describe("transformLayers", () => {
	test("transforms unlocked listed layers about a pivot", () => {
		const { document: start, a, b } = stack();
		const placed = transformLayer(
			transformLayer(
				start,
				a.id,
				{ ...a.transform, x: 100, y: 200 },
				layerBounds,
			),
			b.id,
			{ ...b.transform, x: 300, y: 200 },
			layerBounds,
		);
		const next = transformLayers(
			placed,
			["photo", a.id, b.id],
			{
				pivot: { x: 200, y: 200 },
				dx: 20,
				dy: 10,
				scale: 2,
				rotation: Math.PI / 2,
			},
			layerBounds,
		);
		assert.equal(next.layers[0], placed.layers[0]);
		assert.equal(next.layers[1].transform.x, 220);
		assert.equal(next.layers[1].transform.y, 10);
		assert.equal(next.layers[1].transform.scaleX, 2);
		assert.equal(next.layers[2].transform.x, 220);
		assert.equal(next.layers[2].transform.y, 410);
		assert.equal(next.layers[2].transform.rotation, Math.PI / 2);
	});

	test("resizes a box redaction's box but leaves a locked one alone", () => {
		const start = found();
		const [open, shut] = start.layers.slice(-2).map((layer) => layer.id);
		const locked = setLayerFlag(start, shut, "locked", true);
		const next = transformLayers(
			locked,
			[open, shut],
			{
				pivot: { x: 0, y: 0 },
				dx: 0,
				dy: 0,
				scale: 2,
				rotation: 0,
			},
			layerBounds,
		);
		const [grown, kept] = next.layers.slice(-2);
		assert.equal(
			grown.type === "redaction" && grown.shape === "box" && grown.width,
			80,
		);
		assert.equal(grown.transform.scaleX, 1);
		assert.equal(kept, locked.layers.at(-1));
	});

	test("returns the same document on a no-op change or locked layers", () => {
		const { document: start, a } = stack();
		assert.equal(
			transformLayers(
				start,
				[a.id],
				{
					pivot: { x: 0, y: 0 },
					dx: 0,
					dy: 0,
					scale: 1,
					rotation: 0,
				},
				layerBounds,
			),
			start,
		);
		assert.equal(
			transformLayers(
				start,
				["photo"],
				{
					pivot: { x: 0, y: 0 },
					dx: 10,
					dy: 0,
					scale: 1,
					rotation: 0,
				},
				layerBounds,
			),
			start,
		);
	});
});

describe("copyLayers and pasteLayers", () => {
	const boxOf = (_layer: Layer): Box => ({ halfWidth: 10, halfHeight: 5 });
	const at = (layer: Layer, x: number, y: number): Layer => ({
		...layer,
		transform: { ...layer.transform, x, y },
	});
	// The locked photo, text A, then B and C grouped with the photo.
	const grouped = () => {
		const { document: start, a, b, c } = stack();
		const { document: withGroup } = groupLayers(start, [b.id, c.id]);
		const group = withGroup.groups?.[0];
		assert.ok(group);
		return {
			document: {
				...withGroup,
				groups: [{ ...group, layerIds: ["photo", ...group.layerIds] }],
			},
			a,
			b,
			c,
		};
	};

	test("copies unlocked layers in stacking order, with whole groups", () => {
		const { document: start, a, b, c } = grouped();
		const copied = copyLayers(start, [c.id, "photo", a.id, b.id]);
		assert.deepEqual(
			copied?.layers.map((layer) => layer.id),
			[a.id, b.id, c.id],
		);
		assert.deepEqual(copied?.groups, [
			{ ...start.groups?.[0], layerIds: [b.id, c.id] },
		]);
	});

	test("leaves out a group missing one of its unlocked layers", () => {
		const { document: start, a, b } = grouped();
		assert.deepEqual(copyLayers(start, [a.id, b.id])?.groups, []);
	});

	test("copies nothing when every layer is locked", () => {
		assert.equal(copyLayers(document(), ["photo"]), null);
	});

	test("pastes with new ids and new groups of the same name", () => {
		const { document: start, a, b, c } = grouped();
		const copied = copyLayers(start, [a.id, b.id, c.id]);
		assert.ok(copied);
		const { document: next, pastedIds } = pasteLayers(start, copied, [], boxOf);
		assert.equal(
			new Set([...start.layers.map((l) => l.id), ...pastedIds]).size,
			start.layers.length + 3,
		);
		assert.equal(next.groups?.length, 2);
		const pastedGroup = next.groups?.[1];
		assert.equal(pastedGroup?.name, start.groups?.[0]?.name);
		assert.notEqual(pastedGroup?.id, start.groups?.[0]?.id);
		assert.deepEqual(pastedGroup?.layerIds, pastedIds.slice(1));
	});

	test("pastes Find's results as Find's", () => {
		const start = found();
		const copied = copyLayers(start, start.groups?.[0]?.layerIds ?? []);
		assert.ok(copied);
		const { document: next } = pasteLayers(start, copied, [], boxOf);
		assert.deepEqual(
			next.groups?.map((group) => group.from),
			["find", "find"],
		);
	});

	test("pastes on top with nothing selected, or above the topmost selected", () => {
		const { document: start, a, b, c, d } = stack();
		const copied = copyLayers(start, [d.id]);
		assert.ok(copied);
		const onTop = pasteLayers(start, copied, [], boxOf);
		assert.deepEqual(onTop.document.layers.slice(0, -1), start.layers);
		assert.equal(onTop.document.layers.at(-1)?.id, onTop.pastedIds[0]);
		const above = pasteLayers(start, copied, [a.id, b.id], boxOf);
		assert.deepEqual(
			above.document.layers.map((layer) => layer.id),
			["photo", a.id, b.id, above.pastedIds[0], c.id, d.id],
		);
	});

	test("keeps the layers' place when their bounds fit the canvas", () => {
		const { a, b } = stack();
		const copied = { layers: [at(a, 100, 100), at(b, 300, 200)], groups: [] };
		const { document: next, pastedIds } = pasteLayers(
			createBlankDocument(400, 300, null),
			copied,
			[],
			boxOf,
		);
		assert.deepEqual(
			next.layers.map((layer) => [
				layer.id,
				layer.transform.x,
				layer.transform.y,
			]),
			[
				[pastedIds[0], 100, 100],
				[pastedIds[1], 300, 200],
			],
		);
	});

	test("centers the layers together when they don't fit", () => {
		const { a, b } = stack();
		const copied = {
			layers: [at(a, 1000, 1000), at(b, 1200, 1150)],
			groups: [],
		};
		const { document: next } = pasteLayers(
			createBlankDocument(400, 300, null),
			copied,
			[],
			boxOf,
		);
		// Together they span 990..1210 by 995..1155, now centered on 200, 150.
		assert.deepEqual(
			next.layers.map((layer) => [layer.transform.x, layer.transform.y]),
			[
				[100, 75],
				[300, 225],
			],
		);
	});
});

describe("copying a group with a locked redaction", () => {
	const blank = createBlankDocument(1000, 1000, null);
	const photo: ImageLayer = {
		...createImageLayer(blank, "file:///photo.png", 400, 200, true),
		id: "placed",
		transform: { x: 300, y: 300, scaleX: 1, scaleY: 1, rotation: 0 },
	};
	const box = {
		...createRedactionBox({ x: 200, y: 280, width: 100, height: 40 }, black),
		id: "box",
		locked: true,
	};
	const brushed = {
		...createRedactionStrokes(
			{ type: "pen", points: [320, 300, 400, 300], width: 30 },
			black,
		),
		id: "brushed",
		locked: true,
	};
	const lockedShape = {
		...createShapeLayer(
			"rectangle",
			{ x: 300, y: 300, width: 50, height: 50, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 4 },
		),
		id: "shape",
		locked: true,
	};
	const loose = { ...box, id: "loose" };
	const start: EditorDocument = {
		...blank,
		layers: [photo, box, lockedShape, brushed, loose],
		groups: [
			{
				id: "group",
				name: "ID card",
				layerIds: [photo.id, box.id, lockedShape.id, brushed.id],
			},
		],
	};
	const taken = (document: EditorDocument, ids: string[]) =>
		layersToCopy(document, ids).map((layer) => layer.id);

	test("takes the group's locked redactions, and no other locked layer", () => {
		assert.deepEqual(taken(start, [photo.id]), ["placed", "box", "brushed"]);
	});

	test("takes a locked redaction that's selected with something unlocked", () => {
		const loosened = { ...start, groups: [] };
		assert.deepEqual(taken(loosened, [photo.id]), ["placed"]);
		assert.deepEqual(taken(loosened, [photo.id, "loose", "shape"]), [
			"placed",
			"loose",
		]);
		assert.deepEqual(taken(start, ["box", "loose", "shape"]), []);
	});

	const extra = { ...photo, id: "extra" };
	const withExtra = (layer: Layer): EditorDocument => ({
		...start,
		layers: [...start.layers, layer],
		groups: [
			{ id: "group", name: "ID card", layerIds: ["placed", "box", "extra"] },
		],
	});

	test("leaves them for part of a group", () => {
		assert.deepEqual(taken(withExtra(extra), ["placed"]), ["placed"]);
	});

	test("takes them when only a hidden layer of the group is left out", () => {
		const hidden = withExtra({ ...extra, hidden: true });
		assert.deepEqual(taken(hidden, ["placed"]), ["placed", "box"]);
	});

	const shift = {
		pivot: { x: 0, y: 0 },
		dx: 500,
		dy: 400,
		scale: 1,
		rotation: 0,
	};
	const ways: Record<
		string,
		() => { document: EditorDocument; ids: readonly string[] }
	> = {
		duplicating: () => {
			const { document, copyIds } = duplicateLayers(start, [photo.id]);
			return { document, ids: copyIds };
		},
		"dragging a copy": () => {
			const { document, copyIds } = duplicateLayersAt(
				start,
				[photo.id],
				shift,
				defaultLayerBox,
			);
			return { document, ids: copyIds };
		},
		pasting: () => {
			const copied = copyLayers(start, [photo.id]);
			assert.ok(copied);
			const { document, pastedIds } = pasteLayers(
				start,
				copied,
				[photo.id],
				defaultLayerBox,
			);
			return { document, ids: pastedIds };
		},
	};
	for (const [way, run] of Object.entries(ways)) {
		test(`${way} gives a group whose redactions move with it`, () => {
			const { document: next, ids } = run();
			const copies = next.layers.filter((layer) => ids.includes(layer.id));
			assert.deepEqual(
				copies.map((layer) => [layer.type, layer.locked]),
				[
					["image", false],
					["redaction", false],
					["redaction", false],
				],
			);
			assert.equal(next.groups?.length, 2);
			assert.equal(next.groups?.[1].name, "ID card");
			assert.deepEqual(next.groups?.[1].layerIds, ids);
			for (const layer of start.layers) {
				assert.equal(findLayer(next, layer.id), layer);
			}

			const moved = transformLayers(next, ids, shift, defaultLayerBox);
			const offsets = copies.map((copy, i) => {
				const { x, y } = findLayer(moved, copy.id)?.transform ?? copy.transform;
				const source = [photo, box, brushed][i].transform;
				return [Math.round(x - source.x), Math.round(y - source.y)];
			});
			assert.deepEqual(offsets[1], offsets[0]);
			assert.deepEqual(offsets[2], offsets[0]);
		});
	}
});

describe("setLayersOpacity", () => {
	test("fades the chosen layers but skips a redaction and a locked layer", () => {
		const start = found();
		const ids = start.layers.map((layer) => layer.id);
		const faded = setLayersOpacity(start, ids, 0.4);
		for (const layer of faded.layers) {
			const expected = layer.type === "text" ? 0.4 : undefined;
			assert.equal(layer.opacity, expected, layer.type);
		}
	});

	test("drops the field at opaque, so the layer is as it was", () => {
		const start = document();
		const id = textId(start);
		const back = setLayersOpacity(setLayersOpacity(start, [id], 0.5), [id], 1);
		assert.equal("opacity" in text(back), false);
		assert.deepEqual(text(back), text(start));
	});

	test("changes nothing when every layer already has that fade", () => {
		const start = document();
		assert.equal(setLayersOpacity(start, [textId(start)], 1), start);
	});
});

describe("setLayersBlend", () => {
	const mixed = () => {
		let start = found();
		start = addShape(
			start,
			"rectangle",
			{ x: 100, y: 100, width: 80, height: 60, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 4 },
		);
		start = addSpotlight(
			start,
			{ x: 300, y: 200, width: 100, height: 80 },
			{ shape: "rect" },
		);
		return start;
	};

	test("sets blend on unlocked supported layers, skipping locked and unsupported ones", () => {
		const start = mixed();
		const ids = start.layers.map((layer) => layer.id);
		const blended = setLayersBlend(start, ids, "screen");
		for (const layer of blended.layers) {
			const expected =
				layer.type === "text" || layer.type === "shape" ? "screen" : undefined;
			assert.equal(
				layer.type === "redaction" || layer.type === "spotlight"
					? undefined
					: layer.blend,
				expected,
				layer.type,
			);
			assert.equal("blend" in layer, expected !== undefined, layer.type);
		}
		assert.equal(blended.layers[0], start.layers[0]);
	});

	test("drops the field at normal, restoring the original layers", () => {
		const start = mixed();
		const ids = start.layers.map((layer) => layer.id);
		const back = setLayersBlend(
			setLayersBlend(start, ids, "multiply"),
			ids,
			"normal",
		);
		assert.deepEqual(back.layers, start.layers);
		for (const layer of back.layers) {
			assert.equal("blend" in layer, false, layer.type);
		}
	});

	test("returns the identical document when nothing changes", () => {
		const start = mixed();
		const ids = start.layers.map((layer) => layer.id);
		assert.equal(setLayersBlend(start, ids, "normal"), start);
		assert.equal(setLayersBlend(start, ["missing"], "screen"), start);
		const blended = setLayersBlend(start, ids, "screen");
		assert.equal(setLayersBlend(blended, ids, "screen"), blended);
	});
});

describe("restyleLayers", () => {
	test("updates font and alignment across multi-selected text layers and strips fontWeight on single-weight fonts", () => {
		let start = createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);
		start = addTextLayer(start, "First", {
			font: "sans",
			fontWeight: "bold",
			align: "left",
		});
		start = addTextLayer(start, "Second", {
			font: "mono",
			fontWeight: "bold",
			align: "right",
		});
		start = addTextLayer(start, "Locked", {
			font: "sans",
			fontWeight: "bold",
			align: "center",
		});
		const lockedId = start.layers[3].id;
		start = setLayerFlag(start, lockedId, "locked", true);
		start = addShape(
			start,
			"rectangle",
			{ x: 400, y: 400, rotation: 0, width: 200, height: 120 },
			{ color: "#FF3B30", strokeWidth: 12 },
		);
		const allIds = start.layers.map((layer) => layer.id);

		// Switching to another dual-weight font preserves fontWeight on unlocked text layers.
		const rounded = restyleLayers(
			start,
			allIds,
			{
				font: "rounded",
				align: "center",
			},
			defaultLayerBox,
		);
		const [t1, t2, tLocked] = rounded.layers.filter(
			(layer): layer is TextLayer => layer.type === "text",
		);
		assert.equal(t1.font, "rounded");
		assert.equal(t1.fontWeight, "bold");
		assert.equal(t1.align, "center");
		assert.equal(t2.font, "rounded");
		assert.equal(t2.fontWeight, "bold");
		assert.equal(t2.align, "center");
		assert.equal(tLocked.font, "sans");

		// Switching to a single-weight display font clears fontWeight cleanly via normalizeTextLayer.
		const classic = restyleLayers(
			rounded,
			allIds,
			{ font: "classic" },
			defaultLayerBox,
		);
		const [c1, c2] = classic.layers.filter(
			(layer): layer is TextLayer => layer.type === "text",
		);
		assert.equal(c1.font, "classic");
		assert.equal("fontWeight" in c1, false);
		assert.equal(c2.font, "classic");
		assert.equal("fontWeight" in c2, false);

		// Non-text selections ignore font and align edits as a strict no-op.
		const shapeOnlyIds = classic.layers
			.filter((layer) => layer.type !== "text")
			.map((layer) => layer.id);
		assert.equal(
			restyleLayers(
				classic,
				shapeOnlyIds,
				{ font: "serif", align: "left" },
				defaultLayerBox,
			),
			classic,
		);
		assert.equal(
			restyleLayers(
				classic,
				allIds,
				{ font: "classic", align: "center" },
				defaultLayerBox,
			),
			classic,
		);
	});
});

describe("duplicateLayersAt", () => {
	const shift = (dx: number, dy: number) => ({
		pivot: { x: 0, y: 0 },
		dx,
		dy,
		scale: 1,
		rotation: 0,
	});

	test("clones a single unlocked layer at the exact delta with no diagonal offset and preserves custom name, flippedY, spotlight, and loupe fields", () => {
		const base = document();
		let start = renameLayer(base, textId(base), "Hero title");
		const origText = text(start);
		start = addSpotlight(
			start,
			{ x: 300, y: 225, width: 200, height: 150 },
			{ shape: "ellipse" },
		);
		const spotId = start.layers.at(-1)?.id ?? "";
		start = addLoupe(
			start,
			{ x: 510, y: 410, width: 180, height: 180 },
			{ shape: "circle", zoom: 2.5 },
		);
		const loupeId = start.layers.at(-1)?.id ?? "";
		start = setControlPoint(start, loupeId, { x: -40, y: 25 });
		const unlockedPhoto: ImageLayer = {
			...(start.layers[0] as ImageLayer),
			id: "img-2",
			locked: false,
			flippedY: true,
			name: "Sticker copy",
		};
		start = { ...start, layers: [...start.layers, unlockedPhoto] };

		// Single text layer placed right above itself at exact (dx, dy).
		const resText = duplicateLayersAt(
			start,
			[origText.id],
			shift(120, -45),
			defaultLayerBox,
		);
		assert.equal(resText.copyIds.length, 1);
		const copyText = resText.document.layers.find(
			(layer) => layer.id === resText.copyIds[0],
		);
		assert.ok(copyText && copyText.type === "text");
		assert.equal(copyText.name, "Hero title");
		assert.equal(copyText.transform.x, origText.transform.x + 120);
		assert.equal(copyText.transform.y, origText.transform.y - 45);
		// Original remains untouched in place.
		const keptOrig = resText.document.layers.find(
			(layer) => layer.id === origText.id,
		);
		assert.deepEqual(keptOrig?.transform, origText.transform);

		// Spotlight, Loupe (with detached source), and flippedY ImageLayer preserve all fields.
		const resAll = duplicateLayersAt(
			start,
			[spotId, loupeId, unlockedPhoto.id],
			shift(50, 75),
			defaultLayerBox,
		);
		assert.equal(resAll.copyIds.length, 3);
		const [copySpot, copyLoupe, copyImg] = resAll.copyIds.map((id) =>
			resAll.document.layers.find((layer) => layer.id === id),
		);
		assert.ok(copySpot?.type === "spotlight");
		assert.equal(copySpot.transform.x, 450);
		assert.equal(copySpot.transform.y, 375);
		assert.ok(copyLoupe?.type === "loupe");
		assert.equal(copyLoupe.transform.x, 650);
		assert.equal(copyLoupe.transform.y, 575);
		assert.deepEqual(copyLoupe.source, { x: -40, y: 25 });
		assert.ok(copyImg?.type === "image");
		assert.equal(copyImg.flippedY, true);
		assert.equal(copyImg.name, "Sticker copy");
	});

	test("preserves group membership when duplicating a whole group and skips grouping on partial selection", () => {
		let start = addShape(
			document(),
			"rectangle",
			{ x: 100, y: 100, width: 80, height: 60, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 4 },
		);
		start = addShape(
			start,
			"ellipse",
			{ x: 250, y: 150, width: 80, height: 60, rotation: 0 },
			{ color: "#0A84FF", strokeWidth: 4 },
		);
		const shapes = start.layers.filter((layer) => layer.type === "shape");
		const ids = shapes.map((layer) => layer.id);
		const grouped = groupLayers(start, ids);
		assert.ok(grouped.groupId);

		// Whole group duplication creates a new group with the cloned member ids.
		const whole = duplicateLayersAt(
			grouped.document,
			ids,
			shift(30, 40),
			defaultLayerBox,
		);
		assert.equal(whole.copyIds.length, 2);
		assert.equal(whole.document.groups?.length, 2);
		const clonedGroup = whole.document.groups?.[1];
		assert.equal(clonedGroup?.name, grouped.document.groups?.[0]?.name);
		assert.deepEqual(clonedGroup?.layerIds, whole.copyIds);

		// Partial group duplication clones only the selected member with no new group.
		const partial = duplicateLayersAt(
			grouped.document,
			[ids[0]],
			shift(30, 40),
			defaultLayerBox,
		);
		assert.equal(partial.copyIds.length, 1);
		assert.equal(partial.document.groups?.length, 1);
	});

	test("skips locked layers and performs zero mutation on zero movement or locked-only selection", () => {
		const start = document();
		const unlockedId = textId(start);

		// Zero movement is a strict identity no-op.
		const zero = duplicateLayersAt(
			start,
			[unlockedId],
			shift(0, 0),
			defaultLayerBox,
		);
		assert.equal(zero.document, start);
		assert.deepEqual(zero.copyIds, []);

		// Locked-only selection is a strict identity no-op.
		const lockedOnly = duplicateLayersAt(
			start,
			["photo"],
			shift(50, 50),
			defaultLayerBox,
		);
		assert.equal(lockedOnly.document, start);
		assert.deepEqual(lockedOnly.copyIds, []);

		// Mixed locked + unlocked clones only the unlocked layer.
		const mixed = duplicateLayersAt(
			start,
			["photo", unlockedId],
			shift(50, 50),
			defaultLayerBox,
		);
		assert.equal(mixed.copyIds.length, 1);
		assert.equal(mixed.document.layers.length, start.layers.length + 1);
	});
});

describe("fillSlots", () => {
	const slotImage = (uri: string, width = 600, height = 400): SlotImage => ({
		uri,
		width,
		height,
		opaque: true,
	});

	test("fills from the start slot in reading order, preserves groups and ids, re-syncs bound lines, and returns extras", () => {
		let start: EditorDocument = createBlankDocument(1200, 800, null);
		const addSlot = (x: number, y: number) => {
			start = addShape(
				start,
				"rectangle",
				{ x, y, rotation: 0, width: 200, height: 100 },
				{ color: "#18191A", strokeWidth: 8, photoSlot: true },
			);
			return start.layers.at(-1)?.id ?? "";
		};
		const left = addSlot(200, 300);
		const middle = addSlot(500, 300);
		const right = addSlot(800, 300);
		const grouped = groupLayers(start, [left, middle, right]);
		assert.ok(grouped.groupId);
		start = grouped.document;

		start = addShape(
			start,
			"arrow",
			{ x: 400, y: 600, rotation: 0, width: 300, height: 0 },
			{ color: "#18191A", strokeWidth: 8 },
		);
		const arrowId = start.layers.at(-1)?.id ?? "";
		start = setLineEndpoints(
			start,
			arrowId,
			{ x: 100, y: 600 },
			{ x: 300, y: 300 },
			{ endBinding: { layerId: left, anchor: "right" } },
		);

		const boxOf = (layer: Layer): Box =>
			layer.id === left
				? { halfWidth: 900, halfHeight: 500 }
				: defaultLayerBox(layer);
		const images = [
			slotImage("file:///one.jpg"),
			slotImage("file:///two.jpg", 400, 800),
			slotImage("file:///three.jpg"),
			slotImage("file:///four.jpg"),
		];
		const result = fillSlots(start, middle, images, boxOf);
		assert.deepEqual(result.rest, [images[3]]);
		assert.deepEqual(
			result.document.layers.slice(0, 3).map((layer) => layer.id),
			[left, middle, right],
		);
		assert.equal(result.document.layers[0].type, "image");
		assert.equal(
			result.document.layers[0].type === "image" &&
				result.document.layers[0].uri,
			"file:///two.jpg",
		);
		assert.equal(
			result.document.layers[1].type === "image" &&
				result.document.layers[1].uri,
			"file:///one.jpg",
		);
		assert.equal(
			result.document.layers[2].type === "image" &&
				result.document.layers[2].uri,
			"file:///three.jpg",
		);
		assert.equal(result.document.groups?.[0]?.id, grouped.groupId);
		assert.deepEqual(result.document.groups?.[0]?.layerIds, [
			left,
			middle,
			right,
		]);

		const filledLeft = result.document.layers[0];
		const arrow = result.document.layers.find((layer) => layer.id === arrowId);
		assert.ok(arrow?.type === "shape" && arrow.shape === "arrow");
		const expectedEnd = connectorPortPoint(filledLeft, "right", boxOf);
		const endpoints = lineEndpoints(arrow);
		assert.ok(Math.abs(endpoints.end.x - expectedEnd.x) < 1e-6);
		assert.ok(Math.abs(endpoints.end.y - expectedEnd.y) < 1e-6);
	});

	test("leaves the document alone for no images, missing, hidden, locked, or non-slot starts", () => {
		const base = addShape(
			createBlankDocument(400, 300, "#ffffff"),
			"rectangle",
			{ x: 200, y: 150, rotation: 0, width: 100, height: 60 },
			{ color: "#0000ff", strokeWidth: 4, photoSlot: true },
		);
		const slotId = base.layers.at(-1)?.id ?? "";
		const images = [slotImage("file:///a.jpg"), slotImage("file:///b.jpg")];
		const empty = fillSlots(base, slotId, [], defaultLayerBox);
		assert.equal(empty.document, base);
		assert.deepEqual(empty.rest, []);

		for (const [document, startId] of [
			[base, "gone"],
			[setLayerFlag(base, slotId, "hidden", true), slotId],
			[setLayerFlag(base, slotId, "locked", true), slotId],
		] as const) {
			const result = fillSlots(document, startId, images, defaultLayerBox);
			assert.equal(result.document, document);
			assert.deepEqual(result.rest, images);
			assert.notEqual(result.rest, images);
		}

		const ellipseDoc = addShape(
			createBlankDocument(400, 300, "#ffffff"),
			"ellipse",
			{ x: 200, y: 150, rotation: 0, width: 100, height: 60 },
			{ color: "#0000ff", strokeWidth: 4 },
		);
		const ellipseId = ellipseDoc.layers.at(-1)?.id ?? "";
		const ellipseResult = fillSlots(
			ellipseDoc,
			ellipseId,
			images,
			defaultLayerBox,
		);
		assert.equal(ellipseResult.document, ellipseDoc);
		assert.deepEqual(ellipseResult.rest, images);
	});
});

const windowStyle: CopiedLayerStyle = {
	type: "image",
	adjustments: null,
	cornerRadius: 0,
	borderColor: null,
	shadow: null,
	chrome: { style: "macos", theme: "light" },
	shapeMask: null,
	opacity: 1,
};

describe("pasting a window onto a photo", () => {
	test("moves an arrow between two photos onto both new edges", () => {
		const blank = createBlankDocument(2000, 1000, null);
		const photo = (id: string, x: number): ImageLayer => ({
			...createImageLayer(blank, `file:///${id}.png`, 600, 400, true),
			id,
			transform: { x, y: 500, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const left = photo("left", 400);
		const right = photo("right", 1600);
		const arrow: LineShape = {
			...(createShapeLayer(
				"arrow",
				{ x: 1000, y: 300, width: 1200, height: 0, rotation: 0 },
				{ color: "#FF3B30", strokeWidth: 4 },
			) as LineShape),
			startBinding: { layerId: "left", anchor: "top" },
			endBinding: { layerId: "right", anchor: "top" },
		};
		const after = pasteLayerStyle(
			{ ...blank, layers: [left, right, arrow] },
			["left", "right"],
			windowStyle,
			defaultLayerBox,
		);
		const [first, second, line] = after.layers as [
			ImageLayer,
			ImageLayer,
			LineShape,
		];
		const { start, end } = lineEndpoints(line);
		assertNear(start, connectorPortPoint(first, "top"));
		assertNear(end, connectorPortPoint(second, "top"));
		assert.ok(start.y < 300 && end.y < 300);
	});

	test("keeps what's over it on the same pixels", () => {
		const base = createDocumentFromImage("file:///a.png", 1280, 800, true);
		const photo = { ...(base.layers[0] as ImageLayer), locked: false };
		const at = drawnAt(photo, { x: 100, y: 100 });
		const box = createRedactionBox(
			{ x: at.x - 20, y: at.y - 10, width: 40, height: 20 },
			black,
		);
		const after = pasteLayerStyle(
			{ ...base, layers: [photo, box] },
			["photo"],
			windowStyle,
			defaultLayerBox,
		);
		const [image, redaction] = after.layers;
		assert.equal(redaction.transform.y, 127);
		assertNear(
			redaction.transform,
			drawnAt(image as ImageLayer, { x: 100, y: 100 }),
		);
	});
});

describe("copying step badges", () => {
	const boxOf = (_layer: Layer): Box => ({ halfWidth: 20, halfHeight: 20 });
	const badgeStyle = { color: "#ff0000", strokeWidth: 4 };
	const badges = (
		...texts: (string | undefined)[]
	): { document: EditorDocument; ids: string[] } => {
		let d = createBlankDocument(400, 300, null);
		for (const [i, badgeText] of texts.entries()) {
			d = addShape(
				d,
				"badge",
				{ x: 50 + i * 50, y: 50, rotation: 0, width: 40, height: 40 },
				badgeStyle,
			);
			const layers = d.layers.slice();
			const badge = layers[i] as BoxShape;
			layers[i] = badgeText === undefined ? badge : { ...badge, badgeText };
			d = { ...d, layers };
		}
		return { document: d, ids: d.layers.map((layer) => layer.id) };
	};
	const letters = (document: EditorDocument): EditorDocument => ({
		...document,
		layers: document.layers.map((layer) => ({
			...(layer as BoxShape),
			badgeSequence: "letters",
		})),
	});
	const texts = (document: EditorDocument) =>
		document.layers.map((layer) => shapeBadgeText(layer as BoxShape));
	const nudge = {
		dx: 10,
		dy: 10,
		scale: 1,
		rotation: 0,
		pivot: { x: 0, y: 0 },
	};
	const paths = {
		duplicate: (document: EditorDocument, ids: string[]) =>
			duplicateLayers(document, ids).document,
		"drag a copy": (document: EditorDocument, ids: string[]) =>
			duplicateLayersAt(document, ids, nudge, defaultLayerBox).document,
		paste: (document: EditorDocument, ids: string[]) => {
			const copied = copyLayers(document, ids);
			assert.ok(copied);
			return pasteLayers(document, copied, [], boxOf).document;
		},
	};

	for (const [name, copy] of Object.entries(paths)) {
		describe(name, () => {
			test("numbers the copy after the highest", () => {
				const { document: start, ids } = badges(undefined, "2", "3");
				const next = copy(start, [ids[0]]);
				assert.deepEqual(texts(next).sort(), ["1", "2", "3", "4"]);
				for (const layer of start.layers)
					assert.ok(next.layers.includes(layer));
			});

			test("numbers several copies from the lowest up", () => {
				const { document: start, ids } = badges("3", "2", undefined);
				const next = copy(start, [ids[0], ids[1]]);
				const added = next.layers.filter((layer) => !ids.includes(layer.id));
				assert.deepEqual(
					added.map((layer) => shapeBadgeText(layer as BoxShape)),
					["5", "4"],
				);
			});

			test("numbers copies with the same number in layer order", () => {
				const { document: start, ids } = badges("2", "2");
				const next = copy(start, ids);
				const added = next.layers.filter((layer) => !ids.includes(layer.id));
				assert.deepEqual(
					added.map((layer) => shapeBadgeText(layer as BoxShape)),
					["3", "4"],
				);
			});

			test("letters count on their own", () => {
				const { document: lettered } = badges(undefined, "B");
				const { document: numbered } = badges("7");
				const start = {
					...numbered,
					layers: [...letters(lettered).layers, ...numbered.layers],
				};
				const next = copy(start, [start.layers[0].id, start.layers[2].id]);
				const added = next.layers.filter(
					(layer) => !start.layers.some((old) => old.id === layer.id),
				);
				assert.deepEqual(
					added.map((layer) => shapeBadgeText(layer as BoxShape)),
					["C", "8"],
				);
			});

			test("copies custom text as it is", () => {
				const { document: start, ids } = badges("NEW", "0", "007");
				assert.deepEqual(texts(copy(start, ids)).sort(), [
					"0",
					"0",
					"007",
					"007",
					"NEW",
					"NEW",
				]);
			});

			test("counts a hidden badge holding the highest number", () => {
				const { document: start, ids } = badges(undefined, "9");
				const next = copy(setLayerFlag(start, ids[1], "hidden", true), [
					ids[0],
				]);
				assert.deepEqual(texts(next).sort(), ["1", "10", "9"]);
			});
		});
	}

	test("leaves the default number implied", () => {
		const { document: start, ids } = badges(undefined);
		const copied = copyLayers(start, ids);
		assert.ok(copied);
		const { document: next } = pasteLayers(
			createBlankDocument(400, 300, null),
			copied,
			[],
			boxOf,
		);
		assert.equal("badgeText" in next.layers[0], false);
	});

	test("inserting a 1, 2, 3 kit twice counts on the second time", () => {
		const { document: kit, ids } = badges(undefined, "2", "3");
		const copied = copyLayers(kit, ids);
		assert.ok(copied);
		const blank = createBlankDocument(400, 300, null);
		const once = pasteLayers(blank, copied, [], boxOf).document;
		assert.deepEqual(texts(once), ["1", "2", "3"]);
		const twice = pasteLayers(once, copied, [], boxOf).document;
		assert.deepEqual(texts(twice), ["1", "2", "3", "4", "5", "6"]);
	});

	test("pasting a cut badge takes a new number if Cut closed the gap", () => {
		const { document: start, ids } = badges(undefined, "2", "3");
		const paste = (id: string) => {
			const copied = copyLayers(start, [id]);
			assert.ok(copied);
			return texts(
				pasteLayers(deleteLayers(start, [id]), copied, [], boxOf).document,
			);
		};
		assert.deepEqual(paste(ids[1]), ["1", "2", "3"]);
		assert.deepEqual(paste(ids[2]), ["1", "2", "3"]);
	});

	test("pasting a cut badge keeps its number when nothing took it", () => {
		const { document: start, ids } = badges(undefined, "5");
		const copied = copyLayers(start, [ids[1]]);
		assert.ok(copied);
		const cut = { ...start, layers: [start.layers[0]] };
		assert.deepEqual(texts(pasteLayers(cut, copied, [], boxOf).document), [
			"1",
			"5",
		]);
	});
});

describe("moving a group with a locked redaction", () => {
	const blank = createBlankDocument(1000, 1000, null);
	const photo: ImageLayer = {
		...createImageLayer(blank, "file:///photo.png", 400, 200, true),
		id: "placed",
		transform: { x: 300, y: 300, scaleX: 1, scaleY: 1, rotation: 0 },
	};
	const blurBox = {
		...createRedactionBox(
			{ x: 200, y: 280, width: 100, height: 40 },
			{ type: "blur", radius: 12 },
		),
		id: "box",
		locked: true,
	};
	const brushed = {
		...createRedactionStrokes(
			{ type: "pen", points: [320, 300, 400, 300], width: 30 },
			{ type: "pixelate", size: 16 },
		),
		id: "brushed",
		locked: true,
	};
	const masked = {
		type: "redaction" as const,
		id: "masked",
		shape: "mask" as const,
		mask: "file:///mask.png",
		width: 80,
		height: 40,
		effect: black,
		transform: { x: 260, y: 300, scaleX: 1, scaleY: 1, rotation: 0 },
		hidden: false,
		locked: true,
	};
	const lockedShape = {
		...createShapeLayer(
			"rectangle",
			{ x: 300, y: 300, width: 50, height: 50, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 4 },
		),
		id: "shape",
		locked: true,
	};
	const label = {
		...createShapeLayer(
			"rectangle",
			{ x: 800, y: 700, width: 100, height: 40, rotation: 0 },
			{ color: "#0A84FF", strokeWidth: 4 },
		),
		id: "label",
	};
	const movedIds = (document: EditorDocument, ids: readonly string[]) =>
		layersToMove(document, ids, defaultLayerBox).map((layer) => layer.id);

	test("moves, scales, rotates, and nudges locked redactions with a single-unlocked group while keeping them locked", () => {
		const start: EditorDocument = {
			...blank,
			layers: [photo, blurBox, lockedShape, brushed, masked],
			groups: [
				{
					id: "g",
					name: "ID card",
					layerIds: [
						photo.id,
						blurBox.id,
						lockedShape.id,
						brushed.id,
						masked.id,
					],
				},
			],
		};
		assert.deepEqual(movedIds(start, [photo.id]), [
			"placed",
			"box",
			"brushed",
			"masked",
		]);

		const nudged = nudgeLayers(start, [photo.id], 40, -25, defaultLayerBox);
		for (const id of ["placed", "box", "brushed", "masked"]) {
			const before = findLayer(start, id);
			const after = findLayer(nudged, id);
			assert.ok(before && after);
			assert.equal(after.transform.x, before.transform.x + 40, id);
			assert.equal(after.transform.y, before.transform.y - 25, id);
			assert.equal(after.locked, before.locked, id);
		}
		assert.equal(findLayer(nudged, "shape"), lockedShape);

		const transformed = transformLayers(
			start,
			[photo.id],
			{
				pivot: { x: 300, y: 300 },
				dx: 100,
				dy: 50,
				scale: 2,
				rotation: Math.PI / 2,
			},
			defaultLayerBox,
		);
		const afterPhoto = findLayer(transformed, "placed");
		const afterBox = findLayer(transformed, "box");
		const afterBrushed = findLayer(transformed, "brushed");
		const afterMasked = findLayer(transformed, "masked");
		assert.ok(afterPhoto && afterBox && afterBrushed && afterMasked);
		assert.equal(afterPhoto.transform.x, 400);
		assert.equal(afterPhoto.transform.y, 350);
		assert.equal(afterPhoto.transform.scaleX, 2);
		assertNear(afterBox.transform, { x: 400, y: 250 });
		assert.equal(afterBox.transform.rotation, Math.PI / 2);
		assert.equal(afterBox.locked, true);
		assert.equal(
			afterBox.type === "redaction" &&
				afterBox.shape === "box" &&
				afterBox.width,
			200,
		);
		assert.equal(
			afterBox.type === "redaction" &&
				afterBox.effect.type === "blur" &&
				afterBox.effect.radius,
			25.6,
		);
		assert.equal(afterBrushed.transform.scaleX, 2);
		assert.equal(afterBrushed.locked, true);
		assert.equal(
			afterBrushed.type === "redaction" &&
				afterBrushed.effect.type === "pixelate" &&
				afterBrushed.effect.size,
			48,
		);
		assert.equal(afterMasked.transform.scaleX, 2);
		assert.equal(afterMasked.locked, true);
		assert.equal(findLayer(transformed, "shape"), lockedShape);
	});

	test("leaves a locked redaction put when it only covers a stationary locked layer", () => {
		const lockedPhoto: ImageLayer = { ...photo, locked: true };
		const start: EditorDocument = {
			...blank,
			layers: [lockedPhoto, blurBox, label],
			groups: [
				{
					id: "g",
					name: "Group 1",
					layerIds: [lockedPhoto.id, blurBox.id, label.id],
				},
			],
		};
		assert.deepEqual(movedIds(start, [label.id]), ["label"]);
		const nudged = nudgeLayers(start, [label.id], 50, 20, defaultLayerBox);
		assert.equal(findLayer(nudged, "placed"), lockedPhoto);
		assert.equal(findLayer(nudged, "box"), blurBox);
		assert.equal(findLayer(nudged, "label")?.transform.x, 850);

		const turned = transformLayers(
			start,
			[label.id],
			{
				pivot: { x: 800, y: 700 },
				dx: 30,
				dy: 40,
				scale: 1.5,
				rotation: 0.5,
			},
			defaultLayerBox,
		);
		assert.equal(findLayer(turned, "box"), blurBox);
		assert.equal(findLayer(turned, "label")?.transform.x, 830);
	});

	test("moves a locked redaction that covers both a stationary locked layer and a moving layer", () => {
		const lockedPhoto: ImageLayer = { ...photo, locked: true };
		const note = {
			...createShapeLayer(
				"rectangle",
				{ x: 250, y: 300, width: 60, height: 40, rotation: 0 },
				{ color: "#34C759", strokeWidth: 4 },
			),
			id: "note",
		};
		const start: EditorDocument = {
			...blank,
			layers: [lockedPhoto, note, blurBox, label],
			groups: [
				{
					id: "g",
					name: "Group 1",
					layerIds: [lockedPhoto.id, note.id, blurBox.id, label.id],
				},
			],
		};
		assert.deepEqual(movedIds(start, [note.id, label.id]), [
			"note",
			"box",
			"label",
		]);
		const nudged = nudgeLayers(
			start,
			[note.id, label.id],
			30,
			10,
			defaultLayerBox,
		);
		assert.equal(findLayer(nudged, "placed"), lockedPhoto);
		assert.equal(findLayer(nudged, "note")?.transform.x, 280);
		assert.equal(
			findLayer(nudged, "box")?.transform.x,
			blurBox.transform.x + 30,
		);
		assert.equal(findLayer(nudged, "label")?.transform.x, 830);
	});

	test("carries a hidden locked redaction, skips partial groups, ungrouped redactions, and locked-only selections", () => {
		const hiddenBox = { ...blurBox, hidden: true };
		const withHidden: EditorDocument = {
			...blank,
			layers: [photo, hiddenBox],
			groups: [{ id: "g", name: "G", layerIds: [photo.id, hiddenBox.id] }],
		};
		assert.deepEqual(movedIds(withHidden, [photo.id]), ["placed", "box"]);

		// Partial group (drilled into one of two unlocked layers) leaves locked redaction behind.
		const multi: EditorDocument = {
			...blank,
			layers: [photo, blurBox, label],
			groups: [
				{ id: "g", name: "G", layerIds: [photo.id, blurBox.id, label.id] },
			],
		};
		assert.deepEqual(movedIds(multi, [photo.id]), ["placed"]);
		assert.deepEqual(movedIds(multi, [photo.id, label.id]), [
			"placed",
			"box",
			"label",
		]);

		// Ungrouped locked redaction is not carried when only the photo is selected.
		const ungrouped: EditorDocument = {
			...blank,
			layers: [photo, blurBox],
		};
		assert.deepEqual(movedIds(ungrouped, [photo.id]), ["placed"]);

		// Locked redaction alone cannot be moved, nudged, resized, or restyled.
		assert.deepEqual(movedIds(withHidden, [hiddenBox.id]), []);
		assert.equal(
			nudgeLayers(multi, [blurBox.id], 20, 20, defaultLayerBox),
			multi,
		);
		assert.equal(
			transformLayers(
				multi,
				[blurBox.id],
				{ pivot: { x: 0, y: 0 }, dx: 20, dy: 20, scale: 1, rotation: 0 },
				defaultLayerBox,
			),
			multi,
		);
		assert.equal(
			restyleLayers(
				multi,
				[blurBox.id],
				{ effect: { type: "solid", color: "#FFFFFF" } },
				defaultLayerBox,
			),
			multi,
		);
	});
});

describe("overlappingRedactionsAbove and including left-out redactions", () => {
	const blank = createBlankDocument(1000, 1000, null);
	const photo: ImageLayer = {
		...createImageLayer(blank, "file:///photo.png", 200, 200, true),
		id: "placed",
		transform: { x: 500, y: 500, scaleX: 1, scaleY: 1, rotation: 0 },
	};

	test("finds locked and unlocked visible redactions above the selection and skips hidden, below, or non-overlapping ones", () => {
		const below = {
			...createRedactionBox(
				{ x: 450, y: 450, width: 100, height: 100 },
				{ type: "solid", color: "#000000" },
			),
			id: "below",
		};
		const hidden = {
			...createRedactionBox(
				{ x: 450, y: 450, width: 100, height: 100 },
				{ type: "blur", radius: 12 },
			),
			id: "hidden",
			hidden: true,
		};
		const far = {
			...createRedactionBox(
				{ x: 800, y: 800, width: 80, height: 80 },
				{ type: "pixelate", size: 16 },
			),
			id: "far",
		};
		const unlocked = {
			...createRedactionBox(
				{ x: 460, y: 460, width: 80, height: 80 },
				{ type: "blur", radius: 16 },
			),
			id: "unlocked",
		};
		const locked = {
			...createRedactionBox(
				{ x: 520, y: 520, width: 120, height: 80 },
				{ type: "pixelate", size: 20 },
			),
			id: "locked",
			locked: true,
		};
		const document: EditorDocument = {
			...blank,
			layers: [below, photo, hidden, far, unlocked, locked],
		};

		assert.deepEqual(
			overlappingRedactionsAbove(document, [photo], defaultLayerBox).map(
				(layer) => layer.id,
			),
			["unlocked", "locked"],
		);
		assert.deepEqual(
			overlappingRedactionsAbove(
				document,
				[photo, unlocked],
				defaultLayerBox,
			).map((layer) => layer.id),
			["locked"],
		);
	});

	test("uses two-sided OBB SAT for rotated layers and stroke segments for brushed redactions", () => {
		// Rotated diagonal bar near photo's corner: its AABB overlaps photo,
		// but the rotated box is >30 px away from (600, 600).
		const diagonalMiss = {
			...createRedactionBox(
				{ x: 530, y: 620, width: 200, height: 20 },
				{ type: "solid", color: "#000000" },
			),
			id: "diag-miss",
			transform: {
				x: 630,
				y: 630,
				scaleX: 1,
				scaleY: 1,
				rotation: -Math.PI / 4,
			},
		};
		const diagonalHit = {
			...createRedactionBox(
				{ x: 500, y: 500, width: 200, height: 20 },
				{ type: "solid", color: "#000000" },
			),
			id: "diag-hit",
			transform: {
				x: 590,
				y: 590,
				scaleX: 1,
				scaleY: 1,
				rotation: -Math.PI / 4,
			},
		};
		// Brushed redaction with two strokes straddling photo without touching it.
		const brushedMiss = {
			...createRedactionStrokes(
				{ type: "pen", points: [400, 300, 600, 300], width: 24 },
				{ type: "blur", radius: 12 },
			),
			id: "brush-miss",
		};
		brushedMiss.strokes.push({
			type: "pen",
			points: [-100, 400, 100, 400],
			width: 24,
		});
		// Brushed redaction passing across photo.
		const brushedHit = {
			...createRedactionStrokes(
				{ type: "pen", points: [420, 500, 580, 500], width: 24 },
				{ type: "blur", radius: 12 },
			),
			id: "brush-hit",
		};
		const document: EditorDocument = {
			...blank,
			layers: [photo, diagonalMiss, diagonalHit, brushedMiss, brushedHit],
		};

		assert.deepEqual(
			overlappingRedactionsAbove(document, [photo], layerBounds).map(
				(layer) => layer.id,
			),
			["diag-hit", "brush-hit"],
		);
	});

	test("deduplicates a redaction overlapping multiple selected layers", () => {
		const second: ImageLayer = {
			...photo,
			id: "second",
			transform: { x: 650, y: 500, scaleX: 1, scaleY: 1, rotation: 0 },
		};
		const spanning = {
			...createRedactionBox(
				{ x: 520, y: 460, width: 160, height: 80 },
				{ type: "solid", color: "#000000" },
			),
			id: "spanning",
		};
		const document: EditorDocument = {
			...blank,
			layers: [photo, second, spanning],
		};

		assert.deepEqual(
			overlappingRedactionsAbove(document, [photo, second], layerBounds).map(
				(layer) => layer.id,
			),
			["spanning"],
		);
	});

	test("copyLayersWithRedactions unlocks overlapping redactions and preserves z-order", () => {
		const middle = createShapeLayer(
			"rectangle",
			{ x: 500, y: 500, width: 50, height: 50, rotation: 0 },
			{ color: "#0A84FF", strokeWidth: 4 },
		);
		const redaction = {
			...createRedactionBox(
				{ x: 450, y: 450, width: 100, height: 100 },
				{ type: "blur", radius: 14 },
			),
			id: "cover",
			locked: true,
		};
		const document: EditorDocument = {
			...blank,
			layers: [photo, middle, redaction],
		};
		const copied = copyLayersWithRedactions(document, [photo.id], layerBounds);
		assert.ok(copied);
		assert.deepEqual(
			copied.layers.map((layer) => [layer.id, layer.locked]),
			[
				[photo.id, false],
				[redaction.id, false],
			],
		);
	});

	test("duplicateLayers and duplicateLayersAt keep base offset and reuse copy ids when including redactions", () => {
		const hugeRedaction = {
			...createRedactionBox(
				{ x: 200, y: 200, width: 600, height: 600 },
				{ type: "blur", radius: 16 },
			),
			id: "huge",
			locked: true,
		};
		const document: EditorDocument = {
			...blank,
			layers: [photo, hugeRedaction],
		};
		const plain = duplicateLayers(document, [photo.id]);
		const included = duplicateLayers(document, [photo.id], {
			extraRedactionIds: [hugeRedaction.id],
			reuseCopyIds: new Map([[photo.id, plain.copyIds[0]]]),
		});
		const plainPhotoCopy = findLayer(plain.document, plain.copyIds[0]);
		const includedPhotoCopy = findLayer(included.document, included.copyIds[0]);
		const includedRedactionCopy = findLayer(
			included.document,
			included.copyIds[1],
		);
		assert.ok(plainPhotoCopy && includedPhotoCopy && includedRedactionCopy);
		assert.equal(includedPhotoCopy.id, plainPhotoCopy.id);
		assert.equal(includedPhotoCopy.transform.x, plainPhotoCopy.transform.x);
		assert.equal(includedPhotoCopy.transform.y, plainPhotoCopy.transform.y);
		assert.equal(includedRedactionCopy.locked, false);
		assert.equal(
			includedRedactionCopy.transform.x - hugeRedaction.transform.x,
			plainPhotoCopy.transform.x - photo.transform.x,
		);

		const change = {
			pivot: { x: 500, y: 500 },
			dx: 60,
			dy: -40,
			scale: 1,
			rotation: 0,
		};
		const plainAt = duplicateLayersAt(
			document,
			[photo.id],
			change,
			layerBounds,
		);
		const includedAt = duplicateLayersAt(
			document,
			[photo.id],
			change,
			layerBounds,
			{
				extraRedactionIds: [hugeRedaction.id],
				reuseCopyIds: new Map([[photo.id, plainAt.copyIds[0]]]),
			},
		);
		assert.equal(includedAt.copyIds.length, 2);
		assert.equal(includedAt.copyIds[0], plainAt.copyIds[0]);
		const atRedaction = findLayer(includedAt.document, includedAt.copyIds[1]);
		assert.ok(atRedaction);
		assert.equal(atRedaction.locked, false);
		assert.equal(atRedaction.transform.x, hugeRedaction.transform.x + 60);
		assert.equal(atRedaction.transform.y, hugeRedaction.transform.y - 40);
	});
});
