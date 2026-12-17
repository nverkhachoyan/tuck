import Ionicons from "@expo/vector-icons/Ionicons";
import { type ComponentProps, type ReactNode, useEffect, useRef } from "react";
import {
	Platform,
	Pressable,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import { interaction } from "../interaction";
import { Text } from "../Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "../theme";

/** A popover's list of commands. On web, the arrow keys move between them. */
export function MenuList({ children }: { children: ReactNode }) {
	const listRef = useRef<ViewInstance>(null);
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const list = listRef.current as unknown as HTMLElement | null;
		if (!list) return;
		const move = (event: KeyboardEvent) => {
			if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
			const rows = [...list.querySelectorAll<HTMLElement>('[role="menuitem"]')];
			const at = rows.indexOf(document.activeElement as HTMLElement);
			const step = event.key === "ArrowDown" ? 1 : -1;
			const next =
				at === -1
					? step === 1
						? 0
						: rows.length - 1
					: (at + step + rows.length) % rows.length;
			rows[next]?.focus();
			event.preventDefault();
		};
		list.addEventListener("keydown", move);
		return () => list.removeEventListener("keydown", move);
	}, []);
	return (
		<View ref={listRef} accessibilityRole="menu" style={styles.list}>
			{children}
		</View>
	);
}

export function MenuRow({
	icon,
	label,
	shortcut,
	checked,
	danger = false,
	onPress,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	// Shown at the row's end, in the notation tooltips take ("⇧R").
	shortcut?: string;
	// One of a set of choices, marked at the end while it's the one chosen.
	checked?: boolean;
	danger?: boolean;
	onPress: () => void;
}) {
	const ink = danger ? colors.danger : colors.textPrimary;
	return (
		<Pressable
			accessibilityRole="menuitem"
			accessibilityLabel={label}
			accessibilityState={checked === undefined ? undefined : { checked }}
			aria-checked={checked}
			onPress={onPress}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.row,
					webTransition,
					hovered && (danger ? styles.rowDangerHovered : styles.rowHovered),
					pressed && styles.rowPressed,
				];
			}}
		>
			<Ionicons name={icon} size={16} color={ink} />
			<Text style={[styles.label, danger && styles.labelDanger]}>{label}</Text>
			{shortcut && <Text style={styles.shortcut}>{shortcut}</Text>}
			{checked && <Ionicons name="checkmark" size={16} color={ink} />}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	list: {
		minWidth: 164,
		gap: 2,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		minHeight: compactControls ? 30 : 36,
		paddingHorizontal: space.xs,
		paddingVertical: compactControls ? 4 : 6,
		borderRadius: radii.small,
	},
	rowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	rowDangerHovered: {
		backgroundColor: colors.dangerSoft,
	},
	rowPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	label: {
		...typography.labelStrong,
		color: colors.textPrimary,
		flex: 1,
	},
	labelDanger: {
		color: colors.danger,
	},
	shortcut: {
		...typography.numeral,
		color: colors.textTertiary,
		marginLeft: space.sm,
	},
});
