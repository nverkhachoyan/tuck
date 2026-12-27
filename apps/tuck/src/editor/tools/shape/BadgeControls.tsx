import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useEffect, useRef, useState } from "react";
import {
	Pressable,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	View,
} from "react-native";
import { Segmented } from "@/ui/controls/Segmented";
import { handleEscapeKeyPress, interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	numerals,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { BarChip } from "../../controls/BarControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow } from "../../controls/PropertyRow";
import { ToolOption } from "../../controls/ToolTray";
import {
	type BadgeSequence,
	badgeSequences,
	MAX_BADGE_TEXT_LENGTH,
} from "../../layers/shape/shape";
import type { BadgeControlsState, ShapeStyleControls } from "./useShapeTool";

const SEQUENCE_LABELS: Record<BadgeSequence, string> = {
	numbers: "1, 2, 3",
	letters: "A, B, C",
};

const SEQUENCE_SHORT: Record<BadgeSequence, string> = {
	numbers: "123",
	letters: "ABC",
};

function BadgeValueEditor({
	badge,
	sequence,
}: {
	badge: BadgeControlsState;
	sequence: BadgeSequence;
}) {
	const [draft, setDraft] = useState(badge.value);
	const [focused, setFocused] = useState(false);
	const inputRef = useRef<TextInputInstance>(null);
	const initialValue = useRef(badge.value);
	const cancelled = useRef(false);

	useEffect(() => {
		if (!focused) setDraft(badge.value);
	}, [badge.value, focused]);

	const commit = (raw: string) => {
		const trimmed = raw.trim().slice(0, MAX_BADGE_TEXT_LENGTH);
		if (trimmed.length > 0) {
			badge.onChangeValue(trimmed);
			setDraft(trimmed);
		} else {
			setDraft(badge.value);
		}
	};

	const resetLabel = badge.editingSelected
		? `Reset label to ${sequence === "letters" ? "A" : "1"}`
		: `Reset counter to ${sequence === "letters" ? "A" : "1"}`;

	return (
		<View style={styles.valueRow}>
			<TextInput
				ref={inputRef}
				value={draft}
				maxLength={MAX_BADGE_TEXT_LENGTH}
				maxFontSizeMultiplier={1.35}
				accessibilityLabel={
					badge.editingSelected ? "Badge label" : "Next badge label"
				}
				autoCapitalize="characters"
				autoCorrect={false}
				selectTextOnFocus
				onFocus={() => {
					initialValue.current = badge.value;
					setFocused(true);
				}}
				onBlur={() => {
					setFocused(false);
					if (!cancelled.current) commit(draft);
					cancelled.current = false;
				}}
				onChangeText={(text) => {
					const next = text.slice(0, MAX_BADGE_TEXT_LENGTH);
					setDraft(next);
					if (next.trim().length > 0) {
						badge.onChangeValue(next);
					}
				}}
				onKeyPress={(event) => {
					handleEscapeKeyPress(event, () => {
						cancelled.current = true;
						const prior = initialValue.current;
						setDraft(prior);
						if (prior !== badge.value) badge.onChangeValue(prior);
						inputRef.current?.blur();
					});
				}}
				onSubmitEditing={() => commit(draft)}
				style={[styles.input, focused && styles.inputFocused]}
			/>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={resetLabel}
				onPress={badge.onReset}
				hitSlop={compactControls ? 4 : 7}
				style={(state) => {
					const { hovered, pressed } = interaction(state);
					return [
						styles.resetButton,
						webTransition,
						hovered && styles.resetHovered,
						pressed && styles.resetPressed,
					];
				}}
			>
				<MaterialCommunityIcons
					name="restart"
					size={16}
					color={colors.textPrimary}
				/>
				<Text numberOfLines={1} style={styles.resetLabel}>
					Reset
				</Text>
			</Pressable>
		</View>
	);
}

function ResequenceButton({ onPress }: { onPress: () => void }) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel="Resequence badges"
			onPress={onPress}
			hitSlop={compactControls ? 4 : 7}
			style={(state) => {
				const { hovered, pressed } = interaction(state);
				return [
					styles.resetButton,
					webTransition,
					hovered && styles.resetHovered,
					pressed && styles.resetPressed,
				];
			}}
		>
			<MaterialCommunityIcons
				name="format-list-numbered"
				size={16}
				color={colors.textPrimary}
			/>
			<Text numberOfLines={1} style={styles.resetLabel}>
				Resequence
			</Text>
		</Pressable>
	);
}

export function BadgeSequenceSegments({
	controller: { settings, change },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<OptionSegments
			label="Badge sequence"
			options={badgeSequences.map((seq) => ({
				title: SEQUENCE_SHORT[seq],
			}))}
			selected={badgeSequences.indexOf(settings.badgeSequence)}
			onSelect={(index) => {
				const next = badgeSequences[index];
				if (next) change((current) => ({ ...current, badgeSequence: next }));
			}}
		/>
	);
}

