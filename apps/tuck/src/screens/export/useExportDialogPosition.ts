import { useState } from "react";
import { type LayoutChangeEvent, StyleSheet } from "react-native";
import {
	DIALOG_LAYOUT,
	type DialogParts,
	dialogHeights,
	dialogPosition,
	type OptionalRows,
} from "./exportDialogPosition";

// The top is set once the parts are measured, and again only for a new window
// size. Until then the dialog must stay invisible.
export function useExportDialogPosition({
	enabled,
	windowWidth,
	windowHeight,
	shown,
	sliderHeight,
}: {
	enabled: boolean;
	windowWidth: number;
	windowHeight: number;
	shown: OptionalRows;
	sliderHeight: number;
}) {
	const [parts, setParts] = useState<Partial<DialogParts>>({});
	const [anchor, setAnchor] = useState<{
		width: number;
		height: number;
		top: number;
	} | null>(null);

	if (!enabled) {
		// The phone sheet may change what's chosen, so measure afresh after it.
		if (anchor) {
			setAnchor(null);
			setParts({});
		}
	} else if (
		isMeasured(parts) &&
		(anchor?.width !== windowWidth || anchor.height !== windowHeight)
	) {
		const { top } = dialogPosition({
			windowHeight,
			...dialogHeights(parts, shown, sliderHeight, StyleSheet.hairlineWidth),
		});
		setAnchor({ width: windowWidth, height: windowHeight, top });
	}

	const top = anchor?.top ?? DIALOG_LAYOUT.margin;
	return {
		placed: anchor !== null,
		top,
		maxHeight: windowHeight - DIALOG_LAYOUT.margin - top,
		measure: (part: keyof DialogParts) =>
			enabled
				? (event: LayoutChangeEvent) => {
						const { height } = event.nativeEvent.layout;
						setParts((current) =>
							current[part] === height
								? current
								: { ...current, [part]: height },
						);
					}
				: undefined,
	};
}

// A record, so a part added to `DialogParts` has to be listed here.
const PARTS: Record<keyof DialogParts, true> = {
	header: true,
	controls: true,
	actions: true,
	formatField: true,
	fieldHeader: true,
	buttonRow: true,
};

function isMeasured(parts: Partial<DialogParts>): parts is DialogParts {
	return Object.keys(PARTS).every((part) => part in parts);
}
