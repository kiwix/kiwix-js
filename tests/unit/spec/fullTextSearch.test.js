/* eslint-disable no-undef */
/**
 * Unit tests for ZIMArchive.prototype.findDirEntriesFromFullTextSearch
 *
 * Ensures that unresolvable DirEntry paths (where getDirEntryByPath resolves to null)
 * and malformed libzim worker responses without a results array are handled safely.
 */

import { expect } from 'chai';
import '../js/init.js';
import zimArchive from '../../../www/js/lib/zimArchive.js';

/**
 * Creates a minimal ZIMArchive instance with stubbed worker and path-lookup methods
 * @param {Function} callLibzimWorker Stub for ZIMArchive.prototype.callLibzimWorker
 * @param {Function} getDirEntryByPath Stub for ZIMArchive.prototype.getDirEntryByPath
 * @returns {ZIMArchive} A ZIMArchive instance ready for findDirEntriesFromFullTextSearch tests
 */
function createArchiveStub (callLibzimWorker, getDirEntryByPath) {
    const archive = Object.create(zimArchive.ZIMArchive.prototype);
    archive.file = { minorVersion: 1 };
    archive.callLibzimWorker = callLibzimWorker;
    archive.getDirEntryByPath = getDirEntryByPath;
    return archive;
}

describe('ZIMArchive.prototype.findDirEntriesFromFullTextSearch', function () {
    it('Skips null DirEntries returned by getDirEntryByPath while keeping valid ones', async function () {
        const archive = createArchiveStub(
            async function () {
                return {
                    results: [
                        { path: 'valid.html', snippet: 'valid snippet' },
                        { path: 'missing.html', snippet: 'missing snippet' }
                    ]
                };
            },
            async function (path) {
                return path === 'C/valid.html' ? { namespace: 'C', url: 'valid.html' } : null;
            }
        );

        const search = { prefix: 'test', scanCount: 0 };
        const dirEntries = await archive.findDirEntriesFromFullTextSearch(search, []);

        expect(dirEntries).to.have.lengthOf(1);
        expect(dirEntries[0].url).to.equal('valid.html');
        expect(dirEntries[0].snippet).to.equal('valid snippet');
    });

    it('Returns existing dirEntries when worker response has no results array', async function () {
        const archive = createArchiveStub(
            async function () {
                return {};
            },
            async function () {
                return null;
            }
        );

        const existing = [{ namespace: 'C', url: 'existing.html' }];
        const search = { prefix: 'test', scanCount: 0 };
        const dirEntries = await archive.findDirEntriesFromFullTextSearch(search, existing);

        expect(dirEntries).to.equal(existing);
        expect(dirEntries).to.have.lengthOf(1);
    });
});
