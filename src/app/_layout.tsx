import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import { type ErrorBoundaryProps, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, StatusBar, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { isSkiaLoaded, loadSkia, resetFailedSkia } from "@/platform/skia";
import { PageHead } from "@/site/PageHead";
import { SUPPORT_EMAIL } from "@/site/site";
import { Button } from "@/ui/controls/Button";
import { errorMessage } from "@/ui/errorMessage";
import { colorScheme, colors, space, typography } from "@/ui/theme";

const barStyle = colorScheme === "dark" ? "light-content" : "dark-content";

export default function Layout() {
	// Only the editor waits for the text fonts (its route suspends on them),
	// so every other page shows at once, with the system font standing in
	// for Home's wordmark until Anton loads. On web this waits for CanvasKit
	// so pages that draw nothing never evaluate Skia statically.
	useEffect(() => {
		void loadSkia()
			.then(() => import("@/editor"))
			.then(({ preloadFonts }) => preloadFonts())
			.catch(() => {});
	}, []);

	return (
		<GestureHandlerRootView style={styles.flex}>
			<SafeAreaProvider>
				<PageHead />
				<StatusBar barStyle={barStyle} />
				{/* Screens pad their own bottom, so a bar or sheet there can reach
				    under the home indicator. */}
				<SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
					<Routes />
				</SafeAreaView>
			</SafeAreaProvider>
		</GestureHandlerRootView>
	);
}

/**
 * Replaces the whole app when rendering fails, as when CanvasKit or the
 * editor's text fonts can't load. Retrying renders the layout again, loading
 * them afresh if they failed. It stands in for the layout, so it can't use the
 * layout's providers; Expo Router's root provides the safe area.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
	const [copied, setCopied] = useState(false);
	const handleRetry = () => {
		resetFailedSkia();
		if (isSkiaLoaded()) {
			void import("@/editor")
				.then(({ resetFailedFonts }) => resetFailedFonts())
				.catch(() => {})
				.finally(() => void retry());
			return;
		}
		void retry();
	};
	const copyDetails = async () => {
		await Clipboard.setStringAsync(errorDetails(error));
		setCopied(true);
	};

	return (
		<SafeAreaView style={[styles.container, styles.failure]}>
			<StatusBar barStyle={barStyle} />
			<Text style={styles.failureTitle}>Something went wrong</Text>
			<Text style={styles.failureMessage}>{errorMessage(error)}</Text>
			<View style={styles.failureActions}>
				<Button label="Try again" variant="primary" onPress={handleRetry} />
				<Button
					label={copied ? "Copied" : "Copy details"}
					icon={copied ? "checkmark" : "copy-outline"}
					onPress={() => void copyDetails()}
				/>
			</View>
			<Text style={styles.failureHint}>
				If it keeps happening, email the details to {SUPPORT_EMAIL}.
			</Text>
		</SafeAreaView>
	);
}

/**
 * What support needs to look into a crash, for the user to paste into an
 * email. Tuck sends nothing itself.
 */
function errorDetails(error: Error): string {
	return [
		`Tuck ${Constants.expoConfig?.version ?? ""}`,
		Platform.OS === "web"
			? `${navigator.userAgent}\n${window.location.pathname}`
			: `${Platform.OS} ${Platform.Version}`,
		error.stack ?? `${error.name}: ${error.message}`,
	].join("\n");
}

function Routes() {
	return (
		<Stack
			screenOptions={{
				headerShown: false,
				contentStyle: { backgroundColor: colors.background },
			}}
		>
			<Stack.Screen name="index" />
			<Stack.Screen name="create" />
			<Stack.Screen name="settings" />
			<Stack.Screen name="support" />
			<Stack.Screen name="privacy" />
			<Stack.Screen name="licenses" />
			<Stack.Screen name="projects/[id]/index" />
			{/* A sheet over the editor, which stays in view behind it. */}
			<Stack.Screen
				name="projects/[id]/export"
				options={{
					presentation: "containedTransparentModal",
					animation: "fade",
					contentStyle: { backgroundColor: "transparent" },
				}}
			/>
		</Stack>
	);
}

const styles = StyleSheet.create({
	flex: {
		flex: 1,
	},
	container: {
		flex: 1,
		backgroundColor: colors.background,
	},
	failure: {
		alignItems: "center",
		justifyContent: "center",
		gap: 12,
		padding: 24,
	},
	failureTitle: {
		...typography.title,
		color: colors.textPrimary,
	},
	failureMessage: {
		...typography.body,
		color: colors.textSecondary,
		textAlign: "center",
		maxWidth: 320,
		marginBottom: 12,
	},
	failureActions: {
		flexDirection: "row",
		gap: space.xs,
	},
	failureHint: {
		...typography.label,
		color: colors.textSecondary,
		textAlign: "center",
		maxWidth: 320,
		marginTop: space.xs,
	},
});
