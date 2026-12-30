/* eslint-disable no-undef */
// Converted Test from test.js file
import { expect } from 'chai';
import { promises as fs } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import '../js/init.js';
import zimArchive from '../../../www/js/lib/zimArchive.js';
import zimDirEntry from '../../../www/js/lib/zimDirEntry.js';
import util from '../../../www/js/lib/util.js';
import uiUtil from '../../../www/js/lib/uiUtil.js';
import utf8 from '../../../www/js/lib/utf8.js';

let localZimArchive;

/**
 * Read a file and return it as a Blob
 *
 * @param {String} filePath Path to the file
 * @param {String} name Name to give to the Blob instance
 * @returns {Promise<Blob>} A Promise for the Blob
 */
async function readFileAsBlob (filePath, name) {
    try {
        const buffer = await fs.readFile(filePath);
        const blob = new Blob([buffer], { type: 'application/octet-stream' });
        blob.name = name;
        return blob;
    } catch (error) {
        console.error('Error reading file:', filePath, error);
        throw error;
    }
}

// Get the directory of the current module
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load test files before running tests
let zimArchiveFiles = [];
before(async function () {
    const testFolder = join(__dirname, '../../../tests/zims/legacy-ray-charles');
    const splitBlobs = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o'].map(function (c) {
        const filename = 'wikipedia_en_ray_charles_2015-06.zima' + c;
        return readFileAsBlob(join(testFolder, filename), filename);
    });

    zimArchiveFiles = await Promise.all(splitBlobs);
    return new Promise((resolve) => {
        localZimArchive = new zimArchive.ZIMArchive(zimArchiveFiles, null, function () {
            resolve();
        });
    });
});

describe('Environment', function () {
    it('Configure Mocha Test', function () {
        expect('test').to.equal('test');
    });

    it('Load archive files', function () {
        expect(zimArchiveFiles && zimArchiveFiles[0] && zimArchiveFiles[0].size > 0).to.be.true;
    });
});

