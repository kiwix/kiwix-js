/* eslint-disable no-undef */
/**
 * Checks that refreshing the archive dropdown after the last ZIM in a folder is removed clears the stale option.
 *
 * updateZimDropdownOptions() used to leave existing options in place when the folder became empty, keeping a
 * deleted archive selectable. The placeholder should be restored instead.
 */

import { assert } from 'chai';
import '../js/init.js';
import abstractFilesystemAccess from '../../../www/js/lib/abstractFilesystemAccess.js';

describe('updateZimDropdownOptions', function () {
    // updateZimDropdownOptions() creates the dropdown entries with new Option(), which the test environment only has on window
    let addedOption = false;
    const placeholderHtml = '<option data-i18n="configure-select-file-first-option" value="" disabled selected>Pick a file or folder...</option>';

    before(function () {
        if (typeof globalThis.Option === 'undefined') {
            globalThis.Option = window.Option;
            addedOption = true;
        }
    });

    after(function () {
        if (addedOption) delete globalThis.Option;
    });

    beforeEach(function () {
        document.body.innerHTML = '<div id="chooseArchiveFromLocalStorage" style="display: none"><select id="archiveList">' +
            placeholderHtml + '</select></div>' +
            '<span id="numberOfFilesCount"></span><span id="fileCountDisplay"></span>';
    });

    it('removes a deleted archive and restores the placeholder when the folder becomes empty', function () {
        const select = document.getElementById('archiveList');

        abstractFilesystemAccess.updateZimDropdownOptions(['atlas.zim'], '');
        assert.deepEqual(Array.from(select.options).map(function (option) { return option.value; }), ['atlas.zim']);
        assert.equal(document.getElementById('numberOfFilesCount').innerText, '1');

        abstractFilesystemAccess.updateZimDropdownOptions([], '');
        assert.deepEqual(Array.from(select.options).map(function (option) { return option.value; }), ['']);
        assert.isTrue(select.options[0].disabled);
        assert.isTrue(select.options[0].selected);
        assert.equal(select.options[0].text, 'Pick a file or folder...');
        assert.equal(document.getElementById('numberOfFilesCount').innerText, '0');
        assert.notInclude(select.textContent, 'atlas.zim');
    });

    it('keeps the placeholder when the initial folder is empty', function () {
        const select = document.getElementById('archiveList');

        abstractFilesystemAccess.updateZimDropdownOptions([], '');
        assert.deepEqual(Array.from(select.options).map(function (option) { return option.value; }), ['']);
        assert.isTrue(select.options[0].disabled);
        assert.equal(select.options[0].text, 'Pick a file or folder...');
    });
});
