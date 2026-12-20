import { Asset } from "expo-asset";

const assets = new Map<number, Asset>();

/**
 * The one `Asset` for a bundled file. `Asset.fromModule` makes a new one each
 * call in a native build, and two of them download to the same cache path: the
 * second cuts the file short while expo-font may have it mapped, which crashes
 * Android with a SIGBUS. One `Asset` joins a download already running.
 */
export function bundledAsset(source: number): Asset {
	let asset = assets.get(source);
	if (!asset) {
		asset = Asset.fromModule(source);
		assets.set(source, asset);
	}
	return asset;
}
