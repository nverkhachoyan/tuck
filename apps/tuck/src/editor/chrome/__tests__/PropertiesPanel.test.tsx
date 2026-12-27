import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, render, renderHook } from "@testing-library/react-native";
import * as reanimated from "react-native-reanimated";
import { layerBounds } from "../../canvas/selection/layerBounds";
import { resizeMode } from "../../canvas/selection/layerTargets";
import {
	holdGroup,
	type LiveTransform,
	useLiveTransform,
} from "../../canvas/selection/liveTransform";
import {
	createBlankDocument,
	type EditorDocument,
	findLayer,
} from "../../document/document";
import { groupBounds } from "../../document/geometry";
import { createImageLayer, type ImageLayer } from "../../layers/image/image";
import { createRedactionBox } from "../../layers/redaction/redaction";
import { createShapeLayer } from "../../layers/shape/shape";
import { useStore } from "../../store";
import { selectSelectedLayers } from "../../store/selectors";
import {
	PropertiesPanel,
	type PropertiesPanelCallbacks,
} from "../PropertiesPanel";

type NumberFieldProps = {
	accessibilityLabel: string;
	value: number | null;
	readOnly?: boolean;
	onCommit: (value: number) => void;
};

const mockFields = new Map<string, NumberFieldProps>();

jest.mock("@/ui/controls/NumberField", () => ({
	NumberField: (props: NumberFieldProps) => {
		mockFields.set(props.accessibilityLabel, props);
		return null;
	},
}));
jest.mock("../ImageFrameControls", () => ({
	ImageFramePropertySection: () => null,
}));
jest.mock("../../tools/cut/CutProperties", () => ({
	CutProperties: () => null,
}));
jest.mock("../../tools/adjust/AdjustPanel", () => ({
	AdjustPropertySection: () => null,
}));
jest.mock("../../tools/redact/RedactPanel", () => ({
	RedactProperties: () => null,
}));
jest.mock("../../tools/shape/ShapeProperties", () => ({
	ShapeProperties: () => null,
}));
jest.mock("../../tools/shape/ShapeLabelControls", () => ({
	ShapeLabelProperties: () => null,
}));
jest.mock("../../controls/BlendControls", () => ({
	BlendChip: () => null,
}));
jest.mock("../../controls/ColorControls", () => ({
	ColorChip: () => null,
}));
jest.mock("../../tools/canvas/CanvasProperties", () => ({
	CanvasProperties: () => null,
}));

const noopCallbacks: PropertiesPanelCallbacks = {
	documentSize: { width: 1000, height: 1000 },
	adjustReveal: 0,
	takeAdjustReveal: () => false,
	onAdjusting: () => {},
	onRestylePreview: () => {},
	onEditCut: () => {},
	onRemoveBg: () => {},
	onEditShapeLabel: () => {},
};

const { actions } = useStore.getState();
let projects = 0;

function Panel({ live }: { live: LiveTransform }) {
	const layers = useStore(selectSelectedLayers);
	return (
		<PropertiesPanel layers={layers} live={live} callbacks={noopCallbacks} />
	);
}

async function openPanel(
	document: EditorDocument,
	selectedIds: readonly string[],
) {
	mockFields.clear();
	actions.openDocument(document, `props-${++projects}`);
	actions.selectLayers(selectedIds);
	const { result } = await renderHook(() => useLiveTransform());
	const live = result.current;
	await render(<Panel live={live} />);
	return live;
}

const field = (name: string): NumberFieldProps => {
	const got = mockFields.get(name);
	if (!got) throw new Error(`missing field ${name}`);
	return got;
};

const currentDoc = (): EditorDocument => {
	const doc = useStore.getState().document;
	if (!doc) throw new Error("expected an open document");
	return doc;
};

