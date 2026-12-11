import { reloadAppAsync } from "expo";
import { useState } from "react";
import { DEBUG_INFO_PREFERENCE, parseDebugInfo } from "@/platform/perf";
import { writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import { useHasOpenSession } from "@/session/useProjectSession";
import { Segmented } from "@/ui/controls/Segmented";
import { THEME_PREFERENCE, type ThemeSetting, themeSetting } from "@/ui/theme";
import { InfoPage, Paragraph, Section } from "./InfoPage";

const THEMES: { value: ThemeSetting; title: string }[] = [
	{ value: "system", title: "System" },
	{ value: "light", title: "Light" },
	{ value: "dark", title: "Dark" },
];

// Long enough for the highlighter to swipe onto the choice before the app
// reloads in the new palette.
const RELOAD_DELAY = 250;

export default function SettingsScreen() {
	const [chosen, setChosen] = useState(themeSetting);
	// A reload would drop edits still being saved, so wait until they are.
	const sessionOpen = useHasOpenSession();

	const choose = (value: ThemeSetting) => {
		if (value === chosen) return;
		setChosen(value);
		writePreference(THEME_PREFERENCE, value);
		// Every style reads the palette as it's created (`ui/theme.ts`).
		setTimeout(() => void reloadAppAsync("Theme changed"), RELOAD_DELAY);
	};

	return (
		<InfoPage title="Settings">
			<Section title="Appearance">
				<Segmented
					accessibilityLabel="Appearance"
					options={THEMES}
					selected={THEMES.findIndex(({ value }) => value === chosen)}
					disabled={sessionOpen}
					onSelect={(index) => choose(THEMES[index].value)}
				/>
				<Paragraph muted>
					System follows your device's light or dark setting.
				</Paragraph>
			</Section>
			{__DEV__ && <DebugInfoSection />}
		</InfoPage>
	);
}

const DEBUG_INFO = [{ title: "Hidden" }, { title: "Shown" }];

function DebugInfoSection() {
	const [shown, setShown] = usePreference(
		DEBUG_INFO_PREFERENCE,
		parseDebugInfo,
	);
	return (
		<Section title="Debug info">
			<Segmented
				accessibilityLabel="Show debug info"
				options={DEBUG_INFO}
				selected={shown ? 1 : 0}
				onSelect={(index) => setShown(index === 1)}
			/>
			<Paragraph muted>
				Frame time, decoded images, and memory over the editor. Development
				builds only.
			</Paragraph>
		</Section>
	);
}
