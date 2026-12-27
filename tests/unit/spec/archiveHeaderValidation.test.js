/* eslint-disable no-undef */
/**
 * Checks that zimfile.js refuses a file that is not a readable ZIM archive, instead of reading whatever its first
 * 80 bytes happen to contain as a header (#1536).
 *
 * Before this check, an empty, truncated or non-ZIM file resolved as a perfectly good ZIMFile: a 1 KB text file
 * was read as an archive declaring 1,769,611,361 entries, and an empty file as one declaring none. The app then
 * showed its "archive loaded" state with an empty search, giving the user no sign that the file was the problem.
 *
 * The positive cases matter as much as the negative ones here: wrongly rejecting a readable archive would be a
 * worse bug than the one being fixed. They cover both header layouts, because where a ZIM puts its pointer blocks
 * depends on the archive, not simply on its version: the legacy split fixture puts them near the start, while
 * foo-zstd (major 5) and tonedear (major 6) both put them at the end.
 */

import { assert } from 'chai';
import { promises as fs } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import '../js/init.js';
import zimfile from '../../../www/js/lib/zimfile.js';
import zimArchive from '../../../www/js/lib/zimArchive.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const zimsFolder = join(__dirname, '../../../tests/zims');

const TONEDEAR = 'tonedear/tonedear.com_en_2024-09.zim';
const FOO_ZSTD = 'foo-zstd/foo-zstd.zim';
const SPLIT_FOLDER = 'legacy-ray-charles';
const SPLIT_NAME = 'wikipedia_en_ray_charles_2015-06';

/**
 * Wraps the given bytes in a Blob carrying a file name, as the file pickers and DeviceStorage both supply
 * @param {Uint8Array|Buffer} bytes The content of the file
 * @param {String} name The name to give to the Blob
 * @returns {Blob} The Blob
 */
function namedBlob (bytes, name) {
    const blob = new Blob([bytes]);
    blob.name = name;
    return blob;
}

/**
 * Reads a test ZIM from tests/zims
 * @param {String} relativePath Path of the ZIM inside tests/zims
 * @returns {Promise<Buffer>} A Promise for the bytes of the file
 */
function readZim (relativePath) {
    return fs.readFile(join(zimsFolder, relativePath));
}

/**
 * Reads the parts of the split test archive, in the order a file picker would supply them
 * @returns {Promise<Array<Blob>>} A Promise for the parts as named Blobs
 */
async function splitParts () {
    const names = (await fs.readdir(join(zimsFolder, SPLIT_FOLDER)))
        .filter((name) => /\.zima.$/.test(name)).sort();
    return Promise.all(names.map(async (name) => namedBlob(await readZim(join(SPLIT_FOLDER, name)), name)));
}

/**
 * Asserts that the given files are not accepted as an archive, and returns the reason given
 * @param {Array<Blob>} files The files to offer to zimfile.fromFileArray
 * @returns {Promise<String>} A Promise for the message of the rejection
 */
async function reasonForRejecting (files) {
    try {
        const zf = await zimfile.fromFileArray(files);
        assert.fail('Expected the file to be rejected, but it was read as an archive with entryCount=' +
            zf.entryCount);
    } catch (err) {
        assert.instanceOf(err, Error, 'The rejection should carry an Error, which app.js reports via its message');
        return err.message;
    }
}

