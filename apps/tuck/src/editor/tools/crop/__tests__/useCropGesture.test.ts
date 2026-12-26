import { expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";
import { echoedDrag, lateDrag, unseenDrag } from "@/ui/__tests__/panDrags";
import type { CropState } from "../cropGeometry";
import { useCropGesture } from "../useCropGesture";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(),
	useHoverGesture: jest.fn(),
	useSimultaneousGestures: jest.fn(),
}));

const box = { x: 100, y: 100, width: 400, height: 400 };
const shared = <T>(value: T) => ({ value }) as SharedValue<T>;

async function setup() {
	const crop = shared({
		box,
		straighten: 0,
		quarterTurns: 0,
		flipped: false,
	} as unknown as CropState);
	const dragging = shared(false);
	await renderHook(() =>
		useCropGesture({
			crop,
			viewport: shared({ scale: 1, offsetX: 0, offsetY: 0 }),
			area: { x: 0, y: 0, width: 600, height: 600 },
			photo: { width: 600, height: 600 },
			ratio: shared<number | null>(null),
			dragging,
			onEnd: () => {},
			onHover: () => {},
		}),
	);
	const pan = jest.mocked(usePanGesture).mock.lastCall?.[0] as object;
	return { pan, crop, dragging };
}

test("a quick drag of a corner crops as a slow one does", async () => {
	const slow = await setup();
	lateDrag(slow.pan, { to: 80 });
	expect(slow.crop.value.box).toEqual({
		x: 180,
		y: 180,
		width: 320,
		height: 320,
	});
	for (const play of [unseenDrag, echoedDrag]) {
		const quick = await setup();
		play(quick.pan, { to: 80 });
		expect(quick.crop.value.box).toEqual(slow.crop.value.box);
		expect(quick.dragging.value).toBe(false);
	}
});

test("a tap and a canceled drag leave the box", async () => {
	const { pan, crop } = await setup();
	unseenDrag(pan, { to: 4 });
	unseenDrag(pan, { to: 80, canceled: true });
	expect(crop.value.box).toEqual(box);
});
