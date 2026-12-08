import { type ComponentType, Suspense, use } from "react";
import { Platform } from "react-native";
import { loadSkia, onResetFailedSkia } from "./skia";

// Expo renders routes in Node when exporting a static site; there's no
// CanvasKit there, so routes that need Skia render their fallback instead.
const prerendering = Platform.OS === "web" && typeof window === "undefined";

// `load` must import dynamically, so Skia isn't evaluated before CanvasKit loads.
export function withSkia(
	load: () => Promise<{ default: ComponentType }>,
	Fallback?: ComponentType,
): ComponentType {
	let promise: Promise<ComponentType> | null = null;
	let failed = false;

	onResetFailedSkia(() => {
		if (!failed) return;
		failed = false;
		promise = null;
	});

	function getScreen(): Promise<ComponentType> {
		promise ??= loadSkia()
			.then(load)
			.then((module) => module.default)
			.catch((error: unknown) => {
				failed = true;
				if (Platform.OS !== "web") throw error;
				throw new Error(
					"Part of Tuck didn't load. Check your connection and try again.",
					{ cause: error },
				);
			});
		return promise;
	}

	function LoadedScreen() {
		const Screen = use(getScreen());
		return <Screen />;
	}

	return function SkiaRoute() {
		if (prerendering) return Fallback ? <Fallback /> : null;
		return (
			<Suspense fallback={Fallback ? <Fallback /> : null}>
				<LoadedScreen />
			</Suspense>
		);
	};
}
