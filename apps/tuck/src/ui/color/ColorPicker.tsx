import { useRef, useState } from "react";
import {
	Platform,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
	type ViewInstance,
	type ViewProps,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { IconButton } from "../controls/IconButton";
import { STEP_ACTIONS, stepOf, type WebKeyDownEvent } from "../controls/Slider";
import { handleEscapeKeyPress } from "../interaction";
import { MAX_TEXT_SCALE } from "../Text";
import { colors, radii, typography } from "../theme";
import { useNormalizedDrag } from "../useNormalizedDrag";
import { ColorSliderBar, colorThumbStyles } from "./ColorSliderBar";
import { type Hsv, hexToHsv, hsvToHex, parseTypedHex } from "./color";
import { gradientBackground, HUE_GRADIENT } from "./gradient";

const MIN_WIDTH = 290;
const FIELD_HEIGHT = 120;
const HUE_STEP = 10;
const FIELD_STEP = 0.05;

type FieldChannel = "saturation" | "value";

const FIELD_ARROWS: Record<string, [FieldChannel, 1 | -1]> = {
	ArrowRight: ["saturation", 1],
	ArrowLeft: ["saturation", -1],
	ArrowUp: ["value", 1],
	ArrowDown: ["value", -1],
};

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
	const stepField = (channel: FieldChannel, step: 1 | -1) =>
		nudge({
			...latest.current,
			[channel]: Math.min(
				1,
				Math.max(0, latest.current[channel] + step * FIELD_STEP),
			),
		});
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
					<FieldSliders hsv={hsv} onStep={stepField} />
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

function FieldSliders({
	hsv,
	onStep,
}: {
	hsv: Hsv;
	onStep: (channel: FieldChannel, step: 1 | -1) => void;
}) {
	const [tabStop, setTabStop] = useState<FieldChannel>("saturation");
	const saturation = useRef<ViewInstance>(null);
	const brightness = useRef<ViewInstance>(null);
	const sliders = { saturation, value: brightness };

	const handleKeyDown = (event: WebKeyDownEvent) => {
		const arrow = FIELD_ARROWS[event.nativeEvent.key];
		if (!arrow) return;
		event.preventDefault();
		event.stopPropagation();
		const [channel, step] = arrow;
		sliders[channel].current?.focus();
		onStep(channel, step);
	};
	const sliderProps = (channel: FieldChannel): ViewProps => {
		const percent = Math.round(hsv[channel] * 100);
		return {
			accessible: true,
			accessibilityRole: "adjustable",
			"aria-valuemin": 0,
			"aria-valuemax": 100,
			"aria-valuenow": percent,
			"aria-valuetext": `${percent}%`,
			accessibilityActions: STEP_ACTIONS,
			onAccessibilityAction: (event) => onStep(channel, stepOf(event)),
			...(Platform.OS === "web" &&
				({
					// The arrows a screen reader sends to step a slider follow this.
					"aria-orientation": channel === "value" ? "vertical" : "horizontal",
					tabIndex: channel === tabStop ? 0 : -1,
					onFocus: () => setTabStop(channel),
					onKeyDown: handleKeyDown,
				} as ViewProps)),
		};
	};
	return (
		<>
			<View
				ref={saturation}
				accessibilityLabel="Saturation"
				{...sliderProps("saturation")}
				style={[styles.fill, styles.saturation]}
			/>
			<View
				ref={brightness}
				accessibilityLabel="Brightness"
				{...sliderProps("value")}
				style={[styles.fill, styles.brightness]}
			/>
		</>
	);
}

const noOutline =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

function HexField({
	color,
	onPick,
}: {
	color: string;
	onPick: (hex: string) => void;
}) {
	const inputRef = useRef<TextInputInstance>(null);
	const cancelled = useRef(false);
	const [typed, setTyped] = useState<string | null>(null);
	const [focused, setFocused] = useState(false);
	const pick = () => {
		if (typed === null) return;
		const hex = parseTypedHex(typed);
		if (hex && hex !== color) onPick(hex);
		setTyped(null);
	};
	return (
		<TextInput
			ref={inputRef}
			maxFontSizeMultiplier={MAX_TEXT_SCALE}
			value={typed ?? color}
			onChangeText={setTyped}
			onFocus={() => setFocused(true)}
			onSubmitEditing={pick}
			onBlur={() => {
				setFocused(false);
				if (!cancelled.current) pick();
				cancelled.current = false;
				setTyped(null);
			}}
			onKeyPress={(event) => {
				handleEscapeKeyPress(event, () => {
					cancelled.current = true;
					setTyped(null);
					inputRef.current?.blur();
				});
			}}
			selectTextOnFocus
			autoCapitalize="characters"
			autoCorrect={false}
			spellCheck={false}
			maxLength={7}
			accessibilityLabel="Hex color"
			style={[styles.hex, focused && styles.hexFocused, noOutline]}
		/>
	);
}

const RED: Hsv = { hue: 0, saturation: 1, value: 1 };

// Follows `value`, keeping the last hue through grays, which have none. `latest`
// is for gesture callbacks that run between renders.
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
	// Each fades to its own color at zero alpha, so neither passes through gray.
	whiteAcross: gradientBackground(
		"linear-gradient(to right, #FFFFFF, rgba(255, 255, 255, 0))",
	),
	blackDown: gradientBackground(
		"linear-gradient(to bottom, rgba(0, 0, 0, 0), #000000)",
	),
	// On web both fill the field, so either's focus ring goes around it, and a
	// drag doesn't take focus. Native screen readers need each in its own place.
	saturation:
		Platform.OS === "web" ? { pointerEvents: "none" } : { right: "50%" },
	brightness:
		Platform.OS === "web" ? { pointerEvents: "none" } : { left: "50%" },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: 16,
	},
	grow: {
		flex: 1,
	},
	hues: gradientBackground(HUE_GRADIENT),
	hex: {
		...typography.numeral,
		width: 84,
		height: 30,
		paddingHorizontal: 8,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.field,
		color: colors.textPrimary,
		textAlign: "center",
	},
	hexFocused: {
		borderColor: colors.textPrimary,
	},
});
