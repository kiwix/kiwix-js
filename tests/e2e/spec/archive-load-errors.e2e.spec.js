import assert from 'assert';

/* global describe, it, before, after, process */

const port = process.env.BROWSERSTACK_LOCAL_IDENTIFIER ? '8099' : '8080';
const appUrl = 'http://localhost:' + port + '/dist/www/index.html';

/**
 * Checks the error dialogue and retry path through the archive dropdown.
 * File reads fail deterministically, without depending on OS permissions.
 * @param {WebDriver} driver Selenium WebDriver object
 * @param {Array<String>} modes Modes to test
 * @param {boolean} keepDriver Whether to leave the driver open for other suites
 */
function runTests (driver, modes, keepDriver) {
    modes.forEach(function (mode) {
        describe('Archive load errors [' + mode + ' mode]', function () {
            this.timeout(30000);

            before(async function () {
                await driver.get(appUrl + '?contentInjectionMode=' + mode + '&noPrompts=true&defaultModeChangeAlertDisplayed=true');
                await driver.wait(() => driver.executeScript('return typeof window.setLocalArchiveFromFileSelect === "function";'), 10000);
                const supportsArrayBuffer = await driver.executeScript('return "arrayBuffer" in Blob.prototype;');
                if (!supportsArrayBuffer) this.skip();
            });

            ['NotReadableError', 'Error'].forEach(function (errorName) {
                it('Allows retrying the dropdown after ' + errorName, async function () {
                    const previousState = await driver.executeScript(`
                        var input = document.getElementById('archiveFiles');
                        var select = document.getElementById('archiveList');
                        var previousState = { fileSystemApi: params.isFileSystemApiSupported, options: select.innerHTML, value: select.value };
                        var err = new Error('Cannot read <archive>');
                        err.name = arguments[0];
                        var file = { name: 'broken.zim', size: 1024, lastModified: 0,
                            slice: function () { return { arrayBuffer: function () { return Promise.reject(err); } }; } };
                        Object.defineProperty(input, 'files', { configurable: true, value: [file] });
                        params.isFileSystemApiSupported = false;
                        select.innerHTML = '<option value="broken.zim">broken.zim</option>';
                        return previousState;
                    `, errorName);

                    try {
                        let firstMessage;
                        for (let attempt = 0; attempt < 2; attempt++) {
                            await driver.executeScript('document.getElementById("archiveList").click();');
                            await driver.wait(() => driver.executeScript('return document.getElementById("alertModal").style.display === "block";'), 5000,
                                'Selecting the archive again should show its error');
                            const dialogue = await driver.executeScript(`
                                return { title: document.getElementById('modalLabel').textContent,
                                    message: document.getElementById('modalText').textContent };
                            `);
                            assert.strictEqual(dialogue.title, 'Error reading archive file(s)');
                            if (errorName === 'NotReadableError') {
                                assert.match(dialogue.message, /The browser was refused access to your archive by the operating system/);
                                assert.match(dialogue.message, /\[System error message: Cannot read <archive>\]/);
                            } else {
                                assert.strictEqual(dialogue.message, 'Error reading ZIM file broken.zim\u00a0: Cannot read <archive>');
                            }
                            if (attempt === 0) firstMessage = dialogue.message;
                            else assert.strictEqual(dialogue.message, firstMessage);
                            await driver.executeScript('document.getElementById("closeMessage").click();');
                            await driver.wait(() => driver.executeScript('return document.getElementById("alertModal").style.display !== "block";'), 5000);
                        }
                    } finally {
                        await driver.executeScript(`
                            delete document.getElementById('archiveFiles').files;
                            params.isFileSystemApiSupported = arguments[0].fileSystemApi;
                            document.getElementById('archiveList').innerHTML = arguments[0].options;
                            document.getElementById('archiveList').value = arguments[0].value;
                        `, previousState);
                    }
                });
            });

            // A file that reads perfectly well but is not a usable archive used to load with no error at all, and
            // the app then showed its "archive loaded" state with nothing in it [kiwix-js #1536]
            [
                {
                    name: 'is not a ZIM archive',
                    fileName: 'notazim.zim',
                    // The bytes of a text file, which used to be read as though they were a ZIM header
                    header: 'return new TextEncoder().encode("not a zim\\n".repeat(8)).buffer;',
                    expected: /this file does not begin with the ZIM magic number/
                },
                {
                    name: 'is a truncated ZIM archive',
                    fileName: 'truncated.zim',
                    // A genuine ZIM header, declaring an archive far larger than the bytes that follow it
                    header: `
                        var header = new Uint8Array(80);
                        header.set([0x5A, 0x49, 0x4D, 0x04], 0); // The ZIM magic number, little-endian
                        var checksumPos = 5000000;
                        for (var i = 0; i < 8; i++) {
                            header[72 + i] = Math.floor(checksumPos / Math.pow(256, i)) & 0xff;
                        }
                        return header.buffer;
                    `,
                    expected: /this archive is incomplete: its header says it should be 5000016 bytes long, but only 1024 bytes are present/
                }
            ].forEach(function (testCase) {
                it('Reports an error when the picked file ' + testCase.name, async function () {
                    const previousState = await driver.executeScript(`
                        var input = document.getElementById('archiveFiles');
                        var select = document.getElementById('archiveList');
                        var previousState = { fileSystemApi: params.isFileSystemApiSupported, options: select.innerHTML, value: select.value };
                        var buffer = (function () { ${testCase.header} })();
                        var file = { name: arguments[0], size: 1024, lastModified: 0,
                            slice: function () { return { arrayBuffer: function () { return Promise.resolve(buffer); } }; } };
                        Object.defineProperty(input, 'files', { configurable: true, value: [file] });
                        params.isFileSystemApiSupported = false;
                        select.innerHTML = '<option value="' + arguments[0] + '">' + arguments[0] + '</option>';
                        return previousState;
                    `, testCase.fileName);

                    try {
                        await driver.executeScript('document.getElementById("archiveList").click();');
                        await driver.wait(() => driver.executeScript('return document.getElementById("alertModal").style.display === "block";'), 5000,
                            'Picking a file that is not a usable archive should show an error');
                        const dialogue = await driver.executeScript(`
                            return { title: document.getElementById('modalLabel').textContent,
                                message: document.getElementById('modalText').textContent };
                        `);
                        assert.strictEqual(dialogue.title, 'Error reading archive file(s)');
                        assert.match(dialogue.message, new RegExp('Error reading ZIM file ' + testCase.fileName));
                        assert.match(dialogue.message, testCase.expected);
                        await driver.executeScript('document.getElementById("closeMessage").click();');
                        await driver.wait(() => driver.executeScript('return document.getElementById("alertModal").style.display !== "block";'), 5000);
                    } finally {
                        await driver.executeScript(`
                            delete document.getElementById('archiveFiles').files;
                            params.isFileSystemApiSupported = arguments[0].fileSystemApi;
                            document.getElementById('archiveList').innerHTML = arguments[0].options;
                            document.getElementById('archiveList').value = arguments[0].value;
                        `, previousState);
                    }
                });
            });

            after(async function () {
                if (mode === modes[modes.length - 1] && !keepDriver) await driver.quit();
            });
        });
    });
}

export default { runTests: runTests };
