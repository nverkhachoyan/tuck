// Cuts the fonts in `public/fallback-fonts/`, which draw the characters Tuck's
// text fonts lack on web (`fallbackFonts.web.ts`). Each file has the characters
// `index.json` lists for it, split as Google Fonts splits them, so a text loads
// only the few it needs. They're cut to one weight, since CanvasKit lays out a
// variable font twenty times slower, and the emoji keep only the glyphs it can
// draw. Run it after changing `index.json`, or to take newer fonts:
// `node scripts/subset-fallback-fonts.mjs` (`brew install harfbuzz woff2`).

import { execFileSync } from "node:child_process";
import {
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LISTING =
	"https://api.github.com/repos/google/fonts/git/trees/main:ofl?recursive=1";
const FONTS = "https://raw.githubusercontent.com/google/fonts/main/ofl";
const WEIGHT = 700;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, "public/fallback-fonts");
const work = mkdtempSync(join(tmpdir(), "fallback-fonts-"));

async function download(url) {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url}: ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
}

function folderOf(family) {
	if (family === "emoji") return "notocoloremoji";
	return `notosans${family === "sans" ? "" : family.replace("-", "")}`;
}

// The upright font's options: all of its axes held still, if it has any.
function optionsFor(family, fontName) {
	if (family === "emoji") return ["--drop-tables+=SVG ", "--layout-features=*"];
	const axes = /\[(.+)\]/.exec(fontName)?.[1].split(",") ?? [];
	if (axes.length === 0) return [];
	const places = axes.map((axis) =>
		axis === "wght" ? `wght=${WEIGHT}` : `${axis}=drop`,
	);
	return [`--variations=${places.join(",")}`];
}

const paths = JSON.parse(await download(LISTING)).tree.map(({ path }) => path);
const index = JSON.parse(readFileSync(join(output, "index.json"), "utf8"));
const notices = new Set();
let license = "";
for (const [family, files] of Object.entries(index)) {
	const folder = folderOf(family);
	const source = paths.find(
		(path) =>
			path.startsWith(`${folder}/`) &&
			path.endsWith(".ttf") &&
			!path.includes("Italic"),
	);
	const font = join(work, "font.ttf");
	writeFileSync(font, await download(`${FONTS}/${encodeURI(source)}`));
	const ofl = String(await download(`${FONTS}/${folder}/OFL.txt`));
	const [notice, ...rest] = ofl.split("\n");
	notices.add(notice.trim());
	license = rest.join("\n");
	for (const [file, characters] of Object.entries(files)) {
		const cut = join(work, file.replace(/woff2$/, "ttf"));
		execFileSync("hb-subset", [
			font,
			`--unicodes=${characters}`,
			...optionsFor(family, source),
			`--output-file=${cut}`,
		]);
		execFileSync("woff2_compress", [cut], { stdio: "ignore" });
		renameSync(join(work, file), join(output, file));
	}
	console.log(`Cut ${source} into ${Object.keys(files).length}`);
}
writeFileSync(
	join(output, "LICENSE-OFL.txt"),
	`${[...notices].join("\n")}\n${license}`,
);
rmSync(work, { recursive: true });
