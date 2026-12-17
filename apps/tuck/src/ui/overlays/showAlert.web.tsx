import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
	type AlertButton,
	Pressable,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { Button } from "../controls/Button";
import { Text } from "../Text";
import { colors, floatingShadow, radii, space, typography } from "../theme";

// React Native Web's `Alert.alert` does nothing, so this mounts its own dialog.
export function showAlert(
	title: string,
	message?: string,
	buttons: AlertButton[] = [],
) {
	const host = document.createElement("div");
	document.body.appendChild(host);
	const root = createRoot(host);
	const returnFocus =
		document.activeElement instanceof HTMLElement
			? document.activeElement
			: null;
	// Stop keys inside the dialog from reaching page-level shortcuts.
	host.addEventListener("keydown", (event) => event.stopPropagation());

	let closed = false;
	const close = (button?: AlertButton) => {
		if (closed) return;
		closed = true;
		root.unmount();
		host.remove();
		returnFocus?.focus();
		button?.onPress?.();
	};

	root.render(
		<AlertDialog
			host={host}
			title={title}
			message={message}
			buttons={buttons.length > 0 ? buttons : [{ text: "OK", style: "cancel" }]}
			onClose={close}
		/>,
	);
}

function AlertDialog({
	host,
	title,
	message,
	buttons,
	onClose,
}: {
	host: HTMLElement;
	title: string;
	message?: string;
	buttons: AlertButton[];
	onClose: (button?: AlertButton) => void;
}) {
	const card = useRef<ViewInstance>(null);
	const cancel =
		buttons.find((button) => button.style === "cancel") ??
		(buttons.length === 1 ? buttons[0] : undefined);
	const ordered = [
		...buttons.filter((button) => button.style === "cancel"),
		...buttons.filter((button) => button.style !== "cancel"),
	];
	// Focus starts on Cancel when the action destroys something, so Return can't.
	const action = ordered.find((button) => button.style !== "cancel");
	const focusIndex =
		action && action.style !== "destructive" ? ordered.indexOf(action) : 0;

	useEffect(() => {
		const buttonsIn = () => [
			...(card.current as unknown as HTMLElement).querySelectorAll<HTMLElement>(
				'[role="button"]',
			),
		];
		buttonsIn()[focusIndex]?.focus();

		// Trap Tab within the dialog and block background shortcuts while open.
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				if (cancel) onClose(cancel);
				return;
			}
			if (event.key === "Tab") {
				const all = buttonsIn();
				const at = all.indexOf(document.activeElement as HTMLElement);
				const step = event.shiftKey ? -1 : 1;
				all[(at + step + all.length) % all.length]?.focus();
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			if (!(event.target instanceof Node && host.contains(event.target))) {
				event.stopPropagation();
			}
		};
		window.addEventListener("keydown", handleKeyDown, true);
		return () => window.removeEventListener("keydown", handleKeyDown, true);
	}, [host, cancel, focusIndex, onClose]);

	return (
		<View style={[styles.scrim, fixed]}>
			{/* Behind the card, so a click on it doesn't close it. Closing on the click,
			    not the press, leaves no click to land on the page. */}
			<Pressable
				style={StyleSheet.absoluteFill}
				focusable={false}
				accessible={false}
				onPress={() => {
					if (cancel) onClose(cancel);
				}}
			/>
			<View
				ref={card}
				role="alertdialog"
				aria-modal
				aria-label={title}
				style={styles.card}
			>
				<Text style={styles.title}>{title}</Text>
				{message ? <Text style={styles.message}>{message}</Text> : null}
				<View
					style={[styles.buttons, ordered.length > 2 && styles.buttonsStacked]}
				>
					{ordered.map((button, index) => (
						<View key={button.text ?? index} style={styles.button}>
							<Button
								label={button.text ?? "OK"}
								variant={
									button.style === "destructive"
										? "danger"
										: button.style === "cancel" && ordered.length > 1
											? "secondary"
											: "primary"
								}
								onPress={() => onClose(button)}
							/>
						</View>
					))}
				</View>
			</View>
		</View>
	);
}

// React Native's style types omit web-only `position: "fixed"`.
const fixed = { position: "fixed" } as unknown as ViewStyle;

const styles = StyleSheet.create({
	scrim: {
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		zIndex: 2000,
		alignItems: "center",
		justifyContent: "center",
		padding: space.lg,
		backgroundColor: colors.scrim,
		animationKeyframes: [{ from: { opacity: 0 }, to: { opacity: 1 } }],
		animationDuration: "140ms",
		animationTimingFunction: "ease-out",
	} as unknown as ViewStyle,
	card: {
		width: "100%",
		maxWidth: 360,
		padding: 20,
		borderRadius: radii.medium,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
		animationKeyframes: [
			{
				from: { opacity: 0, transform: "translateY(4px)" },
				to: { opacity: 1, transform: "translateY(0)" },
			},
		],
		animationDuration: "140ms",
		animationTimingFunction: "cubic-bezier(0.2, 0, 0, 1)",
	} as unknown as ViewStyle,
	title: {
		...typography.title,
		color: colors.textPrimary,
	},
	message: {
		...typography.label,
		marginTop: 6,
		lineHeight: 18,
		color: colors.textSecondary,
	},
	buttons: {
		flexDirection: "row",
		gap: space.xs,
		marginTop: space.md,
	},
	buttonsStacked: {
		flexDirection: "column",
	},
	button: {
		flex: 1,
	},
});
