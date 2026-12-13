import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Highlight } from "@/ui/controls/Highlight";
import { RingChoice } from "@/ui/controls/RingChoice";
import { chosenOnWeb } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography } from "@/ui/theme";
import { ColorChip, ColorOptions } from "./ColorOptions";
import { BarChip } from "./ContextBar";
import { OptionSegments } from "./OptionSegments";
import type { RedactLook } from "./redactLook";
import { ToolChoices, ToolOption } from "./ToolOptions";

const FILL_SIZE = 16;
const HATCH_STRIPES = 5;
const DOT_ROWS = 3;
const GLYPH_SIZE = 22;

/** Each effect shown by the fill it leaves: solid, hatched for blur, dotted for pixelate. */
function EffectFill({
	effect,
	color,
	ink,
	size = FILL_SIZE,
}: {
	effect: RedactLook["effect"];
	color: string;
	ink: string;
	size?: number;
}) {
	const frame = [styles.fill, { width: size, height: size, borderColor: ink }];
	if (effect === "solid") {
		return <View style={[frame, { backgroundColor: color }]} />;
	}
	if (effect === "blur") {
		const span = size * Math.SQRT2;
		return (
			<View style={frame}>
				<View
					style={[
						styles.hatch,
						{
							width: span,
							height: span,
							left: (size - span) / 2,
							top: (size - span) / 2,
						},
					]}
				>
					{Array.from({ length: HATCH_STRIPES }, (_, index) => (
						<View
							// biome-ignore lint/suspicious/noArrayIndexKey: fixed stripes
							key={index}
							style={[styles.stripe, { backgroundColor: ink }]}
						/>
					))}
				</View>
			</View>
		);
	}
	return (
		<View style={[frame, styles.dots]}>
			{Array.from({ length: DOT_ROWS * DOT_ROWS }, (_, index) => (
				<View
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed dots
					key={index}
					style={[styles.dot, { backgroundColor: ink }]}
				/>
			))}
		</View>
	);
}

export const EFFECTS = [
	{ title: "Solid", effect: "solid", icon: "format-color-fill" },
	{ title: "Blur", effect: "blur", icon: "blur" },
	{ title: "Pixelate", effect: "pixelate", icon: "checkerboard" },
] as const;

/** The effects as segments, each shown by its fill; a null color fills Solid with ink. */
export function effectSegments(solidColor: string | null) {
	return EFFECTS.map(({ title, effect }) => ({
		title,
		glyph: (ink: string) => (
			<EffectFill effect={effect} color={solidColor ?? ink} ink={ink} />
		),
	}));
}

const STRENGTH_NAMES = {
	blur: ["Light blur", "Medium blur", "Strong blur"],
	pixelate: ["Small pixels", "Medium pixels", "Large pixels"],
} as const;

type RedactLookProps<T extends RedactLook> = {
	settings: T;
	customColor: string | null;
	onChange: (settings: T) => void;
	onPickCustom: (color: string) => void;
	onEyedropper: () => void;
};

// Separate elements rather than a component, so a bar group can measure each.
export function redactLookItems<T extends RedactLook>({
	settings,
	customColor,
	onChange,
	onPickCustom,
	onEyedropper,
}: RedactLookProps<T>): ReactNode[] {
	const { effect } = settings;
	const current =
		EFFECTS.find((choice) => choice.effect === effect) ?? EFFECTS[0];
	return [
		<BarChip
			key="effect"
			label={current.title}
			glyph={
				<EffectFill
					effect={effect}
					color={settings.color}
					ink={colors.textPrimary}
				/>
			}
			text={current.title}
		>
			{(close) => (
				<EffectChoices
					look={settings}
					onChange={(change) => onChange({ ...settings, ...change })}
					close={close}
				/>
			)}
		</BarChip>,
		...(effect === "solid"
			? [
					<ColorChip
						key="color"
						label="Color"
						value={settings.color}
						customColor={customColor}
						onPick={(color) => color && onChange({ ...settings, color })}
						onPickCustom={onPickCustom}
						onEyedropper={onEyedropper}
					/>,
				]
			: [
					<StrengthChoices
						key="strength"
						nowrap
						effect={effect}
						strength={settings.strength}
						onPick={(strength) => onChange({ ...settings, strength })}
					/>,
				]),
	];
}

// The effects, in a popover or Properties, with the strengths of blur or pixelate under them. A null
// `look` is a mix of effects, with none chosen.
export function EffectChoices({
	look,
	onChange,
	close,
}: {
	look: RedactLook | null;
	onChange: (change: Partial<RedactLook>) => void;
	close?: () => void;
}) {
	return (
		<View style={styles.effectChoices}>
			<OptionSegments
				label="Effect"
				options={effectSegments(look?.effect === "solid" ? look.color : null)}
				selected={EFFECTS.findIndex(({ effect }) => effect === look?.effect)}
				onSelect={(index) => {
					const next = EFFECTS[index]?.effect;
					if (next && next !== look?.effect) onChange({ effect: next });
					// Blur and pixelate show their strengths here next.
					if (next === "solid") close?.();
				}}
			/>
			{look && look.effect !== "solid" && (
				<StrengthChoices
					nowrap
					effect={look.effect}
					strength={look.strength}
					onPick={(strength) => {
						onChange({ strength });
						close?.();
					}}
				/>
			)}
		</View>
	);
}

