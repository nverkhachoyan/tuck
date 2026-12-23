import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	Platform,
	Pressable,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { interaction } from "../interaction";
import { Text } from "../Text";
import {
	colors,
	compactControls,
	floatingShadow,
	radii,
	space,
	typography,
	webTransition,
} from "../theme";

type IoniconName = ComponentProps<typeof Ionicons>["name"];
type CommunityIconName = ComponentProps<typeof MaterialCommunityIcons>["name"];
type MenuIcon = IoniconName | `mci:${CommunityIconName}`;

type MenuCommand = {
	type?: "item";
	icon?: MenuIcon;
	label: string;
	// Shown at the row's end, in the notation tooltips take ("⇧R").
	shortcut?: string;
	checked?: boolean;
	danger?: boolean;
	disabled?: boolean;
	onPress: () => void;
};

type MenuSubmenu = {
	type: "submenu";
	icon?: MenuIcon;
	label: string;
	items: readonly MenuEntry[];
};

type MenuDivider = {
	type: "divider";
};

export type MenuEntry = MenuCommand | MenuSubmenu | MenuDivider;

// Minimum viewport width where a cascading submenu fits beside a left-anchored menu.
const CASCADE_MIN_WIDTH = 560;

/** A popover's list of commands. On web, the arrow keys move between them. */
export function MenuList({ children }: { children: ReactNode }) {
	const listRef = useRef<ViewInstance>(null);
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const list = listRef.current as unknown as HTMLElement | null;
		if (!list) return;
		const move = (event: KeyboardEvent) => {
			if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
			const rows = [
				...list.querySelectorAll<HTMLElement>(
					':scope > [role="menuitem"]:not([aria-disabled="true"]), :scope > div > [role="menuitem"]:not([aria-disabled="true"])',
				),
			];
			if (rows.length === 0) return;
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

function MenuDividerRow() {
	return <View style={styles.divider} />;
}

function MenuGlyph({ icon, color }: { icon: MenuIcon; color: string }) {
	return icon.startsWith("mci:") ? (
		<MaterialCommunityIcons
			name={icon.slice("mci:".length) as CommunityIconName}
			size={16}
			color={color}
		/>
	) : (
		<Ionicons name={icon as IoniconName} size={16} color={color} />
	);
}

export function MenuRow({
	icon,
	label,
	shortcut,
	checked,
	active = false,
	hasSubmenu = false,
	danger = false,
	disabled = false,
	onHoverIn,
	onPress,
}: {
	icon?: MenuIcon;
	label: string;
	// Shown at the row's end, in the notation tooltips take ("⇧R").
	shortcut?: string;
	// One of a set of choices, marked at the end while it's the one chosen.
	checked?: boolean;
	// True while this row's submenu is open.
	active?: boolean;
	hasSubmenu?: boolean;
	danger?: boolean;
	disabled?: boolean;
	onHoverIn?: () => void;
	onPress: () => void;
}) {
	const ink = disabled
		? colors.textTertiary
		: danger
			? colors.danger
			: colors.textPrimary;
	return (
		<Pressable
			accessibilityRole="menuitem"
			accessibilityLabel={label}
			accessibilityState={{
				...(checked === undefined ? {} : { checked }),
				...(hasSubmenu ? { expanded: active } : {}),
				disabled,
			}}
			aria-checked={checked}
			aria-haspopup={hasSubmenu ? "menu" : undefined}
			aria-expanded={hasSubmenu ? active : undefined}
			disabled={disabled}
			onHoverIn={onHoverIn}
			onPress={onPress}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.row,
					webTransition,
					!disabled &&
						(hovered || active) &&
						(danger ? styles.rowDangerHovered : styles.rowHovered),
					!disabled && pressed && styles.rowPressed,
					disabled && styles.rowDisabled,
				];
			}}
		>
			{icon && <MenuGlyph icon={icon} color={ink} />}
			<Text
				numberOfLines={1}
				style={[
					styles.label,
					danger && styles.labelDanger,
					disabled && styles.labelDisabled,
				]}
			>
				{label}
			</Text>
			{shortcut && <Text style={styles.shortcut}>{shortcut}</Text>}
			{checked && <Ionicons name="checkmark" size={16} color={ink} />}
			{hasSubmenu && (
				<Ionicons
					name="chevron-forward"
					size={14}
					color={active ? colors.textPrimary : colors.textTertiary}
				/>
			)}
		</Pressable>
	);
}

/**
 * Renders structured menu entries with hairline dividers and 1-level submenus.
 * On desktop wide windows, submenus cascade beside the menu on hover/click/→;
 * on touch or narrow windows, tapping a submenu drills in-place with a back row.
 */
