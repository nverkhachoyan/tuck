import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	Children,
	type ComponentProps,
	Fragment,
	isValidElement,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	type StyleProp,
	StyleSheet,
	Text,
	type TextStyle,
	View,
	type ViewInstance,
} from "react-native";
import { FadeGroup, FadeRow, Unmeasured } from "@/ui/controls/FadeRow";
import { compactControls } from "@/ui/density";
import { interaction } from "@/ui/interaction";
import { Popover } from "@/ui/overlays/Popover";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import { type ModeActionProps, ModeActions } from "./modeActions";

export const BAR_ITEM_HEIGHT = compactControls ? 36 : 44;

export function ContextBar({
	title,
	keepFocus = false,
	children,
	after,
	...actions
}: {
	title: string;
	after?: ReactNode;
	// Prevents mousedown default on web so pressing the bar keeps the caret in
	// the typing tool's hidden input.
	keepFocus?: boolean;
	children: ReactNode;
} & ModeActionProps) {
	const barRef = useRef<ViewInstance>(null);
	useEffect(() => {
		if (!keepFocus || Platform.OS !== "web") return;
		const node = barRef.current as unknown as HTMLElement | null;
		const keep = (event: MouseEvent) => event.preventDefault();
		node?.addEventListener("mousedown", keep, true);
		return () => node?.removeEventListener("mousedown", keep, true);
	}, [keepFocus]);

	return (
		<View
			ref={barRef}
			accessibilityRole="toolbar"
			accessibilityLabel={title}
			style={styles.bar}
		>
			<Text style={styles.name} numberOfLines={1}>
				{title}
			</Text>
			<FadeRow style={styles.scroll} contentStyle={styles.scrollContent}>
				{children}
				{Boolean(children) && after && <View style={styles.rule} />}
				{after}
			</FadeRow>
			<ModeActions {...actions} />
			<View style={styles.divider} />
		</View>
	);
}

export type BarIcon = ComponentProps<typeof MaterialCommunityIcons>["name"];

export function BarGroup({ children }: { children: ReactNode }) {
	return <FadeGroup style={styles.group}>{children}</FadeGroup>;
}

export function BarSections({ children }: { children: ReactNode }) {
	const groups = Children.toArray(children);
	return (
		<>
			{groups.map((group, index) => (
				<Fragment key={isValidElement(group) ? group.key : "group"}>
					{index > 0 && <View style={styles.rule} />}
					{group}
				</Fragment>
			))}
		</>
	);
}

export function BarButton({
	label,
	icon,
	shortcut,
	busy = false,
	disabled = false,
	checked,
	iconOnly = false,
	onPress,
}: {
	label: string;
	icon: BarIcon;
	shortcut?: string;
	busy?: boolean;
	disabled?: boolean;
	checked?: boolean;
	iconOnly?: boolean;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const inactive = busy || disabled;
	const toggle = checked !== undefined;
	return (
		<>
			<Pressable
				{...anchor}
				accessibilityRole={toggle ? "switch" : "button"}
				accessibilityLabel={label}
				accessibilityState={{
					disabled: inactive,
					busy,
					checked: toggle ? checked : undefined,
				}}
				// React Native Web ignores `accessibilityState.checked`.
				aria-checked={toggle ? checked : undefined}
				disabled={inactive}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.action,
						iconOnly && barItemStyles.iconOnly,
						webTransition,
						inactive && styles.actionInactive,
						hovered && !inactive && barItemStyles.hovered,
						pressed && !inactive && barItemStyles.pressed,
					];
				}}
			>
				{busy ? (
					<ActivityIndicator color={colors.textPrimary} />
				) : (
					<MaterialCommunityIcons
						name={icon}
						size={18}
						color={colors.textPrimary}
					/>
				)}
				{!iconOnly && <Text style={styles.actionLabel}>{label}</Text>}
			</Pressable>
			{tooltip}
		</>
	);
}

// Opens choices in a modal popover; `children` may take `close` to dismiss it
// immediately after a selection so the next press reaches the canvas.
export function BarChip({
	label,
	icon,
	glyph,
	text,
	shortcut,
	textStyle,
	restoreFocus,
	children,
}: {
	label: string;
	icon?: BarIcon;
	glyph?: ReactNode;
	text: string;
	shortcut?: string;
	textStyle?: StyleProp<TextStyle>;
	restoreFocus?: () => void;
	children: ReactNode | ((close: () => void) => ReactNode);
}) {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	const ownRef = useRef<ViewInstance>(null);
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const ref = anchor.ref ?? ownRef;
	return (
		<>
			<Pressable
				{...anchor}
				ref={ref}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ expanded: open }}
				aria-expanded={open}
				onPress={() => setOpen((shown) => !shown)}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.action,
						webTransition,
						hovered && barItemStyles.hovered,
						pressed && barItemStyles.pressed,
					];
				}}
			>
				{glyph ??
					(icon && (
						<MaterialCommunityIcons
							name={icon}
							size={18}
							color={colors.textPrimary}
						/>
					))}
				<Text style={[styles.actionLabel, textStyle]}>{text}</Text>
				<MaterialCommunityIcons
					name="chevron-down"
					size={18}
					color={colors.textPrimary}
				/>
			</Pressable>
			{tooltip}
			<Popover
				anchor={ref}
				open={open}
				onClose={close}
				label={label}
				restoreFocus={restoreFocus}
			>
				{/* Choices aren't options in the row. Measuring them would
				    place the fade on controls that aren't in the bar. */}
				<Unmeasured>
					{typeof children === "function" ? children(close) : children}
				</Unmeasured>
			</Popover>
		</>
	);
}

export const barItemStyles = StyleSheet.create({
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
	iconOnly: {
		width: BAR_ITEM_HEIGHT,
		paddingHorizontal: 0,
		justifyContent: "center",
	},
});

const styles = StyleSheet.create({
	bar: {
		flex: 1,
		minWidth: 0,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	name: {
		...typography.bodyStrong,
		flexShrink: 0,
		color: colors.textPrimary,
	},
	scroll: {
		flex: 1,
	},
	scrollContent: {
		flexDirection: "row",
		alignItems: "center",
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		height: 24,
		alignSelf: "center",
		flexShrink: 0,
		marginHorizontal: 12,
		backgroundColor: colors.borderStrong,
	},
	group: {
		flexDirection: "row",
		alignItems: "center",
		flexShrink: 0,
		gap: 2,
	},
	rule: {
		width: 1,
		height: 24,
		flexShrink: 0,
		marginHorizontal: 10,
		backgroundColor: colors.borderStrong,
	},
	action: {
		height: BAR_ITEM_HEIGHT,
		flexDirection: "row",
		flexShrink: 0,
		alignItems: "center",
		gap: 6,
		paddingHorizontal: 12,
		borderRadius: radii.small,
	},
	actionLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	actionInactive: {
		opacity: 0.4,
	},
});
