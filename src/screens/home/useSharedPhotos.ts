import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { listenForLaunchedPhotos } from "@/photos/sharedPhoto";
import { useHasOpenSession } from "@/session/useProjectSession";
import type { HomeStatus } from "./useHomeProjects";

// Wait for the editor's session to end because home is idle for one render
// before saving starts. Clear `shared` at once; web "Open with" arrives here too.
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
