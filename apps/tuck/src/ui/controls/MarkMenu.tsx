import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { interaction } from "../interaction";
import { Popover } from "../overlays/Popover";
import { useTooltip } from "../overlays/Tooltip";
import { useAfterPopover } from "../overlays/useAfterPopover";
import { colors, radii, space, webTransition } from "../theme";
import { type MenuEntry, MenuTree } from "./Menu";

const MARK_SIZE = 26;

/** The Tuck mark that leads the editor's and Home's headers, with its menu. */
export function MarkMenu({ items }: { items: readonly MenuEntry[] }) {
	const anchorRef = useRef<ViewInstance>(null);
	const [open, setOpen] = useState(false);
	const { anchor, tooltip } = useTooltip("Menu");
	const close = () => setOpen(false);
	const choice = useAfterPopover(close);
	return (
		<>
			<Pressable
				{...anchor}
				ref={anchorRef}
				onPress={() => setOpen((current) => !current)}
				accessibilityRole="button"
				accessibilityLabel="Tuck menu"
				aria-expanded={open}
				accessibilityState={{ expanded: open }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.brand,
						webTransition,
						(hovered || open) && styles.hovered,
						pressed && styles.pressed,
					];
				}}
			>
				<View style={styles.mark}>
					<View style={styles.letterBar} />
					<View style={styles.letterStem} />
				</View>
				<Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
			</Pressable>
			{!open && tooltip}
			<Popover
				anchor={anchorRef}
				open={open}
				onClose={close}
				onDismiss={choice.onDismiss}
				label="Menu"
				padding="compact"
			>
				<MenuTree items={items} onChoose={choice.run} />
			</Popover>
		</>
	);
}

const styles = StyleSheet.create({
	brand: {
		height: 34,
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
		paddingLeft: space.xxs,
		paddingRight: 6,
		borderRadius: radii.small,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
	mark: {
		width: MARK_SIZE,
		height: MARK_SIZE,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 6,
		borderCurve: "continuous",
		backgroundColor: colors.highlight,
	},
	// The T is two bars, as in assets/icon.svg: a font can't center it exactly.
	letterBar: {
		width: 12,
		height: 4,
		backgroundColor: colors.onHighlight,
	},
	letterStem: {
		width: 4,
		height: 12,
		backgroundColor: colors.onHighlight,
	},
});
