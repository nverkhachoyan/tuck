/// <reference types="node" />
import { describe, expect, test } from "@jest/globals";

type Activity = { $: Record<string, string> };
type Manifest = { manifest: { application: { activity: Activity[] }[] } };
type ModProps = { modRequest: object; modResults: unknown };
type Config = {
	name: string;
	slug: string;
	scheme: string;
	ios: { bundleIdentifier: string };
	mods?: {
		android: {
			manifest: (props: Config & ModProps) => Promise<{ modResults: Manifest }>;
		};
	};
};

const withShareTarget: (config: Config) => Config = require("../app.plugin.js");

const SHARE_ACTIVITY = "expo.modules.sharetarget.ShareActivity";

async function activitiesAfter(applications: number): Promise<Activity[]> {
	let config: Config = {
		name: "Tuck",
		slug: "tuck",
		scheme: "tuck",
		ios: { bundleIdentifier: "com.example.app" },
	};
	for (let applied = 0; applied < applications; applied++) {
		config = withShareTarget(config);
	}
	const manifest = {
		manifest: {
			application: [
				{
					$: { "android:name": ".MainApplication" },
					activity: [{ $: { "android:name": ".MainActivity" } }],
				},
			],
		},
	};
	const result = await config.mods?.android.manifest({
		...config,
		modRequest: {},
		modResults: manifest,
	});
	return result?.modResults.manifest.application[0].activity ?? [];
}

describe("share-target config plugin", () => {
	// With the app's affinity, the activity becomes the root of Tuck's task and
	// Android stops delivering later shares.
	test("keeps ShareActivity out of the app's task", async () => {
		const activities = await activitiesAfter(1);
		const share = activities.find(
			(a) => a.$["android:name"] === SHARE_ACTIVITY,
		);
		expect(share?.$["android:taskAffinity"]).toBe("");
	});

	test("adds one ShareActivity however often it's applied", async () => {
		const activities = await activitiesAfter(2);
		expect(activities.map((a) => a.$["android:name"])).toEqual([
			".MainActivity",
			SHARE_ACTIVITY,
		]);
	});
});
