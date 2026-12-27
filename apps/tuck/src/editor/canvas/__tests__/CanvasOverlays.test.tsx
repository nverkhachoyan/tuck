import { expect, jest, test } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { type ComponentProps, useEffect } from "react";
import { CanvasOverlays } from "../CanvasOverlays";

function Strip({ onUnmount }: { onUnmount: () => void }) {
	useEffect(() => onUnmount, [onUnmount]);
	return null;
}

test("the phone's selection strip stays mounted for another layer, with the press on it", async () => {
	const unmounted = jest.fn<() => void>();
	const overlays = (selectedId: string) => {
		const props = {
			view: {
				size: { width: 390, height: 600 },
				viewport: { scale: 1 },
				zoom: null,
			},
			interaction: {
				selection: { id: selectedId, layerIds: [selectedId], transforms: true },
				interacting: { value: false },
			},
			insets: { bottom: 0, tray: 0 },
			showPhoneControls: true,
			selectionBar: <Strip onUnmount={unmounted} />,
		} as unknown as ComponentProps<typeof CanvasOverlays>;
		return <CanvasOverlays {...props} />;
	};
	const { rerender, unmount } = await render(overlays("a"));
	await rerender(overlays("b"));
	expect(unmounted).not.toHaveBeenCalled();
	await unmount();
	expect(unmounted).toHaveBeenCalledTimes(1);
});