export function BadgeValueChip({
	controller: { settings, badge },
}: {
	controller: ShapeStyleControls;
}) {
	if (!badge) return null;
	const chipText = badge.editingSelected
		? `#${badge.value}`
		: `Next: ${badge.nextValue}`;
	return (
		<BarChip
			label={badge.editingSelected ? "Badge label" : "Next badge"}
			icon="numeric-1-circle-outline"
			text={chipText}
			textStyle={numerals}
		>
			<View style={styles.popover}>
				<Text style={styles.sectionLabel}>
					{badge.editingSelected ? "Badge label" : "Next step"}
				</Text>
				<BadgeValueEditor badge={badge} sequence={settings.badgeSequence} />
				{badge.editingSelected && (
					<Text style={styles.hint}>Next tap places {badge.nextValue}</Text>
				)}
				{badge.onResequence && (
					<ResequenceButton onPress={badge.onResequence} />
				)}
			</View>
		</BarChip>
	);
}

export function BadgePropertyRows({
	controller: { settings, change, badge },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<>
			<PropertyRow label="Sequence" stacked>
				<Segmented
					accessibilityLabel="Badge sequence"
					options={badgeSequences.map((seq) => ({
						title: SEQUENCE_LABELS[seq],
					}))}
					selected={badgeSequences.indexOf(settings.badgeSequence)}
					onSelect={(index) => {
						const next = badgeSequences[index];
						if (next)
							change((current) => ({ ...current, badgeSequence: next }));
					}}
				/>
			</PropertyRow>
			{badge && (
				<PropertyRow label={badge.editingSelected ? "Label" : "Next"}>
					<BadgeValueEditor badge={badge} sequence={settings.badgeSequence} />
				</PropertyRow>
			)}
			{badge?.onResequence && (
				<PropertyRow label="Order">
					<ResequenceButton onPress={badge.onResequence} />
				</PropertyRow>
			)}
		</>
	);
}

export function BadgeDockChip({
	controller: { settings, change, badge },
}: {
	controller: ShapeStyleControls;
}) {
	if (!badge) return null;
	return (
		<BarChip
			label="Step badge options"
			placement="above"
			text={`#${badge.value}`}
			textStyle={numerals}
		>
			<View style={styles.popover}>
				<Segmented
					accessibilityLabel="Badge sequence"
					options={badgeSequences.map((seq) => ({
						title: SEQUENCE_LABELS[seq],
					}))}
					selected={badgeSequences.indexOf(settings.badgeSequence)}
					onSelect={(index) => {
						const next = badgeSequences[index];
						if (next)
							change((current) => ({ ...current, badgeSequence: next }));
					}}
				/>
				<View style={styles.section}>
					<Text style={styles.sectionLabel}>
						{badge.editingSelected ? "Label" : "Next step"}
					</Text>
					<BadgeValueEditor badge={badge} sequence={settings.badgeSequence} />
				</View>
				{badge.onResequence && (
					<ResequenceButton onPress={badge.onResequence} />
				)}
			</View>
		</BarChip>
	);
}

export function BadgeTrayOptions({
	controller: { settings, change, badge },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<>
			<ToolOption label="Sequence">
				<Segmented
					accessibilityLabel="Badge sequence"
					options={badgeSequences.map((seq) => ({
						title: SEQUENCE_LABELS[seq],
					}))}
					selected={badgeSequences.indexOf(settings.badgeSequence)}
					onSelect={(index) => {
						const next = badgeSequences[index];
						if (next)
							change((current) => ({ ...current, badgeSequence: next }));
					}}
				/>
			</ToolOption>
			{badge && (
				<ToolOption label={badge.editingSelected ? "Label" : "Next step"}>
					<BadgeValueEditor badge={badge} sequence={settings.badgeSequence} />
				</ToolOption>
			)}
			{badge?.onResequence && (
				<ToolOption label="Order">
					<ResequenceButton onPress={badge.onResequence} />
				</ToolOption>
			)}
		</>
	);
}

const CONTROL_HEIGHT = compactControls ? 30 : 36;

const styles = StyleSheet.create({
	popover: {
		gap: space.sm,
		minWidth: 216,
	},
	section: {
		gap: space.xxs,
	},
	sectionLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
	hint: {
		...typography.caption,
		color: colors.textSecondary,
	},
	valueRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	input: {
		...typography.labelStrong,
		...numerals,
		width: 72,
		height: CONTROL_HEIGHT,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
		borderCurve: "continuous",
		borderWidth: 1,
		borderColor: colors.cardEdge,
		backgroundColor: colors.field,
		color: colors.textPrimary,
		textAlign: "center",
	},
	inputFocused: {
		borderColor: colors.textPrimary,
	},
	resetButton: {
		height: CONTROL_HEIGHT,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 5,
	},
	resetHovered: {
		backgroundColor: colors.controlFillHover,
	},
	resetPressed: {
		backgroundColor: colors.controlFillPressed,
		transform: [{ scale: 0.98 }],
	},
	resetLabel: {
		...typography.label,
		color: colors.textPrimary,
	},
});
