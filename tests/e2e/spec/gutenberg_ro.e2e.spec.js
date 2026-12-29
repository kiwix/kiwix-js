/**
 * legacy-ray_charles.e2e.spec.js : End-to-end tests implemented with Selenium WebDriver and Mocha
 *
 * Copyright 2023 Jaifroid, Rishabhg71 and contributors
 * Licence GPL v3:
 *
 * This file is part of Kiwix.
 *
 * Kiwix is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Kiwix is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Kiwix (file LICENSE-GPLv3.txt).  If not, see <http://www.gnu.org/licenses/>
 */

// eslint-disable-next-line no-unused-vars
import { By, Key, until, WebDriver, Select } from 'selenium-webdriver';
import assert from 'assert';
import paths from '../paths.js';
import waitInArticleFrame from '../article-frame.js';
import fs from 'fs';

/* global describe, it, process */
/* eslint-disable no-unused-vars */

// Get the BrowserStack environment variable
const BROWSERSTACK = !!process.env.BROWSERSTACK_LOCAL_IDENTIFIER;
// DEV: For local testing, use line below instead
// const BROWSERSTACK = true;

const port = BROWSERSTACK ? '8099' : '8080';
const gutenbergRoBaseFile = BROWSERSTACK ? '/tests/zims/gutenberg-ro/gutenberg_ro_all_2023-08.zim' : paths.gutenbergRoBaseFile

