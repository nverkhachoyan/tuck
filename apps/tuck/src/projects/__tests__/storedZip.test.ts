/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	crc32,
	decodeUtf8,
	encodeUtf8,
	MAX_ZIP_ENTRIES,
	MAX_ZIP_ENTRY_BYTES,
	MAX_ZIP_TOTAL_BYTES,
	packZip,
	unpackZip,
} from "../storedZip";

function bytes(text: string): Uint8Array {
	return encodeUtf8(text);
}

function replaceAll(archive: Uint8Array, from: string, to: string): Uint8Array {
	const needle = bytes(from);
	const replacement = bytes(to);
	assert.equal(needle.length, replacement.length);
	const output = archive.slice();
	for (let i = 0; i <= output.length - needle.length; i++) {
		let matches = true;
		for (let j = 0; j < needle.length; j++) {
			if (output[i + j] !== needle[j]) {
				matches = false;
				break;
			}
		}
		if (!matches) continue;
		output.set(replacement, i);
		i += needle.length - 1;
	}
	return output;
}

function findSignature(archive: Uint8Array, signature: number): number {
	const view = new DataView(
		archive.buffer,
		archive.byteOffset,
		archive.byteLength,
	);
	for (let offset = 0; offset <= archive.length - 4; offset++) {
		if (view.getUint32(offset, true) === signature) return offset;
	}
	return -1;
}

describe("UTF-8 and CRC32", () => {
	test("encodes and decodes ASCII, multibyte, and surrogate pairs", () => {
		for (const text of [
			"",
			"hello",
			"données",
			"日本語",
			"emoji 😀🎉",
			"\u0000\u007f\u00e9\u20ac\ud83d\ude00",
		]) {
			assert.equal(decodeUtf8(encodeUtf8(text)), text);
		}
		assert.deepEqual([...encodeUtf8("é")], [0xc3, 0xa9]);
		assert.deepEqual([...encodeUtf8("😀")], [0xf0, 0x9f, 0x98, 0x80]);
	});

	test("rejects invalid and truncated UTF-8 sequences", () => {
		for (const invalid of [
			[0x80],
			[0xff],
			[0xc0, 0xaf],
			[0xe0, 0x80, 0x80],
			[0xed, 0xa0, 0x80],
			[0xf4, 0x90, 0x80, 0x80],
			[0xe2, 0x82],
			[0xc3],
		]) {
			assert.throws(() => decodeUtf8(Uint8Array.from(invalid)));
		}
	});

	test("encodes lone surrogates as replacement characters and rejects extra invalid sequences", () => {
		assert.deepEqual(
			[...encodeUtf8("\ud800x\udc00")],
			[0xef, 0xbf, 0xbd, 0x78, 0xef, 0xbf, 0xbd],
		);
		for (const invalid of [
			[0xf0, 0x80, 0x80, 0x80],
			[0xf5, 0x80, 0x80, 0x80],
			[0xc3, 0x28],
		]) {
			assert.throws(
				() => decodeUtf8(Uint8Array.from(invalid)),
				Error,
				JSON.stringify(invalid),
			);
		}
	});

	test("matches the standard CRC32 vector", () => {
		assert.equal(crc32(bytes("123456789")), 0xcbf43926);
		assert.equal(crc32(new Uint8Array(0)), 0);
	});
});

