/* eslint-disable no-undef */
import { assert } from 'chai';
import '../js/init.js';
import abstractFilesystemAccess from '../../../www/js/lib/abstractFilesystemAccess.js';
import cache from '../../../www/js/lib/cache.js';
import settingsStore from '../../../www/js/lib/settingsStore.js';

describe('Refreshing the archive dropdown (#1608)', function () {
    let select;
    const needsOption = typeof Option === 'undefined';
    before(function () {
        if (needsOption) globalThis.Option = window.Option;
    });
    after(function () {
        if (needsOption) delete globalThis.Option;
    });

    beforeEach(function () {
        document.body.innerHTML = '<div id="chooseArchiveFromLocalStorage"><select id="archiveList">' +
            '<option value="" disabled selected data-i18n="configure-select-file-first-option">Pick a file or folder...</option>' +
            '</select></div><span id="numberOfFilesCount"></span><span id="fileCountDisplay"></span>';
        select = document.getElementById('archiveList');
        sinon.stub(settingsStore, 'setItem');
    });

    afterEach(function () {
        sinon.restore();
    });

    it('removes the last archive when the remembered folder becomes empty', async function () {
        const entries = [{ kind: 'file', name: 'atlas.zim' }];
        const directory = { kind: 'directory', queryPermission: async () => 'granted', values: () => entries.values() };
        sinon.stub(cache, 'idxDB').callsArgWith(1, directory);
        assert.isTrue(await abstractFilesystemAccess.refreshCachedDirectoryAccess());
        assert.deepEqual(Array.from(select.options, option => option.value), ['atlas.zim']);
        assert.equal(document.getElementById('numberOfFilesCount').innerText, '1');
        assert.isTrue(select.multiple);

        entries.pop();
        assert.isTrue(await abstractFilesystemAccess.refreshCachedDirectoryAccess());
        assert.deepEqual(Array.from(select.options, option => option.value), ['']);
        assert.isTrue(select.options[0].disabled);
        assert.isTrue(select.options[0].selected);
        assert.equal(select.options[0].text, 'Pick a file or folder...');
        assert.equal(select.options[0].dataset.i18n, 'configure-select-file-first-option');
        assert.equal(document.getElementById('numberOfFilesCount').innerText, '0');
        assert.isFalse(select.multiple);
    });

    it('keeps the initial placeholder when there are no archives', function () {
        const placeholder = select.options[0];
        abstractFilesystemAccess.updateZimDropdownOptions([], '');
        assert.strictEqual(select.options[select.selectedIndex], placeholder);
    });

    it('shows the placeholder when only a split archive continuation remains', function () {
        abstractFilesystemAccess.updateZimDropdownOptions(['atlas.zimaa', 'atlas.zimab'], 'atlas.zimaa');
        abstractFilesystemAccess.updateZimDropdownOptions(['atlas.zimab'], 'atlas.zimaa');
        assert.deepEqual(Array.from(select.options, option => option.value), ['']);
        assert.isTrue(select.options[0].disabled);
        assert.isTrue(select.options[0].selected);
        assert.equal(document.getElementById('numberOfFilesCount').innerText, '0');
    });
});