describe('Utils', function () {
    it('Correctly read an IEEE_754 float from 4 bytes', function () {
        const byteArray = new Uint8Array([194, 237, 64, 0]);
        const float = util.readFloatFrom4Bytes(byteArray, 0);
        expect(float).to.equal(-118.625);
    });

    it('Handle upper/lower case variation', function () {
        const testCases = [
            { input: 'téléphone', expected: 'Téléphone', description: 'The first letter should be uppercase' },
            { input: 'Paris', expected: 'paris', description: 'The first letter should be lowercase' },
            { input: 'le Couvre-chef Est sur le porte-manteaux', expected: 'Le Couvre-Chef Est Sur Le Porte-Manteaux', description: 'The first letter of every word should be uppercase' },
            { input: 'épée', expected: 'Épée', description: 'The first letter should be uppercase (with accent)' },
            { input: '$￥€"«xριστός» †¡Ἀνέστη!"', expected: '$￥€"«Xριστός» †¡ἀνέστη!"', description: 'First non-punctuation/non-currency Unicode letter should be uppercase, second (with breath mark) lowercase' },
            { input: 'Καλά Νερά Μαγνησία žižek', expected: 'ΚΑΛΆ ΝΕΡΆ ΜΑΓΝΗΣΊΑ ŽIŽEK', options: 'full', description: 'All Unicode letters should be uppercase' }
        ];

        testCases.forEach(({ input, expected, options, description }) => {
            const results = options
                ? util.allCaseFirstLetters(input, options)
                : util.allCaseFirstLetters(input);

            expect(results, description).to.be.an('array');
            expect(results.some(result => result === expected), description).to.be.true;
        });
    });

    it('Remove parameters from URLs', function () {
        const baseUrl = "A/Che cosa e l'amore?.html";
        const testUrls = [
            "A/Che%20cosa%20e%20l'amore%3F.html?param1=toto&param2=titi",
            "A/Che%20cosa%20e%20l'amore%3F.html?param1=toto&param2=titi#anchor",
            "A/Che%20cosa%20e%20l'amore%3F.html#anchor"
        ];

        testUrls.forEach(testUrl => {
            const result = uiUtil.removeUrlParameters(testUrl);
            // Compare normalized strings (removing special characters)
            const normalizedResult = decodeURIComponent(result).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const normalizedExpected = baseUrl.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            expect(normalizedResult).to.equal(normalizedExpected);
        });
    });

    it('Resolve nested relative ZIM URLs and ignore query strings and fragments', function () {
        const url = '../../../I/im%C3%A1gen.png?size=large#preview';
        const base = 'A/subdir1/subdir2/article.html';

        expect(uiUtil.deriveZimUrlFromRelativeUrl(url, base)).to.equal('I/imágen.png');
    });

    it('Convert dataURI to Uint8Array (base64, percent-encoded, and edge cases)', function () {
        // Base64 dataURI
        const b64DataURI = 'data:text/plain;base64,SGVsbG8sIHdvcmxkIQ==';
        const b64Arr = util.dataURItoUint8Array(b64DataURI);
        const b64Str = String.fromCharCode.apply(null, b64Arr);
        expect(b64Str).to.equal('Hello, world!');

        // Line-wrapped base64 dataURIs (\n, and \r\n with indentation) should decode to the same bytes
        const wrappedLF = 'data:text/plain;base64,SGVsbG8s\nIHdvcmxk\nIQ==';
        const wrappedCRLF = 'data:text/plain;base64,SGVsbG8s\r\n    IHdvcmxk\r\n    IQ==';
        expect(Array.from(util.dataURItoUint8Array(wrappedLF))).to.deep.equal(Array.from(b64Arr));
        expect(Array.from(util.dataURItoUint8Array(wrappedCRLF))).to.deep.equal(Array.from(b64Arr));

        // Non-base64 percent-encoded dataURI containing reserved characters (%2C, %20)
        const percentDataURI = 'data:text/plain,hello%2C%20world';
        const percentArr = util.dataURItoUint8Array(percentDataURI);
        const percentStr = String.fromCharCode.apply(null, percentArr);
        expect(percentStr).to.equal('hello, world');
        expect(percentArr.length).to.equal(12);

        // Percent escapes decoded directly to raw bytes without UTF-8 character conversion
        const octetURI1 = 'data:application/octet-stream,%C3%A9';
        const octetArr1 = util.dataURItoUint8Array(octetURI1);
        expect(Array.from(octetArr1)).to.deep.equal([195, 169]);

        const octetURI2 = 'data:application/octet-stream,%C3%A9%FF';
        const octetArr2 = util.dataURItoUint8Array(octetURI2);
        expect(Array.from(octetArr2)).to.deep.equal([195, 169, 255]);

        // Invalid or empty inputs should return empty Uint8Array without throwing
        expect(util.dataURItoUint8Array('')).to.be.instanceOf(Uint8Array);
        expect(util.dataURItoUint8Array('').length).to.equal(0);
        expect(util.dataURItoUint8Array('not-a-data-uri').length).to.equal(0);
        expect(util.dataURItoUint8Array(null).length).to.equal(0);
        expect(util.dataURItoUint8Array(undefined).length).to.equal(0);

        // Malformed percent encoding should not throw
        const malformedDataURI = 'data:text/plain,%E0%A4';
        expect(() => util.dataURItoUint8Array(malformedDataURI)).to.not.throw();
        expect(util.dataURItoUint8Array(malformedDataURI)).to.be.instanceOf(Uint8Array);
    });

    it('Escape HTML-significant characters and handle empty input', function () {
        expect(util.escapeHtml('Tom & Jerry <b>"quoted"</b> l\'amore')).to.equal('Tom &amp; Jerry &lt;b&gt;&quot;quoted&quot;&lt;/b&gt; l&#39;amore');
        // An existing entity must be escaped once only, so it is displayed literally rather than garbled
        expect(util.escapeHtml('&lt;')).to.equal('&amp;lt;');
        expect(util.escapeHtml('A/Paris.html')).to.equal('A/Paris.html');
        expect(util.escapeHtml(404)).to.equal('404');
        expect(util.escapeHtml(null)).to.equal('');
        expect(util.escapeHtml(undefined)).to.equal('');
    });

    it('binarySearch returns a Promise resolving to null or begin when end <= begin', function () {
        const query = function () { return Promise.resolve(0); };
        return Promise.all([
            util.binarySearch(0, 0, query).then(function (r) { expect(r).to.equal(null); }),
            util.binarySearch(7, 7, query, true).then(function (r) { expect(r).to.equal(7); }),
            util.binarySearch(10, 4, query, true).then(function (r) { expect(r).to.equal(10); })
        ]);
    });

    it('Distinguish file-access errors from other errors and explain them appropriately', function () {
        const accessErrors = [
            new DOMException('A requested file or directory could not be found', 'NotFoundError'),
            new DOMException('The requested file could not be read', 'NotReadableError'),
            new DOMException('The request is not allowed', 'NoModificationAllowedError'),
            Object.assign(new Error('no such file or directory'), { code: 'ENOENT' }),
            Object.assign(new Error('permission denied'), { code: 'EACCES' }),
            Object.assign(new Error('operation not permitted'), { code: 'EPERM' })
        ];
        accessErrors.forEach(err => {
            expect(uiUtil.isFileAccessError(err), err.name + ' ' + (err.code || '')).to.be.true;
        });
        [new Error('Unexpected end of data'), new RangeError('Offset is outside the bounds of the DataView'),
            new DOMException('Aborted', 'AbortError'), 'some error', null, undefined].forEach(err => {
            expect(uiUtil.isFileAccessError(err), String(err)).to.be.false;
        });

        // An OS denial of access points the user to permissions, while a missing file asks the user to pick it again
        const denied = uiUtil.fileAccessErrorMessage(new DOMException('The requested file could not be read', 'NotReadableError'));
        expect(denied).to.contain('refused access');
        expect(denied).to.not.contain('could not find your archive');
        const missing = uiUtil.fileAccessErrorMessage(new DOMException('A requested file or directory could not be found', 'NotFoundError'));
        expect(missing).to.contain('could not find your archive');
        expect(missing).to.not.contain('refused access');

        // The system error text (which may contain a file path) is included, escaped
        const withPath = uiUtil.fileAccessErrorMessage(Object.assign(new Error("ENOENT: no such file, open 'C:\\Archives & <ZIMs>\\wiki.zim'"), { code: 'ENOENT' }));
        expect(withPath).to.contain('C:\\Archives &amp; &lt;ZIMs&gt;\\wiki.zim');
        expect(withPath).to.not.contain('<ZIMs>');
    });

    it('Set the window title to the article title, following changes until the next article loads', async function () {
        // The tests run on http://localhost, which is browser context
        const articleDoc = document.implementation.createHTMLDocument('Ray Charles');
        uiUtil.setWindowTitle(articleDoc);
        expect(document.title).to.equal('Ray Charles - Kiwix');
        articleDoc.title = 'Georgia on My Mind';
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(document.title).to.equal('Georgia on My Mind - Kiwix');
        uiUtil.setWindowTitle(document.implementation.createHTMLDocument(''));
        expect(document.title).to.equal('Kiwix');
        articleDoc.title = 'Stale';
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(document.title).to.equal('Kiwix');
        uiUtil.setWindowTitle(null);
        expect(document.title).to.equal('Kiwix');
    });

    it('Set the window title only in browser context', async function () {
        const realWindow = globalThis.window;
        const contexts = [
            { protocol: 'https:', browser: true },
            { protocol: 'moz-extension:', browser: true },
            { protocol: 'chrome-extension:', browser: true },
            { protocol: 'app:', browser: false }, // Firefox OS
            { protocol: 'file:', browser: false }, // Ubuntu Touch
            { protocol: 'https:', standalone: true, browser: false } // Installed PWA
        ];
        try {
            for (const { protocol, standalone, browser } of contexts) {
                const articleDoc = document.implementation.createHTMLDocument('Ray Charles');
                document.title = 'Kiwix';
                globalThis.window = { location: { protocol }, matchMedia: query => ({ matches: !!standalone && /display-mode: standalone/.test(query) }) };
                uiUtil.setWindowTitle(articleDoc);
                globalThis.window = realWindow;
                expect(document.title, protocol).to.equal(browser ? 'Ray Charles - Kiwix' : 'Kiwix');
                // Changes to the article's title are followed only in browser context
                articleDoc.title = 'Changed';
                await new Promise(resolve => setTimeout(resolve, 0));
                expect(document.title, protocol).to.equal(browser ? 'Changed - Kiwix' : 'Kiwix');
            }
        } finally {
            globalThis.window = realWindow;
            uiUtil.setWindowTitle(null);
        }
    });

    it('Show search result titles as text, not as HTML', function () {
        const entry = (title, url, snippet) => ({
            title: title,
            snippet: snippet,
            toStringId: () => 'C|' + url + '|' + title,
            getTitleOrUrl: () => title || url
        });
        // Real title from langdev.stackexchange.com_en_all_2026-10.zim [kiwix-js #1610]
        const langdev = 'In HTML5, why does the `<source>` tag use the `src` attribute in `<video>` and `<audio>` elements, but it uses the `srcset` in a `<picture>` element?';
        const entries = [
            entry(langdev, 'questions/4222'),
            entry('Probe <img src=x onerror="window.titleProbe=1">', 'probe', 'a <b>snippet</b>'),
            entry('Tom &amp; Jerry', 'tom'),
            entry('', 'questions/no-title'),
            entry('Not listed', 'not-listed')
        ];
        const fragment = uiUtil.createArticleListLinks(entries, 4);
        const links = fragment.querySelectorAll('a');
        expect(links.length).to.equal(4);
        expect(links[0].textContent).to.equal(langdev);
        expect(links[0].querySelectorAll('*').length).to.equal(0);
        expect(links[0].getAttribute('dirEntryId')).to.equal(encodeURIComponent('C|questions/4222|' + langdev));
        expect(links[0].getAttribute('href')).to.equal('#');
        expect(links[0].getAttribute('role')).to.equal('option');
        expect(links[0].className).to.equal('list-group-item hover');
        expect(links[1].className).to.equal('list-group-item');
        // An entry with a snippet has its title in bold, still as text
        expect(links[1].children.length).to.equal(1);
        expect(links[1].children[0].tagName).to.equal('STRONG');
        expect(links[1].children[0].textContent).to.equal('Probe <img src=x onerror="window.titleProbe=1">');
        expect(links[1].querySelector('img')).to.be.null;
        // An entity in a title is shown as typed, not decoded
        expect(links[2].textContent).to.equal('Tom &amp; Jerry');
        // An entry without a title falls back to its url
        expect(links[3].textContent).to.equal('questions/no-title');
    });
});

