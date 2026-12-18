import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { chosenOnWeb, interaction } from "@/ui/interaction";
import { Popover } from "@/ui/overlays/Popover";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { PenGlyph } from "../controls/PenGlyph";
import { ToolButton, ToolGrid, ToolRow } from "../controls/ToolButton";
import { ToolGlyph } from "../controls/ToolGlyph";
import type {
	ToolEntry,
	ToolSection,
	ToolStarters,
	ToolVariant,
} from "../controls/toolList";
import { isSpotlightTool } from "./editorChrome";

/** Every tool the editor offers, and how to start each. */
export type Toolbox = {
	entries: readonly ToolEntry[];
	sections: readonly ToolSection[];
	// Ids whose buttons spin.
	busy: readonly string[];
	// Without a photo, the tools that need one are left out.
	hasImage: boolean;
	startTool: ToolStarters;
};

/**
 * The editing tools' buttons in the dock or rail:
 * - Two rows on a phone (ToolGrid), or a vertical column for wide rail.
 * - Shows subtool flyouts on right-click, long-press, or tap-when-active.
 * - Marks the active tool and spins for busy actions.
 */
export function ToolsPanel({
	tools: entries,
	vertical = false,
	tool,
	busy,
	hasImage,
	startTool,
	anchors,
	groups,
	after,
}: {
	tools: readonly ToolEntry[];
	vertical?: boolean;
	tool?: string | null;
	busy: readonly string[];
	hasImage: boolean;
	startTool: ToolStarters;
	anchors?: Readonly<Record<string, RefObject<ViewInstance | null>>>;
	// The first tool of each group, which the rail sets apart with a hairline.
	groups?: readonly string[];
	// Below the rail's last tool, behind a hairline.
	after?: ReactNode;
}) {
	const compact = !vertical;
	const [flyoutOpenId, setFlyoutOpenId] = useState<string | null>(null);
	const localRefs = useRef<Record<string, RefObject<ViewInstance | null>>>({});

	const getRef = (id: string): RefObject<ViewInstance | null> => {
		if (anchors?.[id]) return anchors[id];
		if (!localRefs.current[id]) {
			localRefs.current[id] = { current: null };
		}
		return localRefs.current[id];
	};

	let group = 0;
	const groupOf = new Map(
		entries.map((entry) => {
			if (groups?.includes(entry.id)) group += 1;
			return [entry.id, group] as const;
		}),
	);
	const shown = entries.filter((entry) => !entry.needsImage || hasImage);
	const tools = shown.flatMap((entry, index) => {
		const previous = shown[index - 1];
		const rule =
			vertical &&
			previous !== undefined &&
			groupOf.get(previous.id) !== groupOf.get(entry.id) ? (
				<View key={`rule-${entry.id}`} style={styles.groupRule} />
			) : null;
		const open = entry.id === tool;
		const hasFlyout = Boolean(entry.variants && entry.variants.length > 0);
		const penGlyph = entry.penGlyph;
		const button = (
			<ToolButton
				key={entry.id}
				label={entry.label}
				icon={entry.icon}
				glyph={
					penGlyph
						? (ink) => (
								<PenGlyph {...penGlyph} ink={ink} size={vertical ? 22 : 20} />
							)
						: undefined
				}
				shortcut={entry.key}
				compact={compact}
				spotlight={isSpotlightTool(entry.id)}
				selected={vertical ? undefined : open}
				marked={vertical ? open : undefined}
				open={hasFlyout ? flyoutOpenId === entry.id : undefined}
				busy={busy.includes(entry.id)}
				buttonRef={getRef(entry.id)}
				hasFlyout={hasFlyout}
				chosenFill="ink"
				onFlyout={hasFlyout ? () => setFlyoutOpenId(entry.id) : undefined}
				onPress={startTool[entry.id]}
			/>
		);
		return rule ? [rule, button] : [button];
	});

	const activeFlyoutEntry = entries.find((e) => e.id === flyoutOpenId);

	return (
		<>
			{vertical ? (
				<ToolRow vertical footer={after}>
					{tools}
				</ToolRow>
			) : (
				<ToolGrid>{tools}</ToolGrid>
			)}
			{activeFlyoutEntry && (
				<ToolFlyoutPopover
					entry={activeFlyoutEntry}
					anchor={getRef(activeFlyoutEntry.id)}
					placement={vertical ? "beside" : "above"}
					onClose={() => setFlyoutOpenId(null)}
				/>
			)}
		</>
	);
}