export function MenuTree({
	items,
	onClose,
}: {
	items: readonly MenuEntry[];
	onClose: () => void;
}) {
	const { width } = useWindowDimensions();
	const cascade = compactControls && width >= CASCADE_MIN_WIDTH;
	const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
	const [subTop, setSubTop] = useState(0);
	const rowTops = useRef<Record<string, number>>({});
	const treeRef = useRef<ViewInstance>(null);
	const subRef = useRef<ViewInstance>(null);

	const activeSub =
		openSubmenu === null
			? null
			: (items.find(
					(entry): entry is MenuSubmenu =>
						entry.type === "submenu" && entry.label === openSubmenu,
				) ?? null);

	// Desktop keyboard navigation: → opens the focused submenu, ← returns to parent.
	useEffect(() => {
		if (Platform.OS !== "web" || !cascade) return;
		const root = treeRef.current as unknown as HTMLElement | null;
		if (!root) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "ArrowRight") {
				const focused = document.activeElement as HTMLElement | null;
				if (focused?.getAttribute("aria-haspopup") === "menu") {
					const label = focused.getAttribute("aria-label");
					if (label) {
						setSubTop(rowTops.current[label] ?? 0);
						setOpenSubmenu(label);
						requestAnimationFrame(() => {
							const sub = subRef.current as unknown as HTMLElement | null;
							sub
								?.querySelector<HTMLElement>(
									'[role="menuitem"]:not([aria-disabled="true"])',
								)
								?.focus();
						});
						event.preventDefault();
						event.stopPropagation();
					}
				}
			} else if (event.key === "ArrowLeft" && openSubmenu) {
				const parentLabel = openSubmenu;
				setOpenSubmenu(null);
				requestAnimationFrame(() => {
					const trigger = root.querySelector<HTMLElement>(
						`[role="menuitem"][aria-label="${CSS.escape(parentLabel)}"]`,
					);
					trigger?.focus();
				});
				event.preventDefault();
				event.stopPropagation();
			}
		};
		root.addEventListener("keydown", onKeyDown);
		return () => root.removeEventListener("keydown", onKeyDown);
	}, [cascade, openSubmenu]);

	const run = (onPress: () => void) => {
		onClose();
		onPress();
	};

	// Touch / narrow in-place drill-down view.
	if (!cascade && activeSub) {
		return (
			<MenuList>
				<MenuRow
					icon="chevron-back"
					label={activeSub.label}
					onPress={() => setOpenSubmenu(null)}
				/>
				<MenuDividerRow />
				{renderLeafEntries(activeSub.items, run)}
			</MenuList>
		);
	}

	return (
		<View ref={treeRef} style={styles.tree}>
			<MenuList>
				{items.map((entry, index) => {
					if (entry.type === "divider") {
						return <MenuDividerRow key={dividerKey(items, index)} />;
					}
					if (entry.type === "submenu") {
						const active = openSubmenu === entry.label;
						const openThis = () => {
							setSubTop(rowTops.current[entry.label] ?? 0);
							setOpenSubmenu(entry.label);
						};
						return (
							<View
								key={entry.label}
								onLayout={(event) => {
									rowTops.current[entry.label] = event.nativeEvent.layout.y;
								}}
							>
								<MenuRow
									icon={entry.icon}
									label={entry.label}
									hasSubmenu
									active={active}
									onHoverIn={cascade ? openThis : undefined}
									onPress={openThis}
								/>
							</View>
						);
					}
					return (
						<MenuRow
							key={entry.label}
							icon={entry.icon}
							label={entry.label}
							shortcut={entry.shortcut}
							checked={entry.checked}
							danger={entry.danger}
							disabled={entry.disabled}
							onHoverIn={
								cascade && openSubmenu !== null
									? () => setOpenSubmenu(null)
									: undefined
							}
							onPress={() => run(entry.onPress)}
						/>
					);
				})}
			</MenuList>
			{cascade && activeSub && (
				// Invisible left padding bridges the 4px gap so moving diagonally into
				// the submenu never drops hover back onto an adjacent parent row.
				<View style={[styles.submenuAnchor, { top: subTop - 4 }]}>
					<View ref={subRef} style={styles.submenuCard}>
						<MenuList>{renderLeafEntries(activeSub.items, run)}</MenuList>
					</View>
				</View>
			)}
		</View>
	);
}

function dividerKey(entries: readonly MenuEntry[], at: number) {
	const before = entries[at - 1];
	const after = entries[at + 1];
	const left = before && before.type !== "divider" ? before.label : "start";
	const right = after && after.type !== "divider" ? after.label : "end";
	return `divider:${left}:${right}`;
}

function renderLeafEntries(
	entries: readonly MenuEntry[],
	run: (onPress: () => void) => void,
) {
	return entries.map((entry, index) => {
		if (entry.type === "divider") {
			return <MenuDividerRow key={dividerKey(entries, index)} />;
		}
		if (entry.type === "submenu") return null;
		return (
			<MenuRow
				key={entry.label}
				icon={entry.icon}
				label={entry.label}
				shortcut={entry.shortcut}
				checked={entry.checked}
				danger={entry.danger}
				disabled={entry.disabled}
				onPress={() => run(entry.onPress)}
			/>
		);
	});
}

const styles = StyleSheet.create({
	tree: {
		position: "relative",
	},
	list: {
		minWidth: 184,
		gap: 2,
	},
	divider: {
		height: StyleSheet.hairlineWidth,
		marginVertical: space.xxs,
		marginHorizontal: space.xs,
		backgroundColor: colors.border,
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
	rowDisabled: {
		opacity: 0.45,
	},
	label: {
		...typography.labelStrong,
		color: colors.textPrimary,
		flex: 1,
	},
	labelDanger: {
		color: colors.danger,
	},
	labelDisabled: {
		color: colors.textTertiary,
	},
	shortcut: {
		...typography.numeral,
		color: colors.textTertiary,
		marginLeft: space.sm,
	},
	submenuAnchor: {
		position: "absolute",
		left: "100%",
		paddingLeft: 8,
		...(Platform.OS === "web"
			? ({ zIndex: 10 } as unknown as ViewStyle)
			: null),
	},
	submenuCard: {
		padding: space.xxs,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
	},
});
