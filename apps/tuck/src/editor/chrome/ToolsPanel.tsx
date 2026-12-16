import { type ReactNode, type RefObject, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { chosenOnWeb, interaction } from "@/ui/interaction";
import { Popover } from "@/ui/overlays/Popover";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import { ToolButton, ToolGrid, ToolRow } from "../controls/ToolButton";
import { ToolGlyph } from "../controls/ToolGlyph";
import type {
	ToolEntry,
	ToolSection,
	ToolStarters,
} from "../controls/toolList";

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
		const button = (
			<ToolButton
				key={entry.id}
				label={entry.label}
				icon={entry.icon}
				shortcut={entry.key}
				compact={compact}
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
				<ToolRow vertical>
					{tools}
					{after && <View style={styles.groupRule} />}
					{after}
				</ToolRow>
			) : (
				<ToolGrid>{tools}</ToolGrid>
			)}
			{activeFlyoutEntry?.variants && (
				<Popover
					anchor={getRef(activeFlyoutEntry.id)}
					open={true}
					onClose={() => setFlyoutOpenId(null)}
					label={`${activeFlyoutEntry.label} options`}
					placement={vertical ? "beside" : "above"}
				>
					<View style={styles.flyoutList}>
						{activeFlyoutEntry.variants.map((variant) => {
							const isSelected = variant.id === activeFlyoutEntry.activeVariant;
							return (
								<Pressable
									key={variant.id}
									style={(state) => {
										const { hovered, pressed } = interaction(state);
										return [
											styles.flyoutItem,
											webTransition,
											hovered && styles.flyoutItemHovered,
											pressed && styles.flyoutItemPressed,
										];
									}}
									onPress={() => {
										setFlyoutOpenId(null);
										activeFlyoutEntry.onSelectVariant?.(variant.id);
									}}
									accessibilityRole="button"
									accessibilityState={{ selected: isSelected }}
									{...chosenOnWeb(isSelected)}
								>
									<View
										style={[
											styles.flyoutIcon,
											isSelected && styles.flyoutIconSelected,
										]}
									>
										<ToolGlyph
											icon={variant.icon}
											size={18}
											color={isSelected ? colors.onPrimary : colors.textPrimary}
										/>
									</View>
									<Text
										style={[
											styles.flyoutLabel,
											isSelected && styles.flyoutLabelSelected,
										]}
									>
										{variant.label}
									</Text>
									{variant.shortcut && (
										<Text style={styles.flyoutShortcut}>
											{variant.shortcut}
										</Text>
									)}
								</Pressable>
							);
						})}
					</View>
				</Popover>
			)}
		</>
	);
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
		paddingVertical: 4,
		minWidth: 140,
		gap: 2,
	},
	flyoutItem: {
		flexDirection: "row",
		alignItems: "center",
		paddingLeft: space.xs,
		paddingRight: space.sm,
		paddingVertical: 4,
		gap: space.xs,
		borderRadius: radii.small,
		borderCurve: "continuous",
	},
	flyoutItemHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	flyoutItemPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	// Every row's icon sits in the tile's box, so the labels line up.
	flyoutIcon: {
		width: 28,
		height: 28,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	flyoutIconSelected: {
		backgroundColor: colors.primary,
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
		...typography.caption,
		color: colors.textTertiary,
		marginLeft: space.sm,
	},
});
