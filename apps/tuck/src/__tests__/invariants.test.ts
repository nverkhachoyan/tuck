/// <reference types="node" />
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { describe, test } from "@jest/globals";
import ts from "typescript";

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

function parseSource(source: string, fileName = "file.ts"): ts.SourceFile {
	const scriptKind = fileName.endsWith(".tsx")
		? ts.ScriptKind.TSX
		: ts.ScriptKind.TS;
	return ts.createSourceFile(
		fileName,
		source,
		ts.ScriptTarget.Latest,
		true,
		scriptKind,
	);
}

function collectBindingNames(name: ts.BindingName, out: string[]): void {
	if (ts.isIdentifier(name)) {
		out.push(name.text);
		return;
	}
	for (const element of name.elements) {
		if (ts.isOmittedExpression(element)) continue;
		collectBindingNames(element.name, out);
	}
}

function isWorkletFunction(
	node: ts.Node,
): node is ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction {
	if (
		!ts.isFunctionDeclaration(node) &&
		!ts.isFunctionExpression(node) &&
		!ts.isArrowFunction(node)
	) {
		return false;
	}
	const body = node.body;
	if (!body || !ts.isBlock(body)) return false;
	const first = body.statements[0];
	return (
		first !== undefined &&
		ts.isExpressionStatement(first) &&
		ts.isStringLiteral(first.expression) &&
		first.expression.text === "worklet"
	);
}

