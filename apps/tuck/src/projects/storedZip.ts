export type ZipEntry = { name: string; data: Uint8Array };

export type UnpackZipOptions = {
	maxEntries?: number;
	maxEntryBytes?: number;
	maxTotalBytes?: number;
};

export const MAX_ZIP_ENTRIES = 512;
export const MAX_ZIP_ENTRY_BYTES = 100 * 1024 * 1024;
export const MAX_ZIP_TOTAL_BYTES = 250 * 1024 * 1024;

const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const UTF8_FLAG = 0x0800;
const LOCAL_HEADER_SIZE = 30;
const CENTRAL_DIRECTORY_HEADER_SIZE = 46;
const END_OF_CENTRAL_DIRECTORY_SIZE = 22;
const ZIP64_ENTRY_MARKER = 0xffff;
const ZIP64_SIZE_MARKER = 0xffffffff;

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
	let c = n;
	for (let k = 0; k < 8; k++) {
		c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	}
	CRC_TABLE[n] = c >>> 0;
}

export function crc32(data: Uint8Array): number {
	let crc = 0xffffffff;
	for (let i = 0; i < data.length; i++) {
		crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

export function encodeUtf8(text: string): Uint8Array {
	const bytes: number[] = [];
	for (let i = 0; i < text.length; i++) {
		let code = text.charCodeAt(i);
		if (code >= 0xd800 && code <= 0xdbff) {
			const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
			if (next >= 0xdc00 && next <= 0xdfff) {
				code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
				i++;
			} else {
				code = 0xfffd;
			}
		} else if (code >= 0xdc00 && code <= 0xdfff) {
			code = 0xfffd;
		}
		if (code < 0x80) {
			bytes.push(code);
		} else if (code < 0x800) {
			bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
		} else if (code < 0x10000) {
			bytes.push(
				0xe0 | (code >> 12),
				0x80 | ((code >> 6) & 0x3f),
				0x80 | (code & 0x3f),
			);
		} else {
			bytes.push(
				0xf0 | (code >> 18),
				0x80 | ((code >> 12) & 0x3f),
				0x80 | ((code >> 6) & 0x3f),
				0x80 | (code & 0x3f),
			);
		}
	}
	return Uint8Array.from(bytes);
}

export function decodeUtf8(bytes: Uint8Array): string {
	let text = "";
	let i = 0;
	while (i < bytes.length) {
		const first = bytes[i++];
		let code: number;
		let continuations: number;
		if (first < 0x80) {
			code = first;
			continuations = 0;
		} else if (first >= 0xc2 && first <= 0xdf) {
			code = first & 0x1f;
			continuations = 1;
		} else if (first >= 0xe0 && first <= 0xef) {
			code = first & 0x0f;
			continuations = 2;
		} else if (first >= 0xf0 && first <= 0xf4) {
			code = first & 0x07;
			continuations = 3;
		} else {
			throw new Error("Invalid UTF-8 byte sequence.");
		}
		if (i + continuations > bytes.length) {
			throw new Error("Truncated UTF-8 byte sequence.");
		}
		for (let j = 0; j < continuations; j++) {
			const byte = bytes[i++];
			if ((byte & 0xc0) !== 0x80) {
				throw new Error("Invalid UTF-8 continuation byte.");
			}
			code = (code << 6) | (byte & 0x3f);
		}
		if (continuations === 2) {
			if (code < 0x800 || (code >= 0xd800 && code <= 0xdfff)) {
				throw new Error("Invalid UTF-8 byte sequence.");
			}
		} else if (continuations === 3 && (code < 0x10000 || code > 0x10ffff)) {
			throw new Error("Invalid UTF-8 byte sequence.");
		}
		if (code > 0xffff) {
			const offset = code - 0x10000;
			text += String.fromCharCode(
				0xd800 + (offset >> 10),
				0xdc00 + (offset & 0x3ff),
			);
		} else {
			text += String.fromCharCode(code);
		}
	}
	return text;
}

function validateEntryName(name: string): void {
	if (name.length === 0) {
		throw new Error("ZIP entry name is empty.");
	}
	if (name.startsWith("/") || name.endsWith("/")) {
		throw new Error(`ZIP entry name has an empty path: ${name}`);
	}
	if (name.includes("\\")) {
		throw new Error(`ZIP entry name contains a backslash: ${name}`);
	}
	for (let i = 0; i < name.length; i++) {
		const code = name.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) {
			throw new Error(`ZIP entry name contains a control character.`);
		}
	}
	const segments = name.split("/");
	for (const segment of segments) {
		if (segment === "") {
			throw new Error(`ZIP entry name has an empty segment: ${name}`);
		}
		if (segment === "." || segment === "..") {
			throw new Error(`ZIP entry name has a relative segment: ${name}`);
		}
	}
}

export function packZip(entries: readonly ZipEntry[]): Uint8Array {
	if (entries.length > MAX_ZIP_ENTRIES || entries.length > ZIP64_ENTRY_MARKER) {
		throw new Error(
			`ZIP archive has too many entries: ${entries.length} (max ${MAX_ZIP_ENTRIES}).`,
		);
	}
	const names = new Set<string>();
	let totalBytes = 0;
	let localSize = 0;
	let centralSize = 0;
	const prepared: {
		name: string;
		nameBytes: Uint8Array;
		data: Uint8Array;
		crc: number;
		localOffset: number;
	}[] = [];
	for (const entry of entries) {
		validateEntryName(entry.name);
		if (names.has(entry.name)) {
			throw new Error(`ZIP archive has a duplicate entry: ${entry.name}`);
		}
		names.add(entry.name);
		const size = entry.data.byteLength;
		if (size > MAX_ZIP_ENTRY_BYTES) {
			throw new Error(`ZIP entry is too large: ${entry.name}`);
		}
		totalBytes += size;
		if (totalBytes > MAX_ZIP_TOTAL_BYTES) {
			throw new Error("ZIP archive is too large.");
		}
		const nameBytes = encodeUtf8(entry.name);
		if (nameBytes.byteLength > ZIP64_ENTRY_MARKER) {
			throw new Error(`ZIP entry name is too long: ${entry.name}`);
		}
		const localOffset = localSize;
		localSize += LOCAL_HEADER_SIZE + nameBytes.byteLength + size;
		centralSize += CENTRAL_DIRECTORY_HEADER_SIZE + nameBytes.byteLength;
		prepared.push({
			name: entry.name,
			nameBytes,
			data: entry.data,
			crc: crc32(entry.data),
			localOffset,
		});
	}
	const centralOffset = localSize;
	const output = new Uint8Array(
		centralOffset + centralSize + END_OF_CENTRAL_DIRECTORY_SIZE,
	);
	const view = new DataView(output.buffer);
	let localCursor = 0;
	for (const entry of prepared) {
		const size = entry.data.byteLength;
		const nameLength = entry.nameBytes.byteLength;
		view.setUint32(localCursor, LOCAL_FILE_HEADER_SIGNATURE, true);
		view.setUint16(localCursor + 4, 20, true);
		view.setUint16(localCursor + 6, UTF8_FLAG, true);
		view.setUint16(localCursor + 8, 0, true);
		view.setUint16(localCursor + 10, 0, true);
		view.setUint16(localCursor + 12, 0, true);
		view.setUint32(localCursor + 14, entry.crc, true);
		view.setUint32(localCursor + 18, size, true);
		view.setUint32(localCursor + 22, size, true);
		view.setUint16(localCursor + 26, nameLength, true);
		view.setUint16(localCursor + 28, 0, true);
		output.set(entry.nameBytes, localCursor + LOCAL_HEADER_SIZE);
		output.set(entry.data, localCursor + LOCAL_HEADER_SIZE + nameLength);
		localCursor += LOCAL_HEADER_SIZE + nameLength + size;
	}
	let centralCursor = centralOffset;
	for (const entry of prepared) {
		const size = entry.data.byteLength;
		const nameLength = entry.nameBytes.byteLength;
		view.setUint32(centralCursor, CENTRAL_DIRECTORY_SIGNATURE, true);
		view.setUint16(centralCursor + 4, 20, true);
		view.setUint16(centralCursor + 6, 20, true);
		view.setUint16(centralCursor + 8, UTF8_FLAG, true);
		view.setUint16(centralCursor + 10, 0, true);
		view.setUint16(centralCursor + 12, 0, true);
		view.setUint16(centralCursor + 14, 0, true);
		view.setUint32(centralCursor + 16, entry.crc, true);
		view.setUint32(centralCursor + 20, size, true);
		view.setUint32(centralCursor + 24, size, true);
		view.setUint16(centralCursor + 28, nameLength, true);
		view.setUint16(centralCursor + 30, 0, true);
		view.setUint16(centralCursor + 32, 0, true);
		view.setUint16(centralCursor + 34, 0, true);
		view.setUint16(centralCursor + 36, 0, true);
		view.setUint32(centralCursor + 38, 0, true);
		view.setUint32(centralCursor + 42, entry.localOffset, true);
		output.set(entry.nameBytes, centralCursor + CENTRAL_DIRECTORY_HEADER_SIZE);
		centralCursor += CENTRAL_DIRECTORY_HEADER_SIZE + nameLength;
	}
	view.setUint32(centralCursor, END_OF_CENTRAL_DIRECTORY_SIGNATURE, true);
	view.setUint16(centralCursor + 4, 0, true);
	view.setUint16(centralCursor + 6, 0, true);
	view.setUint16(centralCursor + 8, prepared.length, true);
	view.setUint16(centralCursor + 10, prepared.length, true);
	view.setUint32(centralCursor + 12, centralSize, true);
	view.setUint32(centralCursor + 16, centralOffset, true);
	view.setUint16(centralCursor + 20, 0, true);
	return output;
}

export function unpackZip(
	bytes: Uint8Array,
	options?: UnpackZipOptions,
): Map<string, Uint8Array> {
	const maxEntries = options?.maxEntries ?? MAX_ZIP_ENTRIES;
	const maxEntryBytes = options?.maxEntryBytes ?? MAX_ZIP_ENTRY_BYTES;
	const maxTotalBytes = options?.maxTotalBytes ?? MAX_ZIP_TOTAL_BYTES;
	if (bytes.byteLength < END_OF_CENTRAL_DIRECTORY_SIZE) {
		throw new Error("ZIP archive is truncated.");
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const earliest = Math.max(
		0,
		bytes.byteLength - (END_OF_CENTRAL_DIRECTORY_SIZE + ZIP64_ENTRY_MARKER),
	);
	let eocdOffset = -1;
	for (
		let offset = bytes.byteLength - END_OF_CENTRAL_DIRECTORY_SIZE;
		offset >= earliest;
		offset--
	) {
		if (view.getUint32(offset, true) !== END_OF_CENTRAL_DIRECTORY_SIGNATURE) {
			continue;
		}
		const commentLength = view.getUint16(offset + 20, true);
		if (commentLength === bytes.byteLength - (offset + 22)) {
			eocdOffset = offset;
			break;
		}
	}
	if (eocdOffset < 0) {
		throw new Error("ZIP archive has no end of central directory record.");
	}
	const diskNumber = view.getUint16(eocdOffset + 4, true);
	const cdStartDisk = view.getUint16(eocdOffset + 6, true);
	const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
	const totalEntries = view.getUint16(eocdOffset + 10, true);
	const cdSize = view.getUint32(eocdOffset + 12, true);
	const cdOffset = view.getUint32(eocdOffset + 16, true);
	if (diskNumber !== 0 || cdStartDisk !== 0) {
		throw new Error("Multi-disk ZIP archives aren't supported.");
	}
	if (entriesOnDisk !== totalEntries) {
		throw new Error("Multi-disk ZIP archives aren't supported.");
	}
	if (
		totalEntries === ZIP64_ENTRY_MARKER ||
		entriesOnDisk === ZIP64_ENTRY_MARKER ||
		cdSize === ZIP64_SIZE_MARKER ||
		cdOffset === ZIP64_SIZE_MARKER
	) {
		throw new Error("Zip64 archives aren't supported.");
	}
	if (totalEntries > maxEntries) {
		throw new Error(
			`ZIP archive has too many entries: ${totalEntries} (max ${maxEntries}).`,
		);
	}
	const cdEnd = cdOffset + cdSize;
	if (cdOffset > eocdOffset || cdEnd > eocdOffset) {
		throw new Error("ZIP central directory is out of bounds.");
	}
	const files = new Map<string, Uint8Array>();
	let cdCursor = cdOffset;
	let totalBytes = 0;
	for (let index = 0; index < totalEntries; index++) {
		if (cdCursor + CENTRAL_DIRECTORY_HEADER_SIZE > cdEnd) {
			throw new Error("ZIP central directory is truncated.");
		}
		if (view.getUint32(cdCursor, true) !== CENTRAL_DIRECTORY_SIGNATURE) {
			throw new Error("ZIP central directory entry is invalid.");
		}
		const flags = view.getUint16(cdCursor + 8, true);
		const method = view.getUint16(cdCursor + 10, true);
		const expectedCrc = view.getUint32(cdCursor + 16, true);
		const compressedSize = view.getUint32(cdCursor + 20, true);
		const uncompressedSize = view.getUint32(cdCursor + 24, true);
		const nameLength = view.getUint16(cdCursor + 28, true);
		const extraLength = view.getUint16(cdCursor + 30, true);
		const commentLength = view.getUint16(cdCursor + 32, true);
		const entryDisk = view.getUint16(cdCursor + 34, true);
		const localOffset = view.getUint32(cdCursor + 42, true);
		const recordLength =
			CENTRAL_DIRECTORY_HEADER_SIZE + nameLength + extraLength + commentLength;
		if (cdCursor + recordLength > cdEnd) {
			throw new Error("ZIP central directory entry is truncated.");
		}
		const nameBytes = bytes.subarray(
			cdCursor + CENTRAL_DIRECTORY_HEADER_SIZE,
			cdCursor + CENTRAL_DIRECTORY_HEADER_SIZE + nameLength,
		);
		const name = decodeUtf8(nameBytes);
		validateEntryName(name);
		if (files.has(name)) {
			throw new Error(`ZIP archive has a duplicate entry: ${name}`);
		}
		if ((flags & 0x01) !== 0) {
			throw new Error("Encrypted ZIP entries aren't supported.");
		}
		if (method !== 0) {
			throw new Error(
				`ZIP entry uses unsupported compression method ${method}: ${name}`,
			);
		}
		if (entryDisk !== 0) {
			throw new Error("Multi-disk ZIP archives aren't supported.");
		}
		if (
			compressedSize === ZIP64_SIZE_MARKER ||
			uncompressedSize === ZIP64_SIZE_MARKER ||
			localOffset === ZIP64_SIZE_MARKER
		) {
			throw new Error("Zip64 archives aren't supported.");
		}
		if (compressedSize !== uncompressedSize) {
			throw new Error(
				`ZIP entry has mismatched compressed and uncompressed sizes: ${name}`,
			);
		}
		if (uncompressedSize > maxEntryBytes) {
			throw new Error(
				`ZIP entry is too large: ${name} (max ${maxEntryBytes} bytes).`,
			);
		}
		totalBytes += uncompressedSize;
		if (totalBytes > maxTotalBytes) {
			throw new Error(`ZIP archive is too large (max ${maxTotalBytes} bytes).`);
		}
		if (localOffset + LOCAL_HEADER_SIZE > cdOffset) {
			throw new Error(`ZIP local header is out of bounds: ${name}`);
		}
		if (view.getUint32(localOffset, true) !== LOCAL_FILE_HEADER_SIGNATURE) {
			throw new Error(`ZIP local header is invalid: ${name}`);
		}
		const localFlags = view.getUint16(localOffset + 6, true);
		const localMethod = view.getUint16(localOffset + 8, true);
		const localCrc = view.getUint32(localOffset + 14, true);
		const localCompressed = view.getUint32(localOffset + 18, true);
		const localUncompressed = view.getUint32(localOffset + 22, true);
		const localNameLength = view.getUint16(localOffset + 26, true);
		const localExtraLength = view.getUint16(localOffset + 28, true);
		if ((localFlags & 0x01) !== 0) {
			throw new Error("Encrypted ZIP entries aren't supported.");
		}
		if (localMethod !== 0) {
			throw new Error(
				`ZIP entry uses unsupported compression method ${localMethod}: ${name}`,
			);
		}
		const localNameStart = localOffset + LOCAL_HEADER_SIZE;
		const localNameEnd = localNameStart + localNameLength;
		if (localNameEnd > cdOffset) {
			throw new Error(`ZIP local header is out of bounds: ${name}`);
		}
		if (localNameLength !== nameLength) {
			throw new Error(`ZIP local and central filenames differ: ${name}`);
		}
		for (let i = 0; i < nameLength; i++) {
			if (bytes[localNameStart + i] !== nameBytes[i]) {
				throw new Error(`ZIP local and central filenames differ: ${name}`);
			}
		}
		if ((localFlags & 0x08) === 0) {
			if (
				localCrc !== expectedCrc ||
				localCompressed !== compressedSize ||
				localUncompressed !== uncompressedSize
			) {
				throw new Error(
					`ZIP local header doesn't match central directory: ${name}`,
				);
			}
		}
		const dataStart = localNameEnd + localExtraLength;
		const dataEnd = dataStart + uncompressedSize;
		if (dataStart > cdOffset || dataEnd > cdOffset) {
			throw new Error(`ZIP entry data is out of bounds: ${name}`);
		}
		const data = bytes.slice(dataStart, dataEnd);
		if (crc32(data) !== expectedCrc) {
			throw new Error(`ZIP entry failed CRC check: ${name}`);
		}
		files.set(name, data);
		cdCursor += recordLength;
	}
	if (cdCursor !== cdEnd) {
		throw new Error("ZIP central directory has trailing data.");
	}
	return files;
}
