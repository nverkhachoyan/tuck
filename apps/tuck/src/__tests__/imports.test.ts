/// <reference types="node" />
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, test } from "@jest/globals";

const REPO_ROOT = resolve(__dirname, "../..");
const SRC_ROOT = resolve(__dirname, "..");

const BANNED_MODULES = [
	"react",
	"react-native",
	"react-native-skia",
	"expo",
	"expo-",
];
const EXCEPTIONS = new Set(["textLayerLayout.ts"]);

// `import { … } from "…"` may break across lines. The module is on the `from`
// line, so a scan of lines that start with `import` misses it.
function bannedImports(source: string): string[] {
	const found: string[] = [];
	const pattern =
		/(?:^|\n)[ \t]*import\s+(?:type\s+)?(?:[^;"']*?\sfrom\s+)?["']([^"']+)["']/g;
	for (const match of source.matchAll(pattern)) {
		const specifier = match[1];
		if (!specifier) continue;
		const banned = BANNED_MODULES.some(
			(name) =>
				specifier === name ||
				specifier.startsWith(`${name}/`) ||
				specifier.startsWith(`${name}-`),
		);
		if (banned) found.push(specifier);
	}
	return found;
}

// Static import and export-from specifiers, including `import type`,
// `export type`, multi-line, and side-effect imports.
function allStaticSpecifiers(source: string): string[] {
	const found: string[] = [];
	const pattern =
		/(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^;"']*?\sfrom\s+)?["']([^"']+)["']/g;
	for (const match of source.matchAll(pattern)) {
		const specifier = match[1];
		if (specifier) found.push(specifier);
	}
	return found;
}

// Static runtime imports and re-exports (omitting `import type`, `export type`,
// and dynamic `import(...)`).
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

function resolveLocalBase(fromFile: string, specifier: string): string | null {
	if (specifier.startsWith("@/")) {
		return join(SRC_ROOT, specifier.slice(2));
	}
	if (specifier.startsWith(".")) {
		return resolve(dirname(fromFile), specifier);
	}
	return null;
}

// Metro's web resolution order (AGENTS.md): `.web.ts`, `.ts`, `.web.tsx`, `.tsx`.
const WEB_EXTENSIONS = [
	".web.ts",
	".ts",
	".web.tsx",
	".tsx",
	"/index.web.ts",
	"/index.ts",
	"/index.web.tsx",
	"/index.tsx",
];

function resolveWebModule(fromFile: string, specifier: string): string | null {
	const base = resolveLocalBase(fromFile, specifier);
	if (!base) return null;
	if (existsSync(base) && statSync(base).isFile()) return base;
	for (const ext of WEB_EXTENSIONS) {
		const candidate = `${base}${ext}`;
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
	}
	return null;
}

function isSkiaModule(specifier: string): boolean {
	return (
		specifier === "react-native-skia" ||
		specifier.startsWith("react-native-skia/")
	);
}

function findStaticPathToSkia(entry: string): string[] | null {
	const visited = new Set<string>([entry]);
	const queue: { file: string; trail: string[] }[] = [
		{ file: entry, trail: [relative(REPO_ROOT, entry)] },
	];
	while (queue.length > 0) {
		const current = queue.shift();
		if (!current) break;
		const source = readFileSync(current.file, "utf8");
		for (const specifier of staticValueSpecifiers(source)) {
			if (isSkiaModule(specifier)) {
				return [...current.trail, specifier];
			}
			const next = resolveWebModule(current.file, specifier);
			if (!next || visited.has(next)) continue;
			visited.add(next);
			queue.push({
				file: next,
				trail: [...current.trail, relative(REPO_ROOT, next)],
			});
		}
	}
	return null;
}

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

function findPlainTsFiles(dir: string): string[] {
	return findFiles(
		dir,
		(name) => name.endsWith(".ts") && !name.endsWith(".d.ts"),
	);
}

describe("import boundaries", () => {
	test("plain document and layer files import no React, React Native, Skia, or Expo", () => {
		const root = join(SRC_ROOT, "editor");
		const plainFiles = [
			...findPlainTsFiles(join(root, "document")),
			...findPlainTsFiles(join(root, "layers")),
		];
		const violations: string[] = [];

		for (const file of plainFiles) {
			const base = file.split("/").pop() ?? "";
			if (EXCEPTIONS.has(base)) continue;
			for (const specifier of bannedImports(readFileSync(file, "utf8"))) {
				violations.push(`${file}: ${specifier}`);
			}
		}

		assert.deepEqual(violations, []);
	});

	test("a multiline import of a banned module is caught", () => {
		const source = 'import {\n\tSkia,\n} from "react-native-skia";\n';
		assert.deepEqual(bannedImports(source), ["react-native-skia"]);
	});

	test("web entry and app routes never reach react-native-skia through static imports", () => {
		const routes = findFiles(join(SRC_ROOT, "app"), isTsFile);
		const entries = [join(REPO_ROOT, "index.web.ts"), ...routes];
		const chains: string[] = [];

		for (const entry of entries) {
			const chain = findStaticPathToSkia(entry);
			if (chain) chains.push(chain.join(" -> "));
		}

		assert.deepEqual(chains, []);
	});

	// What each folder of `editor/` may not import from the rest of it.
	test.each([
		["canvas", ["chrome", "editorMode", "tools"]],
		["tools", ["chrome"]],
		[
			"controls",
			["canvas", "chrome", "editorMode", "render", "store", "tools"],
		],
	])("%s/ never imports %j", (folder, banned) => {
		const editorRoot = join(SRC_ROOT, "editor");
		const violations: string[] = [];

		for (const file of findFiles(join(editorRoot, folder), isTsFile)) {
			for (const specifier of allStaticSpecifiers(readFileSync(file, "utf8"))) {
				const base = resolveLocalBase(file, specifier);
				if (!base) continue;
				const [target] = relative(editorRoot, base).split(sep);
				if (banned.includes(target.replace(/(?:\.web)?\.tsx?$/, ""))) {
					violations.push(`${relative(REPO_ROOT, file)}: ${specifier}`);
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test("tools never import each other, except Cut using Fill", () => {
		const toolsRoot = join(SRC_ROOT, "editor", "tools");
		const violations: string[] = [];

		for (const file of findFiles(toolsRoot, isTsFile)) {
			const [tool, ...inTool] = relative(toolsRoot, file).split(sep);
			// Files beside the tool folders wire the tools together.
			if (inTool.length === 0) continue;
			for (const specifier of allStaticSpecifiers(readFileSync(file, "utf8"))) {
				const base = resolveLocalBase(file, specifier);
				if (!base?.startsWith(`${toolsRoot}${sep}`)) continue;
				const [imported, ...inImported] = relative(toolsRoot, base).split(sep);
				if (inImported.length === 0 || imported === tool) continue;
				if (tool === "cut" && imported === "fill") continue;
				violations.push(`${relative(REPO_ROOT, file)}: ${specifier}`);
			}
		}

		assert.deepEqual(violations, []);
	});

	test("the editor, Home, Export, and shared controls use the capped Text", () => {
		const files = ["editor", "ui", "screens/home", "screens/export"].flatMap(
			(root) =>
				findFiles(join(SRC_ROOT, root), (name) => name.endsWith(".tsx")),
		);
		const violations = files.filter((file) => {
			if (file === join(SRC_ROOT, "ui/Text.tsx")) return false;
			const source = readFileSync(file, "utf8");
			// These can't be the capped Text, so each sets the cap itself.
			const others = source.match(/<(Animated\.Text|TextInput)\b/g) ?? [];
			const caps = source.match(/\bmaxFontSizeMultiplier=/g) ?? [];
			return (
				caps.length < others.length ||
				/import \{[^}]*\bText,?\s[^}]*\} from "react-native";/.test(source)
			);
		});

		assert.deepEqual(violations, []);
	});

	test("static value specifier scan catches re-exports and ignores type-only or dynamic imports", () => {
		const source = [
			'import type { SkImage } from "react-native-skia";',
			'export type { Foo } from "./foo";',
			'export { default } from "@/screens/home/HomeScreen";',
			'const lazy = () => import("react-native-skia");',
		].join("\n");
		assert.deepEqual(staticValueSpecifiers(source), [
			"@/screens/home/HomeScreen",
		]);
	});
});