describe('systemAlert keyboard handling (#1649)', function () {
    let modal;

    before(async function () {
        const html = await fs.readFile(join(__dirname, '../../../www/index.html'), 'utf8');
        modal = new window.DOMParser().parseFromString(html, 'text/html').getElementById('alertModal');
        document.body.appendChild(modal);
    });

    after(function () {
        modal.remove();
    });

    it('ignores the Enter that opened a confirmation but accepts a fresh press', async function () {
        const result = uiUtil.systemAlert('Reset the app?', 'Warning', true);
        // The opening keydown was on the trigger. Only repeats and the keyup reach the dialog.
        modal.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
        modal.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'Enter' }));
        expect(modal.classList.contains('show')).to.be.true;
        modal.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
        expect(await result).to.be.true;
    });

    it('leaves Enter on a focused button to the browser and lets Escape cancel', async function () {
        const result = uiUtil.systemAlert('Open this link?', 'External link', true);
        const cancel = document.getElementById('declineConfirm');
        cancel.focus();
        // jsdom does not perform the native button click. Verify the dialog leaves it to the browser.
        const enter = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        cancel.dispatchEvent(enter);
        expect(enter.defaultPrevented).to.be.false;
        expect(modal.classList.contains('show')).to.be.true;
        cancel.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(await result).to.be.false;
    });

    it('keeps an alert open on the opening keyup and dismisses it on a new Enter', async function () {
        const result = uiUtil.systemAlert('Message');
        modal.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'Enter' }));
        expect(modal.classList.contains('show')).to.be.true;
        modal.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
        expect(await result).to.be.false;
    });
});

