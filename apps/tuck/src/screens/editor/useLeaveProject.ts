import type { useRouter } from "expo-router";
import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { BackHandler, Platform } from "react-native";
import { finishOpenTools } from "@/editor/openDocument";
import { gesturesLanded } from "@/platform/gesturesLanded";
import { leaveEditor } from "./EditorOpening";

/** Leaves the open project once what was drawn before the tap or Back is in it. */
export function useLeaveProject(
	router: ReturnType<typeof useRouter>,
	focused: boolean,
) {
	const leaving = useRef(false);
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const leave = useCallback(async () => {
		if (leaving.current) return;
		leaving.current = true;
		await gesturesLanded();
		leaving.current = false;
		// A swipe or a link may have left first.
		if (!mounted.current) return;
		finishOpenTools();
		leaveEditor(router);
	}, [router]);

	// Ahead of the router's own Back, which would show Home with the picture from
	// before a stroke that's still on its way. An open tool or sheet registers
	// later, so it's asked first.
	const onBack = useEffectEvent(() => {
		if (!focused || !router.canGoBack()) return false;
		void leave();
		return true;
	});
	useEffect(() => {
		if (Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener("hardwareBackPress", () =>
			onBack(),
		);
		return () => subscription.remove();
	}, []);

	return leave;
}