describe('Validation of the ZIM header when opening an archive (#1536)', function () {
    describe('Files that are not readable archives', function () {
        it('rejects an empty file rather than reading it as an archive with no entries', async function () {
            const reason = await reasonForRejecting([namedBlob(new Uint8Array(0), 'empty.zim')]);
            assert.match(reason, /0 bytes long/, 'The reason should say how short the file is');
        });

        it('rejects a file too short to hold a header', async function () {
            const reason = await reasonForRejecting([namedBlob(new Uint8Array(10), 'tiny.zim')]);
            assert.match(reason, /too small to hold the 80-byte header/);
        });

        it('rejects a file that is not a ZIM at all rather than reading its text as a header', async function () {
            const text = new TextEncoder().encode('not a zim\n'.repeat(100));
            const reason = await reasonForRejecting([namedBlob(text, 'note.zim')]);
            assert.match(reason, /does not begin with the ZIM magic number/);
        });

        it('rejects a file whose magic number is wrong by a single byte', async function () {
            const bytes = await readZim(TONEDEAR);
            bytes[0] = bytes[0] ^ 0xff;
            const reason = await reasonForRejecting([namedBlob(bytes, 'tonedear.zim')]);
            assert.match(reason, /does not begin with the ZIM magic number/);
        });

        it('rejects a truncated archive, naming the size it should have been', async function () {
            const bytes = await readZim(TONEDEAR);
            const reason = await reasonForRejecting([namedBlob(bytes.subarray(0, 1000000), 'tonedear.zim')]);
            assert.match(reason, /incomplete/);
            assert.include(reason, String(bytes.length), 'The reason should give the expected size');
            assert.include(reason, '1000000', 'The reason should give the size actually present');
        });

        it('rejects an archive truncated by a single byte', async function () {
            const bytes = await readZim(FOO_ZSTD);
            const reason = await reasonForRejecting([namedBlob(bytes.subarray(0, bytes.length - 1), 'foo.zim')]);
            assert.match(reason, /incomplete/);
        });

        it('rejects a split archive when only its first part is supplied', async function () {
            const parts = await splitParts();
            const reason = await reasonForRejecting([parts[0]]);
            assert.match(reason, /incomplete/);
            assert.match(reason, /parts are missing/, 'The reason should mention the split-archive case');
        });

        it('rejects a split archive with a part missing from the middle', async function () {
            const parts = await splitParts();
            const reason = await reasonForRejecting(parts.filter((part) => !/\.zimac$/.test(part.name)));
            assert.match(reason, /incomplete/);
        });
    });

    describe('Archives that must still open', function () {
        it('opens an archive that places its pointer blocks at the end (major version 6)', async function () {
            const zf = await zimfile.fromFileArray([namedBlob(await readZim(TONEDEAR), 'tonedear.zim')]);
            assert.strictEqual(zf.majorVersion, 6);
            assert.strictEqual(zf.entryCount, 65);
        });

        it('opens a major version 5 archive', async function () {
            const zf = await zimfile.fromFileArray([namedBlob(await readZim(FOO_ZSTD), 'foo-zstd.zim')]);
            assert.strictEqual(zf.majorVersion, 5);
            assert.strictEqual(zf.entryCount, 18);
        });

        it('opens a complete split archive, whose header describes all the parts together', async function () {
            const parts = await splitParts();
            const zf = await zimfile.fromFileArray(parts);
            assert.strictEqual(zf.entryCount, 458);
            assert.strictEqual(zf.name, SPLIT_NAME + '.zim');
            // This fixture is the one with the legacy layout, so it pins down that the check does not assume the
            // pointer blocks sit near the end of the archive. It is also why a bounds check on the pointers alone
            // cannot detect truncation: here they all fall inside the first 100 KB part
            assert.isBelow(zf.urlPtrPos, 1000, 'This archive should have its pointer blocks near the start');
        });

        it('opens an archive that has had bytes appended to it', async function () {
            const bytes = await readZim(FOO_ZSTD);
            const padded = new Uint8Array(bytes.length + 2048);
            padded.set(bytes);
            const zf = await zimfile.fromFileArray([namedBlob(padded, 'foo-zstd.zim')]);
            assert.strictEqual(zf.entryCount, 18, 'Trailing bytes mean the archive is not missing any data, so ' +
                'it should still open');
        });

        it('opens an archive that declares no checksum, which the reader never verifies anyway', async function () {
            const bytes = await readZim(FOO_ZSTD);
            bytes.fill(0, 72, 80); // checksumPos
            const zf = await zimfile.fromFileArray([namedBlob(bytes, 'foo-zstd.zim')]);
            assert.strictEqual(zf.entryCount, 18);
        });
    });
});

/**
 * Both DeviceStorage branches of the ZIMArchive constructor used to call createZimfile() without returning its
 * Promise, so a rejection while reading the archive escaped their catch and became an unhandled rejection. With
 * the header now checked, that path is reachable whenever the stored archive is not usable, and the user would
 * otherwise be left with no error at all.
 */
describe('Reporting an unusable archive opened from DeviceStorage (#1536)', function () {
    /**
     * Creates a mock DeviceStorage holding one file with the given content
     * @param {String} name The name to report for the file
     * @param {Uint8Array|Buffer} bytes The content of the file
     * @returns {Object} A mock DeviceStorage exposing only the get() that ZIMArchive uses
     */
    function mockStorage (name, bytes) {
        return {
            get: function () {
                return Promise.resolve(namedBlob(bytes, name));
            }
        };
    }

    /**
     * Opens the given storage path and reports which of the two callbacks the constructor called
     * @param {Object} storage The mock DeviceStorage
     * @param {String} path The path to open
     * @returns {Promise<Object>} A Promise for the outcome, as { callback, message }
     */
    function outcomeOfOpening (storage, path) {
        return new Promise(function (resolve, reject) {
            var onUnhandled = function (err) { reject(new Error('Unhandled rejection: ' + err)); };
            process.once('unhandledRejection', onUnhandled);
            setTimeout(function () {
                process.removeListener('unhandledRejection', onUnhandled);
                resolve({ callback: 'neither' });
            }, 1500);
            new zimArchive.ZIMArchive(storage, path,
                function () { resolve({ callback: 'ready' }); },
                function (message) { resolve({ callback: 'error', message: String(message) }); });
        });
    }

    it('calls the error callback for a stored file that is not a ZIM archive', async function () {
        const bytes = new TextEncoder().encode('not a zim\n'.repeat(100));
        const outcome = await outcomeOfOpening(mockStorage('note.zim', bytes), 'note.zim');
        assert.strictEqual(outcome.callback, 'error', 'The user must be told that the archive cannot be read');
        assert.match(outcome.message, /magic number/);
    });

    it('calls the error callback for a stored archive that is truncated', async function () {
        const bytes = (await readZim(TONEDEAR)).subarray(0, 1000000);
        const outcome = await outcomeOfOpening(mockStorage('tonedear.zim', bytes), 'tonedear.zim');
        assert.strictEqual(outcome.callback, 'error');
        assert.match(outcome.message, /incomplete/);
    });
});