describe('ZIM initialization', function () {
    it('Set archive as ready', function () {
        expect(localZimArchive.isReady()).to.be.true;
    });

    it('Prevents retired archives from accessing the current libzim worker', async function () {
    const originalWorker = globalThis.Worker;
    const originalMode = params.libzimMode;
    const ports = [];

    globalThis.Worker = class {
        postMessage (message, transfer) {
            const port = transfer[0];
            ports.push(port);

            // Deliberately leave initialization pending
            if (message.action !== 'init') {
                port.postMessage({ results: [] });
            }
        }

        terminate () {}
    };

    params.libzimMode = 'wasm';

    const loadArchive = files => new Promise((resolve, reject) => {
        new zimArchive.ZIMArchive(files, null, resolve, reject);
    });

    try {
        const tonedear = await readFileAsBlob(
            join(__dirname, '../../zims/tonedear/tonedear.com_en_2024-09.zim'),
            'tonedear.com_en_2024-09.zim'
        );

        const gutenberg = await readFileAsBlob(
            join(__dirname, '../../zims/gutenberg-ro/gutenberg_ro_all_2023-08.zim'),
            'gutenberg_ro_all_2023-08.zim'
        );

        const oldArchive = await loadArchive([tonedear]);
        const currentArchive = await loadArchive([gutenberg]);

        expect(params.searchProvider).to.equal('title');

        const outcome = await oldArchive.callLibzimWorker({
            action: 'search',
            text: 'chord'
        }).then(
            () => 'resolved',
            error => error.name
        );

        expect(outcome).to.equal('AbortError');

        const response = await currentArchive.callLibzimWorker({
            action: 'search',
            text: 'test'
        });

        expect(response.results).to.deep.equal([]);

        await loadArchive(zimArchiveFiles);

        expect(params.searchProvider).to.equal('title: no_fulltext');
    } finally {
        ports.forEach(port => port.close());
        globalThis.Worker = originalWorker;
        params.libzimMode = originalMode;
    }
    });

    it('Settles pending libzim requests when switching archives', async function () {
    const originalWorker = globalThis.Worker;
    const originalMode = params.libzimMode;
    const ports = [];

    globalThis.Worker = class {
        postMessage (message, transfer) {
            const port = transfer[0];
            ports.push(port);

            if (message.action === 'init') {
                port.postMessage({});
            }
            // Deliberately leave search requests pending
        }

        terminate () {}
    };

    params.libzimMode = 'wasm';

    const loadArchive = files => new Promise((resolve, reject) => {
        new zimArchive.ZIMArchive(files, null, resolve, reject);
    });

    try {
        const tonedear = await readFileAsBlob(
            join(__dirname, '../../zims/tonedear/tonedear.com_en_2024-09.zim'),
            'tonedear.com_en_2024-09.zim'
        );

        const archive = await loadArchive([tonedear]);

        const pendingRequest = archive.callLibzimWorker({
            action: 'search',
            text: 'chord',
            numResults: 5
        }).then(
            () => 'resolved',
            error => error.name
        );

        await loadArchive(zimArchiveFiles);

        const outcome = await Promise.race([
            pendingRequest,
            new Promise(resolve => {
                setTimeout(() => resolve('pending'), 100);
            })
        ]);

        expect(outcome).to.equal('AbortError');
    } finally {
        ports.forEach(port => port.close());
        globalThis.Worker = originalWorker;
        params.libzimMode = originalMode;
    }
    });

    it('Releases previous libzim workers when switching archives', async function () {
    const originalWorker = globalThis.Worker;
    const originalMode = params.libzimMode;
    const workers = new Set();

    globalThis.Worker = class {
        constructor () {
            workers.add(this);
        }

        terminate () {
            workers.delete(this);
        }
    };

    const workerCall = sinon.stub(
        zimArchive.ZIMArchive.prototype,
        'callLibzimWorker'
    ).resolves({});

    params.libzimMode = 'wasm';

    const loadArchive = files => new Promise((resolve, reject) => {
        new zimArchive.ZIMArchive(files, null, resolve, reject);
    });

    try {
        const tonedear = await readFileAsBlob(
            join(__dirname, '../../zims/tonedear/tonedear.com_en_2024-09.zim'),
            'tonedear.com_en_2024-09.zim'
        );

        const gutenberg = await readFileAsBlob(
            join(__dirname, '../../zims/gutenberg-ro/gutenberg_ro_all_2023-08.zim'),
            'gutenberg_ro_all_2023-08.zim'
        );

        await loadArchive([tonedear]);
        const initialCount = workers.size;

        await loadArchive([gutenberg]);
        const switchedCount = workers.size;

        await loadArchive(zimArchiveFiles);
        const unindexedCount = workers.size;

        expect([
            initialCount,
            switchedCount,
            unindexedCount
        ]).to.deep.equal([1, 1, 0]);
    } finally {
        workerCall.restore();
        globalThis.Worker = originalWorker;
        params.libzimMode = originalMode;
    }
    });
    it('_readSplitSlice returns a Uint8Array on empty and non-empty slices', async function () {
        const emptySlice = await localZimArchive.file._readSplitSlice(0, 0);
        expect(emptySlice).to.be.instanceOf(Uint8Array);
        expect(emptySlice.length).to.equal(0);
        expect(typeof emptySlice.subarray).to.equal('function');

        const nonRangeSlice = await localZimArchive.file._readSplitSlice(100000000000, 100000000000);
        expect(nonRangeSlice).to.be.instanceOf(Uint8Array);
        expect(nonRangeSlice.length).to.equal(0);

        const regularSlice = await localZimArchive.file._readSplitSlice(0, 4);
        expect(regularSlice).to.be.instanceOf(Uint8Array);
        expect(regularSlice.length).to.equal(4);
    });
});

