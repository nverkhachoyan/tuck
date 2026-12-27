import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useLayoutEffect,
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
import { interaction, isComposingKey } from "../interaction";
import { placeSubmenu, popoverMaxHeight } from "../overlays/popoverPlacement";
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

// Narrower windows drill in place without measuring for a side.
const CASCADE_MIN_WIDTH = 560;

type OpenSubmenu = {
	label: string;
	byHover: boolean;
	// Measured for one window size. `top` is relative to the menu.
	place?: {
		side: "right" | "left" | "inPlace";
		top: number;
		width: number;
		height: number;
	};
};

// Returns whether there was a row to take the focus.
function focusFirstRow(container: ViewInstance | null) {
	const row = (
		container as unknown as HTMLElement | null
	)?.querySelector<HTMLElement>(
		'[role="menuitem"]:not([aria-disabled="true"])',
	);
	row?.focus();
	return row != null;
}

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
 * With a fine pointer, submenus cascade beside the menu on hover/click/→, on the
 * side where they fit. On touch, in narrow windows and where neither side fits,
 * opening one drills in place with a back row.
 */
export function MenuTree({
	items,
	onChoose,
}: {
	items: readonly MenuEntry[];
	// Closes the menu and runs the command.
	onChoose: (action: () => void) => void;
}) {
	const { width, height } = useWindowDimensions();
	const cascade = compactControls && width >= CASCADE_MIN_WIDTH;
	const [open, setOpen] = useState<OpenSubmenu | null>(null);
	const rowTops = useRef<Record<string, number>>({});
	const treeRef = useRef<ViewInstance>(null);
	const subRef = useRef<ViewInstance>(null);

	const activeSub =
		open === null
			? null
			: (items.find(
					(entry): entry is MenuSubmenu =>
						entry.type === "submenu" && entry.label === open.label,
				) ?? null);
	const place =
		open?.place?.width === width && open.place.height === height
			? open.place
			: null;
	const inPlace = activeSub !== null && (!cascade || place?.side === "inPlace");

	const openSubmenu = (label: string, byHover: boolean) =>
		setOpen((current) =>
			current?.label === label ? { ...current, byHover } : { label, byHover },
		);

	const back = () => {
		const label = open?.label;
		setOpen(null);
		if (Platform.OS !== "web" || !label) return;
		requestAnimationFrame(() => {
			(treeRef.current as unknown as HTMLElement | null)
				?.querySelector<HTMLElement>(
					`[role="menuitem"][aria-label="${CSS.escape(label)}"]`,
				)
				?.focus();
		});
	};

	// The submenu renders hidden until it has been measured.
	useLayoutEffect(() => {
		if (!cascade || !open || place) return;
		const tree = treeRef.current as unknown as HTMLElement | null;
		const card = subRef.current as unknown as HTMLElement | null;
		if (!tree || !card) return;
		const { x, y } = tree.getBoundingClientRect();
		// Layout sizes, as a menu that's still scaling in has a smaller rect.
		const next = placeSubmenu(
			{ x, y, width: tree.offsetWidth, height: tree.offsetHeight },
			y + (rowTops.current[open.label] ?? 0) - space.xxs,
			{ width: card.offsetWidth, height: card.offsetHeight },
			{ width, height },
		);
		// A hover never swaps out the menu under the pointer.
		if (next.side === "inPlace" && open.byHover) {
			setOpen(null);
			return;
		}
		setOpen({
			...open,
			place: { side: next.side, top: next.top - y, width, height },
		});
	}, [cascade, open, place, width, height]);

	// The row that opened it is gone, and took the focus with it.
	useEffect(() => {
		if (Platform.OS !== "web" || !inPlace) return;
		// The back row, where every command is disabled.
		if (!focusFirstRow(subRef.current)) focusFirstRow(treeRef.current);
	}, [inPlace]);

	// Web keyboard navigation: Escape closes an open submenu first; when
	// cascading, → opens the focused submenu and ← returns to parent.
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const root = treeRef.current as unknown as HTMLElement | null;
		if (!root) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape" && open && !isComposingKey(event)) {
				back();
				event.preventDefault();
				return;
			}
			if (!cascade) return;
			if (event.key === "ArrowRight") {
				const focused = document.activeElement as HTMLElement | null;
				if (focused?.getAttribute("aria-haspopup") === "menu") {
					const label = focused.getAttribute("aria-label");
					if (label) {
						openSubmenu(label, false);
						requestAnimationFrame(() => focusFirstRow(subRef.current));
						event.preventDefault();
						event.stopPropagation();
					}
				}
			} else if (event.key === "ArrowLeft" && open) {
				back();
				event.preventDefault();
				event.stopPropagation();
			}
		};
		root.addEventListener("keydown", onKeyDown);
		return () => root.removeEventListener("keydown", onKeyDown);
	});

	return (
		<View ref={treeRef} style={styles.tree}>
			<MenuList>
				{inPlace ? (
					<>
						<MenuRow
							icon="chevron-back"
							label={activeSub.label}
							onPress={back}
						/>
						<MenuDividerRow />
						<View ref={subRef} style={styles.group}>
							{renderLeafEntries(activeSub.items, onChoose)}
						</View>
					</>
				) : (
					items.map((entry, index) => {
						if (entry.type === "divider") {
							return <MenuDividerRow key={dividerKey(items, index)} />;
						}
						if (entry.type === "submenu") {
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
										active={open?.label === entry.label}
										onHoverIn={
											cascade ? () => openSubmenu(entry.label, true) : undefined
										}
										onPress={() => openSubmenu(entry.label, false)}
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
									cascade && open !== null ? () => setOpen(null) : undefined
								}
								onPress={() => onChoose(entry.onPress)}
							/>
						);
					})
				)}
			</MenuList>
			{activeSub && !inPlace && (
				<View
					style={[
						styles.submenuAnchor,
						place === null
							? styles.submenuMeasuring
							: [
									place.side === "left"
										? styles.submenuLeft
										: styles.submenuRight,
									{ top: place.top },
								],
					]}
				>
					<View
						ref={subRef}
						style={[
							styles.submenuCard,
							{ maxHeight: popoverMaxHeight(height) },
						]}
					>
						<MenuList>{renderLeafEntries(activeSub.items, onChoose)}</MenuList>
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
	onChoose: (action: () => void) => void,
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
				onPress={() => onChoose(entry.onPress)}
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
	group: {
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
		...(Platform.OS === "web"
			? // Its own width, however little room there is where it sits.
				({ zIndex: 10, width: "max-content" } as unknown as ViewStyle)
			: null),
	},
	// The padding bridges the gap to the menu, so moving diagonally into the
	// submenu never drops hover back onto an adjacent parent row.
	submenuRight: {
		left: "100%",
		paddingLeft: 8,
	},
	submenuLeft: {
		right: "100%",
		paddingRight: 8,
	},
	// Hidden this way it can't take the focus or the pointer.
	submenuMeasuring: {
		top: 0,
		left: 0,
		visibility: "hidden",
	} as unknown as ViewStyle,
	submenuCard: {
		padding: space.xxs,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
		...(Platform.OS === "web"
			? ({ overflowY: "auto" } as unknown as ViewStyle)
			: null),
	},
});
