import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
	ScrollView,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Size } from "@/editor/core";
import { editorHref } from "@/projects/projectRoute";
import { hasOpenSession, startBlank } from "@/session/appSession";
import { PageHead } from "@/site/PageHead";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { ScreenHeader } from "@/ui/controls/ScreenHeader";
import { colors, space, typography } from "@/ui/theme";
import { CustomSize } from "./CustomSizeForm";
import { PRESETS } from "./canvasSize";
import { PresetPrint } from "./PresetPrint";

const SPREAD_MIN_WIDTH = 760;

export default function CreateScreen() {
	const router = useRouter();
	const [background, setBackground] = useState<string | null>("#FFFFFF");
	const { bottom } = useSafeAreaInsets();
	// Wide enough for the four presets to sit in one row across the light table.
	const spread = useWindowDimensions().width >= SPREAD_MIN_WIDTH;
	const [creatingKey, setCreatingKey] = useState<string | null>(null);
	// Set at once, so a second tap can't start another project meanwhile.
	const creating = useRef(false);
	const busy = creatingKey !== null;

	const handleCreate = async ({ width, height }: Size, key: string) => {
		// An editor whose save failed is still open until the welcome screen
		// closes it.
		if (creating.current || hasOpenSession()) return;
		creating.current = true;
		setCreatingKey(key);
		try {
			const opened = await startBlank({ width, height, background });
			if (opened) {
				router.replace(editorHref(opened.id));
			}
		} finally {
			creating.current = false;
			setCreatingKey(null);
		}
	};

	return (
		<View role="main" style={styles.screen}>
			<PageHead title="New canvas" path="/create" />
			<View style={styles.header}>
				<ScreenHeader
					title="New canvas"
					onBack={() =>
						router.canGoBack() ? router.back() : router.replace("/")
					}
				/>
			</View>
			<ScrollView
				keyboardShouldPersistTaps="handled"
				automaticallyAdjustKeyboardInsets
				showsVerticalScrollIndicator={false}
				contentContainerStyle={[
					spread && styles.spreadScroll,
					{ paddingBottom: space.lg + bottom },
				]}
			>
				<View style={[styles.content, spread && styles.contentSpread]}>
					<View style={styles.fillBand}>
						<View style={styles.bandText}>
							<Text style={styles.sectionTitle}>Fill</Text>
							<Text style={styles.metaText}>{fillName(background)}</Text>
						</View>
						<BackgroundPicker value={background} onPick={setBackground} />
					</View>

					<View style={[styles.grid, spread && styles.gridSpread]}>
						{PRESETS.map((preset) => (
							<PresetPrint
								key={preset.name}
								preset={preset}
								background={background}
								disabled={busy}
								creating={creatingKey === preset.name}
								spread={spread}
								onPress={() => void handleCreate(preset, preset.name)}
							/>
						))}
					</View>

					<CustomSize
						spread={spread}
						disabled={busy}
						creating={creatingKey === "custom"}
						onCreate={(size) => handleCreate(size, "custom")}
					/>
				</View>
			</ScrollView>
		</View>
	);
}

function fillName(background: string | null) {
	if (background === null) return "Transparent";
	return background === "#000000" ? "Black" : "White";
}

const styles = StyleSheet.create({
	screen: {
		flex: 1,
		backgroundColor: colors.canvasWell,
	},
	header: {
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	// A phone-width column on the light table; widens on tablet/laptop so all
	// four prints stand in one row.
	content: {
		width: "100%",
		maxWidth: 480,
		alignSelf: "center",
		gap: space.lg,
		paddingHorizontal: space.md,
		paddingTop: space.md,
	},
	spreadScroll: {
		flexGrow: 1,
		justifyContent: "center",
	},
	contentSpread: {
		maxWidth: 880,
		gap: space.xl,
		paddingHorizontal: space.lg,
		paddingVertical: space.xl,
	},
	fillBand: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingBottom: space.sm,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.borderStrong,
	},
	bandText: {
		gap: 2,
	},
	sectionTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	metaText: {
		...typography.caption,
		fontVariant: ["tabular-nums"],
		color: colors.textSecondary,
	},
	grid: {
		flexDirection: "row",
		flexWrap: "wrap",
		columnGap: space.md,
		rowGap: space.lg,
	},
	gridSpread: {
		flexWrap: "nowrap",
	},
});
