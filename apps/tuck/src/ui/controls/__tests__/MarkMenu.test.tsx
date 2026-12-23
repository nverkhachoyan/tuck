import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Modal } from "@/ui/overlays/Modal";
import { MarkMenu } from "../MarkMenu";

// Jest's `Modal` drops out of the tree once hidden, so its `onDismiss` couldn't
// be called afterwards as iOS calls it.
jest.mock("@/ui/overlays/Modal", () => ({
	Modal: jest.fn(
		({ visible, children }: { visible?: boolean; children?: unknown }) =>
			visible ? children : null,
	),
}));

const pick = jest.fn();
const nested = jest.fn();

async function renderMenu() {
	await render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 400, height: 800 },
				insets: { top: 0, right: 0, bottom: 0, left: 0 },
			}}
		>
			<MarkMenu
				items={[
					{ label: "Pick", onPress: pick },
					{
						type: "submenu",
						label: "More",
						items: [{ label: "Nested", onPress: nested }],
					},
				]}
			/>
		</SafeAreaProvider>,
	);
}

const modal = () => {
	const props = jest.mocked(Modal).mock.lastCall?.[0];
	if (!props) throw new Error("No modal has rendered");
	return props;
};
const openMenu = () => fireEvent.press(screen.getByLabelText("Tuck menu"));
const press = (label: string) => fireEvent.press(screen.getByLabelText(label));
const dismiss = () => act(() => modal().onDismiss?.());
const closeUnchosen = () => act(() => modal().onRequestClose?.({} as never));

beforeEach(() => {
	pick.mockClear();
	nested.mockClear();
});

describe("on iOS", () => {
	test.each([
		["an item", ["Pick"], pick],
		["a submenu's item", ["More", "Nested"], nested],
	])("%s runs once the menu's modal has gone", async (_, path, action) => {
		await renderMenu();
		await openMenu();
		for (const label of path) await press(label);
		expect(modal().visible).toBe(false);
		expect(action).not.toHaveBeenCalled();
		await dismiss();
		expect(action).toHaveBeenCalledTimes(1);
	});

	test("closing without choosing runs nothing, not even an old choice", async () => {
		await renderMenu();
		await openMenu();
		await press("Pick");
		await dismiss();
		await openMenu();
		await closeUnchosen();
		await dismiss();
		expect(pick).toHaveBeenCalledTimes(1);
		expect(nested).not.toHaveBeenCalled();
	});
});

test("off iOS an item runs within the press, with the menu still up", async () => {
	jest.replaceProperty(Platform, "OS", "android");
	await renderMenu();
	await openMenu();
	const shown: unknown[] = [];
	pick.mockImplementation(() => shown.push(modal().visible));
	await press("Pick");
	expect(shown).toEqual([true]);
});
