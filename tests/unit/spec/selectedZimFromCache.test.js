/* eslint-disable no-undef */
/**
 * Checks that a stale archive selection rejects instead of resolving to an empty array,
 * so the UI can notify the user and allow another archive to be selected.
 */

import { expect } from 'chai';
import '../js/init.js';
import abstractFilesystemAccess from '../../../www/js/lib/abstractFilesystemAccess.js';
import cache from '../../../www/js/lib/cache.js';

describe('getSelectedZimFromCache', function () {
    let idxDBStub;

    afterEach(function () {
        if (idxDBStub) idxDBStub.restore();
        idxDBStub = null;
    });

    it('rejects when the selected archive is no longer in the cached directory', async function () {
        idxDBStub = sinon.stub(cache, 'idxDB').callsFake(function (_key, callback) {
            callback({
                kind: 'directory',
                queryPermission: async function () { return 'granted'; },
                values: async function* () {
                    yield { name: 'other.zim', getFile: async function () { return new File([], 'other.zim'); } };
                }
            });
        });

        let error;
        try {
            await abstractFilesystemAccess.getSelectedZimFromCache('missing.zim');
        } catch (caught) {
            error = caught;
        }

        expect(error).to.be.instanceOf(Error);
        expect(error.message).to.include('missing.zim');
    });

    it('still resolves a matching archive from the cached directory', async function () {
        idxDBStub = sinon.stub(cache, 'idxDB').callsFake(function (_key, callback) {
            callback({
                kind: 'directory',
                queryPermission: async function () { return 'granted'; },
                values: async function* () {
                    yield { name: 'present.zim', getFile: async function () { return new File(['data'], 'present.zim'); } };
                }
            });
        });

        const files = await abstractFilesystemAccess.getSelectedZimFromCache('present.zim');

        expect(files).to.have.length(1);
        expect(files[0].name).to.equal('present.zim');
    });
});
