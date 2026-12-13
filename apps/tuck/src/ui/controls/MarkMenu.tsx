import Ionicons from "@expo/vector-icons/Ionicons";
import { type ComponentProps, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { interaction } from "../interaction";
import { Popover } from "../overlays/Popover";
import { useTooltip } from "../overlays/Tooltip";
import { Text } from "../Text";
import { colors, fonts, radii, space, webTransition } from "../theme";
import { useFontReady } from "../useFontReady";
import { MenuList, MenuRow } from "./Menu";

const MARK_SIZE = 26;

export type MarkMenuRow = {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	// In the notation tooltips take ("⇧R").
	shortcut?: string;
	onPress: () => void;
};

/** The Tuck mark that leads the editor's and Home's headers, with its menu. */
export function MarkMenu({ rows }: { rows: MarkMenuRow[] }) {
	const anchorRef = useRef<ViewInstance>(null);
	const [open, setOpen] = useState(false);
	const { anchor, tooltip } = useTooltip("Menu");
	const anton = useFontReady(fonts.display);
	const close = () => setOpen(false);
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
					<Text
						key={String(anton)}
						allowFontScaling={false}
						style={styles.markLetter}
					>
						T
					</Text>
				</View>
				<Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
			</Pressable>
			{!open && tooltip}
			<Popover anchor={anchorRef} open={open} onClose={close} label="Menu">
				<MenuList>
					{rows.map(({ icon, label, shortcut, onPress }) => (
						<MenuRow
							key={label}
							icon={icon}
							label={label}
							shortcut={shortcut}
							onPress={() => {
								close();
								onPress();
							}}
						/>
					))}
				</MenuList>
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
	markLetter: {
		fontFamily: fonts.display,
		fontSize: 18,
		lineHeight: 22,
		color: colors.onHighlight,
	},
});
