const path = require("node:path");
const {
	AndroidConfig,
	withAndroidManifest,
	withPodfile,
} = require("expo/config-plugins");

// The ML Kit models Play services should download when the app is installed,
// rather than the first time they're used.
const MODELS = ["face", "ocr", "subject_segment"];
const DEPENDENCIES = "com.google.mlkit.vision.DEPENDENCIES";

// Other libraries set this too (the dev launcher asks for `barcode_ui`), and
// the manifest merger can't combine their values, so the app's own manifest
// replaces them.
function withMlKitDependencies(config) {
	return withAndroidManifest(config, (config) => {
		const manifest = config.modResults;
		manifest.manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
		const application =
			AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
		AndroidConfig.Manifest.addMetaDataItemToMainApplication(
			application,
			DEPENDENCIES,
			MODELS.join(","),
		);
		const item = application["meta-data"].find(
			(entry) => entry.$["android:name"] === DEPENDENCIES,
		);
		item.$["tools:replace"] = "android:value";
		return config;
	});
}

// CocoaPods' own podspecs download ONNX Runtime from download.onnxruntime.ai, which
// is down (microsoft/onnxruntime#34408). The ones in `pods/` are copies that take the
// same version from NuGet and GitHub. Once the host is back, delete them and this.
function withOnnxRuntimePods(config) {
	return withPodfile(config, (config) => {
		const podfile = config.modResults;
		if (podfile.contents.includes("pod 'onnxruntime-c'")) return config;
		const pods = path
			.relative(
				config.modRequest.platformProjectRoot,
				path.join(__dirname, "pods"),
			)
			.replaceAll(path.sep, "/");
		const target = `target '${config.modRequest.projectName}' do\n`;
		if (!podfile.contents.includes(target)) {
			throw new Error(`The Podfile has no "${target.trim()}".`);
		}
		podfile.contents = podfile.contents.replace(
			target,
			`${target}  pod 'onnxruntime-c', :podspec => '${pods}/onnxruntime-c.podspec.json'\n` +
				`  pod 'onnxruntime-objc', :podspec => '${pods}/onnxruntime-objc.podspec.json', :modular_headers => true\n`,
		);
		return config;
	});
}

module.exports = (config) => withOnnxRuntimePods(withMlKitDependencies(config));
