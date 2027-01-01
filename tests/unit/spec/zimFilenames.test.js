/* eslint-disable no-undef */
import { assert } from 'chai';
import '../js/init.js';
import abstractFilesystemAccess from '../../../www/js/lib/abstractFilesystemAccess.js';
import settingsStore from '../../../www/js/lib/settingsStore.js';

describe('Remembered ZIM filenames (#1673)', function () {
    let stored;
    let storedArchives;
    const needsOption = typeof Option === 'undefined';

    before(function () {
        if (needsOption) globalThis.Option = window.Option;
    });
    after(function () {
        if (needsOption) delete globalThis.Option;
    });
    beforeEach(function () {
        stored = null;
        storedArchives = null;
        sinon.stub(settingsStore, 'getItem').callsFake(key => key === 'zimFilenames' ? stored : storedArchives);
        sinon.stub(settingsStore, 'setItem').callsFake((key, value) => {
            if (key === 'zimFilenames') stored = value;
            if (key === 'listOfArchives') storedArchives = value;
        });
        document.body.innerHTML = '<div id="chooseArchiveFromLocalStorage"><select id="archiveList"></select></div>' +
            '<span id="numberOfFilesCount"></span><span id="fileCountDisplay"></span>';
    });
    afterEach(function () {
        sinon.restore();
        document.body.innerHTML = '';
    });

    it('preserves a pipe in a filename when restoring the dropdown and selection', function () {
        const names = ['foo|bar.zim', 'bar.zim'];
        abstractFilesystemAccess.storeZimFilenames(names);
        assert.deepEqual(JSON.parse(stored), names);
        const restored = abstractFilesystemAccess.getStoredZimFilenames();
        abstractFilesystemAccess.updateZimDropdownOptions(restored, names[0]);
        const select = document.getElementById('archiveList');
        assert.deepEqual(Array.from(select.options, option => option.value), names);
        assert.equal(select.value, 'foo|bar.zim');
    });

    it('reads lists saved by older versions', function () {
        stored = 'first.zim|second.zimaa|second.zimab';
        assert.deepEqual(abstractFilesystemAccess.getStoredZimFilenames(), ['first.zim', 'second.zimaa', 'second.zimab']);
    });

    it('supports the remembered device-storage archive list and its legacy format', function () {
        const names = ['/sdcard/foo|bar.zim', '/sdcard/bar.zim'];
        abstractFilesystemAccess.storeZimFilenames(names, 'listOfArchives');
        assert.deepEqual(abstractFilesystemAccess.getStoredZimFilenames('listOfArchives'), names);
        storedArchives = '/sdcard/first.zim|/sdcard/second.zim';
        assert.deepEqual(abstractFilesystemAccess.getStoredZimFilenames('listOfArchives'), ['/sdcard/first.zim', '/sdcard/second.zim']);
    });

    it('preserves Unicode, quotes and split parts', function () {
        const names = ['é|"book".zimaa', 'é|"book".zimab'];
        abstractFilesystemAccess.storeZimFilenames(names);
        assert.deepEqual(abstractFilesystemAccess.getStoredZimFilenames(), names);
    });

    it('handles missing and empty lists', function () {
        assert.deepEqual(abstractFilesystemAccess.getStoredZimFilenames(), []);
        abstractFilesystemAccess.storeZimFilenames([]);
        assert.deepEqual(abstractFilesystemAccess.getStoredZimFilenames(), []);
    });

    it('stores complete names from the Webkit folder picker', function () {
        abstractFilesystemAccess.selectDirectoryFromPickerViaWebkit([
            { name: 'foo|bar.zim', webkitRelativePath: 'folder/foo|bar.zim' },
            { name: 'bar.zim', webkitRelativePath: 'folder/bar.zim' }
        ]);
        assert.deepEqual(abstractFilesystemAccess.getStoredZimFilenames(), ['foo|bar.zim', 'bar.zim']);
    });
});
