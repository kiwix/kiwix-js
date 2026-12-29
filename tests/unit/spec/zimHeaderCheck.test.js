/* eslint-disable no-undef */
/**
 * Checks that empty, truncated and non-ZIM files are reported as errors, and that an archive which can still be read but is
 * smaller than its header says it should be is opened and flagged as incomplete (#1536).
 *
 * zimfile.js used to read the 80-byte header without checking the magic number or whether the archive's directory
 * structures were inside the file, so these files "opened" with no content and no error message.
 */

import { assert } from 'chai';
import { promises as fs } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import '../js/init.js';
import zimfile from '../../../www/js/lib/zimfile.js';
import zimArchiveLoader from '../../../www/js/lib/zimArchiveLoader.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const zimsFolder = join(__dirname, '../../../tests/zims');
const tonedear = 'tonedear/tonedear.com_en_2024-09.zim';
const rayCharlesFolder = 'legacy-ray-charles';

/**
 * Makes a Blob with a name, as a picked File would have
 * @param {Uint8Array|Buffer} bytes The content of the Blob
 * @param {String} name The name to give to the Blob
 * @returns {Blob} The Blob
 */
function namedBlob (bytes, name) {
    const blob = new Blob([bytes]);
    blob.name = name;
    return blob;
}

/**
 * Reads the first `size` bytes of a test ZIM (or the whole file if size is not given) into a named Blob
 * @param {String} relativePath Path of the ZIM inside tests/zims
 * @param {String} name The name to give to the Blob
 * @param {Number} [size] The number of bytes to keep
 * @returns {Promise<Blob>} A Promise for the Blob
 */
async function zimBlob (relativePath, name, size) {
    const bytes = await fs.readFile(join(zimsFolder, relativePath));
    return namedBlob(size === undefined ? bytes : bytes.subarray(0, size), name);
}

/**
 * Builds a minimal file with a 72-byte (early format) ZIM header followed by an empty MIME type list, one URL pointer and one
 * cluster pointer, so that we can test the archives that have no checksumPos field
 * @param {Number} lastClusterPos The offset written in the cluster pointer list
 * @returns {Uint8Array} The file's bytes
 */
function earlyFormatArchive (lastClusterPos) {
    const bytes = new Uint8Array(100);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 0x044D495A, true); // Magic number
    view.setUint16(4, 5, true); // Major version
    view.setUint32(24, 1, true); // Entry count
    view.setUint32(28, 1, true); // Cluster count
    view.setUint32(32, 80, true); // URL pointer list (8 bytes)
    view.setUint32(40, 0, true); // No title pointer list
    view.setUint32(48, 88, true); // Cluster pointer list (8 bytes)
    view.setUint32(56, 72, true); // MIME type list, directly after the 72-byte header (empty, so all zeros)
    view.setUint32(88, lastClusterPos, true);
    return bytes;
}

/**
 * Asserts that fromFileArray rejects the given files with a message that matches the pattern
 * @param {Array<Blob>} files The files to open
 * @param {RegExp} pattern The expected error message
 */
async function assertRejected (files, pattern) {
    let error = null;
    try {
        await zimfile.fromFileArray(files);
    } catch (err) {
        error = err;
    }
    assert.instanceOf(error, Error, 'the archive should have been rejected');
    assert.match(error.message, pattern);
}

