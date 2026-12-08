import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { listenForLaunchedPhotos } from "@/photos/sharedPhoto";
import { useHasOpenSession } from "@/session/useProjectSession";
import type { HomeStatus } from "./useHomeProjects";

/**
 * Opens a photo shared from another app, which arrives as home's `shared`
 * param, once the editor's session has ended: coming back from the editor,
 * this screen is idle for a render before it starts saving. The param goes
 * at once, so it opens only once. On web, a photo the installed app is
 * opened with ("Open with" on the desktop) comes the same way; each opens
 * its own window, at home.
 */
export function useSharedPhotos({
	focused,
	status,
	openSharedPhoto,
}: {
	focused: boolean;
	status: HomeStatus;
	openSharedPhoto: (name: string) => void;
}) {
	const router = useRouter();
	const { shared } = useLocalSearchParams<{ shared?: string }>();
	const sessionOpen = useHasOpenSession();
	useEffect(() => {
		if (!shared || !focused || status !== "idle" || sessionOpen) return;
		router.setParams({ shared: undefined });
		void openSharedPhoto(shared);
	}, [shared, focused, status, sessionOpen, router, openSharedPhoto]);
	useEffect(
		() => listenForLaunchedPhotos((name) => router.setParams({ shared: name })),
		[router],
	);
}
