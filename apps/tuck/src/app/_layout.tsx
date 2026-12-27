import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import * as Font from "expo-font";
import {
	DefaultTheme,
	type ErrorBoundaryProps,
	Stack,
	ThemeProvider,
	useNavigationContainerRef,
	usePathname,
	useRouter,
} from "expo-router";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { Platform, StatusBar, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { bundledAsset } from "@/platform/bundledAsset";
import { isSkiaLoaded, loadSkia, resetFailedSkia } from "@/platform/skia";
import { leaveEditor } from "@/screens/editor/EditorOpening";
import { setRootStateReader } from "@/screens/editor/projectLink";
import { PageHead, SUPPORT_EMAIL } from "@/site";
import { Button } from "@/ui/controls/Button";
import { errorMessage } from "@/ui/errorMessage";
import {
	colorScheme,
	colors,
	NUMERAL_FAMILY,
	space,
	typography,
} from "@/ui/theme";

const barStyle = colorScheme === "dark" ? "light-content" : "dark-content";

// Its background shows beside a screen as it slides.
const navigationTheme = {
	...DefaultTheme,
	dark: colorScheme === "dark",
	colors: { ...DefaultTheme.colors, background: colors.background },
};

// The native root shows while a theme change reloads the app.
if (Platform.OS !== "web")
	void SystemUI.setBackgroundColorAsync(colors.background);

// A screen that fails leaves the Stack, and so the address, in place. On native,
// anchoring to Home puts it behind a route opened by a cold link so Back and
// swipe-back go Home; web leaves browser history as the browser manages it.
export const unstable_settings = {
	screenErrorBoundary: ScreenErrorBoundary,
	...(Platform.OS !== "web" && { anchor: "index" }),
};

// Basic Latin subsets, made as docs/development.md describes.
const numeralFaces = [
	{
		source: require("../../assets/fonts/ArchivoNarrow-Medium.ttf") as number,
		weight: 500,
	},
	{
		source: require("../../assets/fonts/ArchivoNarrow-SemiBold.ttf") as number,
		weight: 600,
	},
] as const;

export default function Layout() {
	const navigationRef = useNavigationContainerRef();
	useEffect(() => {
		setRootStateReader(() =>
			navigationRef.isReady() ? navigationRef.getRootState() : undefined,
		);
		return () => setRootStateReader(null);
	}, [navigationRef]);

	// Only the editor waits for the text fonts (its route suspends on them),
	// so every other page shows at once, with the system font standing in
	// for Home's wordmark until Anton loads. On web this waits for CanvasKit
	// so pages that draw nothing never evaluate Skia statically.
	useEffect(() => {
		void Font.loadAsync([
			{
				fontFamily: NUMERAL_FAMILY,
				fontDefinitions: numeralFaces.map(({ source, weight }) => ({
					path: bundledAsset(source),
					weight,
					display: Font.FontDisplay.SWAP,
				})),
			},
		]).catch(() => {});
		void loadSkia()
			.then(() => import("@/editor"))
			.then(({ preloadFonts, preloadPenIcons, preloadToolIcons }) => {
				preloadFonts();
				preloadPenIcons();
				preloadToolIcons();
			})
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
					<ThemeProvider value={navigationTheme}>
						<Routes />
					</ThemeProvider>
				</SafeAreaView>
			</SafeAreaProvider>
		</GestureHandlerRootView>
	);
}

function ScreenErrorBoundary(props: ErrorBoundaryProps) {
	const router = useRouter();
	const atHome = usePathname() === "/";
	return (
		<ErrorBoundary
			{...props}
			onBack={atHome ? undefined : () => leaveEditor(router)}
		/>
	);
}

export function ErrorBoundary({
	error,
	retry,
	onBack,
}: ErrorBoundaryProps & { onBack?: () => void }) {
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
				{onBack && <Button label="Back" onPress={onBack} />}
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

function errorDetails(error: Error): string {
	return [
		`Tuck ${Constants.expoConfig?.version ?? ""}`,
		Platform.OS === "web"
			? `${navigator.userAgent}\n${window.location.pathname}`
			: `${Platform.OS} ${Platform.Version}`,
		describeError(error),
		error.cause ? `Caused by ${describeError(error.cause)}` : "",
	].join("\n");
}

// Only Chrome's stacks include the message.
function describeError(error: unknown): string {
	return error instanceof Error && error.stack
		? `${error}\n${error.stack}`
		: String(error);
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
		flexWrap: "wrap",
		justifyContent: "center",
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
