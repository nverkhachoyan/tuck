import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Highlight } from "@/ui/controls/Highlight";
import { RingChoice } from "@/ui/controls/RingChoice";
import { chosenOnWeb } from "@/ui/interaction";
import { colors, radii, space, typography } from "@/ui/theme";
import { ColorChip, ColorOptions } from "./ColorOptions";
import { BarChip } from "./ContextBar";
import { OptionSegments } from "./OptionSegments";
import type { RedactLook } from "./redactLook";
import { ToolChoices, ToolOption } from "./ToolOptions";

export const EFFECTS = [
	{ title: "Solid", effect: "solid", icon: "format-color-fill" },
	{ title: "Blur", effect: "blur", icon: "blur" },
	{ title: "Pixelate", effect: "pixelate", icon: "checkerboard" },
] as const;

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
			icon={current.icon}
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

// A popover's effects, with the strengths of blur or pixelate under them. A null
// `look` is a mix of effects, with none chosen.
export function EffectChoices({
	look,
	onChange,
	close,
}: {
	look: RedactLook | null;
	onChange: (change: Partial<RedactLook>) => void;
	close: () => void;
}) {
	return (
		<View style={styles.effectChoices}>
			<OptionSegments
				label="Effect"
				options={EFFECTS.map(({ title, icon }) => ({ title, icon }))}
				selected={EFFECTS.findIndex(({ effect }) => effect === look?.effect)}
				onSelect={(index) => {
					const next = EFFECTS[index]?.effect;
					if (next && next !== look?.effect) onChange({ effect: next });
					// Blur and pixelate show their strengths here next.
					if (next === "solid") close();
				}}
			/>
			{look && look.effect !== "solid" && (
				<StrengthChoices
					nowrap
					effect={look.effect}
					strength={look.strength}
					onPick={(strength) => {
						onChange({ strength });
						close();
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
	if (effect !== "solid") {
		return (
			<MaterialCommunityIcons
				name={effect === "blur" ? "blur" : "checkerboard"}
				size={24}
				color={color}
			/>
		);
	}
	return (
		<View style={[styles.solidTile, { backgroundColor: settings.color }]} />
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
	solidTile: {
		width: 22,
		height: 22,
		borderRadius: 6,
		borderWidth: 1,
		borderColor: colors.swatchRing,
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