export function RedactLookOptions<T extends RedactLook>({
	settings,
	customColor,
	onChange,
	onPickCustom,
	onEyedropper,
}: RedactLookProps<T>) {
	const { effect } = settings;
	return (
		<>
			<ToolOption label="Effect">
				<ToolChoices>
					{EFFECTS.map(({ effect: choice, title }) => (
						<EffectChoice
							key={choice}
							label={title}
							selected={effect === choice}
							onPress={() => onChange({ ...settings, effect: choice })}
						>
							<EffectGlyph
								settings={settings}
								effect={choice}
								color={effect === choice ? colors.onHighlight : undefined}
							/>
						</EffectChoice>
					))}
				</ToolChoices>
			</ToolOption>
			{effect === "solid" ? (
				<ToolOption label="Color">
					<ColorOptions
						value={settings.color}
						customColor={customColor}
						onPick={(color) => color && onChange({ ...settings, color })}
						onPickCustom={onPickCustom}
						onEyedropper={onEyedropper}
					/>
				</ToolOption>
			) : (
				<ToolOption label="Strength">
					<StrengthChoices
						effect={effect}
						strength={settings.strength}
						onPick={(strength) => onChange({ ...settings, strength })}
					/>
				</ToolOption>
			)}
		</>
	);
}

export function StrengthChoices({
	effect,
	strength,
	nowrap = false,
	onPick,
}: {
	effect: Exclude<RedactLook["effect"], "solid">;
	strength: number;
	nowrap?: boolean;
	onPick: (strength: number) => void;
}) {
	return (
		<ToolChoices nowrap={nowrap}>
			{STRENGTH_NAMES[effect].map((name, index) => (
				<RingChoice
					key={name}
					label={name}
					selected={index === strength}
					onPress={() => onPick(index)}
				>
					{effect === "blur" ? (
						<StrengthDot strength={index} />
					) : (
						<PixelSquare strength={index} />
					)}
				</RingChoice>
			))}
		</ToolChoices>
	);
}

function StrengthDot({ strength }: { strength: number }) {
	const size = 14 + strength * 7;
	return (
		<View
			style={[
				styles.halo,
				{ width: size, height: size, borderRadius: size / 2 },
			]}
		>
			<View style={styles.core} />
		</View>
	);
}

function PixelSquare({ strength }: { strength: number }) {
	const size = 14 + strength * 6;
	return (
		<View style={[styles.pixels, { width: size, height: size }]}>
			<View style={[styles.pixel, styles.pixelLit]} />
			<View style={styles.pixel} />
			<View style={styles.pixel} />
			<View style={[styles.pixel, styles.pixelLit]} />
		</View>
	);
}

export function EffectGlyph({
	settings,
	effect,
	color = colors.textPrimary,
}: {
	settings: RedactLook;
	effect: RedactLook["effect"];
	color?: string;
}) {
	return (
		<EffectFill
			effect={effect}
			color={settings.color}
			ink={color}
			size={GLYPH_SIZE}
		/>
	);
}

function EffectChoice({
	label,
	selected,
	onPress,
	children,
}: {
	label: string;
	selected: boolean;
	onPress: () => void;
	children: ReactNode;
}) {
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ selected }}
			{...chosenOnWeb(selected)}
			style={styles.effectChoice}
		>
			{selected && <Highlight />}
			{children}
			<Text
				style={[styles.effectLabel, selected && styles.effectLabelSelected]}
			>
				{label}
			</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	fill: {
		borderRadius: 4,
		borderWidth: 1.5,
		overflow: "hidden",
	},
	hatch: {
		position: "absolute",
		justifyContent: "space-evenly",
		transform: [{ rotate: "-45deg" }],
	},
	stripe: {
		height: 1.5,
	},
	dots: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignContent: "space-evenly",
		justifyContent: "space-evenly",
	},
	dot: {
		width: "22%",
		aspectRatio: 1,
		borderRadius: 1,
	},
	effectChoices: {
		gap: space.sm,
	},
	effectChoice: {
		width: 56,
		height: 52,
		alignItems: "center",
		justifyContent: "center",
		gap: 3,
		borderRadius: radii.small,
	},
	effectLabel: {
		...typography.caption,
		color: colors.textPrimary,
	},
	effectLabelSelected: {
		color: colors.onHighlight,
	},
	halo: {
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.borderStrong,
	},
	core: {
		width: 8,
		height: 8,
		borderRadius: 4,
		backgroundColor: colors.textPrimary,
	},
	pixels: {
		flexDirection: "row",
		flexWrap: "wrap",
		borderRadius: 3,
		overflow: "hidden",
	},
	pixel: {
		width: "50%",
		height: "50%",
		backgroundColor: colors.borderStrong,
	},
	pixelLit: {
		backgroundColor: colors.textPrimary,
	},
});