describe('ZIM metadata', function () {
    it('Read ZIM language', async function () {
        const language = await new Promise(resolve => {
            localZimArchive.getMetadata('Language', resolve);
        });
        expect(language).to.equal('eng');
    });

    it('Handle missing metadata', async function () {
        const result = await new Promise(resolve => {
            localZimArchive.getMetadata('zzz', resolve);
        });
        expect(result).to.be.undefined;
    });
});

describe('ZIM directory entry search and read', function () {
    it('DirEntry.fromStringId "A Fool for You"', async function () {
        const aFoolForYouDirEntry = zimDirEntry.DirEntry.fromStringId(
            localZimArchive.file,
            '5856|7|A|0|2|A_Fool_for_You.html|A Fool for You|false|undefined'
        );

        const htmlArticle = await new Promise(resolve => {
            localZimArchive.readUtf8File(aFoolForYouDirEntry, (_, article) => resolve(article));
        });

        expect(htmlArticle).to.have.length.above(0);
        const normalizedArticle = htmlArticle.replace(/[\r\n]/g, ' ');
        expect(normalizedArticle).to.match(/^.*<h1[^>]*>A Fool for You<\/h1>/);
    });

    it('FindDirEntriesWithPrefix "A"', async function () {
        const dirEntryList = await new Promise(resolve => {
            localZimArchive.findDirEntriesWithPrefix({ prefix: 'A', size: 5 }, resolve, true);
        });

        expect(dirEntryList).to.have.length(5);
        expect(dirEntryList[0].getTitleOrUrl()).to.equal('A Fool for You');
    });

    it('FindDirEntriesWithPrefix "a"', async function () {
        const dirEntryList = await new Promise(resolve => {
            localZimArchive.findDirEntriesWithPrefix({ prefix: 'a', size: 5 }, resolve, true);
        });

        expect(dirEntryList).to.have.length(5);
        expect(dirEntryList[0].getTitleOrUrl()).to.equal('A Fool for You');
    });

    it('FindDirEntriesWithPrefix "blues brothers"', async function () {
        const dirEntryList = await new Promise(resolve => {
            localZimArchive.findDirEntriesWithPrefix({ prefix: 'blues brothers', size: 5 }, resolve, true);
        });

        expect(dirEntryList).to.have.length(3);
        expect(dirEntryList[0].getTitleOrUrl()).to.equal('Blues Brothers (film)');
    });

    it('FindDirEntriesWithPrefix ignores leading whitespace in " \\tblues brothers"', async function () {
        const dirEntryList = await new Promise(resolve => {
            localZimArchive.findDirEntriesWithPrefix({ prefix: ' \tblues brothers', size: 5 }, resolve, true);
        });

        expect(dirEntryList).to.have.length(3);
        expect(dirEntryList[0].getTitleOrUrl()).to.equal('Blues Brothers (film)');
    });

    it('Redirect article "(The Night Time Is) The Right Time" to "Night Time Is the Right Time"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('A/(The_Night_Time_Is)_The_Right_Time.html');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.isRedirect()).to.be.true;
        expect(dirEntry.getTitleOrUrl()).to.equal('(The Night Time Is) The Right Time');

        const resolvedDirEntry = await new Promise(resolve => {
            localZimArchive.resolveRedirect(dirEntry, resolve);
        });

        expect(resolvedDirEntry).to.not.be.null;
        expect(resolvedDirEntry.isRedirect()).to.be.false;
        expect(resolvedDirEntry.getTitleOrUrl()).to.equal('Night Time Is the Right Time');
    });

    it('Redirect article "Raelettes"  to "The Raelettes"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('A/Raelettes.html');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.isRedirect()).to.be.true;
        expect(dirEntry.getTitleOrUrl()).to.equal('Raelettes');

        const resolvedDirEntry = await new Promise(resolve => {
            localZimArchive.resolveRedirect(dirEntry, resolve);
        });

        expect(resolvedDirEntry).to.not.be.null;
        expect(resolvedDirEntry.isRedirect()).to.be.false;
        expect(resolvedDirEntry.getTitleOrUrl()).to.equal('The Raelettes');
    });

    it('Redirect article "Bein Green" to "Bein\' Green"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('A/Bein_Green.html');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.isRedirect()).to.be.true;
        expect(dirEntry.getTitleOrUrl()).to.equal('Bein Green');

        const resolvedDirEntry = await new Promise(resolve => {
            localZimArchive.resolveRedirect(dirEntry, resolve);
        });

        expect(resolvedDirEntry).to.not.be.null;
        expect(resolvedDirEntry.isRedirect()).to.be.false;
        expect(resolvedDirEntry.getTitleOrUrl()).to.equal("Bein' Green");
    });

    it('Redirect article "America, the Beautiful" to "America the Beautiful"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('A/America,_the_Beautiful.html');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.isRedirect()).to.be.true;
        expect(dirEntry.getTitleOrUrl()).to.equal('America, the Beautiful');

        const resolvedDirEntry = await new Promise(resolve => {
            localZimArchive.resolveRedirect(dirEntry, resolve);
        });

        expect(resolvedDirEntry).to.not.be.null;
        expect(resolvedDirEntry.isRedirect()).to.be.false;
        expect(resolvedDirEntry.getTitleOrUrl()).to.equal('America the Beautiful');
    });

    it('Load image "m/RayCharles_AManAndHisSoul.jpg"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('I/m/RayCharles_AManAndHisSoul.jpg');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.namespace + '/' + dirEntry.url).to.equal('I/m/RayCharles_AManAndHisSoul.jpg');
        expect(dirEntry.getMimetype()).to.equal('image/jpeg');

        const data = await new Promise(resolve => {
            localZimArchive.readBinaryFile(dirEntry, (_, data) => resolve(data));
        });

        expect(data.length).to.equal(4951);
        const beginning = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1]);
        expect(data.slice(0, beginning.length).toString()).to.equal(beginning.toString());
    });

    it('Load stylesheet "-/s/style.css"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('-/s/style.css');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.namespace + '/' + dirEntry.url).to.equal('-/s/style.css');
        expect(dirEntry.getMimetype()).to.equal('text/css');

        const data = await new Promise(resolve => {
            localZimArchive.readBinaryFile(dirEntry, (_, data) => resolve(data));
        });

        expect(data.length).to.equal(104495);
        const parsedData = utf8.parse(data);
        const beginning = '\n/* start http://en.wikipedia.org/w/load.php?debug=false&lang=en&modules=site&only=styles&skin=vector';
        expect(parsedData.slice(0, beginning.length)).to.equal(beginning);
    });

    it('Load javascript "-/j/local.js"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('-/j/local.js');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.namespace + '/' + dirEntry.url).to.equal('-/j/local.js');
        expect(dirEntry.getMimetype()).to.equal('application/javascript');

        const data = await new Promise(resolve => {
            localZimArchive.readBinaryFile(dirEntry, (_, data) => resolve(data));
        });

        expect(data.length).to.equal(41);
        const parsedData = utf8.parse(data);
        const beginning = 'console.log( "mw.loader';
        expect(parsedData.slice(0, beginning.length)).to.equal(beginning);
    });

    it('Load split article "A/Ray_Charles.html"', async function () {
        const dirEntry = await localZimArchive.getDirEntryByPath('A/Ray_Charles.html');
        expect(dirEntry).to.not.be.null;
        expect(dirEntry.namespace + '/' + dirEntry.url).to.equal('A/Ray_Charles.html');
        expect(dirEntry.getMimetype()).to.equal('text/html');

        const article = await new Promise(resolve => {
            localZimArchive.readUtf8File(dirEntry, (_, article) => resolve(article));
        });

        expect(dirEntry.getTitleOrUrl()).to.equal('Ray Charles');
        expect(article.length).to.equal(157186);
        expect(article.indexOf('the only true genius in show business')).to.equal(5535);
        expect(article.indexOf('Random Access Memories')).to.equal(154107);
    });
});

