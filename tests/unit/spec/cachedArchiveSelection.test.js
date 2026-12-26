/* global describe, it, afterEach */
import { assert } from 'chai';
import * as sinon from 'sinon';
import '../js/init.js';
import cache from '../../../www/js/lib/cache.js';
import access from '../../../www/js/lib/abstractFilesystemAccess.js';

describe('getSelectedZimFromCache with a readable directory', function () {
    afterEach(function () {
        sinon.restore();
    });

    function useDirectory (names) {
        const directory = {
            kind: 'directory',
            queryPermission: async () => 'granted',
            values: () => names.map(name => ({
                kind: 'file',
                name,
                getFile: async () => new File([], name)
            })).values()
        };
        sinon.stub(cache, 'idxDB').withArgs('zimFiles').callsArgWith(1, directory);
    }

    it('reports a missing selection and still returns another archive from the same folder', async function () {
        useDirectory(['moved.zim', 'gutenberg.zim']);
        let error;
        try {
            await access.getSelectedZimFromCache('tonedear.zim');
        } catch (err) {
            error = err;
        }
        assert.instanceOf(error, Error);
        const files = await access.getSelectedZimFromCache('gutenberg.zim');
        assert.deepEqual(files.map(file => file.name), ['gutenberg.zim']);
    });

    it('returns matching split parts without including an unrelated archive', async function () {
        useDirectory(['wiki.zimaa', 'other.zim', 'wiki.zimab']);
        const files = await access.getSelectedZimFromCache('wiki.zimaa');
        assert.deepEqual(files.map(file => file.name), ['wiki.zimaa', 'wiki.zimab']);
    });
});
