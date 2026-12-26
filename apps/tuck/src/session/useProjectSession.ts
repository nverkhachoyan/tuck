import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { EditorDocument } from "@/editor/core";
import {
	getOpenDocument,
	subscribeToEdits,
	useOpenDocument,
} from "@/editor/openDocument";
import {
	isProjectOpenElsewhere,
	PROJECT_GONE_MESSAGE,
} from "@/projects/projectContract";
import { projectRouteId } from "@/projects/projectRoute";
import { errorMessage } from "@/ui/errorMessage";
import { appSession } from "./appSession";

export const latestSessionDocument = (): EditorDocument | null =>
	getOpenDocument().document;

export const openSessionKey = (): string | null => getOpenDocument().key;

export const subscribeToSessionEdits = subscribeToEdits;

export function useSessionProjectId(): string | null {
	return useOpenDocument((openDoc) => openDoc.key);
}

export function useHasOpenSession(): boolean {
	return useOpenDocument((openDoc) => openDoc.document !== null);
}

export function useRouteDocument(routeId: string): EditorDocument | null {
	return useOpenDocument((openDoc) =>
		openDoc.document !== null && projectRouteId(openDoc.key) === routeId
			? openDoc.document
			: null,
	);
}

const EMPTY_IDS: readonly string[] = [];

export function useRouteSelectedLayerIds(routeId: string): readonly string[] {
	return useOpenDocument((openDoc) =>
		openDoc.document !== null && projectRouteId(openDoc.key) === routeId
			? openDoc.selectedLayerIds
			: EMPTY_IDS,
	);
}

type ProjectSession =
	| { status: "open"; document: EditorDocument }
	| { status: "opening" }
	| {
			status: "failed";
			message: string;
			openElsewhere: boolean;
			// Deleted, or never saved: trying again can't help.
			gone: boolean;
			retry: () => void;
	  };

// Opens the project itself when no screen did first (a link, a reload, Forward), but
// only in front: a route left in the stack waits, or it would end the session on top.
export function useProjectSession(routeId: string): ProjectSession {
	const document = useRouteDocument(routeId);
	const focused = useIsFocused();
	const [failure, setFailure] = useState<{
		routeId: string;
		message: string;
		openElsewhere: boolean;
		gone: boolean;
	} | null>(null);
	const failed = failure?.routeId === routeId ? failure : null;
	// Set at once, so a render before the project opens can't open it again.
	const opening = useRef(false);
	const wanted = useRef(focused);

	useEffect(() => {
		wanted.current = focused;
		return () => {
			wanted.current = false;
		};
	}, [focused]);

	useEffect(() => {
		if (document || !focused || failed || opening.current) return;
		opening.current = true;
		void appSession
			.open(routeId, () => wanted.current)
			.catch((error: unknown) => {
				const message = errorMessage(error);
				setFailure({
					routeId,
					message,
					openElsewhere: isProjectOpenElsewhere(error),
					gone: message === PROJECT_GONE_MESSAGE,
				});
			})
			.finally(() => {
				opening.current = false;
			});
	}, [document, focused, failed, routeId]);

	const retry = useCallback(() => setFailure(null), []);

	if (document) return { status: "open", document };
	if (failed) {
		return {
			status: "failed",
			message: failed.message,
			openElsewhere: failed.openElsewhere,
			gone: failed.gone,
			retry,
		};
	}
	return { status: "opening" };
}
