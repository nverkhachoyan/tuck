import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { compactControls } from "@/ui/density";
import { interaction } from "@/ui/interaction";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";

// The pages the app stores link to, which belong in the app too.
const ABOUT_PAGES = [
	{ label: "Support", href: "/support" },
	{ label: "Privacy", href: "/privacy" },
	{ label: "Licenses", href: "/licenses" },
] as const;

export function AboutLinks() {
	return (
		<View
			role="navigation"
			accessibilityLabel="About Tuck"
			style={styles.aboutLinks}
		>
			{ABOUT_PAGES.map(({ label, href }) => (
				// An anchor on web. Its slot replaces the Pressable's style, so the
				// look that follows hover and press is on a view inside.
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