describe('Zim random and main articles', function () {
    it('Find a random article', async function () {
        const dirEntry = await new Promise(resolve => {
            localZimArchive.getRandomDirEntry(resolve);
        });

        expect(dirEntry).to.not.be.null;
        expect(dirEntry.getTitleOrUrl()).to.not.be.null;
    });

    it('Find the main article', async function () {
        const dirEntry = await new Promise(resolve => {
            localZimArchive.getMainPageDirEntry(resolve);
        });

        expect(dirEntry).to.not.be.null;
        expect(dirEntry.getTitleOrUrl()).to.equal('Summary');
    });

    it('getMainPageDirEntry returns null when archive has no main page (0xffffffff)', async function () {
        const originalMainPage = localZimArchive.file.mainPage;
        localZimArchive.file.mainPage = 0xffffffff;
        try {
            const dirEntry = await new Promise(resolve => {
                localZimArchive.getMainPageDirEntry(resolve);
            });
            expect(dirEntry).to.be.null;
        } finally {
            localZimArchive.file.mainPage = originalMainPage;
        }
    });

    it('getMainPageDirEntry returns null when main page index equals entryCount', async function () {
        const originalMainPage = localZimArchive.file.mainPage;
        localZimArchive.file.mainPage = localZimArchive.file.entryCount;
        try {
            const dirEntry = await new Promise(resolve => {
                localZimArchive.getMainPageDirEntry(resolve);
            });
            expect(dirEntry).to.be.null;
        } finally {
            localZimArchive.file.mainPage = originalMainPage;
        }
    });
});
