import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent } from "react";
import type { HomeStart } from "@/projects/projectRoute";

/** Runs what `/?new=…` asks for once, then drops it from the URL. */
export function useStartParam(
	{
		focused,
		idle,
		sessionOpen,
	}: { focused: boolean; idle: boolean; sessionOpen: boolean },
	actions: Record<HomeStart, () => void>,
) {
	const router = useRouter();
	const { new: start } = useLocalSearchParams<{ new?: string }>();
	const run = useEffectEvent((value: HomeStart) => actions[value]());
	useEffect(() => {
		if (!focused || !idle) return;
		if (start !== "canvas" && start !== "template" && start !== "imported") {
			return;
		}
		// Home is idle for a render before it saves the session it came from, and
		// its list is out of date until then.
		if (start === "imported" && sessionOpen) return;
		router.setParams({ new: undefined });
		run(start);
	}, [start, focused, idle, sessionOpen, router]);
}
