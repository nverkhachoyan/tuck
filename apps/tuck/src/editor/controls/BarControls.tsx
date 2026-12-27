import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	Children,
	Fragment,
	isValidElement,
	type ReactElement,
	type ReactNode,
	useRef,
	useState,
} from "react";
import {
	ActivityIndicator,
	type GestureResponderEvent,
	Pressable,
	type StyleProp,
	StyleSheet,
	type TextStyle,
	View,
	type ViewInstance,
} from "react-native";
import { FadeGroup, Unmeasured } from "@/ui/controls/FadeRow";
import { interaction } from "@/ui/interaction";
import { Popover, type PopoverProps } from "@/ui/overlays/Popover";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	typography,
	webTransition,
} from "@/ui/theme";
import { ToolGlyph } from "./ToolGlyph";
import type { ToolIcon } from "./toolList";

// Shorter than the options bar (36 or 44), so a hover or chosen fill clears
// its edges; the slop takes a press out to them.
export const BAR_ITEM_HEIGHT = compactControls ? 28 : 32;
export const BAR_ITEM_SLOP = compactControls ? 4 : 6;

// Each option is measured, so the bar's edge fade can stop between them.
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
	tone = "default",
	spotlight = false,
	busy = false,
	disabled = false,
	checked,
	iconOnly = false,
	onPress,
}: {
	label: string;
	icon: ToolIcon;
	shortcut?: string;
	tone?: "default" | "danger";
	spotlight?: boolean;
	busy?: boolean;
	disabled?: boolean;
	// Makes it a switch, whose icon shows whether it's on.
	checked?: boolean;
	iconOnly?: boolean;
	onPress: (event: GestureResponderEvent) => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const inactive = busy || disabled;
	const toggle = checked !== undefined;
	const danger = tone === "danger";
	const ink = danger ? colors.danger : colors.textPrimary;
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
				hitSlop={{ top: BAR_ITEM_SLOP, bottom: BAR_ITEM_SLOP }}
				disabled={inactive}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.action,
						iconOnly && barItemStyles.iconOnly,
						webTransition,
						spotlight && !danger && styles.actionSpotlight,
						inactive && styles.actionInactive,
						hovered &&
							!inactive &&
							(danger
								? barItemStyles.dangerHovered
								: spotlight
									? styles.actionSpotlightHovered
									: barItemStyles.hovered),
						pressed &&
							!inactive &&
							(danger
								? barItemStyles.dangerPressed
								: spotlight
									? styles.actionSpotlightPressed
									: barItemStyles.pressed),
					];
				}}
			>
				{busy ? (
					<ActivityIndicator color={ink} />
				) : (
					<ToolGlyph icon={icon} size={18} color={ink} />
				)}
				{!iconOnly && (
					<Text style={[styles.actionLabel, danger && styles.actionDanger]}>
						{label}
					</Text>
				)}
			</Pressable>
			{tooltip}
		</>
	);
}

// `label` is for screen readers, `text` is drawn. The popover is modal, so a
// choice that's complete once made calls `close`, freeing the canvas's next press.
export function BarChip({
	label,
	icon,
	glyph,
	text,
	shortcut,
	textStyle,
	disabled = false,
	flexible = false,
	placement,
	padding,
	restoreFocus,
	wrapButton,
	children,
}: {
	label: string;
	icon?: ToolIcon;
	glyph?: ReactNode;
	text?: string;
	shortcut?: string;
	textStyle?: StyleProp<TextStyle>;
	disabled?: boolean;
	flexible?: boolean;
	placement?: PopoverProps["placement"];
	padding?: PopoverProps["padding"];
	restoreFocus?: () => void;
	// Draws the button inside what gives it its press, such as `QueuedPress`.
	wrapButton?: (
		toggle: () => void,
		button: (onPress: (event: GestureResponderEvent) => void) => ReactElement,
	) => ReactElement;
	children: ReactNode | ((close: () => void) => ReactNode);
}) {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	const toggle = () => {
		if (!disabled) setOpen((shown) => !shown);
	};
	const ownRef = useRef<ViewInstance>(null);
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const ref = anchor.ref ?? ownRef;
	const button = (onPress: (event: GestureResponderEvent) => void) => (
		<Pressable
			{...anchor}
			ref={ref}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ expanded: open, disabled }}
			aria-expanded={open}
			aria-disabled={disabled}
			disabled={disabled}
			hitSlop={{ top: BAR_ITEM_SLOP, bottom: BAR_ITEM_SLOP }}
			onPress={onPress}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.action,
					flexible && styles.actionFlexible,
					webTransition,
					disabled && styles.actionInactive,
					hovered && !disabled && barItemStyles.hovered,
					pressed && !disabled && barItemStyles.pressed,
				];
			}}
		>
			{glyph ??
				(icon && (
					<ToolGlyph icon={icon} size={18} color={colors.textPrimary} />
				))}
			{text !== undefined && (
				<Text
					numberOfLines={1}
					style={[
						styles.actionLabel,
						flexible && styles.actionLabelFlexible,
						textStyle,
					]}
				>
					{text}
				</Text>
			)}
			<MaterialCommunityIcons
				name="chevron-down"
				size={18}
				color={colors.textPrimary}
			/>
		</Pressable>
	);
	return (
		<>
			{wrapButton ? wrapButton(toggle, button) : button(toggle)}
			{tooltip}
			<Popover
				anchor={ref}
				open={open}
				onClose={close}
				label={label}
				placement={placement}
				padding={padding}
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
	dangerHovered: {
		backgroundColor: colors.dangerSoft,
	},
	dangerPressed: {
		backgroundColor: colors.dangerSoft,
	},
	iconOnly: {
		width: BAR_ITEM_HEIGHT,
		paddingHorizontal: 0,
		justifyContent: "center",
	},
});

const styles = StyleSheet.create({
	group: {
		flexDirection: "row",
		alignItems: "center",
		flexShrink: 0,
		gap: 2,
	},
	rule: {
		width: StyleSheet.hairlineWidth,
		height: 18,
		flexShrink: 0,
		marginHorizontal: 8,
		backgroundColor: colors.border,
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
	actionFlexible: {
		flexShrink: 1,
		minWidth: 0,
	},
	actionLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	actionLabelFlexible: {
		flexShrink: 1,
	},
	actionDanger: {
		color: colors.danger,
	},
	actionSpotlight: {
		backgroundColor: colors.selectedFill,
	},
	actionSpotlightHovered: {
		backgroundColor: colors.controlFillHover,
	},
	actionSpotlightPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	actionInactive: {
		opacity: 0.4,
	},
});
