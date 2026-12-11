import { useEffect } from "react";
import { readPreference, writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import type { Size } from "../document/geometry";
import {
	parseRedactLook,
	type RedactLook,
	redactionEffect,
} from "./redactLook";

const KEY = "redactLook";
// Where earlier builds kept the look, inside Redact's settings.
const EARLIER_KEY = "redactSettings";

const parseSavedLook = (saved: unknown) =>
	parseRedactLook(saved === undefined ? readPreference(EARLIER_KEY) : saved);

export function useRedactLook() {
	const [look, setLook] = usePreference(KEY, parseSavedLook);
	// Saves an earlier build's look under `KEY` before Redact rewrites
	// `EARLIER_KEY` without it.
	useEffect(() => {
		if (readPreference(KEY) === undefined) writePreference(KEY, look);
	}, [look]);
	const changeLook = (change: Partial<RedactLook>) =>
		setLook((current) => {
			const { effect, color, strength } = { ...current, ...change };
			return { effect, color, strength };
		});
	const effectFor = (size: Size) => redactionEffect(look, size);
	return { look, changeLook, effectFor };
}
