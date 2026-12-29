/* global describe, it, before, after */
import { assert } from 'chai';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';
import uiUtil from '../../../www/js/lib/uiUtil.js?restricted-download-test';

// Run the private navigation function without starting the app or loading an archive.
const source = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
const navigation = new Script(source.match(/^function goToArticle \([^]*?^}/m)[0]);

describe('Restricted Mode download filenames', function () {
    let fixture;
    const createObjectURL = Object.getOwnPropertyDescriptor(window.URL, 'createObjectURL');

    before(function () {
        fixture = document.createElement('div');
        fixture.innerHTML = '<div id="downloadAlert"><button data-hide></button><span id="alertMessage"></span></div>' +
            '<div id="searchingArticles"></div><div id="cachingAssets"></div>';
        fixture.addEventListener('click', event => event.preventDefault());
        document.body.appendChild(fixture);
        window.URL.createObjectURL = () => 'blob:http://localhost/download';
    });

    after(function () {
        fixture.remove();
        if (createObjectURL) Object.defineProperty(window.URL, 'createObjectURL', createObjectURL);
        else delete window.URL.createObjectURL;
    });

    async function checkFilename (download, expected, path = 'C/4821') {
        const entry = Promise.resolve({ getMimetype: () => 'application/pdf' });
        const selectedArchive = {
            getDirEntryByPath: () => entry,
            readBinaryFile: (dirEntry, callback) => callback(dirEntry, new Uint8Array(1))
        };
        const context = createContext({ selectedArchive, uiUtil, htmlRedirectHops: 2 });
        navigation.runInContext(context);
        fixture.querySelector('#alertMessage').textContent = '';
        context.goToArticle(path, download, 'application/pdf');
        await entry; // The navigation handler registered its callback first.
        const link = fixture.querySelector('#alertMessage a');
        assert.exists(link);
        assert.strictEqual(link.download, expected);
        assert.strictEqual(link.textContent, expected);
        assert.strictEqual(context.htmlRedirectHops, 0);
    }

    it('uses the article filename for the save link and its label', async function () {
        for (const filename of ['Field-guide.pdf', 'download.pdf', 'true-story.pdf', '0', 'false']) {
            await checkFilename(filename, filename);
        }
    });

    it('uses the archive basename for downloads without a filename', async function () {
        for (const value of [true, undefined, false, '', null, '   ', 1]) {
            await checkFilename(value, '4821');
        }
        await checkFilename(true, 'Poezii.35323.epub', 'C/Poezii.35323.epub');
    });

    it('sanitizes the article filename for saving', function () {
        return checkFilename('sub/guide:1?.pdf', 'sub_guide_1_.pdf');
    });
});
