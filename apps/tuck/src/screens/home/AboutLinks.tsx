import { Link } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { compactControls } from "@/ui/density";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";

const ABOUT_PAGES = [
	{ label: "Support", href: "/support" },
	{ label: "Privacy", href: "/privacy" },
	{ label: "Licenses", href: "/licenses" },
] as const;

export function AboutLinks({
	align = "center",
}: {
	align?: "center" | "start";
}) {
	return (
		<View
			role="navigation"
			accessibilityLabel="About Tuck"
			style={[styles.aboutLinks, align === "start" && styles.aboutLinksStart]}
		>
			{ABOUT_PAGES.map(({ label, href }) => (
				// `Link asChild` merges styles onto its child, so hover and press styles
				// must live on a view inside `Pressable`.
				<Link key={href} href={href} asChild>
					<Pressable hitSlop={6}>
						{(state) => {
							const { pressed, hovered } = interaction(state);
							return (
								<View
									style={[
										styles.aboutLink,
										webTransition,
										hovered && styles.aboutLinkHovered,
										pressed && styles.aboutLinkPressed,
									]}
								>
									<Text style={styles.aboutLinkLabel}>{label}</Text>
								</View>
							);
						}}
					</Pressable>
				</Link>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	aboutLinks: {
		flexDirection: "row",
		justifyContent: "center",
		gap: space.xs,
	},
	// Lines the first label up with the text above it.
	aboutLinksStart: {
		justifyContent: "flex-start",
		marginLeft: -space.xs,
	},
	aboutLink: {
		minHeight: compactControls ? 28 : 36,
		justifyContent: "center",
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
	},
	aboutLinkHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	aboutLinkPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	aboutLinkLabel: {
		...typography.caption,
		color: colors.textPrimary,
	},
});
