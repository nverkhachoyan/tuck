import Foundation
import onnxruntime_objc

enum OnnxRuntime {
	private static let environment = Result {
		// ONNX Runtime's iOS builds send Microsoft telemetry unless this is set
		// before the environment is made.
		setenv("ORT_DISABLE_TELEMETRY", "1", 1)
		return try ORTEnv(loggingLevel: .warning)
	}

	static func env() throws -> ORTEnv {
		try environment.get()
	}

	static func modelPath(_ name: String, in bundle: String) -> String? {
		Bundle(for: ObjectSelector.self).url(forResource: bundle, withExtension: "bundle")
			.flatMap(Bundle.init(url:))?
			.path(forResource: name, ofType: "onnx")
	}

	/// Runs on Core ML's GPU, which ran both models fastest: the Neural Engine
	/// took longer to load and ran at a fraction of the speed. Compiling takes
	/// seconds the first time, and is kept in `cache` under the model's
	/// COREML_CACHE_KEY for the next.
	static func coreMLOptions(cache name: String) throws -> ORTSessionOptions {
		let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
			.appendingPathComponent(name, isDirectory: true)
		try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
		let options = try ORTSessionOptions()
		try options.appendCoreMLExecutionProvider(withOptionsV2: [
			"ModelFormat": "MLProgram",
			"MLComputeUnits": "CPUAndGPU",
			"ModelCacheDirectory": cache.path,
		])
		return options
	}
}
