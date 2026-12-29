/* global describe, it, afterEach */
import { rejects } from 'node:assert/strict';
import { assert } from 'chai';
import { JSDOM } from 'jsdom';
import * as sinon from 'sinon';
import '../js/init.js';
import cache from '../../../www/js/lib/cache.js';
import access from '../../../www/js/lib/abstractFilesystemAccess.js';
import settingsStore from '../../../www/js/lib/settingsStore.js';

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
        return directory;
    }

    it('reports a missing archive when a file disappears during retrieval', async function () {
    const directory = useDirectory(['tonedear.zim']);

    directory.values = () => [{
        kind: 'file',
        name: 'tonedear.zim',
        getFile: async function () {
            throw new DOMException('File not found', 'NotFoundError');
        }
    }].values();

    await rejects(
        access.getSelectedZimFromCache('tonedear.zim'),
        { code: 'ARCHIVE_NOT_FOUND' }
    );
    });

    it('reports a missing selection and still returns another archive from the same folder', async function () {
        useDirectory(['moved.zim', 'gutenberg.zim']);
        await rejects(access.getSelectedZimFromCache('tonedear.zim'), { code: 'ARCHIVE_NOT_FOUND' });
        const files = await access.getSelectedZimFromCache('gutenberg.zim');
        assert.deepEqual(files.map(file => file.name), ['gutenberg.zim']);
    });

    it('replaces renamed entries and removes deleted entries when refreshing the cached directory', async function () {
        const names = ['tonedear.zim', 'gutenberg.zim'];
        useDirectory(names);
        const { window } = new JSDOM(`
            <div id="chooseArchiveFromLocalStorage">
                <select id="archiveList"></select>
                <span id="numberOfFilesCount"></span>
                <span id="fileCountDisplay"></span>
            </div>
        `);
        sinon.stub(globalThis, 'document').value(window.document);
        sinon.define(globalThis, 'Option', window.Option);
        const setItem = sinon.stub(settingsStore, 'setItem');
        const options = () => Array.from(window.document.getElementById('archiveList').options, option => option.value);

        try {
            assert.isTrue(await access.refreshCachedDirectoryAccess());
            assert.deepEqual(options(), ['tonedear.zim', 'gutenberg.zim']);

            names[0] = 'renamed.zim';
            await rejects(access.getSelectedZimFromCache('tonedear.zim'), { code: 'ARCHIVE_NOT_FOUND' });
            assert.isTrue(await access.refreshCachedDirectoryAccess());
            assert.deepEqual(options(), ['renamed.zim', 'gutenberg.zim']);
            sinon.assert.calledWithExactly(setItem.lastCall, 'zimFilenames', 'renamed.zim|gutenberg.zim', Infinity);
            for (const name of names) {
                const files = await access.getSelectedZimFromCache(name);
                assert.deepEqual(files.map(file => file.name), [name]);
            }

            names.shift();
            await rejects(access.getSelectedZimFromCache('renamed.zim'), { code: 'ARCHIVE_NOT_FOUND' });
            assert.isTrue(await access.refreshCachedDirectoryAccess());
            assert.deepEqual(options(), ['gutenberg.zim']);
        } finally {
            window.close();
        }
    });

    it('propagates directory read errors without classifying them as missing archives', async function () {
        const directory = useDirectory([]);
        const readError = new DOMException('Cannot read the directory', 'NotReadableError');
        sinon.stub(directory, 'values').throws(readError);

        await rejects(access.getSelectedZimFromCache('tonedear.zim'), error => error === readError);
        await rejects(access.refreshCachedDirectoryAccess(), error => error === readError);
    });

    it('propagates a missing single file without classifying it as a missing directory entry', async function () {
        const readError = new DOMException('Cannot find the file', 'NotFoundError');
        const file = {
            kind: 'file',
            queryPermission: async () => 'granted',
            getFile: sinon.stub().rejects(readError)
        };
        sinon.stub(cache, 'idxDB').withArgs('zimFiles').callsArgWith(1, file);

        await rejects(access.getSelectedZimFromCache('tonedear.zim'), error => error === readError);
        assert.isFalse(await access.refreshCachedDirectoryAccess());
    });

    it('returns matching split parts without including an unrelated archive', async function () {
        useDirectory(['wiki.zimaa', 'other.zim', 'wiki.zimab']);
        const files = await access.getSelectedZimFromCache('wiki.zimaa');
        assert.deepEqual(files.map(file => file.name), ['wiki.zimaa', 'wiki.zimab']);
    });
});
