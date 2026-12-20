/// <reference types="node" />
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { describe, test } from "@jest/globals";

const WORKSPACE_ROOT = resolve(__dirname, "../../../..");
const APP_ROOT = resolve(__dirname, "../..");
const SRC_ROOT = resolve(__dirname, "..");

function findFiles(dir: string, match: (name: string) => boolean): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) {
			if (entry !== "__tests__") {
				files.push(...findFiles(full, match));
			}
		} else if (match(entry)) {
			files.push(full);
		}
	}
	return files;
}

function isTsFile(name: string): boolean {
	return (
		(name.endsWith(".ts") || name.endsWith(".tsx")) && !name.endsWith(".d.ts")
	);
}

// Static runtime imports and re-exports (omitting `import type` and `export type`).
function staticValueSpecifiers(source: string): string[] {
	const found: string[] = [];
	const pattern =
		/(?:^|\n)[ \t]*(?:import|export)\s+(?!type\b)(?:[^;"']*?\sfrom\s+)?["']([^"']+)["']/g;
	for (const match of source.matchAll(pattern)) {
		const specifier = match[1];
		if (specifier) found.push(specifier);
	}
	return found;
}

// Named value imports from `module` or a path under it (ignoring `import type`
// and `type X`).
function namedValueImports(source: string, module: string): string[] {
	const found: string[] = [];
	const pattern = new RegExp(
		`(?:^|\\n)[ \\t]*import\\s+(?!type\\b)\\{([^}]+)\\}\\s*from\\s*["']${module}(?:/[^"']*)?["']`,
		"g",
	);
	for (const match of source.matchAll(pattern)) {
		for (const item of match[1].split(",")) {
			const trimmed = item.trim();
			if (!trimmed || trimmed.startsWith("type ")) continue;
			const name = trimmed.split(/\s+as\s+/)[0]?.trim();
			if (name) found.push(name);
		}
	}
	return found;
}

// Finds `<Canvas ...>` opening tags missing `colorSpace="srgb"`.
function canvasesMissingSrgb(source: string): string[] {
	const bad: string[] = [];
	const pattern = /<Canvas\b([^>]*)>/g;
	for (const match of source.matchAll(pattern)) {
		const attrs = match[1] ?? "";
		if (!/\bcolorSpace=["']srgb["']/.test(attrs)) {
			bad.push(match[0]);
		}
	}
	return bad;
}

describe("runtime and build invariants", () => {
	test(".web files match their native counterpart extension and never value-import it", () => {
		const webFiles = findFiles(
			SRC_ROOT,
			(name) => name.endsWith(".web.ts") || name.endsWith(".web.tsx"),
		);
		const violations: string[] = [];

		for (const file of webFiles) {
			const rel = relative(APP_ROOT, file);
			const ext = file.endsWith(".web.tsx") ? ".tsx" : ".ts";
			const counterpart = file.replace(/\.web\.tsx?$/, ext);
			if (!existsSync(counterpart)) {
				violations.push(
					`${rel}: missing matching counterpart ${relative(APP_ROOT, counterpart)} (keep .web.ts/.web.tsx extensions identical)`,
				);
			}

			const stem = basename(file).replace(/\.web\.tsx?$/, "");
			const dir = dirname(file);
			for (const specifier of staticValueSpecifiers(
				readFileSync(file, "utf8"),
			)) {
				if (!specifier.startsWith(".")) continue;
				const resolved = resolve(dir, specifier).replace(/\.tsx?$/, "");
				if (resolved === join(dir, stem)) {
					violations.push(
						`${rel}: value-imports counterpart "${specifier}" (use \`import type\` only)`,
					);
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test("runtime source never calls Array.prototype.toSorted (missing in Hermes)", () => {
		const roots = [
			SRC_ROOT,
			join(WORKSPACE_ROOT, "packages/skia-text-input/src"),
		];
		const violations: string[] = [];

		for (const root of roots) {
			for (const file of findFiles(root, isTsFile)) {
				const source = readFileSync(file, "utf8");
				if (/\.toSorted\s*\(/.test(source)) {
					violations.push(
						`${relative(WORKSPACE_ROOT, file)}: calls .toSorted() — sort a shallow copy instead (Hermes lacks Array.prototype.toSorted)`,
					);
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test("app source never imports Skia useImage or Paragraph", () => {
		const banned: Record<string, string> = {
			useImage:
				"use decodeImage / decodedImages (editor/render/decodedImages.ts) instead — useImage fails silently",
			Paragraph:
				"lay out text into an SkPicture instead — native <Paragraph> crashes across render threads (docs/GOTCHAS.md)",
		};
		const violations: string[] = [];

		for (const file of findFiles(SRC_ROOT, isTsFile)) {
			for (const name of namedValueImports(
				readFileSync(file, "utf8"),
				"react-native-skia",
			)) {
				if (name in banned) {
					violations.push(
						`${relative(APP_ROOT, file)}: imports ${name} from react-native-skia (${banned[name]})`,
					);
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test('every Skia <Canvas> sets colorSpace="srgb"', () => {
		const violations: string[] = [];

		for (const file of findFiles(SRC_ROOT, (name) => name.endsWith(".tsx"))) {
			const source = readFileSync(file, "utf8");
			if (!namedValueImports(source, "react-native-skia").includes("Canvas"))
				continue;
			for (const tag of canvasesMissingSrgb(source)) {
				violations.push(
					`${relative(APP_ROOT, file)}: ${tag} must set colorSpace="srgb" to match offscreen exports`,
				);
			}
		}

		assert.deepEqual(violations, []);
	});

	test("only ui/overlays/Modal.tsx uses React Native's Modal, where gestures don't work on Android", () => {
		const users = findFiles(SRC_ROOT, isTsFile)
			.filter((file) =>
				namedValueImports(readFileSync(file, "utf8"), "react-native").includes(
					"Modal",
				),
			)
			.map((file) => relative(SRC_ROOT, file));
		assert.deepEqual(users, [join("ui", "overlays", "Modal.tsx")]);
	});

	test("workspace packages link shared dependencies instead of pinning versions or catalog:", () => {
		type Pkg = {
			dependencies?: Record<string, string>;
			devDependencies?: Record<string, string>;
		};
		const readPkg = (relPath: string): Pkg =>
			JSON.parse(readFileSync(join(WORKSPACE_ROOT, relPath), "utf8")) as Pkg;

		const appPkg = readPkg("apps/tuck/package.json");
		const appDeps = new Set([
			...Object.keys(appPkg.dependencies ?? {}),
			...Object.keys(appPkg.devDependencies ?? {}),
		]);

		const violations: string[] = [];
		for (const pkgPath of [
			"apps/docs/package.json",
			"packages/skia-text-input/package.json",
		]) {
			const pkg = readPkg(pkgPath);
			for (const field of ["dependencies", "devDependencies"] as const) {
				for (const [dep, spec] of Object.entries(pkg[field] ?? {})) {
					if (spec.startsWith("catalog:")) {
						violations.push(
							`${pkgPath} (${field}.${dep}): uses "${spec}" instead of link:`,
						);
					} else if (appDeps.has(dep) && !spec.startsWith("link:")) {
						violations.push(
							`${pkgPath} (${field}.${dep}): "${spec}" duplicates apps/tuck dependency — use a link: path`,
						);
					}
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test("invariant scanners catch real violations", () => {
		assert.deepEqual(
			namedValueImports(
				'import { Canvas, type SkImage, useImage as loadImg, Paragraph } from "react-native-skia";',
				"react-native-skia",
			),
			["Canvas", "useImage", "Paragraph"],
		);
		assert.deepEqual(
			canvasesMissingSrgb(
				'<Canvas style={s.a}><Group /></Canvas><Canvas style={s.b} colorSpace="srgb" />',
			),
			["<Canvas style={s.a}>"],
		);
	});
});
