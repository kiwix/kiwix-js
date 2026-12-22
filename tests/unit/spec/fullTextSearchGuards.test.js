/* eslint-disable no-undef */
/**
 * Regression tests for guarding libzim full-text search results.
 */

import { expect } from 'chai';
import '../js/init.js';
import zimArchive from '../../../www/js/lib/zimArchive.js';

describe('ZIMArchive full-text search guards', function () {
    function createArchive (returned, lookedUpEntries) {
        return {
            getContentNamespace: function () {
                return 'C';
            },
            callLibzimWorker: function () {
                return Promise.resolve(returned);
            },
            getDirEntryByPath: function (path) {
                return Promise.resolve(lookedUpEntries[path]);
            }
        };
    }

    function searchObject () {
        return { prefix: 'test', scanCount: 0, size: 5 };
    }

    it('skips entries whose paths cannot be resolved', async function () {
        const validEntry = { namespace: 'C', url: 'valid', getTitleOrUrl: () => 'Valid' };
        const archive = createArchive(
            { results: [{ path: 'missing', snippet: 'bad' }, { path: 'valid', snippet: 'good' }] },
            { 'C/valid': validEntry }
        );

        const dirEntries = await zimArchive.ZIMArchive.prototype.findDirEntriesFromFullTextSearch.call(
            archive, searchObject(), []
        );

        expect(dirEntries).to.deep.equal([validEntry]);
        expect(validEntry.snippet).to.equal('good');
    });

    it('ignores a worker response without a results array', async function () {
        const dirEntries = [];
        const archive = createArchive({}, {});

        const result = await zimArchive.ZIMArchive.prototype.findDirEntriesFromFullTextSearch.call(
            archive, searchObject(), dirEntries
        );

        expect(result).to.equal(dirEntries);
        expect(result).to.have.length(0);
    });
});
