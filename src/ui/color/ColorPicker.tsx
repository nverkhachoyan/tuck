import { useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { IconButton } from "../controls/IconButton";
import { radii } from "../theme";
import { ColorSliderBar, colorThumbStyles } from "./ColorSliderBar";
import { gradientBackground, HUE_GRADIENT } from "./gradient";
import { HexField } from "./HexField";
import { type Hsv, hexToHsv, hsvToHex } from "./hsv";
import { useNormalizedDrag } from "./useNormalizedDrag";

// Standard widths and heights for color picker controls.
const MIN_WIDTH = 290;
const FIELD_HEIGHT = 120;
const HUE_STEP = 10;

/**
 * 2D saturation/brightness field and 1D hue slider for picking colors.
 * - `value`: current hex color `#RRGGBB`.
 * - `onChange`: live color update during drag.
 * - `onChangeEnd`: committed color when touch releases.
 * - `onEyedropper`: optional canvas color picker callback.
 */
export function ColorPicker({
	value,
	onChange,
	onChangeEnd,
	onEyedropper,
}: {
	value: string;
	onChange?: (color: string) => void;
	onChangeEnd: (color: string) => void;
	onEyedropper?: () => void;
}) {
	const { hsv, latest, change, end, nudge } = useHsvColor(
		value,
		onChange,
		onChangeEnd,
	);
	const field = useNormalizedDrag(
		(x, y) => change({ ...latest.current, saturation: x, value: 1 - y }),
		end,
	);

	const adjustHue = (step: 1 | -1) =>
		nudge({ ...hsv, hue: clampHue(hsv.hue + step * HUE_STEP) });
	const pickTyped = (hex: string) => {
		const next = hexToHsv(hex, hsv.hue);
		if (!next) return;
		change(next);
		onChangeEnd(hex);
	};

	const pure = hsvToHex({ hue: hsv.hue, saturation: 1, value: 1 });
	const color = hsvToHex(hsv);
	return (
		<View style={styles.picker}>
			<GestureDetector gesture={field.gesture}>
				<View
					onLayout={field.onLayout}
					accessible
					accessibilityLabel="Saturation and brightness"
					accessibilityValue={{ text: color }}
					style={[styles.field, { backgroundColor: pure }]}
				>
					<View style={[styles.fill, styles.whiteAcross]} />
					<View style={[styles.fill, styles.blackDown]} />
					<View
						style={[
							colorThumbStyles.thumb,
							{
								left: `${hsv.saturation * 100}%`,
								top: `${(1 - hsv.value) * 100}%`,
								backgroundColor: color,
							},
						]}
					/>
				</View>
			</GestureDetector>
			<View style={styles.row}>
				{onEyedropper && (
					<IconButton
						icon="eyedrop-outline"
						label="Pick a color from the canvas"
						onPress={onEyedropper}
					/>
				)}
				<ColorSliderBar
					value={hsv.hue / 360}
					thumbColor={pure}
					background={styles.hues}
					onMove={(x) => change({ ...latest.current, hue: x * 360 })}
					onEnd={end}
					accessibilityLabel="Hue"
					accessibilityValue={{ min: 0, max: 360, now: Math.round(hsv.hue) }}
					onStep={adjustHue}
					style={styles.grow}
				/>
				{Platform.OS === "web" && <HexField color={color} onPick={pickTyped} />}
			</View>
		</View>
	);
}

const RED: Hsv = { hue: 0, saturation: 1, value: 1 };

/**
 * The HSV state behind a custom color control, kept in step with `value`.
 * - `hsv`: what the controls show; a gray from `value` keeps the last hue.
 * - `latest`: the newest color, for gesture callbacks between renders.
 * - `change`: shows a color and reports it to `onChange`.
 * - `end`: commits the newest color to `onChangeEnd`.
 * - `nudge`: changes and commits at once, for accessibility steps.
 */
export function useHsvColor(
	value: string,
	onChange: ((color: string) => void) | undefined,
	onChangeEnd: (color: string) => void,
) {
	const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value) ?? RED);
	const [lastValue, setLastValue] = useState(value);
	if (value !== lastValue) {
		setLastValue(value);
		if (value !== hsvToHex(hsv)) setHsv(hexToHsv(value, hsv.hue) ?? hsv);
	}

	const latest = useRef(hsv);
	latest.current = hsv;
	const change = (next: Hsv) => {
		latest.current = next;
		setHsv(next);
		onChange?.(hsvToHex(next));
	};
	const end = () => onChangeEnd(hsvToHex(latest.current));
	const nudge = (next: Hsv) => {
		change(next);
		end();
	};
	return { hsv, latest, change, end, nudge };
}

/** Keeps a hue within 0 to 360 degrees. */
export function clampHue(hue: number): number {
	return Math.min(360, Math.max(0, hue));
}

const styles = StyleSheet.create({
	picker: {
		alignSelf: "stretch",
		minWidth: MIN_WIDTH,
		gap: 14,
		paddingTop: 6,
		paddingBottom: 4,
	},
	field: {
		height: FIELD_HEIGHT,
		borderRadius: radii.small,
	},
	fill: {
		...StyleSheet.absoluteFill,
		borderRadius: radii.small,
	},
	// Explicitly white and black at zero opacity to avoid gray midpoint.
	whiteAcross: gradientBackground(
		"linear-gradient(to right, #FFFFFF, rgba(255, 255, 255, 0))",
	),
	blackDown: gradientBackground(
		"linear-gradient(to bottom, rgba(0, 0, 0, 0), #000000)",
	),
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: 16,
	},
	grow: {
		flex: 1,
	},
	hues: gradientBackground(HUE_GRADIENT),
});
