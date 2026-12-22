/* eslint-disable no-undef */
import { assert } from 'chai';
import '../js/init.js';
import abstractFilesystemAccess from '../../../www/js/lib/abstractFilesystemAccess.js';
import cache from '../../../www/js/lib/cache.js';
import settingsStore from '../../../www/js/lib/settingsStore.js';

describe('Refreshing an unreadable cached directory', function () {
    afterEach(function () {
        sinon.restore();
    });

    it('rejects with the read error and leaves the saved listing intact', async function () {
        const error = new DOMException('The folder is no longer available', 'NotFoundError');
        sinon.stub(cache, 'idxDB').callsArgWith(1, {
            kind: 'directory',
            queryPermission: async () => 'granted',
            async * values () {
                yield { kind: 'file', name: 'atlas.zim' };
                throw error;
            }
        });
        const save = sinon.stub(settingsStore, 'setItem');
        const result = await abstractFilesystemAccess.refreshCachedDirectoryAccess().catch(err => err);
        assert.strictEqual(result, error);
        assert.isFalse(save.called);
    });
});