/** Subtool picker popover shared by the wide rail and the phone hybrid dock. */
export function ToolFlyoutPopover({
	entry,
	anchor,
	placement,
	onClose,
}: {
	entry: ToolEntry;
	anchor: RefObject<ViewInstance | null>;
	placement: "beside" | "above";
	onClose: () => void;
}) {
	if (!entry.variants || entry.variants.length === 0) return null;
	const flyoutGroups = groupVariants(entry.variants);
	const useTwoColFlyout = entry.variants.length > 5;

	const renderFlyoutItem = (variant: ToolVariant) => {
		const isSelected = variant.id === entry.activeVariant;
		return (
			<Pressable
				key={variant.id}
				style={(state) => {
					const { hovered, pressed } = interaction(state);
					return [
						styles.flyoutItem,
						useTwoColFlyout && styles.flyoutItemGrid,
						webTransition,
						isSelected && styles.flyoutItemSelected,
						!isSelected && hovered && styles.flyoutItemHovered,
						pressed && styles.flyoutItemPressed,
					];
				}}
				onPress={() => {
					onClose();
					entry.onSelectVariant?.(variant.id);
				}}
				accessibilityRole="button"
				accessibilityState={{ selected: isSelected }}
				{...chosenOnWeb(isSelected)}
			>
				{variant.penGlyph ? (
					<View style={styles.flyoutGlyph}>
						<PenGlyph
							{...variant.penGlyph}
							ink={colors.textPrimary}
							size={20}
						/>
					</View>
				) : (
					<ToolGlyph icon={variant.icon} size={17} color={colors.textPrimary} />
				)}
				<Text
					numberOfLines={1}
					style={[styles.flyoutLabel, isSelected && styles.flyoutLabelSelected]}
				>
					{variant.label}
				</Text>
				{variant.shortcut && (
					<Text style={styles.flyoutShortcut}>{variant.shortcut}</Text>
				)}
				{isSelected && (
					<Ionicons name="checkmark" size={15} color={colors.textPrimary} />
				)}
			</Pressable>
		);
	};

	return (
		<Popover
			anchor={anchor}
			open={true}
			onClose={onClose}
			label={`${entry.label} options`}
			placement={placement}
			padding="compact"
		>
			<View style={[styles.flyoutList, useTwoColFlyout && styles.flyoutWide]}>
				{flyoutGroups.map((section, sectionIndex) => (
					<View
						key={section.title ?? `group-${sectionIndex}`}
						style={styles.flyoutGroup}
					>
						{section.title && (
							<Text style={styles.flyoutGroupTitle}>{section.title}</Text>
						)}
						<View style={useTwoColFlyout ? styles.flyoutGrid : undefined}>
							{section.items.map(renderFlyoutItem)}
						</View>
					</View>
				))}
			</View>
		</Popover>
	);
}

function groupVariants(
	variants: readonly ToolVariant[],
): Array<{ title: string | null; items: ToolVariant[] }> {
	const groups: Array<{ title: string | null; items: ToolVariant[] }> = [];
	for (const variant of variants) {
		const title = variant.group ?? null;
		const last = groups[groups.length - 1];
		if (last && last.title === title) {
			last.items.push(variant);
		} else {
			groups.push({ title, items: [variant] });
		}
	}
	return groups;
}

/** Each starter passed through `wrap`, as the rail does with `fromRail`. */
export function mapStarters(
	starters: ToolStarters,
	wrap: (start: () => void) => () => void,
): ToolStarters {
	return Object.fromEntries(
		Object.entries(starters).map(([id, start]) => [id, wrap(start)]),
	);
}

const styles = StyleSheet.create({
	groupRule: {
		alignSelf: "stretch",
		height: StyleSheet.hairlineWidth,
		marginHorizontal: space.xs,
		marginVertical: space.xxs,
		backgroundColor: colors.border,
	},
	flyoutList: {
		minWidth: 148,
		gap: 2,
	},
	flyoutWide: {
		width: 268,
		gap: space.xs,
	},
	flyoutGroup: {
		gap: 2,
	},
	flyoutGroupTitle: {
		...typography.caption,
		color: colors.textSecondary,
		paddingHorizontal: space.xs,
		paddingTop: 2,
		paddingBottom: 2,
	},
	flyoutGrid: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 2,
	},
	flyoutGlyph: {
		width: 17,
		alignItems: "center",
	},
	flyoutItem: {
		flexDirection: "row",
		alignItems: "center",
		minHeight: compactControls ? 30 : 36,
		paddingHorizontal: space.xs,
		paddingVertical: compactControls ? 4 : 6,
		gap: space.xs,
		borderRadius: radii.small,
		borderCurve: "continuous",
	},
	flyoutItemGrid: {
		width: 133,
	},
	flyoutItemSelected: {
		backgroundColor: colors.rowSelected,
	},
	flyoutItemHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	flyoutItemPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	flyoutLabel: {
		...typography.label,
		color: colors.textPrimary,
		// Sized by its text, unlike `flex: 1`, so the longest label sets the
		// flyout's width rather than its `minWidth`.
		flexGrow: 1,
		flexShrink: 1,
	},
	flyoutLabelSelected: {
		...typography.labelStrong,
	},
	flyoutShortcut: {
		...typography.numeral,
		color: colors.textSecondary,
		marginLeft: space.sm,
	},
});
