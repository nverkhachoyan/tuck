import { useMigratedPreference } from "@/platform/usePreference";
import type { Size } from "../document/geometry";
import {
	parseRedactLook,
	type RedactLook,
	redactionEffect,
} from "./redactLook";

export function useRedactLook() {
	// Earlier builds kept the look inside Redact's settings.
	const [look, setLook] = useMigratedPreference(
		"redactLook",
		"redactSettings",
		parseRedactLook,
	);
	const changeLook = (change: Partial<RedactLook>) =>
		setLook((current) => {
			const { effect, color, strength } = { ...current, ...change };
			return { effect, color, strength };
		});
	const effectFor = (size: Size) => redactionEffect(look, size);
	return { look, changeLook, effectFor };
}