function findNonWorkletModifiers(
	source: string,
	fileName = "file.ts",
): string[] {
	const sf = parseSource(source, fileName);
	const violations: string[] = [];
	const visit = (node: ts.Node): void => {
		if (
			ts.isCallExpression(node) &&
			ts.isPropertyAccessExpression(node.expression) &&
			node.expression.name.text === "modify"
		) {
			const modifier = node.arguments[0];
			if (!modifier || !isWorkletFunction(modifier)) {
				const line =
					sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
				violations.push(
					`line ${line}: modify() needs an inline callback that starts with "worklet" — Android can run the caller on the JS thread, and a plain callback then crashes on the UI thread`,
				);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return violations;
}

function isReferenceIdentifier(identifier: ts.Identifier): boolean {
	const parent = identifier.parent;
	if (!parent) return true;
	if (ts.isPropertyAccessExpression(parent)) return parent.name !== identifier;
	if (ts.isQualifiedName(parent)) return parent.left === identifier;
	if (ts.isPropertyAssignment(parent)) return parent.name !== identifier;
	if (
		ts.isPropertyDeclaration(parent) ||
		ts.isMethodDeclaration(parent) ||
		ts.isGetAccessorDeclaration(parent) ||
		ts.isSetAccessorDeclaration(parent)
	) {
		return parent.name !== identifier;
	}
	if (ts.isShorthandPropertyAssignment(parent)) return true;
	if (ts.isBindingElement(parent)) {
		return parent.name !== identifier && parent.propertyName !== identifier;
	}
	if (ts.isVariableDeclaration(parent)) return parent.name !== identifier;
	if (ts.isParameter(parent)) return parent.name !== identifier;
	if (ts.isFunctionDeclaration(parent) || ts.isFunctionExpression(parent)) {
		return parent.name !== identifier;
	}
	if (ts.isClassDeclaration(parent) || ts.isClassExpression(parent)) {
		return parent.name !== identifier;
	}
	if (ts.isLabeledStatement(parent)) return parent.label !== identifier;
	if (ts.isBreakStatement(parent) || ts.isContinueStatement(parent)) {
		return parent.label !== identifier;
	}
	if (ts.isMetaProperty(parent)) return parent.name !== identifier;
	return true;
}

function walkReferenceIdentifiers(
	root: ts.Node,
	visitIdentifier: (identifier: ts.Identifier) => void,
): void {
	const visit = (node: ts.Node): void => {
		if (ts.isTypeNode(node) || ts.isTypeParameterDeclaration(node)) return;
		if (ts.isIdentifier(node)) {
			if (isReferenceIdentifier(node)) visitIdentifier(node);
			return;
		}
		ts.forEachChild(node, visit);
	};
	visit(root);
}

function moduleValueBindings(sf: ts.SourceFile): Set<string> {
	const names = new Set<string>();
	for (const statement of sf.statements) {
		if (ts.isImportDeclaration(statement)) {
			const clause = statement.importClause;
			if (!clause || clause.isTypeOnly) continue;
			if (clause.name) names.add(clause.name.text);
			const bindings = clause.namedBindings;
			if (!bindings) continue;
			if (ts.isNamespaceImport(bindings)) {
				names.add(bindings.name.text);
			} else {
				for (const element of bindings.elements) {
					if (!element.isTypeOnly) names.add(element.name.text);
				}
			}
		} else if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				const bound: string[] = [];
				collectBindingNames(declaration.name, bound);
				for (const name of bound) names.add(name);
			}
		} else if (
			ts.isFunctionDeclaration(statement) ||
			ts.isClassDeclaration(statement)
		) {
			if (statement.name) names.add(statement.name.text);
		}
	}
	return names;
}

function findWorkletDefaultParamModuleRefs(
	source: string,
	fileName = "file.ts",
): string[] {
	const sf = parseSource(source, fileName);
	const moduleBindings = moduleValueBindings(sf);
	const violations: string[] = [];
	const visit = (node: ts.Node): void => {
		if (isWorkletFunction(node)) {
			const boundSoFar = new Set<string>();
			for (const parameter of node.parameters) {
				const names: string[] = [];
				collectBindingNames(parameter.name, names);
				if (parameter.initializer) {
					const referenced = new Set<string>();
					walkReferenceIdentifiers(parameter.initializer, (identifier) => {
						if (
							moduleBindings.has(identifier.text) &&
							!boundSoFar.has(identifier.text)
						) {
							referenced.add(identifier.text);
						}
					});
					for (const name of referenced) {
						const line =
							sf.getLineAndCharacterOfPosition(parameter.getStart(sf)).line + 1;
						violations.push(
							`line ${line}: default for parameter "${names.join(", ")}" references module binding "${name}" — use an optional parameter and a ?? fallback inside the worklet body`,
						);
					}
				}
				for (const name of names) boundSoFar.add(name);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return violations;
}

type ModuleBinding = { name: string; start: number; tdzSensitive: boolean };

function collectModuleTdzBindings(sf: ts.SourceFile): ModuleBinding[] {
	const bindings: ModuleBinding[] = [];
	for (const statement of sf.statements) {
		if (ts.isVariableStatement(statement)) {
			const tdzSensitive =
				(statement.declarationList.flags &
					(ts.NodeFlags.Let | ts.NodeFlags.Const)) !==
				0;
			if (!tdzSensitive) continue;
			const start = statement.getStart(sf);
			for (const declaration of statement.declarationList.declarations) {
				const names: string[] = [];
				collectBindingNames(declaration.name, names);
				for (const name of names) {
					bindings.push({ name, start, tdzSensitive });
				}
			}
		} else if (ts.isFunctionDeclaration(statement)) {
			if (statement.name && isWorkletFunction(statement)) {
				bindings.push({
					name: statement.name.text,
					start: statement.getStart(sf),
					tdzSensitive: true,
				});
			}
		} else if (ts.isClassDeclaration(statement)) {
			if (statement.name) {
				bindings.push({
					name: statement.name.text,
					start: statement.getStart(sf),
					tdzSensitive: true,
				});
			}
		}
	}
	return bindings;
}

function collectLocalBindings(node: ts.Node): Set<string> {
	const local = new Set<string>();
	const addPattern = (name: ts.BindingName): void => {
		const names: string[] = [];
		collectBindingNames(name, names);
		for (const name of names) local.add(name);
	};
	const visit = (child: ts.Node): void => {
		if (ts.isTypeNode(child) || ts.isTypeParameterDeclaration(child)) return;
		if (ts.isParameter(child)) addPattern(child.name);
		else if (ts.isVariableDeclaration(child)) addPattern(child.name);
		else if (
			(ts.isFunctionDeclaration(child) ||
				ts.isFunctionExpression(child) ||
				ts.isClassDeclaration(child) ||
				ts.isClassExpression(child)) &&
			child.name
		) {
			local.add(child.name.text);
		} else if (ts.isCatchClause(child) && child.variableDeclaration) {
			addPattern(child.variableDeclaration.name);
		}
		ts.forEachChild(child, visit);
	};
	visit(node);
	return local;
}

function findWorkletLaterModuleRefs(
	source: string,
	fileName = "file.ts",
): string[] {
	const sf = parseSource(source, fileName);
	const bindingsByName = new Map<string, ModuleBinding[]>();
	for (const binding of collectModuleTdzBindings(sf)) {
		const list = bindingsByName.get(binding.name) ?? [];
		list.push(binding);
		bindingsByName.set(binding.name, list);
	}
	const violations: string[] = [];
	const visit = (node: ts.Node): void => {
		if (isWorkletFunction(node) && node.body && ts.isBlock(node.body)) {
			const workletStart = node.getStart(sf);
			const localBindings = new Set<string>();
			for (const parameter of node.parameters) {
				const names: string[] = [];
				collectBindingNames(parameter.name, names);
				for (const name of names) localBindings.add(name);
			}
			for (const name of collectLocalBindings(node.body)) {
				localBindings.add(name);
			}
			const flagged = new Set<string>();
			walkReferenceIdentifiers(node.body, (identifier) => {
				if (localBindings.has(identifier.text)) return;
				if (flagged.has(identifier.text)) return;
				const bindings = bindingsByName.get(identifier.text);
				if (!bindings) return;
				const binding = bindings.find(
					(candidate) =>
						candidate.tdzSensitive && candidate.start > workletStart,
				);
				if (!binding) return;
				flagged.add(binding.name);
				const line =
					sf.getLineAndCharacterOfPosition(identifier.getStart(sf)).line + 1;
				const declarationLine =
					sf.getLineAndCharacterOfPosition(binding.start).line + 1;
				violations.push(
					`line ${line}: worklet references module binding "${binding.name}" declared later (line ${declarationLine}) — declare helpers and constants above the worklet that references them`,
				);
			});
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return violations;
}

const BANNED_SKIA_IMPORTS: Record<string, string> = {
	useImage:
		"use decodeImage / decodedImages (editor/render/decodedImages.ts) instead — useImage fails silently",
	Paragraph:
		"lay out text into an SkPicture instead — native <Paragraph> crashes across render threads (docs/GOTCHAS.md)",
	drawAsImage:
		"use drawOffscreen (editor/render/drawOffscreen.ts) instead — drawAsImage leaves its Skia objects to GC",
	drawAsImageFromPicture:
		"use drawOffscreen (editor/render/drawOffscreen.ts) instead — drawAsImageFromPicture leaves its Skia objects to GC",
};

function bannedSkiaImports(source: string): string[] {
	return namedValueImports(source, "react-native-skia").filter(
		(name) => name in BANNED_SKIA_IMPORTS,
	);
}

function usesAssetFromModule(source: string, fileName = "file.ts"): boolean {
	const sf = parseSource(source, fileName);
	let found = false;
	const visit = (node: ts.Node): void => {
		if (found) return;
		if (
			ts.isPropertyAccessExpression(node) &&
			ts.isIdentifier(node.expression) &&
			node.expression.text === "Asset" &&
			node.name.text === "fromModule"
		) {
			found = true;
			return;
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return found;
}

function findExpoFsMissingWebCounterparts(
	files: readonly {
		relPath: string;
		source: string;
		hasWebCounterpart: boolean;
	}[],
): string[] {
	const violations: string[] = [];
	for (const { relPath, source, hasWebCounterpart } of files) {
		if (/\.web\.[jt]sx?$/.test(relPath)) continue;
		const importsExpoFs = staticValueSpecifiers(source).some(
			(specifier) =>
				specifier === "expo-file-system" ||
				specifier.startsWith("expo-file-system/"),
		);
		if (importsExpoFs && !hasWebCounterpart) {
			violations.push(
				`${relPath}: imports expo-file-system without a .web counterpart (add a .web.ts/.web.tsx implementation)`,
			);
		}
	}
	return violations;
}

function findUnawaitedExpoFsCalls(
	source: string,
	fileName = "file.ts",
): string[] {
	const importsExpoFs = staticValueSpecifiers(source).some(
		(specifier) =>
			specifier === "expo-file-system" ||
			specifier.startsWith("expo-file-system/"),
	);
	if (!importsExpoFs) return [];
	const sf = parseSource(source, fileName);
	const violations: string[] = [];
	const visit = (node: ts.Node): void => {
		if (
			ts.isExpressionStatement(node) &&
			ts.isCallExpression(node.expression)
		) {
			const callee = node.expression.expression;
			if (ts.isPropertyAccessExpression(callee)) {
				const name = callee.name.text;
				if (name === "write" || name === "move" || name === "copy") {
					const line =
						sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
					violations.push(
						`line ${line}: ${name}() is not awaited — native write/move/copy are async (*Sync are sync)`,
					);
				}
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return violations;
}

function findBannedOnnxRuntimeLiterals(source: string): string[] {
	const sf = ts.createSourceFile(
		"file.js",
		source,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.JS,
	);
	const violations: string[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
			const text = node.text;
			const mentionsOrt =
				/(?:^|\/)ort[^/]*\.(?:mjs|wasm)$/i.test(text) ||
				/onnxruntime/i.test(text);
			const bannedBuild = /asyncify/i.test(text) || /ort\.webgpu/i.test(text);
			if (mentionsOrt && bannedBuild) {
				const line =
					sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
				violations.push(
					`line ${line}: ${JSON.stringify(text)} references an Asyncify/ort.webgpu ONNX build — use JSPI/JSEP instead (Asyncify blows up Safari WASM memory)`,
				);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);
	return violations;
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

	test("app source never imports Skia useImage, Paragraph, drawAsImage, or drawAsImageFromPicture", () => {
		const violations: string[] = [];

		for (const file of findFiles(SRC_ROOT, isTsFile)) {
			for (const name of bannedSkiaImports(readFileSync(file, "utf8"))) {
				violations.push(
					`${relative(APP_ROOT, file)}: imports ${name} from react-native-skia (${BANNED_SKIA_IMPORTS[name]})`,
				);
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

	test("worklet default parameters never reference module bindings", () => {
		const roots = [
			SRC_ROOT,
			join(WORKSPACE_ROOT, "packages/skia-text-input/src"),
		];
		const violations: string[] = [];

		for (const root of roots) {
			for (const file of findFiles(root, isTsFile)) {
				const source = readFileSync(file, "utf8");
				for (const violation of findWorkletDefaultParamModuleRefs(
					source,
					file,
				)) {
					violations.push(`${relative(WORKSPACE_ROOT, file)}: ${violation}`);
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test("worklets never reference module bindings declared below them", () => {
		const roots = [
			SRC_ROOT,
			join(WORKSPACE_ROOT, "packages/skia-text-input/src"),
		];
		const violations: string[] = [];

		for (const root of roots) {
			for (const file of findFiles(root, isTsFile)) {
				const source = readFileSync(file, "utf8");
				for (const violation of findWorkletLaterModuleRefs(source, file)) {
					violations.push(`${relative(WORKSPACE_ROOT, file)}: ${violation}`);
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test("every SharedValue modify callback is a worklet of its own", () => {
		const roots = [
			SRC_ROOT,
			join(WORKSPACE_ROOT, "packages/skia-text-input/src"),
		];
		const violations: string[] = [];

		for (const root of roots) {
			for (const file of findFiles(root, isTsFile)) {
				const source = readFileSync(file, "utf8");
				for (const violation of findNonWorkletModifiers(source, file)) {
					violations.push(`${relative(WORKSPACE_ROOT, file)}: ${violation}`);
				}
			}
		}

		assert.deepEqual(violations, []);
	});

	test("only platform/bundledAsset.ts calls Asset.fromModule", () => {
		const allowed = join("platform", "bundledAsset.ts");
		const matches: string[] = [];
		const violations: string[] = [];

		for (const file of findFiles(SRC_ROOT, isTsFile)) {
			if (!usesAssetFromModule(readFileSync(file, "utf8"), file)) continue;
			const rel = relative(SRC_ROOT, file);
			matches.push(rel);
			if (rel !== allowed) {
				violations.push(
					`${relative(APP_ROOT, file)}: calls Asset.fromModule — use bundledAsset (platform/bundledAsset.ts) instead`,
				);
			}
		}

		assert.deepEqual(violations, []);
		assert.deepEqual(matches, [allowed]);
	});

	test("native expo-file-system imports have a .web counterpart", () => {
		const files = findFiles(SRC_ROOT, isTsFile).map((file) => ({
			relPath: relative(APP_ROOT, file),
			source: readFileSync(file, "utf8"),
			hasWebCounterpart: existsSync(file.replace(/\.(tsx?)$/, ".web.$1")),
		}));

		assert.deepEqual(findExpoFsMissingWebCounterparts(files), []);
	});

	test("expo-file-system write/move/copy calls are awaited", () => {
		const violations: string[] = [];

		for (const file of findFiles(SRC_ROOT, isTsFile)) {
			const source = readFileSync(file, "utf8");
			for (const violation of findUnawaitedExpoFsCalls(source, file)) {
				violations.push(`${relative(APP_ROOT, file)}: ${violation}`);
			}
		}

		assert.deepEqual(violations, []);
	});

	test("web build ships no Asyncify or ort.webgpu ONNX runtime literals", () => {
		const violations: string[] = [];

		for (const relPath of [
			"apps/tuck/scripts/copy-web-assets.mjs",
			"apps/tuck/modules/image-analysis/src/web/onnxWorker.js",
		]) {
			const source = readFileSync(join(WORKSPACE_ROOT, relPath), "utf8");
			for (const violation of findBannedOnnxRuntimeLiterals(source)) {
				violations.push(`${relPath}: ${violation}`);
			}
		}

		assert.deepEqual(violations, []);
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

describe("invariant scanner unit tests", () => {
	test("findWorkletDefaultParamModuleRefs catches module constants in worklet defaults", () => {
		const violations = findWorkletDefaultParamModuleRefs(
			'const LIMIT = 4;\nfunction f(threshold = LIMIT) { "worklet"; return threshold; }',
		);
		assert.equal(violations.length, 1);
		assert.match(violations[0] ?? "", /optional parameter and a \?\? fallback/);

		assert.equal(
			findWorkletDefaultParamModuleRefs(
				'const { LIMIT } = { LIMIT: 1 };\nconst f = (threshold = LIMIT) => { "worklet"; return threshold; };',
			).length,
			1,
		);

		assert.deepEqual(
			findWorkletDefaultParamModuleRefs(`
				import type { Limit } from "./limit";
				const STEP = 1;
				const LIMIT = 2;
				function valid(a: number, b = a, c = Math.PI, d = { STEP: 1 }, e = ({ LIMIT: 2 }).LIMIT, f = null as unknown as Limit) {
					"worklet";
					const step = f ?? STEP;
					return step;
				}
				function alsoValid(STEP = 1, next = STEP) {
					"worklet";
					return next;
				}
				function notAWorklet(threshold = STEP) {
					return threshold;
				}
			`),
			[],
		);
	});

	test("findWorkletLaterModuleRefs catches later bindings but ignores safe references", () => {
		for (const source of [
			'function f() { "worklet"; return helper(); }\nconst helper = () => 1;',
			'function f() { "worklet"; return helper(); }\nfunction helper() { "worklet"; return 1; }',
			'function f() { "worklet"; return { helper }; }\nconst helper = 1;',
			'function f() { "worklet"; return Later; }\nclass Later {}',
		]) {
			const violations = findWorkletLaterModuleRefs(source);
			assert.equal(violations.length, 1, source);
			assert.match(violations[0] ?? "", /declare helpers and constants above/);
		}

		assert.deepEqual(
			findWorkletLaterModuleRefs(`
				import { imported } from "./x";
				const before = 1;
				function f() {
					"worklet";
					const local = 2;
					return before + local + imported + helper() + laterVar + obj.before + { before: 3 }.before;
				}
				function helper() {
					return 1;
				}
				var laterVar = 1;
			`),
			[],
		);
		assert.deepEqual(
			findWorkletLaterModuleRefs(
				'function f() { "worklet"; const shadow = 1; return shadow; }\nconst shadow = 2;',
			),
			[],
		);
		assert.deepEqual(
			findWorkletLaterModuleRefs('function f() { "worklet"; return f; }'),
			[],
		);
	});

	test("findNonWorkletModifiers catches callbacks that only sit inside a worklet", () => {
		const inWorklet = (call: string) =>
			`const mark = () => { "worklet"; ${call} };`;
		for (const call of [
			"points.modify((value) => { value.push(1); return value; });",
			"nib?.shares.modify(function (value) { return value; }, true);",
			"points.modify((value) => value);",
			"points.modify(append);",
		]) {
			const violations = findNonWorkletModifiers(inWorklet(call));
			assert.equal(violations.length, 1, call);
			assert.match(violations[0] ?? "", /line 1: modify\(\) needs/);
		}
		assert.deepEqual(
			findNonWorkletModifiers(
				inWorklet(
					'points.modify((value) => { "worklet"; return value; }, true); // points.modify(append)',
				),
			),
			[],
		);
	});

	test("bannedSkiaImports catches drawAsImage and drawAsImageFromPicture", () => {
		assert.deepEqual(
			bannedSkiaImports(
				'import { Canvas, drawAsImageFromPicture, drawAsImage } from "react-native-skia";',
			),
			["drawAsImageFromPicture", "drawAsImage"],
		);
		assert.deepEqual(
			bannedSkiaImports(
				'import { Canvas, drawOffscreen } from "react-native-skia";',
			),
			[],
		);
		assert.deepEqual(
			bannedSkiaImports(
				'import type { drawAsImage } from "react-native-skia";',
			),
			[],
		);
	});

	test("usesAssetFromModule detects runtime property access only", () => {
		assert.equal(usesAssetFromModule("const a = Asset.fromModule(1);"), true);
		assert.equal(
			usesAssetFromModule(
				'// Asset.fromModule(1)\nconst label = "Asset.fromModule(";',
			),
			false,
		);
		assert.equal(usesAssetFromModule("const asset = bundledAsset(1);"), false);
	});

	test("findExpoFsMissingWebCounterparts enforces .web counterparts", () => {
		const violations = findExpoFsMissingWebCounterparts([
			{
				relPath: "src/a.ts",
				source: 'import { File } from "expo-file-system";',
				hasWebCounterpart: false,
			},
		]);
		assert.equal(violations.length, 1);
		assert.match(violations[0] ?? "", /a\.ts.*\.web counterpart/);
		assert.equal(
			findExpoFsMissingWebCounterparts([
				{
					relPath: "src/sub.ts",
					source: 'import { File } from "expo-file-system/legacy";',
					hasWebCounterpart: false,
				},
			]).length,
			1,
		);
		assert.deepEqual(
			findExpoFsMissingWebCounterparts([
				{
					relPath: "src/a.ts",
					source: 'import { File } from "expo-file-system";',
					hasWebCounterpart: true,
				},
				{
					relPath: "src/b.web.ts",
					source: 'import { File } from "expo-file-system";',
					hasWebCounterpart: false,
				},
				{
					relPath: "src/c.ts",
					source: 'import type { File } from "expo-file-system";',
					hasWebCounterpart: false,
				},
				{
					relPath: "src/d.ts",
					source: 'import { File } from "./other";',
					hasWebCounterpart: false,
				},
			]),
			[],
		);
	});

	test("findUnawaitedExpoFsCalls catches sync-free write/move/copy without await", () => {
		const importLine = 'import { File } from "expo-file-system";\n';
		const violations = findUnawaitedExpoFsCalls(
			`${importLine}f.write("x");\nf.move(dest);\nf.copy(dest);\nf.write?.("x");`,
		);
		assert.equal(violations.length, 4);
		assert.match(violations[0] ?? "", /write\(\) is not awaited/);
		assert.deepEqual(
			findUnawaitedExpoFsCalls(
				`${importLine}await f.write("x"); await f.move(dest); await f.copy(dest); void f.write("y"); f.writeSync("z"); f.moveSync(dest); f.copySync(dest); // f.write("commented")\nconst s = "f.write(1)";`,
			),
			[],
		);
		assert.deepEqual(
			findUnawaitedExpoFsCalls(
				'const other = new File("x");\nother.write("x");',
			),
			[],
		);
	});

	test("findBannedOnnxRuntimeLiterals inspects literals and ignores comments", () => {
		const asyncify = findBannedOnnxRuntimeLiterals(
			'const wasm = "/onnxruntime/ort-wasm-simd-threaded.asyncify.wasm";',
		);
		assert.equal(asyncify.length, 1);
		assert.match(asyncify[0] ?? "", /JSPI\/JSEP/);
		assert.equal(
			findBannedOnnxRuntimeLiterals(
				"const bundle = `/onnxruntime/ort.webgpu.bundle.min.mjs`;",
			).length,
			1,
		);
		assert.deepEqual(
			findBannedOnnxRuntimeLiterals(`
				// ort.webgpu.bundle.min.mjs and ort-wasm.asyncify.wasm appear only in this comment
				const jspi = "/onnxruntime/ort.jspi.bundle.min.mjs";
				const wasm = "/onnxruntime/ort-wasm-simd-threaded.jsep.wasm";
				const note = "Asyncify";
				const pkg = "onnxruntime-web";
			`),
			[],
		);
	});
});