describe('Checks on the ZIM header when opening an archive (#1536)', function () {
    it('rejects an empty file', async function () {
        await assertRejected([namedBlob(new Uint8Array(0), 'empty.zim')], /too small to contain a ZIM header/);
    });

    it('rejects a file that is too small to hold a header', async function () {
        await assertRejected([await zimBlob(tonedear, 'ten-bytes.zim', 10)], /too small to contain a ZIM header/);
    });

    it('rejects a file that does not start with the ZIM magic number', async function () {
        const text = new TextEncoder().encode('not a zim\n'.repeat(100));
        await assertRejected([namedBlob(text, 'note.zim')], /not a ZIM archive/);
    });

    it('rejects a modern archive that was cut off before its pointer lists', async function () {
        await assertRejected([await zimBlob(tonedear, 'truncated.zim', 1000000)], /truncated or corrupt/);
    });

    it('opens a complete archive and does not flag it as incomplete', async function () {
        const zf = await zimfile.fromFileArray([await zimBlob(tonedear, 'tonedear.zim')]);
        assert.equal(zf.entryCount, 65);
        assert.isFalse(zf.isIncomplete);
    });

    it('opens an archive that is missing only its checksum, and flags it as incomplete', async function () {
        const size = (await fs.stat(join(zimsFolder, tonedear))).size;
        const zf = await zimfile.fromFileArray([await zimBlob(tonedear, 'no-checksum.zim', size - 10)]);
        assert.isTrue(zf.isIncomplete);
    });

    it('does not flag an archive that is larger than its header says', async function () {
        const bytes = await fs.readFile(join(zimsFolder, tonedear));
        const zf = await zimfile.fromFileArray([namedBlob(Buffer.concat([bytes, Buffer.alloc(100)]), 'padded.zim')]);
        assert.isFalse(zf.isIncomplete);
    });

    it('opens every part of a complete split archive without flagging it', async function () {
        const names = (await fs.readdir(join(zimsFolder, rayCharlesFolder))).sort();
        const parts = await Promise.all(names.map(function (name) {
            return zimBlob(join(rayCharlesFolder, name), name);
        }));
        const zf = await zimfile.fromFileArray(parts);
        assert.isFalse(zf.isIncomplete);
    });

    it('opens the first part of a split archive on its own, and flags it as incomplete', async function () {
        // The pointer lists of this legacy archive are near the start of the file, so the first part can still be read
        const name = 'wikipedia_en_ray_charles_2015-06.zimaa';
        const zf = await zimfile.fromFileArray([await zimBlob(join(rayCharlesFolder, name), name)]);
        assert.equal(zf.entryCount, 458);
        assert.isTrue(zf.isIncomplete);
    });

    it('accepts an early archive with a 72-byte header, and checks its last cluster instead of a checksum', async function () {
        const complete = await zimfile.fromFileArray([namedBlob(earlyFormatArchive(96), 'early.zim')]);
        assert.isFalse(complete.isIncomplete);
        const incomplete = await zimfile.fromFileArray([namedBlob(earlyFormatArchive(500), 'early-cut.zim')]);
        assert.isTrue(incomplete.isIncomplete);
    });
});

describe('Reporting an unreadable archive to the user (#1536)', function () {
    /**
     * Opens an archive with the given zimArchiveLoader function and resolves with whichever callback fired
     * @param {Function} load A function that takes the ready and error callbacks and opens the archive
     * @returns {Promise<Object>} A Promise for the result
     */
    function openArchive (load) {
        return new Promise(function (resolve) {
            load(function () {
                resolve({ ready: true });
            }, function (error) {
                resolve({ ready: false, error: error });
            });
        });
    }

    it('calls the error callback for a picked empty file', async function () {
        const files = [namedBlob(new Uint8Array(0), 'empty.zim')];
        const result = await openArchive(function (ready, error) {
            zimArchiveLoader.loadArchiveFromFiles(files, ready, error);
        });
        assert.isFalse(result.ready);
        assert.match(result.error.message, /too small to contain a ZIM header/);
    });

    it('calls the error callback for a truncated file read from device storage', async function () {
        const blob = await zimBlob(tonedear, 'truncated.zim', 1000000);
        const storage = {
            get: function () {
                return Promise.resolve(blob);
            }
        };
        const result = await openArchive(function (ready, error) {
            zimArchiveLoader.loadArchiveFromDeviceStorage(storage, 'truncated.zim', ready, error);
        });
        assert.isFalse(result.ready);
        assert.match(result.error, /truncated or corrupt/);
    });
});