describe("stored ZIP", () => {
	test("round-trips an empty archive", () => {
		const packed = packZip([]);
		assert.equal(packed.length, 22);
		const unpacked = unpackZip(packed);
		assert.equal(unpacked.size, 0);
	});

	test("round-trips text, binary, and UTF-8/emoji entry names", () => {
		const binary = Uint8Array.from({ length: 256 }, (_, i) => i);
		const entries = [
			{ name: "notes/hello.txt", data: bytes("hello world") },
			{ name: "données/日本語.bin", data: binary },
			{ name: "emoji/😀-🎉.dat", data: Uint8Array.from([0, 1, 2, 255]) },
		];
		const unpacked = unpackZip(packZip(entries));
		assert.deepEqual(
			[...unpacked.keys()],
			entries.map((entry) => entry.name),
		);
		for (const entry of entries) {
			assert.deepEqual(unpacked.get(entry.name), entry.data, entry.name);
		}
	});

	test("round-trips an empty-byte entry", () => {
		const unpacked = unpackZip(
			packZip([{ name: "empty.txt", data: new Uint8Array(0) }]),
		);
		assert.deepEqual(unpacked.get("empty.txt"), new Uint8Array(0));
	});

	test("round-trips a large binary payload", () => {
		const data = new Uint8Array(1_500_000);
		for (let i = 0; i < data.length; i++) {
			data[i] = (i * 31 + (i >> 8)) & 0xff;
		}
		const unpacked = unpackZip(packZip([{ name: "large.bin", data }]));
		assert.deepEqual(unpacked.get("large.bin"), data);
	});

	test("detects a flipped payload bit through CRC32", () => {
		const packed = packZip([
			{ name: "data.bin", data: bytes("abcdefghijklmnopqrstuvwxyz") },
		]);
		const corrupted = packed.slice();
		corrupted[40] ^= 0x01;
		assert.throws(() => unpackZip(corrupted), /CRC/i);
	});

	test("rejects truncated archives", () => {
		const packed = packZip([{ name: "a.txt", data: bytes("abc") }]);
		assert.throws(() => unpackZip(packed.slice(0, 10)), /truncated/i);
		assert.throws(() => unpackZip(packed.slice(0, packed.length - 5)));
	});

	test("rejects an unsupported compression method", () => {
		const packed = packZip([{ name: "a.txt", data: bytes("abc") }]);
		const corrupted = packed.slice();
		const view = new DataView(
			corrupted.buffer,
			corrupted.byteOffset,
			corrupted.byteLength,
		);
		const central = findSignature(corrupted, 0x02014b50);
		assert.ok(central >= 0);
		view.setUint16(central + 10, 8, true);
		assert.throws(() => unpackZip(corrupted), /compression method/i);
	});

	test("rejects local headers that disagree with the central directory", () => {
		const packed = packZip([{ name: "a.txt", data: bytes("abc") }]);
		const local = findSignature(packed, 0x04034b50);
		assert.equal(local, 0);
		const mutate = (
			label: string,
			edit: (copy: Uint8Array, view: DataView) => void,
		) => {
			const copy = packed.slice();
			const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
			edit(copy, view);
			assert.throws(() => unpackZip(copy), Error, label);
		};

		mutate("crc", (_, view) => {
			view.setUint32(local + 14, view.getUint32(local + 14, true) ^ 1, true);
		});
		mutate("compressed size", (_, view) => {
			view.setUint32(local + 18, view.getUint32(local + 18, true) + 1, true);
		});
		mutate("uncompressed size", (_, view) => {
			view.setUint32(local + 22, view.getUint32(local + 22, true) + 1, true);
		});
		mutate("compression method", (_, view) => {
			view.setUint16(local + 8, 8, true);
		});
		mutate("filename", (copy) => {
			copy[local + 30] = "b".charCodeAt(0);
		});
	});

	test("accepts an EOCD comment and rejects stray trailing bytes", () => {
		const packed = packZip([{ name: "a.txt", data: bytes("abc") }]);
		const eocd = findSignature(packed, 0x06054b50);
		assert.equal(eocd, packed.length - 22);
		const comment = bytes("comment");
		const withComment = new Uint8Array(packed.length + comment.length);
		withComment.set(packed);
		withComment.set(comment, packed.length);
		new DataView(withComment.buffer).setUint16(eocd + 20, comment.length, true);
		assert.deepEqual(unpackZip(withComment).get("a.txt"), bytes("abc"));

		const stray = new Uint8Array(packed.length + 1);
		stray.set(packed);
		stray[packed.length] = 0x41;
		assert.throws(() => unpackZip(stray), /no end of central directory/i);
	});

	test("rejects multi-disk, Zip64, and encrypted markers", () => {
		const packed = packZip([{ name: "a.txt", data: bytes("abc") }]);
		const local = findSignature(packed, 0x04034b50);
		const central = findSignature(packed, 0x02014b50);
		const eocd = findSignature(packed, 0x06054b50);
		assert.ok(local >= 0 && central >= 0 && eocd >= 0);
		const mutate = (
			label: string,
			pattern: RegExp,
			edit: (view: DataView) => void,
		) => {
			const copy = packed.slice();
			const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
			edit(view);
			assert.throws(() => unpackZip(copy), pattern, label);
		};

		mutate("disk number", /multi-disk zip/i, (view) => {
			view.setUint16(eocd + 4, 1, true);
		});
		mutate("start disk", /multi-disk zip/i, (view) => {
			view.setUint16(eocd + 6, 1, true);
		});
		mutate("mismatched entries", /multi-disk zip/i, (view) => {
			view.setUint16(eocd + 8, view.getUint16(eocd + 10, true) + 1, true);
		});
		mutate("zip64 entry count", /zip64/i, (view) => {
			view.setUint16(eocd + 8, 0xffff, true);
			view.setUint16(eocd + 10, 0xffff, true);
		});
		mutate("zip64 cd size", /zip64/i, (view) => {
			view.setUint32(eocd + 12, 0xffffffff, true);
		});
		mutate("zip64 cd offset", /zip64/i, (view) => {
			view.setUint32(eocd + 16, 0xffffffff, true);
		});
		mutate("central encrypted flag", /encrypted/i, (view) => {
			view.setUint16(
				central + 8,
				view.getUint16(central + 8, true) | 0x01,
				true,
			);
		});
		mutate("local encrypted flag", /encrypted/i, (view) => {
			view.setUint16(local + 6, view.getUint16(local + 6, true) | 0x01, true);
		});
	});

	test("rejects out-of-range central directory bounds and trailing central bytes", () => {
		const packed = packZip([{ name: "a.txt", data: bytes("abc") }]);
		const eocd = findSignature(packed, 0x06054b50);
		assert.ok(eocd >= 0);
		const mutate = (label: string, edit: (view: DataView) => void) => {
			const copy = packed.slice();
			const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
			edit(view);
			assert.throws(() => unpackZip(copy), /out of bounds/i, label);
		};

		mutate("offset past EOCD", (view) => {
			view.setUint32(eocd + 16, eocd + 1, true);
		});
		mutate("size past EOCD", (view) => {
			view.setUint32(eocd + 12, view.getUint32(eocd + 12, true) + 10, true);
		});

		const trailing = new Uint8Array(packed.length + 1);
		trailing.set(packed.subarray(0, eocd));
		trailing[eocd] = 0x00;
		trailing.set(packed.subarray(eocd), eocd + 1);
		const newEocd = eocd + 1;
		const view = new DataView(
			trailing.buffer,
			trailing.byteOffset,
			trailing.byteLength,
		);
		const originalSize = new DataView(
			packed.buffer,
			packed.byteOffset,
			packed.byteLength,
		).getUint32(eocd + 12, true);
		view.setUint32(newEocd + 12, originalSize + 1, true);
		assert.throws(() => unpackZip(trailing), /trailing data/i);
	});

	test("rejects invalid and traversal entry names on pack", () => {
		for (const name of [
			"",
			"/abs.txt",
			"dir/",
			"a\\b.txt",
			"a//b.txt",
			"a/../b.txt",
			"../evil",
			".",
			"..",
			"a/./b",
			"bad\u0000name",
			"bad\u001fname",
			"bad\u007fname",
		]) {
			assert.throws(() => packZip([{ name, data: bytes("x") }]), Error, name);
		}
	});

	test("rejects traversal and duplicate names on unpack", () => {
		const traversal = replaceAll(
			packZip([{ name: "aaaaaaaaaaaaaaaa", data: bytes("x") }]),
			"aaaaaaaaaaaaaaaa",
			"../evil/00000000",
		);
		assert.throws(() => unpackZip(traversal), /relative segment/i);

		const duplicate = replaceAll(
			packZip([
				{ name: "aaaa.txt", data: bytes("one") },
				{ name: "bbbb.txt", data: bytes("two") },
			]),
			"bbbb.txt",
			"aaaa.txt",
		);
		assert.throws(() => unpackZip(duplicate), /duplicate/i);

		assert.throws(
			() =>
				packZip([
					{ name: "same.txt", data: bytes("one") },
					{ name: "same.txt", data: bytes("two") },
				]),
			/duplicate/i,
		);
	});

	test("enforces entry and byte limits", () => {
		assert.equal(MAX_ZIP_ENTRIES, 512);
		assert.equal(MAX_ZIP_ENTRY_BYTES, 100 * 1024 * 1024);
		assert.equal(MAX_ZIP_TOTAL_BYTES, 250 * 1024 * 1024);

		const packed = packZip([
			{ name: "a.txt", data: new Uint8Array(10) },
			{ name: "b.txt", data: new Uint8Array(10) },
		]);
		assert.equal(unpackZip(packed).size, 2);
		assert.throws(
			() => unpackZip(packed, { maxEntries: 1 }),
			/too many entries/i,
		);
		assert.throws(() => unpackZip(packed, { maxEntryBytes: 5 }), /too large/i);
		assert.throws(() => unpackZip(packed, { maxTotalBytes: 15 }), /too large/i);

		const tooMany = Array.from({ length: MAX_ZIP_ENTRIES + 1 }, (_, i) => ({
			name: `file-${i}.txt`,
			data: new Uint8Array(0),
		}));
		assert.throws(() => packZip(tooMany), /too many entries/i);
	});
});