/**
 *  Run the tests
 * @param {WebDriver} driver Selenium WebDriver object
 * @param {Array} modes Array of modes to run the tests in
 * @param {boolean} keepDriver Whether to keep the driver open after the tests have run
 * @returns {Promise<void>}  A Promise for the completion of the tests
*/
function runTests (driver, modes, keepDriver) {
    let browserName, browserVersion;
    driver.getCapabilities().then(function (caps) {
        browserName = caps.get('browserName');
        browserVersion = caps.get('browserVersion');
        console.log('\nRunning Gutenberg RO tests on: ' + browserName + ' ' + browserVersion);
    });

    // Set the implicit wait to 3 seconds
    driver.manage().setTimeouts({ implicit: 3000 });

    // Perform app reset before running tests if we are not running CI (this is a convenience for local testers)
    if (!process.env.CI) {
        describe('Reset app', function () {
            this.timeout(60000);
            this.slow(10000);
            it('Click the app reset button and accept warning', async function () {
                await driver.get('http://localhost:' + port + '/dist/www/index.html');
                // Pause for 1.3 seconds to allow the app to load
                await driver.sleep(1300);
                // Accept any alert dialogue box on opening, e.g. for browsers that do not support the ServiceWorker API
                try {
                    const activeAlertModal = await driver.findElement(By.css('.modal[style*="display: block"]'));
                    if (activeAlertModal) {
                        // console.log('Found active alert modal');
                        const approveButton = await driver.findElement(By.id('approveConfirm'));
                        await approveButton.click();
                    }
                } catch (e) {
                    // Do nothing
                }
                const resetButton = await driver.findElement(By.id('btnReset'));
                await resetButton.click();
                // Check for and click any approve button in subsequent dialogue box
                // E.g. on IE11, a "ServiceWorker unsppoerted" alert will appear
                try {
                    const activeAlertModal = await driver.findElement(By.css('.modal[style*="display: block"]'));
                    if (activeAlertModal) {
                        // console.log('Found active alert modal');
                        const approveButton = await driver.findElement(By.id('approveConfirm'));
                        await approveButton.click();
                    }
                } catch (e) {
                    // Do nothing
                }
            });
        });
    }

    // Run in both jquery and serviceworker modes by default
    if (!modes) {
        modes = ['jquery', 'serviceworker'];
    }

    modes.forEach(function (mode) {
        // SW mode tests will need to be skipped if the browser does not support the SW API
        let serviceWorkerAPI = true;
        const isJqueryMode = mode === 'jquery';
        describe('Gutenberg_ro test [ZSTD compression] ' + (mode === 'jquery' ? '[JQuery mode]' : mode === 'serviceworker' ? '[SW mode]' : ''), async function () {
            this.timeout(60000);
            this.slow(10000);
            // Run tests twice, once in serviceworker mode and once in jquery mode
            it('Load Kiwix JS and check title', async function () {
                await driver.get('http://localhost:' + port + '/dist/www/index.html?noPrompts=true');
                // Pause for 1.3 seconds to allow the app to load
                await driver.sleep(1300);
                // Issue a reload to ensure that the app is in the correct mode
                await driver.navigate().refresh();
                // Pause for 800 milliseconds to allow the app to reload
                await driver.sleep(800);
                const title = await driver.getTitle();
                assert.equal('Kiwix', title);
            });

            // Switch to the requested contentInjectionMode
            it('Switch to ' + mode + ' mode', async function () {
                const modeSelector = await driver.wait(until.elementLocated(By.id(mode + 'ModeRadio')));
                // Scroll the element into view so that it can be clicked
                await driver.wait(async function () {
                    const elementIsVisible = await driver.executeScript('var el=arguments[0]; el.scrollIntoView(true); setTimeout(function () {el.click();}, 50); return el.offsetParent;', modeSelector);
                    return elementIsVisible;
                }, 5000);
                // Pause for 1.3 seconds to allow app to reload
                await driver.sleep(1300);
                // Check for and click any approve button in dialogue box
                try {
                    const activeAlertModal = await driver.findElement(By.css('.modal[style*="display: block"]'));
                    if (activeAlertModal) {
                        // Check if ServiceWorker mode API is supported
                        serviceWorkerAPI = await driver.findElement(By.id('modalLabel')).getText().then(function (alertText) {
                            return !/ServiceWorker\sAPI\snot\savailable/i.test(alertText);
                        });
                    }
                    const approveButton = await driver.wait(until.elementLocated(By.id('approveConfirm')));
                    await approveButton.click();
                } catch (e) {
                    // Do nothing
                }
                if (mode === 'jquery' || serviceWorkerAPI) {
                    // Wait until the mode has switched
                    await driver.sleep(2000);
                    let serviceWorkerStatus = await driver.findElement(By.id('serviceWorkerStatus')).getText();
                    try {
                        if (mode === 'serviceworker') {
                            assert.ok(true, /and\sregistered/i.test(serviceWorkerStatus));
                        } else {
                            assert.ok(true, /not\sregistered|unavailable/i.test(serviceWorkerStatus));
                        }
                    } catch (e) {
                        if (!~modes.indexOf('serviceworker')) {
                            // We can't switch to serviceworker mode if it is not being tested, so we should fail the test
                            throw e;
                        }
                        // We failed to switch modes, so let's try switching back and switching to this mode again
                        console.log('\x1b[33m%s\x1b[0m', '      Failed to switch to ' + mode + ' mode, trying again...');
                        let otherModeSelector;
                        await driver.wait(async function () {
                            otherModeSelector = await driver.findElement(By.id(mode === 'jquery' ? 'serviceworkerModeRadio' : 'jqueryModeRadio'));
                        }, 5000);
                        // Click the other mode selector
                        await otherModeSelector.click();
                        // Wait until the mode has switched
                        await driver.sleep(330);
                        // Click the mode selector again
                        await modeSelector.click();
                        // Wait until the mode has switched
                        await driver.sleep(330);
                        serviceWorkerStatus = await driver.findElement(By.id('serviceWorkerStatus')).getText();
                        if (mode === 'serviceworker') {
                            assert.equal(true, /and\sregistered/i.test(serviceWorkerStatus));
                        } else {
                            assert.equal(true, /not\sregistered|unavailable/i.test(serviceWorkerStatus));
                        }
                    }
                } else {
                    // Skip remaining SW mode tests if the browser does not support the SW API
                    console.log('\x1b[33m%s\x1b[0m', '      Skipping SW mode tests because browser does not support API');
                    if (!keepDriver) await driver.quit();
                }
                // Disable source verification in SW mode as the dialogue box gave incosistent test results in automated tests
                if (mode === 'serviceworker') {
                    const sourceVerificationCheckbox = await driver.findElement(By.id('enableSourceVerification'));
                    if (await sourceVerificationCheckbox.isSelected()) {
                        await sourceVerificationCheckbox.click();
                    }
                }
            });

            // Loads the ZIM archive for the mode if the mode is not skipped
            it('Load Modern zim file', async function () {
                // Wait until files have loaded
                var filesLength;
                const isFileLoaded = await driver.wait(async function () {
                    // check if file has been loaded
                    filesLength = await driver.executeScript('return document.getElementById("archiveFiles").files.length');
                    return filesLength === 1;
                }, 2000).catch(() => false);
                // Treat the test archive as already verified, so that loading it does not raise the source
                // verification dialogue. We set the runtime value rather than passing a querystring parameter,
                // because a security setting must not be changeable by following a link. NB this must be set
                // for the BrowserStack path as well, which loads the archive as a remote blob instead
                await driver.executeScript('params.sourceVerification = false;');
                if (!BROWSERSTACK) {
                    const archiveFiles = await driver.findElement(By.id('archiveFiles'));
                    if (!isFileLoaded) await archiveFiles.sendKeys(gutenbergRoBaseFile);
                    filesLength = await driver.executeScript('return document.getElementById("archiveFiles").files.length');
                    // In new browsers Files are loaded using the FileSystem API, so we have to set the local archives using JavaScript
                    // which were selected using the file input
                    await driver.executeScript('window.setLocalArchiveFromFileSelect();');
                    // Check that we loaded 1 file
                    assert.equal(1, filesLength);
                } else {
                    // We are running tests on BrowserStack, so create files as blobs and use the setRemoteArchives function to initiate the app
                    await driver.executeScript('var files = arguments[0]; window.setRemoteArchives.apply(this, files);', [gutenbergRoBaseFile]);
                    await driver.sleep('1300');
                }
            });

            // In JQuery mode, the app warns the user that there is active content it cannot run, so we test for this and dismiss
            it('Checking active content warning', async function () {
                const activeContentWarning = await driver.wait(async function () {
                    const element = await driver.findElement(By.id('activeContent'));
                    return await element.isDisplayed();
                }, 2000).catch(() => false);
                if (isJqueryMode) {
                    assert.ok(true, activeContentWarning);
                } else {
                    assert.equal(false, activeContentWarning);
                }
            });

            if (mode === 'serviceworker') {
                it('Returns the last four bytes of a ZIM entry for a suffix range', async function () {
                    if (!serviceWorkerAPI) this.skip();
                    // Older drivers do not wait for a Promise returned by executeScript, and may have no default script timeout
                    await driver.manage().setTimeouts({ script: 10000 });
                    const result = await driver.executeAsyncScript(function (done) {
                        fetch('../gutenberg_ro_all_2023-08.zim/C/11756_cover_image.jpg', {
                            headers: { Range: 'bytes=-4' }
                        }).then(function (response) {
                            return response.arrayBuffer().then(function (buffer) {
                                done([response.status, response.headers.get('Content-Range'), response.headers.get('Content-Length'), Array.from(new Uint8Array(buffer))]);
                            });
                        });
                    });
                    assert.deepStrictEqual(result, [206, 'bytes 5124-5127/5128', '4', [0x12, 0x41, 0xff, 0xd9]]);
                });
            }

            it('Sorting books by popularity', async function () {
                if (isJqueryMode) {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    return;
                }
                // We switch to default Content and back to Iframe in case we are retrying the test
                await driver.switchTo().defaultContent();
                await driver.switchTo().frame('articleContent');
                const popularitySort = await driver.wait(
                    until.elementLocated(By.id('popularity_sort')),
                    10000
                );
                await driver.wait(
                    until.elementIsVisible(popularitySort),
                    1500
                );
                await popularitySort.click();
                await driver.sleep(500);
                // get the text of first result and check if it is the same as expected
                const firstBookName = await driver.wait(until.elementLocated(By.xpath('//*[@id="books_table"]/tbody/tr[1]/td[1]/div[2]/div/div/span[2]')), 4000).getText();

                assert.equal(firstBookName, 'Poezii');
            });

            it('Sorting books by name', async function () {
                if (isJqueryMode) {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    this.skip();
                }
                // We switch to default Content and back to Iframe in case we are retrying the test
                await driver.switchTo().defaultContent();
                await driver.switchTo().frame('articleContent');
                const alphaSort = await driver.wait(
                    until.elementLocated(By.id('alpha_sort')),
                    10000
                );
                await driver.wait(
                    until.elementIsVisible(alphaSort),
                    1500
                );
                await alphaSort.click();
                await driver.sleep(4000);

                const bookList = await driver.wait(until.elementsLocated(By.className('table-title')), 1500)
                const firstBookName = await bookList[0].getText();
                // get the text of first result and check if it is the same as expected
                assert.equal(firstBookName, 'Creierul, O Enigma Descifrata');
            });

            it('Change Language', async function () {
                if (isJqueryMode) {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    this.skip();
                }
                // Use proper Select class to interact with the language dropdown
                const languageSelectElement = await driver.wait(until.elementLocated(By.id('l10nselect')), 1500);
                
                // Wait for the select element to be visible and interactable
                await driver.wait(until.elementIsVisible(languageSelectElement), 3000);
                await driver.wait(until.elementIsEnabled(languageSelectElement), 3000);
                
                // Scroll the element into view to ensure it's visible in headless mode
                await driver.executeScript('arguments[0].scrollIntoView({behavior: "instant", block: "center"});', languageSelectElement);
                await driver.wait(async function () {
                    const isInViewport = await driver.executeScript(
                        'var rect = arguments[0].getBoundingClientRect(); ' +
                        'return rect.top >= 0 && rect.bottom <= (window.innerHeight || document.documentElement.clientHeight);',
                        languageSelectElement
                    );
                    return isInViewport;
                }, 3000, 'Element should be scrolled into view within 3 seconds');
                
                const languageSelect = new Select(languageSelectElement);
                
                // First, verify the initial English title
                const initialTitle = await driver.findElement(By.xpath('//*[@class="main_title"]/h1')).getText();
                assert.equal(initialTitle, 'Project Gutenberg Library', 'Initial title should be in English');
                
                // Select French (index 1)
                await languageSelect.selectByIndex(1);
                
                // Wait for the language change to take effect and verify the title changed to French
                await driver.wait(async function () {
                    const currentTitle = await driver.findElement(By.xpath('//*[@class="main_title"]/h1')).getText();
                    return currentTitle === 'Bibliothèque du projet Gutenberg';
                }, 5000, 'Title should change to French within 5 seconds');
                
                const frenchTitle = await driver.findElement(By.xpath('//*[@class="main_title"]/h1')).getText();
                assert.equal(frenchTitle, 'Bibliothèque du projet Gutenberg', 'Title should be in French after language change');
                
                // Revert back to English (index 0)
                await languageSelect.selectByIndex(0);
                
                // Wait for the language change back to English and verify
                await driver.wait(async function () {
                    const currentTitle = await driver.findElement(By.xpath('//*[@class="main_title"]/h1')).getText();
                    return currentTitle === 'Project Gutenberg Library';
                }, 5000, 'Title should change back to English within 5 seconds');
                
                const finalTitle = await driver.findElement(By.xpath('//*[@class="main_title"]/h1')).getText();
                assert.equal(finalTitle, 'Project Gutenberg Library', 'Title should be back to English after reverting language');
            });

            it('Primary Search Autocomplete', async function () {
                await driver.switchTo().defaultContent();
                const searchBox = await driver.wait(until.elementIsVisible(driver.findElement(By.id('prefix'))), 1500);
                await searchBox.sendKeys('Poezii.35323.html');
                // checks if the autocomplete list is displayed has one element
                // waits until autocomplete list is displayed (might take a second)
                let searchListCount;
                try {
                    const searchList = await driver.wait(until.elementsLocated(By.xpath('//*[@id="articleList"]/a')), 3000);
                    searchListCount = searchList.length;
                } catch (error) {
                    // retry test one more time if search doesnt find any results
                    // it might be that the search is too fast and the autocomplete list is not displayed (rare)
                    await searchBox.clear();
                    await searchBox.sendKeys('Poezii.35323.html');
                    await driver.sleep(1000);
                    const searchList = await driver.wait(until.elementsLocated(By.xpath('//*[@id="articleList"]/a')), 3000);
                    searchListCount = searchList.length;
                }
                // revert whatever was typed in the search box
                await searchBox.clear()
                assert.equal(searchListCount, 1);
            });

            // Loads the universal HTML view of the selected book
            it('Viewing HTML view', async function () {
                await driver.switchTo().defaultContent();
                const searchBox = await driver.wait(until.elementIsVisible(driver.findElement(By.id('prefix'))), 1500);
                await searchBox.sendKeys('Poezii.35323.ht');
                // Press enter 2 time to go and visit the first result of the search
                // [DEV] I was not able to find a better way to do this feel free to change this
                await driver.sleep(1000);
                const searchListFirstElement = await driver.wait(until.elementLocated(By.xpath('//*[@id="articleList"]/a[1]')), 1500);
                await searchListFirstElement.click();
                await driver.sleep(2000);
                // if title is not loaded in next 4 seconds then return empty string and fail test
                await searchBox.clear();
                await driver.switchTo().frame('articleContent');
                const authorAndBookName = await driver.wait(until.elementLocated(By.id('id00000')), 5000).getText().catch(() => '');
                assert.equal(authorAndBookName, 'MIHAI EMINESCU, POET AL FIINTEI');
            });

            it('Navigating back', async function () {
                // button lies on main page so we need to switch to default content
                await driver.switchTo().defaultContent();
                const btnBack = await driver.wait(until.elementLocated(By.id('btnBack')));
                // [DEV] I am not sure why i need to click a button three times to go back
                await btnBack.click();
                await btnBack.click();
                await btnBack.click();
                if (browserName === 'internet explorer') await btnBack.click();
                // Title lies in iframe so we need to switch to it
                await driver.switchTo().frame('articleContent');
                // in some browsers the title is loaded slowly so we need to wait for it
                // if title is not loaded in next 4 seconds then return empty string and fail test
                const mainTitle = await driver.wait(until.elementLocated(By.xpath('//*[@class="main_title"]/h1')), 4000).getText();
                assert.equal(mainTitle, 'Project Gutenberg Library');
            });

            it('Author search Autocomplete', async function () {
                if (isJqueryMode) {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    this.skip();
                }
                await driver.switchTo().defaultContent();
                await driver.switchTo().frame('articleContent');
                const filter = await driver.wait(
                    until.elementLocated(By.id('author_filter')),
                    3000
                );
                await driver.wait(
                    until.elementIsVisible(filter),
                    1500
                );
                await filter.clear();
                await filter.sendKeys('Mihai Eminescu');
                const searchList = await driver.wait(until.elementsLocated(By.className('ui-menu-item')), 1500);
                assert.equal(searchList.length, 1);
            });

            it('Author search Results', async function () {
                if (isJqueryMode) {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    this.skip();
                }
                // search by author name and press enter to apply the filter
                await driver.switchTo().defaultContent();
                await driver.switchTo().frame('articleContent');
                const filter = await driver.wait(
                    until.elementLocated(By.id('author_filter')),
                    3000
                );
                await driver.wait(
                    until.elementIsVisible(filter),
                    1500
                );
                await filter.clear();
                await filter.sendKeys('Mihai Eminescu');
                await driver.wait(async function () {
                    const items = await driver.findElements(By.className('ui-menu-item'));
                    if (items.length !== 1) return false;
                    return items[0].isDisplayed().catch(() => false);
                }, 3000, 'Author autocomplete should show a single suggestion');
                await filter.sendKeys(Key.ENTER);
                await driver.wait(async function () {
                    const books = await driver.findElements(By.className('table-title'));
                    return books.length === 1;
                }, 3000, 'Author filter should reduce the book list');
                const bookList = await driver.findElements(By.className('table-title'));
                const firstBookName = await bookList[0].getText();

                // revert whatever was typed in the search box and press enter to remove filter
                await filter.clear();
                await filter.sendKeys(Key.ENTER);

                assert.equal(firstBookName, 'Poezii');
            });

            // Modern browsers can download an EPUB version of a book and save it to the FS, so we test for this
            it('Download EPUB file', async function () {
                const downloadFileName = 'Poezii.35323.epub'
                await driver.switchTo().defaultContent();
                const searchBox = await driver.wait(until.elementIsVisible(driver.findElement(By.id('prefix'))), 1500);
                await searchBox.clear(1000);
                await searchBox.sendKeys('Poezii_cover.35323.html');
                await driver.sleep(1000);
                // Go and visit the first result of the search
                const searchList = await driver.wait(until.elementsLocated(By.xpath('//*[@id="articleList"]/a')), 1500);
                await searchList[0].click();
                // await searchBox.clear();
                // wait for the download button, and click on it
                await waitInArticleFrame(driver, async function () {
                    const buttons = await driver.findElements(By.xpath('//*[@id="content"]/div/div[2]/div[5]/a[2]'));
                    return buttons.length > 0;
                }, 5000, 'EPUB download button not found within timeout');
                await driver.executeScript('document.querySelector("#content > div > div.pure-u-1.pure-u-md-1-2.bibrec.sidedimg > div.cover-detail.icons-footer > a:nth-child(2)").click()');
                // const downloadButton = await driver.wait(until.elementIsEnabled(driver.findElement(By.xpath('//*[@id="content"]/div/div[2]/div[5]/a[2]'))), 1500);
                // await downloadButton.click();
                const downloadFileStatus = await driver.wait(async function () {
                    // We can only check if the file exist in firefox and chrome (IE and Edge not supported)
                    if (!['firefox', 'chrome'].includes(browserName) || BROWSERSTACK) {
                        // will skip if any other browser or Running in browserstack and pass test
                        return true;
                    }
                    const downloadFileStatus = fs.readdirSync(paths.downloadDir).includes(downloadFileName);
                    if (downloadFileStatus) fs.rmSync(paths.downloadDir + '/' + downloadFileName);
                    return downloadFileStatus;
                }, 5000).catch(() => false);
                assert.ok(downloadFileStatus);
            });

            it('Restores search results on first Back navigation', async function () {
                try {
                    await driver.switchTo().defaultContent();
                    await driver.findElement(By.id('btnHome')).click();
                    await driver.switchTo().frame('articleContent');
                                        await driver.wait(
                        until.elementLocated(By.css('.main_title h1')), 10000,
                        'Expected the Gutenberg home page before searching'
                    );

                    await driver.wait(async function () {
                        return driver.executeScript(
                            'return document.readyState === "complete"'
                        );
                    }, 10000, 'Expected the Gutenberg home page to finish loading');

                    await driver.switchTo().defaultContent();
                    const searchBox = await driver.wait(
                        until.elementLocated(By.id('prefix')), 5000
                    );
                    const resultLocator = By.xpath('//*[@id="articleList"]/a');
                    const resultsContainer = await driver.findElement(By.id('articleListWithHeader'));
                    const btnBack = await driver.findElement(By.id('btnBack'));
                    const btnForward = await driver.findElement(By.id('btnForward'));

                    await searchBox.clear();
                    await searchBox.sendKeys('Creierul');

                    await driver.wait(async function () {
                        const results = await driver.findElements(resultLocator);
                        return results.length === 4;
                    }, 10000, 'Expected four search results');

                    const results = await driver.findElements(resultLocator);
                    const selectedTitle = await results[0].getText();

                    await results[0].click();

                    await driver.wait(
                        until.elementIsNotVisible(resultsContainer), 5000
                    );

                    await driver.switchTo().frame('articleContent');

                    await driver.wait(async function () {
                        const body = await driver.executeScript(
                            'return document.body ? document.body.innerText : ""'
                        );
                        return /CREIERUL,\s*O ENIGMA DESCIFRATA/i.test(body);
                    }, 10000, 'Expected the selected article to load');

                    await driver.switchTo().defaultContent();

                    // A single Back click should restore the search results.
                    await btnBack.click();

                    await driver.wait(
                        until.elementIsVisible(resultsContainer), 5000,
                        'Search results should reappear after one Back click'
                    );

                    await driver.wait(async function () {
                        const restoredResults = await driver.findElements(resultLocator);
                        return restoredResults.length === 4;
                    }, 10000, 'Expected all four search results to be restored');

                    assert.equal(await searchBox.getAttribute('value'), 'Creierul');

                    const restoredResults = await driver.findElements(resultLocator);
                    assert.equal(await restoredResults[0].getText(), selectedTitle);
                    // Restoring focus allows the existing blur handler to dismiss results.
                    assert.equal(
                        await driver.executeScript(
                            'return document.activeElement === document.getElementById("prefix")'
                        ),
                        true,
                        'The search box should regain focus after Back navigation'
                    );

                    // Forward should reopen the article and hide the search results.
                    await btnForward.click();

                    await driver.wait(
                        until.elementIsNotVisible(resultsContainer), 5000,
                        'Search results should disappear on Forward navigation'
                    );

                    await driver.switchTo().frame('articleContent');

                    await driver.wait(async function () {
                        const body = await driver.executeScript(
                            'return document.body ? document.body.innerText : ""'
                        );
                        return /CREIERUL,\s*O ENIGMA DESCIFRATA/i.test(body);
                    }, 10000, 'Expected Forward to reopen the selected article');
                    //  Explicit Home navigation must not restore the previous search.
                    await driver.switchTo().defaultContent();
                    await driver.findElement(By.id('btnHome')).click();

                    await driver.switchTo().frame('articleContent');

                    await driver.wait(
                        until.elementLocated(By.css('.main_title h1')),
                        10000,
                        'Expected the Gutenberg landing page after clicking Home'
                    );

                    await driver.wait(async function () {
                        return driver.executeScript(
                            'return document.readyState === "complete"'
                        );
                    }, 5000);

                    await driver.switchTo().defaultContent();

                    assert.equal(
                        await searchBox.getAttribute('value'),
                        '',
                        'Home should clear the search query'
                    );

                    assert.equal(
                        await resultsContainer.isDisplayed(),
                        false,
                        'Home should not restore search results'
                    );
                } finally {
                    await driver.switchTo().defaultContent();

                    // Exit if every test and mode is completed.
                    if (mode === modes[modes.length - 1] && !keepDriver) {
                        await driver.quit();
                    }
                }
            });
        });
    });
}

export default {
    runTests: runTests
};