describe("PropertiesPanel with a locked redaction in a group", () => {
	const blank = createBlankDocument(1000, 1000, null);
	const photo: ImageLayer = {
		...createImageLayer(blank, "file:///photo.png", 400, 200, true),
		id: "photo-1",
		transform: { x: 300, y: 300, scaleX: 1, scaleY: 1, rotation: 0 },
	};
	const redaction = {
		...createRedactionBox(
			{ x: 200, y: 280, width: 100, height: 40 },
			{ type: "blur", radius: 12 },
		),
		id: "redact-1",
		locked: true,
	};
	const singleGroupDoc: EditorDocument = {
		...blank,
		layers: [photo, redaction],
		groups: [{ id: "g", name: "Group 1", layerIds: [photo.id, redaction.id] }],
	};

	beforeEach(() => {
		mockFields.clear();
	});

	test("X, Y, W, and Rotation transform both the unlocked photo and its locked redaction in one undo step", async () => {
		await openPanel(singleGroupDoc, [photo.id]);
		expect(field("X").readOnly).toBe(false);
		expect(field("Y").readOnly).toBe(false);
		expect(field("Width").readOnly).toBe(false);
		expect(field("Rotation").readOnly).toBe(false);
		expect(field("Rotation").value).toBeCloseTo(0, 6);

		// Move X by +50.
		const beforeMove = currentDoc();
		const steps = useStore.getState().past.length;
		await act(async () => field("X").onCommit((field("X").value ?? 0) + 50));
		expect(useStore.getState().past.length).toBe(steps + 1);
		const afterMove = currentDoc();
		expect(findLayer(afterMove, photo.id)?.transform.x).toBeCloseTo(350, 5);
		expect(findLayer(afterMove, redaction.id)?.transform.x).toBeCloseTo(
			redaction.transform.x + 50,
			5,
		);
		expect(findLayer(afterMove, redaction.id)?.locked).toBe(true);
		await act(async () => actions.undo());
		expect(useStore.getState().document).toBe(beforeMove);

		// Scale Width from 400 to 600 (1.5x about top-left (100, 200)).
		await act(async () => field("Width").onCommit(600));
		const afterScale = currentDoc();
		expect(findLayer(afterScale, photo.id)?.transform.scaleX).toBeCloseTo(
			1.5,
			5,
		);
		const scaledRedaction = findLayer(afterScale, redaction.id);
		expect(
			scaledRedaction?.type === "redaction" &&
				scaledRedaction.shape === "box" &&
				scaledRedaction.width,
		).toBeCloseTo(150, 5);
		expect(scaledRedaction?.locked).toBe(true);
		await act(async () => actions.undo());
		expect(useStore.getState().document).toBe(beforeMove);

		// Rotate by 90° about the photo's center (300, 300).
		await act(async () => field("Rotation").onCommit(90));
		const afterTurn = currentDoc();
		expect(findLayer(afterTurn, photo.id)?.transform.rotation).toBeCloseTo(
			Math.PI / 2,
			5,
		);
		const turnedRedaction = findLayer(afterTurn, redaction.id);
		expect(turnedRedaction?.transform.rotation).toBeCloseTo(Math.PI / 2, 5);
		// Redaction started at (250, 300), i.e. (-50, 0) from (300, 300) -> rotates to (300, 250).
		expect(turnedRedaction?.transform.x).toBeCloseTo(300, 5);
		expect(turnedRedaction?.transform.y).toBeCloseTo(250, 5);
		expect(field("Rotation").value).toBeCloseTo(90, 5);
		await act(async () => actions.undo());
		expect(useStore.getState().document).toBe(beforeMove);
	});

	test("shows live rotation of the single unlocked layer during a group rotate gesture", async () => {
		let trigger: (() => void) | null = null;
		const spy = jest
			.spyOn(reanimated, "useAnimatedReaction")
			.mockImplementation(((
				prepare: () => unknown,
				react: (now: unknown, before: unknown) => void,
			) => {
				trigger = () => react(prepare(), null);
			}) as never);
		try {
			const live = await openPanel(singleGroupDoc, [photo.id]);
			const members = [photo, redaction].map((layer) => ({
				transform: layer.transform,
				box: layerBounds(layer),
				resizeMode: resizeMode(layer),
				effect: layer.type === "redaction" ? layer.effect : undefined,
			}));
			const bounds = groupBounds(members);
			if (!bounds) throw new Error("expected group bounds");
			holdGroup(live, {
				ids: [photo.id, redaction.id],
				selectedIds: [photo.id],
				members,
				state: { ...bounds, resizeMode: "none" },
			});
			live.rotation.value = Math.PI / 4;
			await act(async () => trigger?.());
			expect(field("Rotation").value).toBeCloseTo(45, 4);
		} finally {
			spy.mockRestore();
		}
	});

	test("leaves a stationary locked redaction put when only its locked photo is beneath it", async () => {
		const lockedPhoto: ImageLayer = { ...photo, locked: true };
		const label = createShapeLayer(
			"rectangle",
			{ x: 750, y: 600, width: 100, height: 40, rotation: 0 },
			{ color: "#34C759", strokeWidth: 4, fillMode: "filled" },
		);
		const doc: EditorDocument = {
			...blank,
			layers: [lockedPhoto, redaction, label],
			groups: [
				{
					id: "g",
					name: "Group 1",
					layerIds: [lockedPhoto.id, redaction.id, label.id],
				},
			],
		};
		await openPanel(doc, [label.id]);
		await act(async () => field("X").onCommit((field("X").value ?? 0) + 40));
		const after = currentDoc();
		expect(findLayer(after, label.id)?.transform.x).toBeCloseTo(790, 5);
		expect(findLayer(after, redaction.id)).toBe(redaction);
		expect(findLayer(after, lockedPhoto.id)).toBe(lockedPhoto);
	});

	test("keeps all transform fields read-only when only the locked redaction is selected", async () => {
		await openPanel(singleGroupDoc, [redaction.id]);
		expect(field("X").readOnly).toBe(true);
		expect(field("Y").readOnly).toBe(true);
		expect(field("Width").readOnly).toBe(true);
		expect(field("Height").readOnly).toBe(true);
		expect(field("Rotation").readOnly).toBe(true);
	});
});
