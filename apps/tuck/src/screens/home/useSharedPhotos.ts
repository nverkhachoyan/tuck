import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { listenForLaunchedPhotos } from "@/photos/sharedPhoto";
import { useHasOpenSession } from "@/session/useProjectSession";
import type { HomeStatus } from "./useHomeProjects";

// A photo shared from another app arrives as home's `shared` param, and so does
// one the installed web app is opened with.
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
		// Back from the editor, home is idle for a render before it starts saving,
		// so this waits for the session to end.
		if (!shared || !focused || status !== "idle" || sessionOpen) return;
		// Cleared at once, so it opens only once.
		router.setParams({ shared: undefined });
		void openSharedPhoto(shared);
	}, [shared, focused, status, sessionOpen, router, openSharedPhoto]);
	useEffect(
		() => listenForLaunchedPhotos((name) => router.setParams({ shared: name })),
		[router],
	);
}
