/* eslint-disable no-unused-vars */

import { By, until } from 'selenium-webdriver';
import assert from 'assert';
import paths from '../paths.js';

/* global describe, it, process */

const BROWSERSTACK = !!process.env.BROWSERSTACK_LOCAL_IDENTIFIER;
const port = BROWSERSTACK ? '8099' : '8080';
const tonedearBaseFile = BROWSERSTACK ? '/tests/zims/tonedear/tonedear.com_en_2024-09.zim' : paths.tonedearBaseFile;

/**
 * Run the tests
 * @param {WebDriver} driver Selenium WebDriver object
 * @param {Array} modes Array of modes to run the tests in
 * @param {boolean} keepDriver Whether to keep the driver open after the tests have run
 * @returns {Promise<void>} A Promise for the completion of the tests
 */
function runTests (driver, modes, keepDriver) {
    let browserName, browserVersion;
    driver.getCapabilities().then(function (caps) {
        browserName = caps.get('browserName');
        browserVersion = caps.get('browserVersion');
        console.log('\nRunning Tonedear tests on: ' + browserName + ' ' + browserVersion);
    });

    // Set the implicit wait to 3 seconds
    driver.manage().setTimeouts({ implicit: 3000 });

    // Run in both jquery and serviceworker modes by default
    if (!modes) {
        modes = ['jquery', 'serviceworker'];
    }

    modes.forEach(function (mode) {
        let serviceWorkerAPI = true;
        describe('Tonedear test ' + (mode === 'jquery' ? '[JQuery mode]' : '[SW mode]'), function () {
            this.timeout(60000);
            this.slow(10000);

            it('Load Kiwix JS and check title', async function () {
                await driver.get('http://localhost:' + port + '/dist/www/index.html?noPrompts=true');
                await driver.sleep(1300);
                await driver.navigate().refresh();
                await driver.sleep(800);
                const title = await driver.getTitle();
                assert.equal('Kiwix', title);
            });

            it('Switch to ' + mode + ' mode', async function () {
                const modeSelector = await driver.wait(until.elementLocated(By.id(mode + 'ModeRadio')));
                await driver.wait(async function () {
                    const elementIsVisible = await driver.executeScript(
                        'var el=arguments[0]; el.scrollIntoView(true); setTimeout(function () {el.click();}, 50); return el.offsetParent;',
                        modeSelector
                    );
                    return elementIsVisible;
                }, 5000);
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
                    return;
                }

                // Disable source verification in SW mode as the dialogue box gave incosistent test results in automated tests
                if (mode === 'serviceworker') {
                    const sourceVerificationCheckbox = await driver.findElement(By.id('enableSourceVerification'));
                    if (await sourceVerificationCheckbox.isSelected()) {
                        await sourceVerificationCheckbox.click();
                    }
                }
            });

            it('Load Tonedear archive', async function () {
                if (!serviceWorkerAPI && mode === 'serviceworker') {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    return;
                }

                // Treat the test archive as already verified, so that loading it does not raise the source
                // verification dialogue. We set the runtime value rather than passing a querystring parameter,
                // because a security setting must not be changeable by following a link. NB this must be set
                // for the BrowserStack path as well, which loads the archive as a remote blob instead
                await driver.executeScript('params.sourceVerification = false;');
                if (!BROWSERSTACK) {
                    const archiveFiles = await driver.findElement(By.id('archiveFiles'));
                    await archiveFiles.sendKeys(tonedearBaseFile);
                    await driver.executeScript('window.setLocalArchiveFromFileSelect();');
                    const filesLength = await driver.executeScript('return document.getElementById("archiveFiles").files.length');
                    assert.equal(1, filesLength);
                } else {
                    await driver.executeScript('var files = arguments[0]; window.setRemoteArchives.apply(this, files);', [tonedearBaseFile]);
                    await driver.sleep(1300);
                }
            });

            it('Navigate to Android & iOS section', async function () {
                if (!serviceWorkerAPI && mode === 'serviceworker') {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    return;
                }

                await driver.sleep(2000); // Give time for content to load
                // Wait for the iframe to be available before switching to it
                await driver.wait(until.elementLocated(By.id('articleContent')), 5000);
                await driver.switchTo().frame('articleContent');
                const androidIosLink = await driver.wait(until.elementLocated(By.css('a[href="android-ios-ear-training-app"]')), 5000);
                await androidIosLink.click();
                // Switch back to default content before handling dialogs or verifying content
                await driver.switchTo().defaultContent();
                // Wait time
                await driver.sleep(1000);
            });

            it('Restore landing page state with browser history in ' + (mode === 'jquery' ? 'Restricted' : 'ServiceWorker') + ' mode', async function () {
                // A retry would press Back again from the wrong page, so this test must not be retried
                this.retries(0);
                if (!serviceWorkerAPI && mode === 'serviceworker') {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    return;
                }

                // The flag is transient (true only while a landing page request is loading), so we record every time it is set
                // to true rather than polling for it
                await driver.executeScript(
                    'var value = params.isLandingPage; window.landingPageFlagSet = false;' +
                    'Object.defineProperty(params, "isLandingPage", { configurable: true, enumerable: true,' +
                    'get: function () { return value; }, set: function (v) { if (v) window.landingPageFlagSet = true; value = v; } });'
                );
                // We are on a non-landing article, so the flag must be false
                assert.strictEqual(await driver.executeScript('return params.isLandingPage;'), false);
                // Use the app's own Back and Forward buttons (history.back() in the top-level window): in ServiceWorker mode only the iframe
                // navigates, and WebDriver's navigate().back() waits for a top-level page load, which hangs in Firefox
                await driver.findElement(By.id('btnBack')).click();
                await driver.wait(async function () {
                    return await driver.executeScript('return window.landingPageFlagSet;');
                }, 5000, 'params.isLandingPage was not set when navigating back to the landing page');
                // Wait for the landing page to finish loading, which clears the flag
                await driver.wait(async function () {
                    return !(await driver.executeScript('return params.isLandingPage;'));
                }, 5000, 'params.isLandingPage was not cleared after the landing page loaded');
                // Only an explicit request for Home shows the active content warning, not restoring the landing page from history. Any warning
                // is shown before the load completes, so we check now: the test setup loads the archive twice, and in some browsers the second
                // request for Home can arrive a few seconds later
                assert.strictEqual(await driver.executeScript('return document.getElementById("activeContent").style.display;'), 'none');
                await driver.wait(async function () {
                    await driver.switchTo().frame('articleContent');
                    try {
                        return (await driver.findElements(By.css('img[alt="Get it on Google Play"]'))).length === 0 &&
                            (await driver.findElements(By.css('a[href="android-ios-ear-training-app"]'))).length > 0;
                    } finally {
                        await driver.switchTo().defaultContent();
                    }
                }, 5000, 'The landing page did not load');
                // Going forward to the article must not set the flag
                await driver.executeScript('window.landingPageFlagSet = false;');
                await driver.findElement(By.id('btnForward')).click();
                await driver.wait(async function () {
                    await driver.switchTo().frame('articleContent');
                    try {
                        return (await driver.findElements(By.css('img[alt="Get it on Google Play"]'))).length > 0;
                    } finally {
                        await driver.switchTo().defaultContent();
                    }
                }, 5000, 'The article did not load after navigating forward');
                assert.strictEqual(await driver.executeScript('return window.landingPageFlagSet;'), false);
                assert.strictEqual(await driver.executeScript('return params.isLandingPage;'), false);
                // Restore the plain property
                await driver.executeScript('var value = params.isLandingPage; delete params.isLandingPage; params.isLandingPage = value; delete window.landingPageFlagSet;');
            });

            it('Keep explicit Home requests distinct from other landing page requests in ' + (mode === 'jquery' ? 'Restricted' : 'ServiceWorker') + ' mode', async function () {
                if (!serviceWorkerAPI && mode === 'serviceworker') {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    return;
                }
                const articleIsDisplayed = async function () {
                    await driver.switchTo().frame('articleContent');
                    try {
                        return (await driver.findElements(By.css('img[alt="Get it on Google Play"]'))).length > 0;
                    } finally {
                        await driver.switchTo().defaultContent();
                    }
                };
                // Record every time the flag is set to true, as in the previous test
                await driver.executeScript(
                    'var value = params.isLandingPage; window.landingPageFlagSet = false;' +
                    'Object.defineProperty(params, "isLandingPage", { configurable: true, enumerable: true,' +
                    'get: function () { return value; }, set: function (v) { if (v) window.landingPageFlagSet = true; value = v; } });'
                );
                if (mode === 'jquery') {
                    // Pressing Home while a Back to the landing page is still loading is an explicit request for Home, so it must show the active
                    // content warning (this Zimit archive always triggers it in Restricted mode). We wait for the Back to start loading the landing
                    // page before pressing Home, because the browser may otherwise only process the Back after Home has finished
                    await driver.findElement(By.id('btnBack')).click();
                    await driver.wait(async function () {
                        return await driver.executeScript('return window.landingPageFlagSet;');
                    }, 5000, 'params.isLandingPage was not set when navigating back to the landing page');
                    await driver.findElement(By.id('btnHomeBottom')).click();
                    await driver.wait(async function () {
                        return await driver.executeScript('return document.getElementById("activeContent").style.display;') !== 'none';
                    }, 5000, 'The active content warning was not shown after pressing Home during a Back to the landing page');
                } else {
                    // A request for the landing page from another tab does not load anything into the app, so it must not set the flag. Browsers
                    // that predate Request.destination (Chrome < 65) cannot tell such a request apart from one in the app's iframe, so we skip this
                    // check there (an explicit Home still clears any stale state), and also where the driver lacks the W3C window commands
                    const landingPageUrl = await driver.executeScript('return document.getElementById("articleContent").contentWindow.location.href.replace(/[^/]*$/, "");');
                    let appWindow = null;
                    if (await driver.executeScript('return typeof Request !== "undefined" && "destination" in Request.prototype;')) {
                        try {
                            appWindow = await driver.getWindowHandle();
                            await driver.switchTo().newWindow('tab');
                        } catch (e) {
                            // Old drivers report missing window commands in different ways (Chrome 60 and Edge Legacy)
                            if (!/^(UnsupportedOperation|UnknownCommand)Error$/.test(e.name)) throw e;
                            appWindow = null;
                        }
                    }
                    if (appWindow) {
                        await driver.get(landingPageUrl);
                        await driver.wait(until.elementLocated(By.css('a[href="android-ios-ear-training-app"]')), 5000, 'The landing page did not load in the new tab');
                        await driver.close();
                        await driver.switchTo().window(appWindow);
                        assert.strictEqual(await driver.executeScript('return window.landingPageFlagSet;'), false);
                        assert.strictEqual(await driver.executeScript('return params.isLandingPage;'), false);
                    } else {
                        console.log('\x1b[33m%s\x1b[0m', '    - Request from another tab not tested: this browser or driver lacks Request.destination or window commands');
                    }
                }
                // Restore the plain property
                await driver.executeScript('var value = params.isLandingPage; delete params.isLandingPage; params.isLandingPage = value; delete window.landingPageFlagSet;');
                // Return to the article for the following test
                if (!(await articleIsDisplayed())) {
                    await driver.switchTo().frame('articleContent');
                    await (await driver.wait(until.elementLocated(By.css('a[href="android-ios-ear-training-app"]')), 5000)).click();
                    await driver.switchTo().defaultContent();
                    await driver.wait(articleIsDisplayed, 5000, 'The article did not load');
                }
            });

            it('Keep the selected search result when the list is updated in ' + (mode === 'jquery' ? 'Restricted' : 'ServiceWorker') + ' mode', async function () {
                if (!serviceWorkerAPI && mode === 'serviceworker') {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped:');
                    return;
                }
                // Without full-text search (e.g. in IE mode), the list may not be updated again after a result is selected
                if (!(await driver.executeScript('return /^fulltext/.test(params.searchProvider);'))) {
                    console.log('\x1b[33m%s\x1b[0m', '    - Following test skipped because full-text search is not available:');
                    this.skip();
                }
                // The updates can follow each other too quickly for a key press sent by the driver, so the page presses the down arrow
                // itself as soon as there is a second result, and then counts the updates that follow
                await driver.executeScript(function () {
                    var prefix = document.getElementById('prefix');
                    var articleList = document.getElementById('articleList');
                    window.selectionTest = { selectedId: null, laterUpdates: 0 };
                    window.selectionTest.observer = new MutationObserver(function () {
                        if (window.selectionTest.selectedId) {
                            window.selectionTest.laterUpdates++;
                        } else if (articleList.querySelectorAll('a').length > 1) {
                            // IE11 does not support the KeyboardEvent constructor
                            var downArrow = document.createEvent('Event');
                            downArrow.initEvent('keydown', true, true);
                            downArrow.key = 'ArrowDown';
                            prefix.dispatchEvent(downArrow);
                            window.selectionTest.selectedId = articleList.querySelector('a.hover').getAttribute('dirEntryId');
                        }
                    });
                    window.selectionTest.observer.observe(articleList, { childList: true });
                    prefix.value = 'ear';
                    document.getElementById('searchArticles').click();
                });
                await driver.wait(async function () {
                    return /^Finished/.test(await driver.findElement(By.id('articleListHeaderMessage')).getText());
                }, 20000, 'The search did not finish');
                const result = await driver.executeScript(function () {
                    var links = document.querySelectorAll('#articleList a');
                    var selected = document.querySelectorAll('#articleList .hover');
                    window.selectionTest.observer.disconnect();
                    return {
                        firstId: links[0].getAttribute('dirEntryId'),
                        expectedId: window.selectionTest.selectedId,
                        laterUpdates: window.selectionTest.laterUpdates,
                        selectedIds: Array.prototype.map.call(selected, function (el) { return el.getAttribute('dirEntryId'); })
                    };
                });
                // Leave the search, so that the article is shown again for the following test
                await driver.executeScript('delete window.selectionTest; var prefix = document.getElementById("prefix"); prefix.value = ""; prefix.blur();');
                assert.ok(result.laterUpdates > 0, 'The list should be updated after a result is selected');
                assert.notEqual(result.expectedId, result.firstId, 'The down arrow should select the second result');
                assert.deepEqual(result.selectedIds, [result.expectedId], 'Only the result chosen by the user should be selected');
            });

            it('Verify Android and iOS store images in ' + (mode === 'jquery' ? 'Restricted' : 'ServiceWorker') + ' mode', async function () {
                if (!serviceWorkerAPI && mode === 'jquery') {
                    // Restricted mode test for data URIs
                    const androidImage = await driver.findElement(By.css('img[alt="Get it on Google Play"]'));
                    const iosImage = await driver.findElement(By.css('img[alt="Get the iOS app"]'));

                    // Verify src attribute has changed to a data URI
                    const androidSrc = await androidImage.getAttribute('src');
                    const iosSrc = await iosImage.getAttribute('src');

                    assert.ok(androidSrc.startsWith('data:image/png;base64,'), 'Android image src is a data URI');
                    assert.ok(iosSrc.startsWith('data:image/png;base64,'), 'iOS image src is a data URI');

                    // Compare the first 30 characters of data URIs
                    const androidDataSnippet = androidSrc.substring(22, 52);
                    const iosDataSnippet = iosSrc.substring(22, 52);

                    // Expected snippet for comparison
                    const expectedAndroidSnippet = 'iVBORw0KGgoAAAANSUhEUg';
                    const expectedIosSnippet = 'iVBORw0KGgoAAAANSUhEUg';

                    assert.strictEqual(androidDataSnippet, expectedAndroidSnippet, 'Android image data matches expected');
                    assert.strictEqual(iosDataSnippet, expectedIosSnippet, 'iOS image data matches expected');
                } else if (serviceWorkerAPI && mode === 'serviceworker') {
                    try {
                        // ServiceWorker mode test for image loading
                        await driver.sleep(3000);

                        const swRegistration = await driver.executeScript('return navigator.serviceWorker.ready');
                        assert.ok(swRegistration, 'Service Worker is registered');

                        // console.log('Current URL:', await driver.getCurrentUrl());

                        // Switch to the iframe that contains the Android and iOS images
                        const iframe = await driver.findElement(By.id('articleContent'));
                        await driver.switchTo().frame(iframe);

                        // Wait for images to be visible on the page inside the iframe
                        await driver.wait(async function () {
                            const images = await driver.findElements(By.css('img[alt="Get it on Google Play"], img[alt="Get the iOS app"]'));
                            if (images.length === 0) return false;

                            // Check if all images are visible
                            const visibility = await Promise.all(images.map(async (img) => {
                                return await img.isDisplayed();
                            }));
                            return visibility.every((isVisible) => isVisible);
                        }, 10000, 'No visible store images found after 10 seconds');

                        const androidImage = await driver.findElement(By.css('img[alt="Get it on Google Play"]'));
                        const iosImage = await driver.findElement(By.css('img[alt="Get the iOS app"]'));

                        // Wait for images to load and verify dimensions
                        await driver.wait(async function () {
                            const androidLoaded = await driver.executeScript('return arguments[0].complete && arguments[0].naturalWidth > 0 && arguments[0].naturalHeight > 0;', androidImage);
                            const iosLoaded = await driver.executeScript('return arguments[0].complete && arguments[0].naturalWidth > 0 && arguments[0].naturalHeight > 0;', iosImage);
                            return androidLoaded && iosLoaded;
                        }, 5000, 'Images did not load successfully');

                        const androidWidth = await driver.executeScript('return arguments[0].naturalWidth;', androidImage);
                        const androidHeight = await driver.executeScript('return arguments[0].naturalHeight;', androidImage);

                        const iosWidth = await driver.executeScript('return arguments[0].naturalWidth;', iosImage);
                        const iosHeight = await driver.executeScript('return arguments[0].naturalHeight;', iosImage);

                        assert.ok(androidWidth > 0 && androidHeight > 0, 'Android image has valid dimensions');
                        assert.ok(iosWidth > 0 && iosHeight > 0, 'iOS image has valid dimensions');

                        // Switch back to the main content after finishing the checks
                        await driver.switchTo().defaultContent();
                    } catch (err) {
                        // If we still can't find the images, log the page source to help debug
                        console.error('Failed to find store images:', err.message);
                        throw err;
                    }
                }

                // exit if every test and mode is completed
                if (mode === modes[modes.length - 1] && !keepDriver) {
                    await driver.quit();
                }
            });
        });
    });
}

export default {
    runTests: runTests
};
