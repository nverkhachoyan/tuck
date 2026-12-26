import { expect, jest, test } from "@jest/globals";
import { render, renderHook } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";
import { echoedDrag, lateDrag, unseenDrag } from "@/ui/__tests__/panDrags";
import type { CanvasLookups } from "../../canvas/input/canvasTool";
import { useDialGesture } from "../../canvas/input/useCanvasTap";
import { Dial } from "../Dial";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(),
	useTapGesture: jest.fn(),
	useCompetingGestures: jest.fn(),
	GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));

const scale = {
	step: 1,
	pxPerStep: 2,
	tickEvery: 5,
	majorEvery: 10,
	snap: 1,
};

function control() {
	const value = { value: 0 } as SharedValue<number>;
	const onEnd = jest.fn();
	const drag = {
		value,
		scale,
		max: 40,
		onBegin: () => {},
		onChange: (next: number) => {
			value.value = next;
		},
		onEnd,
	};
	return { value, onEnd, drag };
}

const lastPan = () =>
	jest.mocked(usePanGesture).mock.lastCall?.[0] as unknown as object;

async function dial() {
	const { value, onEnd, drag } = control();
	await render(
		<Dial
			{...drag}
			label="Straighten"
			increaseLabel="More"
			decreaseLabel="Less"
			valueText={String}
		/>,
	);
	return { pan: lastPan(), value, onEnd };
}

async function photo() {
	const { value, onEnd, drag } = control();
	await renderHook(() =>
		useDialGesture({
			input: { type: "dial", drag, imageId: null },
			scale: 1,
			lookups: {} as CanvasLookups,
			alone: { value: true } as SharedValue<boolean>,
		}),
	);
	return { pan: lastPan(), value, onEnd };
}

// The ruler turns against the finger, and the photo with it. Each starts after
// its own few pixels.
test.each([
	["the dial", dial, 2, -1],
	["the photo", photo, 8, 1],
] as const)(
	"a quick drag of %s turns it as far as a slow one",
	async (_, open, slop, sign) => {
		const { pan, value, onEnd } = await open();
		const turned = sign * 20;
		for (const play of [
			() => lateDrag(pan, { from: slop, to: slop + 40 }),
			() => lateDrag(pan, { from: slop + 25, to: slop + 40 }),
			() => unseenDrag(pan, { to: slop + 40 }),
			() => echoedDrag(pan, { to: slop + 40 }),
			// It stays where the last update left it.
			() => lateDrag(pan, { from: slop, to: slop + 40, end: slop + 60 }),
		]) {
			value.value = 0;
			onEnd.mockClear();
			play();
			expect(value.value).toBe(turned);
			expect(onEnd).toHaveBeenCalledTimes(1);
		}
		unseenDrag(pan, { to: 1000 });
		expect(value.value).toBe(sign * 40);
	},
);

test.each([
	["the dial", dial],
	["the photo", photo],
] as const)(
	"a tap, a second finger and a canceled drag leave %s",
	async (_, open) => {
		const { pan, value } = await open();
		unseenDrag(pan, { to: 4 });
		unseenDrag(pan, { to: 50, fingers: 2 });
		unseenDrag(pan, { to: 50, canceled: true });
		expect(value.value).toBe(0);
	},
);
