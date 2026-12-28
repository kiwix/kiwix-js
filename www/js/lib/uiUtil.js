/**
 * uiUtil.js : Utility functions for the User Interface
 *
 * Copyright 2013-2024 Mossroy, Jaifroid and contributors
 * Licence GPL v3:
 *
 * This file is part of Kiwix.
 *
 * Kiwix is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public Licence as published by
 * the Free Software Foundation, either version 3 of the Licence, or
 * (at your option) any later version.
 *
 * Kiwix is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public Licence for more details.
 *
 * You should have received a copy of the GNU General Public Licence
 * along with Kiwix (file LICENSE-GPLv3.txt).  If not, see <http://www.gnu.org/licenses/>
 */

'use strict';

/* global webpMachine, webpHero, params */

import util from './util.js';
import settingsStore from './settingsStore.js';
import translateUI from './translateUI.js';

// Placeholders for the article container and the article window
const header = document.getElementById('top');
const footer = document.getElementById('footer');
const activeContent = document.getElementById('activeContent');
let articleContainer = document.getElementById('articleContent');

/**
 * Hides slide-away UI elements
 */
function hideSlidingUIElements () {
    const articleContainer = document.getElementById('articleContent');
    const articleElement = document.querySelector('article');
    const footerStyles = getComputedStyle(footer);
    const footerHeight = parseFloat(footerStyles.height) + parseFloat(footerStyles.marginTop) - 2;
    const headerStyles = getComputedStyle(header);
    const headerHeight = parseFloat(headerStyles.height) + parseFloat(headerStyles.marginBottom) + 8;
    const iframeHeight = parseFloat(articleElement.style.height.replace('px', ''));
    footer.style.transform = 'translateY(' + footerHeight + 'px)';
    articleContainer.style.height = getArticleIframeHeight(iframeHeight + headerHeight);
    header.style.transform = 'translateY(-' + headerHeight + 'px)';
    articleElement.style.transform = 'translateY(-' + headerHeight + 'px)';
    hideActiveContentWarning();
}

/**
 * Restores slide-away UI elements
 */
function showSlidingUIElements () {
    const articleContainer = document.getElementById('articleContent');
    const articleElement = document.querySelector('article');
    const headerStyles = getComputedStyle(document.getElementById('top'));
    const headerHeight = parseFloat(headerStyles.height) + parseFloat(headerStyles.marginBottom) - 2;
    header.style.transform = 'translateY(0)';
    // Needed for Windows Mobile to prevent header disappearing beneath iframe
    articleElement.style.transform = 'translateY(-1px)';
    footer.style.transform = 'translateY(0)';
    articleElement.style.height = window.innerHeight - headerHeight + 'px';
    articleContainer.style.height = getArticleIframeHeight(window.innerHeight - headerHeight);
}

let scrollThrottle = false;

/**
 * Luuncher for the slide-away function, including a throttle to prevent it being called too often
 */
function scroller (e) {
    // We have to refresh the articleContainer when the window changes
    articleContainer = document.getElementById('articleContent');
    // Get the replay_iframe if it exists
    if (articleContainer.contentWindow && articleContainer.contentWindow.document && articleContainer.contentWindow.document.getElementById('replay_iframe')) {
        articleContainer = articleContainer.contentWindow.document.getElementById('replay_iframe');
    }
    if (scrollThrottle) return;
    // windowIsScrollable gets set and reset in slideAway()
    if (windowIsScrollable && e.type === 'wheel') return;
    const newScrollY = articleContainer.contentWindow.pageYOffset;
    // If it's a non-scroll event and we're actually scrolling, get out of the way and let the scroll event handle it
    if ((/^touch|^wheel|^keydown/.test(e.type)) && newScrollY !== oldScrollY) {
        oldScrollY = newScrollY;
        return;
    }
    if (e.type === 'touchstart') {
        oldTouchY = e.touches[0].screenY;
        return;
    }
    scrollThrottle = true;
    // Call the main function
    slideAway(e);
    // Set timeouts for the throttle
    let timeout = 250;
    if (/^touch|^keydown/.test(e.type)) {
        scrollThrottle = false;
        return;
    } else if (e.type === 'wheel' && Math.abs(e.deltaY) > 6) {
        timeout = 1200;
    }
    setTimeout(function () {
        scrollThrottle = false;
    }, timeout);
};

// Edge Legacy requires setting the z-index of the header to prevent it disappearing beneath the iframe
if ('MSBlobBuilder' in window) {
    header.style.position = 'relative';
    header.style.zIndex = 1;
}

let oldScrollY = 0;
let oldTouchY = 0;
let timeoutResetScrollable;
let windowIsScrollable = false;

// Slides away or restores the header and footer
function slideAway (e) {
    const newScrollY = articleContainer.contentWindow.pageYOffset;
    let delta;
    const visibleState = /\(0p?x?\)/.test(header.style.transform);
    // If the search field is focused and elements are not showing, do not slide away
    if (document.activeElement === document.getElementById('prefix')) {
        if (!visibleState) showSlidingUIElements();
    } else if (e.type === 'scroll') {
        windowIsScrollable = true;
        if (newScrollY === oldScrollY) return;
        if (newScrollY < oldScrollY) {
            showSlidingUIElements();
        } else if (newScrollY - oldScrollY > 50 && /\(0p?x?\)/.test(header.style.transform)) {
            // Hide the toolbars if user has scrolled and not already hidden
            hideSlidingUIElements();
        }
        oldScrollY = newScrollY;
        // Debounces the scroll at end of page
        const resetScrollable = function () {
            windowIsScrollable = false;
        };
        clearTimeout(timeoutResetScrollable);
        timeoutResetScrollable = setTimeout(resetScrollable, 3000);
    } else {
        let hideOrShow = visibleState ? hideSlidingUIElements : showSlidingUIElements;
        if (newScrollY === 0 && windowIsScrollable) {
            // If we are at the top of a scrollable page, always restore the UI elements
            hideOrShow = showSlidingUIElements;
        }
        if (e.type === 'touchend') {
            delta = Math.abs(oldTouchY - e.changedTouches[0].screenY);
            if (delta > 50) {
                hideOrShow();
            }
        } else if (e.type === 'wheel') {
            delta = Math.abs(e.deltaY);
            if (delta > 6) {
                hideOrShow();
            }
        } else if (e.type === 'keydown') {
            // IE11 produces Up and Down instead of ArrowUp and ArrowDown
            if ((e.ctrlKey || e.metaKey) && /^(Arrow)?(Up|Down)$/.test(e.key)) {
                hideOrShow();
            }
        }
        // DEBUG for non-scrolling events events
        // console.debug('eventType: ' + e.type + ' oldScrollY: ' + oldScrollY + ' newScrollY: ' + newScrollY + ' windowIsScrollable: ' + windowIsScrollable);
    }
}

/**
 * Extracts a list of headings from an article and provides methods to interact with them.
 *
 * @class
 * @param {Document} articleDoc The document object of the article from which headings are to be extracted.
 */
function HeadingsTOC (articleDoc) {
    this.doc = articleDoc;
    this.headings = this.doc.querySelectorAll('h1, h2, h3, h4, h5, h6');

    this.getHeadingObjects = function () {
        const headings = [];
        for (let i = 0; i < this.headings.length; i++) {
            const element = this.headings[i];
            const obj = {};

            if (element.id) {
                obj.id = element.id;
            } else {
                // generating custom id if id attribute is not present in element
                const generatedId = element.textContent
                    .toLowerCase()
                    .trim()
                    .replace(/[^\w\s-]/g, '')
                    .replace(/\s+/g, '-')
                    .replace(/-+/g, '-');
                obj.id = 'pph-' + i + '-' + generatedId;
                element.id = obj.id; // to target the element
            }
            obj.index = i;
            obj.textContent = element.textContent;
            obj.tagName = element.tagName;
            headings.push(obj);
        }
        return headings;
    };
}

/**
    * Sets up table of contents (TOC) by extracting all headings from the article.
    * Adds click handlers to scroll to sections and highlight them.
    *
    * @returns {void}
*/
function setUpTOC () {
    // Don't read the document through articleContainer: scroller() may have left it pointing at a #replay_iframe that the
    // ReplayWorker has since replaced, whose document is null (#1572). getArticleDocument() looks up the current article
    // document each time, including the nested #replay_iframe used for classic Zimit articles in ServiceWorker mode
    const innerDoc = getArticleDocument();

    if (!innerDoc) {
        console.warn('null articleContainer');
        return;
    }

    const tableOfContents = new HeadingsTOC(innerDoc);
    const headings = tableOfContents.getHeadingObjects();

    const ToCList = document.getElementById('ToCList');
    ToCList.style.maxHeight = ~~(window.innerHeight * 0.75) + 'px';
    ToCList.innerHTML = '';
    headings.forEach(function (heading) {
        // Skip smaller headings (if there are any) to avoid making list too long
        if (!/^h[1-4]$/i.test(heading.tagName)) return;
        // Build the entries with DOM methods rather than an HTML string, so that heading text such as
        // "Uppercase<StringType>" is shown as typed, and is not parsed as markup in the app's document
        const listItem = document.createElement('li');
        listItem.className = 'toc-item-' + heading.tagName.toLowerCase();
        const link = document.createElement('a');
        link.href = '#';
        link.dataset.headingId = heading.id;
        link.textContent = heading.textContent;
        listItem.appendChild(link);
        ToCList.appendChild(listItem);
    });
    Array.from(ToCList.getElementsByTagName('a'))
        .forEach(function (listElement) {
            listElement.addEventListener('click', function (event) {
                // Don't let the browser follow href="#", which would add an entry to the history on every click,
                // so that the next Back or Forward would only return to that entry instead of changing article
                event.preventDefault();
                const sectionEle = innerDoc.getElementById(this.dataset.headingId)

                const sectionsToOpen = getParentSections(sectionEle); // get all parents which are 'section' or 'details'
                openSection(sectionsToOpen); // open all parents
                // why..? because if the section is inside a details element, it will be closed by default

                sectionEle.scrollIntoView();

                // highlighting the section
                sectionEle.style.backgroundColor = '#bdd1e5';
                setTimeout(function () {
                    sectionEle.style.backgroundColor = '';
                }, 2000);
                sectionEle.style.transition = 'background-color 300ms ease-out';
            }
        );
    });
}

// Event listeners to handle interactions with dropup button and TOCList
document.addEventListener('DOMContentLoaded', function () {
    const dropup = document.getElementById('dropup');
    dropup.setAttribute('tabindex', '0'); // dropup focusable with the keyboard
    const ToCList = document.getElementById('ToCList');

    // to close TOC when clicking inside the iframe
    const onContainerLoad = function () {
        if (!articleContainer.contentDocument && !articleContainer.contentWindow) return;
        const innerDoc = articleContainer.contentDocument || articleContainer.contentWindow.document;
        if (innerDoc) {
            innerDoc.addEventListener('click', function () {
                closeTOC();
            });
        }
    };
    articleContainer.removeEventListener('load', onContainerLoad);
    articleContainer.addEventListener('load', onContainerLoad);

    // to close toc when user clicks outside of it
    const documentClickHandler = function (event) {
        if (!dropup.contains(event.target) && !ToCList.contains(event.target)) {
            closeTOC();
        }
    }
    document.removeEventListener('click', documentClickHandler);
    document.addEventListener('click', documentClickHandler);

    // handling clicks on dropup separately
    const dropupClickHandler = function () {
        setTOCVisible(!tocIsOpen());
    };
    dropup.removeEventListener('click', dropupClickHandler);
    dropup.addEventListener('click', dropupClickHandler);

    // Keyboard handling that Bootstrap's dropdown plugin used to provide for us: Escape closes the
    // ToC and returns focus to the button, and Up/Down move between entries (wrapping at each end).
    // NB IE11 reports the legacy key names 'Esc', 'Up' and 'Down', hence the permissive patterns.
    const dropupKeyHandler = function (event) {
        if (!tocIsOpen()) return;
        // Only act on keys aimed at the dropup or its menu, as Bootstrap's delegated handler did.
        // Without this, an open ToC would swallow the arrow keys for the whole document, and pull
        // focus back into the menu from wherever the user had tabbed to [kiwix-js #1460]
        if (!dropup.contains(event.target) && !ToCList.contains(event.target)) return;
        if (/^Esc/.test(event.key)) {
            event.preventDefault();
            closeTOC();
            dropup.focus();
        } else if (/^(?:Arrow)?(?:Down|Up)$/.test(event.key)) {
            const items = Array.from(ToCList.getElementsByTagName('a'));
            if (!items.length) return;
            event.preventDefault();
            const step = /Down$/.test(event.key) ? 1 : -1;
            const current = items.indexOf(document.activeElement);
            // Entering the list from the button starts at whichever end matches the direction of travel
            const next = current === -1 ? (step > 0 ? 0 : items.length - 1)
                : (current + step + items.length) % items.length;
            items[next].focus();
        }
    };
    document.removeEventListener('keydown', dropupKeyHandler);
    document.addEventListener('keydown', dropupKeyHandler);
});

/**
 * Reports whether the Table of Contents dropup is currently open
 * @returns {Boolean} True if the ToC list is visible
 */
function tocIsOpen () {
    const ToCList = document.getElementById('ToCList');
    return !!ToCList && getComputedStyle(ToCList).display !== 'none';
}

/**
 * Shows or hides the Table of Contents, keeping the dropup button's aria-expanded state in sync.
 * Bootstrap's dropdown plugin used to maintain that attribute for us, but we no longer load it.
 * @param {Boolean} visible True to open the ToC, false to close it
 */
function setTOCVisible (visible) {
    const ToCList = document.getElementById('ToCList');
    const dropup = document.getElementById('dropup');
    if (!ToCList) return;
    if (visible) {
        setUpTOC();
        ToCList.style.display = 'flex';
        ToCList.style.flexDirection = 'column';
    } else {
        ToCList.style.display = 'none';
    }
    if (dropup) dropup.setAttribute('aria-expanded', visible ? 'true' : 'false');
}

function closeTOC () {
    setTOCVisible(false);
}

// get all parent elements which are 'section' or 'details'
function getParentSections (element) {
    const parents = [];
    let currentElement = element;
    while (currentElement) {
        if (/section|details/i.test(currentElement.tagName)) {
            parents.push(currentElement);
        }
        currentElement = currentElement.parentElement;
    }
    return parents;
};

// Function to open a specific section and all its parent sections
function openSection (sectionsToOpen) {
    if (!sectionsToOpen) return;
    sectionsToOpen.forEach(section => {
        if (section.tagName === 'DETAILS') {
            section.setAttribute('open', '');
        } else if (section.tagName === 'SECTION') {
            section.style.display = '';
            Array.from(section.children).forEach(child => {
                if (!/SUMMARY|H\d/.test(child.tagName)) {
                    child.style.display = '';
                }
            });
        }
    });
};

/**
 * Displays a Bootstrap alert or confirm dialog box depending on the options provided
 *
 * @param {String} message The alert message(can be formatted using HTML) to display in the body of the modal.
 * @param {String} label The modal's label or title which appears in the header (optional, Default = "Confirmation" or "Message")
 * @param {Boolean} isConfirm If true, the modal will be a confirm dialog box, otherwise it will be a simple alert message
 * @param {String} declineConfirmLabel The text to display on the decline confirmation button (optional, Default = "Cancel")
 * @param {String} approveConfirmLabel  The text to display on the approve confirmation button (optional, Default = "Confirm")
 * @param {String} closeMessageLabel  The text to display on the close alert message button (optional, Default = "Okay")
 * @param {String} hideOptionLabel  The text to display on the hide option button (optional, Default = "Don't ask again")
 * @param {Boolean} displayHideOption If true, option to permanently hide the modal will be shown (currently only implemented for hideExternalLinkWarning)
 * @returns {Promise<Boolean>} A promise which resolves to true if the user clicked Confirm, false if the user clicked Cancel/Okay, backdrop or the cross(x) button
 */
function systemAlert (message, label, isConfirm, declineConfirmLabel, approveConfirmLabel, closeMessageLabel, hideOptionLabel, displayHideOption) {
    declineConfirmLabel = declineConfirmLabel || (translateUI.t('dialog-cancel') || 'Cancel');
    approveConfirmLabel = approveConfirmLabel || (translateUI.t('dialog-confirm') || 'Confirm');
    closeMessageLabel = closeMessageLabel || (translateUI.t('dialog-ok') || 'Okay');
    hideOptionLabel = hideOptionLabel || (translateUI.t('dialog-hide') || "Don't ask again");
    displayHideOption = displayHideOption || false;
    label = label || (isConfirm ? 'Confirmation' : 'Message');
    return util.PromiseQueue.enqueue(function () {
        return new Promise(function (resolve, reject) {
            if (!message) reject(new Error('Missing body message'));
            // Set the text to the modal and its buttons
            document.getElementById('approveConfirm').textContent = approveConfirmLabel;
            document.getElementById('declineConfirm').textContent = declineConfirmLabel;
            document.getElementById('closeMessage').textContent = closeMessageLabel;
            document.getElementById('hideOption').textContent = hideOptionLabel;
            // Some titles need &nbsp; or other HTML, so we have to use innerHTML
            document.getElementById('modalLabel').innerHTML = label;
            // Using innerHTML to set the message to allow HTML formatting
            document.getElementById('modalText').innerHTML = message;
            // Display buttons acc to the type of alert
            document.getElementById('approveConfirm').style.display = isConfirm ? 'inline' : 'none';
            document.getElementById('declineConfirm').style.display = isConfirm ? 'inline' : 'none';
            document.getElementById('closeMessage').style.display = isConfirm ? 'none' : 'inline';
            document.getElementById('hideOption').style.display = displayHideOption ? 'inline' : 'none';
            // Display the modal
            const modal = document.querySelector('#alertModal');
            const backdrop = document.createElement('div');
            backdrop.classList.add('modal-backdrop');
            document.body.appendChild(backdrop);

            // Show the modal
            document.body.classList.add('modal-open');
            modal.classList.add('show');
            modal.style.display = 'block';
            backdrop.classList.add('show');

            // Set the ARIA attributes for the modal
            modal.setAttribute('aria-hidden', 'false');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('role', 'dialog');

            // Hide modal handlers
            var closeModalHandler = function () {
                document.body.classList.remove('modal-open');
                modal.classList.remove('show');
                modal.style.display = 'none';
                backdrop.classList.remove('show');
                if (Array.from(document.body.children).indexOf(backdrop) >= 0) {
                    document.body.removeChild(backdrop);
                }
                // remove event listeners
                document.getElementById('modalCloseBtn').removeEventListener('click', close);
                document.getElementById('declineConfirm').removeEventListener('click', close);
                document.getElementById('closeMessage').removeEventListener('click', close);
                document.getElementById('approveConfirm').removeEventListener('click', closeConfirm);
                document.getElementById('hideOption').removeEventListener('click', hideConfirm);
                modal.removeEventListener('click', close);
                document.getElementsByClassName('modal-dialog')[0].removeEventListener('click', stopOutsideModalClick);
                modal.removeEventListener('keyup', keyHandler);
            };

            // function to call when modal is closed
            var close = function () {
                closeModalHandler();
                resolve(false);
            };
            var closeConfirm = function () {
                closeModalHandler();
                resolve(true);
            };
            var hideConfirm = function () {
                document.getElementById('hideExternalLinkWarningCheck').click();
                closeModalHandler();
                resolve(true);
            };
            var stopOutsideModalClick = function (e) {
                e.stopPropagation();
            };
            var keyHandler = function (e) {
                if (/Enter/.test(e.key)) {
                    // We need to focus before clicking the button, because the handler above is based on document.activeElement
                    if (isConfirm) {
                        document.getElementById('approveConfirm').focus();
                        document.getElementById('approveConfirm').click();
                    } else {
                        document.getElementById('closeMessage').focus();
                        document.getElementById('closeMessage').click();
                    }
                } else if (/Esc/.test(e.key)) {
                    document.getElementById('modalCloseBtn').focus();
                    document.getElementById('modalCloseBtn').click();
                }
            };

            // When hide modal is called, resolve promise with true if hidden using approve button, false otherwise
            document.getElementById('modalCloseBtn').addEventListener('click', close);
            document.getElementById('declineConfirm').addEventListener('click', close);
            document.getElementById('closeMessage').addEventListener('click', close);
            document.getElementById('approveConfirm').addEventListener('click', closeConfirm);
            document.getElementById('hideOption').addEventListener('click', hideConfirm);

            modal.addEventListener('click', close);
            document.getElementsByClassName('modal-dialog')[0].addEventListener('click', stopOutsideModalClick);

            modal.addEventListener('keyup', keyHandler);
            // Set focus to the first focusable element inside the modal
            modal.focus();
        });
    });
}

var webpDecodeQueue = Promise.resolve();

/**
 * Serializes WebP decoding operations to prevent concurrent decodeToCanvas calls
 * on the single-threaded webpMachine instance.
 *
 * @param {Function} task A function returning a Promise that performs the WebP decode
 * @returns {Promise} A Promise resolving to the task's result
 */
function queueWebpDecode (task) {
    var nextPromise = webpDecodeQueue.then(function () {
        return task();
    });
    // Ensure the queue chain remains alive and never permanently stalls if a task rejects
    webpDecodeQueue = nextPromise.catch(function () {
        return null;
    });
    return nextPromise;
}

/**
 * Transcodes a WebP image (Uint8Array or data: URI) into a PNG data: URI using webpMachine.
 * Guaranteed to be serialized via queueWebpDecode.
 *
 * @param {Uint8Array|String} content The WebP binary content or data URI
 * @param {Function} isCancelled Optional cancellation check function
 * @returns {Promise<String>} Resolves with the transcoded data: URI
 */
function transcodeWebpToDataUri (content, isCancelled) {
    var checkCancelled = typeof isCancelled === 'function' ? isCancelled : function () { return false; };
    if (checkCancelled()) {
        return Promise.reject(new Error('Operation cancelled'));
    }
    if (/^data:/i.test(content)) {
        content = util.dataURItoUint8Array(content);
    }
    var canvas = document.createElement('canvas');
    return queueWebpDecode(function () {
        if (checkCancelled()) {
            return Promise.reject(new Error('Operation cancelled'));
        }
        return webpMachine.decodeToCanvas(canvas, content);
    }).then(function () {
        if (checkCancelled()) {
            throw new Error('Operation cancelled');
        }
        return canvas.toDataURL();
    });
}

/**
 * Tests whether an error was raised because the archive file itself could not be accessed (e.g. it has been moved, renamed
 * or deleted, or the OS has denied access to it), as opposed to an error in reading or decoding its contents
 *
 * @param {Error} err The error to test
 * @returns {Boolean} True if the error is a file access error
 */
function isFileAccessError (err) {
    return !!err && (/^(NotFoundError|NotReadableError|NoModificationAllowedError)$/.test(err.name) ||
        /^(ENOENT|EACCES|EPERM)$/.test(err.code));
}

/**
 * Returns an HTML message for systemAlert explaining why a picked archive file or folder could not be read. Chromium reports
 * an operating-system denial of access as NoModificationAllowedError (while listing a folder) or NotReadableError (while
 * reading a file), so for these we point the user to the OS or administrator permissions rather than suggesting the archive
 * has gone missing
 *
 * @param {Error} err The error thrown when the file or folder was accessed
 * @returns {String} The message, formatted as HTML
 */
function fileAccessErrorMessage (err) {
    // The error text can include a file path (e.g. from Node's fs in Electron), so it must be escaped before it is inserted as HTML
    var systemMessage = '<p>[' + (translateUI.t('dialog-fileaccess-systemerror-label') || 'System error message:') + ' ' +
        util.escapeHtml(err && err.message || err) + ']</p>';
    if (err && /^(NoModificationAllowedError|NotReadableError)$/.test(err.name)) {
        return (translateUI.t('dialog-fileaccess-denied-message') ||
            '<p>The browser was refused access to your archive by the operating system. This is usually a permission ' +
            'setting, not a problem with the archive itself.</p><p>Please check that this browser is allowed to access files ' +
            'and folders on this device. On a managed or shared computer, an administrator or browser policy may be blocking ' +
            'access to local files.</p>') + systemMessage;
    }
    return (translateUI.t('dialog-fileaccess-notfound-message') ||
        '<p>We could not find your archive! Is the location or file still available? Try picking the file or folder again.</p>') +
        systemMessage;
}

/**
 * Creates a data: URI from the given content
 * The given attribute of the DOM node (nodeAttribute) is then set to this URI
 *
 * This is used to inject images (and other dependencies) into the article DOM
 *
 * @param {Object} node The node to which the URI should be added
 * @param {String} nodeAttribute The attribute to set to the URI
 * @param {Uint8Array|String} content The binary content to convert to a URI
 * @param {String} mimeType The MIME type of the content
 * @param {Function} callback An optional function to call to start processing the next item
 * @param {Function} isCancelled An optional function returning true if the operation is cancelled
 */
function feedNodeWithDataURI (node, nodeAttribute, content, mimeType, callback, isCancelled) {
    var checkCancelled = typeof isCancelled === 'function' ? isCancelled : function () { return false; };
    if (checkCancelled()) {
        if (callback) callback();
        return;
    }

    // Decode WebP data if the browser does not support WebP and the mimeType is webp
    if (webpMachine && /image\/webp/i.test(mimeType)) {
        // If we're dealing with a dataURI, first convert to Uint8Array
        if (/^data:/i.test(content)) {
            content = util.dataURItoUint8Array(content);
        }
        var canvas = document.createElement('canvas');
        queueWebpDecode(function () {
            if (checkCancelled()) {
                return Promise.resolve();
            }
            return webpMachine.decodeToCanvas(canvas, content);
        }).then(function () {
            if (callback) callback();
            if (!checkCancelled()) {
                if (params.useCanvasElementsForWebpTranscoding) {
                    // Replace images by canvas. This is necessary for some browsers with obsolete anti-fingerprinting protection, like IceCat 60.7
                    webpMachine.constructor.replaceImageWithCanvas(node, canvas);
                } else {
                    // For standard browsers that have access to the canvas, we simply convert the canvas to a data URI
                    node.setAttribute(nodeAttribute, canvas.toDataURL());
                }
            }
        }).catch(function (err) {
            console.error('There was an error decoding image in WebpMachine', err);
            if (callback) callback();
        });
    } else {
        if (callback) callback(); // Calling back as soon as possible speeds up extraction
        // In browsers that support WebP natively, or for non-WebP images, we can simply convert the Uint8Array to a data URI
        getDataUriFromUint8Array(content, mimeType).then(function (dataUri) {
            if (!checkCancelled()) {
                node.setAttribute(nodeAttribute, dataUri);
            }
        }).catch(function (err) {
            console.error('There was an error converting Uint8Array to data URI', err);
        });
    }
}

/**
 * Creates a data: URI from the given content
 * @param {Uint8Array} content The binary content to convert to a URI
 * @param {String} mimeType The MIME type of the content
 * @returns {Promise<String>} A promise that resolves to the data URI
 */
function getDataUriFromUint8Array (content, mimeType) {
    // Use FileReader method because btoa fails on utf8 strings (in SVGs, for example)
    // See https://developer.mozilla.org/en-US/docs/Web/API/WindowBase64/Base64_encoding_and_decoding#The_Unicode_Problem
    // This native browser method is very fast: see https://stackoverflow.com/a/66046176/9727685
    return new Promise((resolve, reject) => {
        var myReader = new FileReader();
        myReader.onloadend = function () {
            var url = myReader.result;
            resolve(url);
        };
        myReader.onerror = function (err) {
            reject(err);
        };
        myReader.readAsDataURL(new Blob([content], { type: mimeType }));
    });
}

/**
 * Determines whether the Canvas Elements Workaround for decoding WebP images is needed, and sets UI accordingly.
 * This also sets a global app parameter (useCanvasElementsForWebpTranscoding) that determines whether the workaround will be used in jQuery mode.
 * Note that the workaround will never be used in Service Worker mode, but we still need to determine it in case the user switches modes.
 * @returns {Boolean} A value to indicate the browser's capability (whether it requires the workaround or not)
 */
function determineCanvasElementsWorkaround () {
    var userPreference = settingsStore.getItem('useCanvasElementsForWebpTranscoding') !== 'false';
    // Determine whether the browser is able to read canvas data correctly
    var browserRequiresWorkaround = webpMachine && webpHero && !webpHero.detectCanvasReadingSupport();
    console.debug('Determination for canvas elements workaround with WebP transcoding is: ' + browserRequiresWorkaround);
    // Hide the UI for this feature (we'll display it below if needed)
    var imgHandlingModeDiv = document.getElementById('imgHandlingModeDiv');
    var useCanvasElementsCheck = document.getElementById('useCanvasElementsCheck');
    imgHandlingModeDiv.style.display = 'none';
    useCanvasElementsCheck.checked = false;
    if (browserRequiresWorkaround && params.contentInjectionMode === 'jquery') {
        // The feature is required, so display the UI
        imgHandlingModeDiv.style.display = 'block';
        useCanvasElementsCheck.checked = userPreference;
    }
    params.useCanvasElementsForWebpTranscoding = browserRequiresWorkaround ? userPreference : false;
    // Return the determined browser capability (which may be different from the user's preference) in case caller wants this
    return browserRequiresWorkaround;
}

/**
 * Replace the given CSS link (from the DOM) with an inline CSS of the given content
 *
 * Due to CSP, Firefox OS does not accept <link> syntax with href="data:text/css..." or href="blob:..."
 * So we replace the tag with a <style type="text/css">...</style>
 * while copying some attributes of the original tag
 * Cf http://jonraasch.com/blog/javascript-style-node
 *
 * @param {Element} link The original link node from the DOM
 * @param {String} cssContent The content to insert as an inline stylesheet
 * @param {String} id An optional id to add to the style element
 */
function replaceCSSLinkWithInlineCSS (link, cssContent, id) {
    var cssElement = document.createElement('style');
    if (id) {
        cssElement.id = id;
    }
    cssElement.type = 'text/css'; // Still needed for FFOS
    if (cssElement.styleSheet) {
        cssElement.styleSheet.cssText = cssContent;
    } else {
        cssElement.appendChild(document.createTextNode(cssContent));
    }
    var mediaAttributeValue = link.getAttribute('media');
    if (mediaAttributeValue) {
        cssElement.media = mediaAttributeValue;
    }
    var disabledAttributeValue = link.getAttribute('disabled');
    if (disabledAttributeValue) {
        cssElement.disabled = disabledAttributeValue;
    }
    link.parentNode.replaceChild(cssElement, link);
}

/**
 * Removes parameters and anchors from a URL
 * @param {type} url The URL to be processed
 * @returns {String} The same URL without its parameters and anchors
 */
function removeUrlParameters (url) {
    // Remove any querystring
    var strippedUrl = url.replace(/\?[^?]*$/, '');
    // Remove any anchor parameters - note that we are deliberately excluding entity references, e.g. '&#39;'.
    strippedUrl = strippedUrl.replace(/#[^#;]*$/, '');
    return strippedUrl;
}

/**
 * Derives the URL.pathname from a relative or semi-relative URL using the given base ZIM URL
 *
 * @param {String} url The (URI-encoded) URL to convert (e.g. "Einstein", "../Einstein",
 *      "../../I/im%C3%A1gen.png", "-/s/style.css", "/A/Einstein.html", "../static/bootstrap/css/bootstrap.min.css")
 * @param {String} base The base ZIM URL of the currently loaded article (e.g. "A/", "A/subdir1/subdir2/", "C/Singapore/")
 * @returns {String} The derived ZIM URL in decoded form (e.g. "A/Einstein", "I/imágen.png", "C/")
 */
function deriveZimUrlFromRelativeUrl (url, base) {
    // We use a dummy domain because URL API requires a valid URI
    var dummy = 'http://d/';
    var deriveZimUrl = function (url, base) {
        if (typeof URL === 'function') return new URL(url, base);
        // IE11 lacks URL API: workaround adapted from https://stackoverflow.com/a/28183162/9727685
        var d = document.implementation.createHTMLDocument('t');
        // innerHTML required as string contains HTML tags
        d.head.innerHTML = '<base href="' + base + '">';
        var a = d.createElement('a');
        a.href = url;
        return { pathname: a.href.replace(dummy, '') };
    };
    var zimUrl = deriveZimUrl(url, dummy + base);
    return decodeURIComponent(zimUrl.pathname.replace(/^\//, ''));
}

// Compile regular expressions needed to modify asset tags and links in Restricted mode
// The case-insensitive regex below finds images, scripts, stylesheets and tracks with ZIM-type metadata and image namespaces.
// It first searches for <img, <script, <link, etc., then scans forward to find, on a word boundary, either src=["'] or href=["']
// (ignoring any extra whitespace), and it then tests the path of the URL with a non-capturing negative lookahead (?!...) that excludes
// absolute URIs with protocols that conform to RFC 3986 (e.g. 'http:', 'data:'). It then captures the whole of the URL up until any
// querystring (? character) which (if it exists) is captured with its contents in another group. The regex then tests for the end
// of the URL with the opening delimiter (" or ', which is capture group \3) or a hash character (#). When the regex is used below, it
// will be further processed to calculate the ZIM URL from the relative path. This regex can cope with legitimate single quote marks (') in the URL.
var regexpTagsWithZimUrl = /(<(?:img|script|link|track)\b[^>]*?\s)(?:src|href)(\s*=\s*(["']))(?![a-z][a-z0-9+.-]+:)(.+?)(\?.*?)?(?=\3|#)([\s\S]*?>)/ig;
// A regex to find the Zimit prefix in a Zimit-based article
var regexpGetZimitPrefix = /link\s+rel=["']canonical["']\s+href="https?:\/\/([^/"]+)/i;
// A regex to find and help transform assets in an article in a Zimit-based archive
var regexpZimitHtmlLinks = /(<(?:a|img|script|link|track|meta|iframe)\b[^>]*?[\s;])(?:src\b|href|url)\s*(=\s*(["']))(?=[./]+|https?)((?:[^>](?!\3|\?|#))+[^>])([^>]*>)/ig;

/**
 * Resolves a relative image or asset URL to a ZIM URL given a base URL and archive parameters.
 *
 * @param {String} relUrl The relative asset URL
 * @param {String} baseUrl The base ZIM URL of the article (e.g. "A/dir/")
 * @param {Object} [options] Optional archive options (zimType, indexRoot, fileName)
 * @returns {String} The resolved and encoded ZIM URL
 */
function resolveImageUrl (relUrl, baseUrl, options) {
    if (!relUrl || /^data:/i.test(relUrl)) return '';
    options = options || {};
    var zimType = options.zimType || (options.archive && options.archive.zimType) || '';
    if (zimType === 'zimit') {
        var indexRoot = options.indexRoot;
        if (typeof indexRoot !== 'string') {
            var fileName = options.fileName || (options.archive && options.archive.file && options.archive.file.name) || (options.archive && options.archive.name) || '';
            if (fileName) {
                var pathname = window.location.pathname;
                indexRoot = pathname.replace(/[^/]+$/, '') + encodeURI(fileName) + '/';
            } else {
                indexRoot = '';
            }
        }
        var url = (indexRoot && indexRoot !== '/') ? relUrl.replace(indexRoot, '') : relUrl;
        // If already resolved to a canonical ZIM entry path (e.g. C/A/..., A/..., C/...), return directly
        if (/^[A-Z]\//.test(url)) {
            return url;
        }
        var dirEntry = options.dirEntry;
        var dirNamespace = (dirEntry && dirEntry.namespace) || (baseUrl && baseUrl.replace(/\/.*$/, '')) || 'C';
        // Handle protocol-relative // or absolute http(s)://
        if (/^(?:https?:)?\/\//i.test(url)) {
            return url.replace(/^(?:https?:)?\/\//i, dirNamespace + '/' + (dirNamespace === 'C' ? 'A/' : ''));
        }
        // Handle root-relative /
        if (/^\/(?!\/)/.test(url)) {
            var zimitPrefix = options.zimitPrefix || (options.archive && options.archive.zimitPrefix) || '';
            if (!zimitPrefix && baseUrl) {
                var prefixMatch = baseUrl.match(/^(?:[A-Z]\/)?(?:A\/)?([^/]+)/);
                if (prefixMatch) zimitPrefix = prefixMatch[1];
            }
            var prefix = dirNamespace + '/' + (dirNamespace === 'C' ? 'A/' : '') + (zimitPrefix ? zimitPrefix + '/' : '');
            return (prefix + url.replace(/^\/+/, '')).replace(/\/+/g, '/');
        }
        return url;
    }
    return encodeURI(deriveZimUrlFromRelativeUrl(relUrl, baseUrl));
}

/**
 * Transforms an article's HTML for Restricted (jQuery/iframe) mode by rewriting asset URLs
 * (relative links, Zimit prefixes, srcset attributes, WebP data URIs) to data-kiwixurl/data-kiwixsrcset.
 *
 * @param {String} htmlArticle The HTML content of the article to transform
 * @param {Object} options Configuration options:
 *   - baseUrl {String}: The base ZIM URL of the article (e.g. "A/dir/"). Derived from dirEntry if omitted.
 *   - dirEntry {DirEntry}: The DirEntry representing the article (optional if baseUrl is provided)
 *   - archive {Object}: The archive object (e.g. selectedArchive)
 *   - zimType {String}: The ZIM type (e.g. 'zimit' or 'open')
 *   - zimitPrefix {String}: The Zimit prefix if known
 *   - fileName {String}: The archive filename for indexRoot calculation
 *   - indexRoot {String}: The indexRoot override (optional)
 *   - webpMachine {Boolean}: Whether webpMachine is enabled and WebP data URIs should be transformed
 * @returns {String} The transformed HTML with data-kiwixurl / data-kiwixsrcset attributes
 */
function transformArticleHtmlForRestrictedMode (htmlArticle, options) {
    if (!htmlArticle) return '';
    options = options || {};

    var dirEntry = options.dirEntry;
    var baseUrl = options.baseUrl;
    if (!baseUrl && dirEntry) {
        var ns = dirEntry.namespace || '';
        var entryUrl = dirEntry.url || '';
        baseUrl = encodeURI(ns + '/' + entryUrl.replace(/[^/]+$/, ''));
    }
    baseUrl = baseUrl || '';

    var archive = options.archive || {};
    var zimType = options.zimType || archive.zimType || params.zimType || '';
    var isClassicZimit = zimType === 'zimit';
    var archiveZimitPrefix = options.zimitPrefix || archive.zimitPrefix || '';
    var fileName = options.fileName || (archive.file && archive.file.name) || archive.name || '';
    var indexRoot = options.indexRoot;
    if (typeof indexRoot !== 'string') {
        var pathname = window.location.pathname;
        indexRoot = fileName ? pathname.replace(/[^/]+$/, '') + encodeURI(fileName) + '/' : '';
    }
    var webpMachineActive = Boolean(options.webpMachine);

    // Transform as many Zimit-style URLs as possible to their ZIM equivalents
    if (isClassicZimit) {
        var dirEntryUrl = dirEntry ? dirEntry.url : '';
        var rootDirectory = dirEntryUrl === dirEntryUrl.replace(/^((?:A\/)?[^/]+\/?).*/, '$1');
        // Try to get the Zimit prefix from any canonical URL in the article
        var zimitPrefixMatch = htmlArticle.match(regexpGetZimitPrefix);
        var zimitPrefix = zimitPrefixMatch ? zimitPrefixMatch[1] : (archiveZimitPrefix ? archiveZimitPrefix.replace(/^\w\/([^/]+).*/, '$1') : '');
        var dirNamespace = (dirEntry && dirEntry.namespace) || '';
        zimitPrefix = (dirNamespace === 'C' ? 'A/' : '') + zimitPrefix;

        // eslint-disable-next-line no-unused-vars
        htmlArticle = htmlArticle.replace(regexpZimitHtmlLinks, function (match, blockStart, equals, quote, relAssetUrl, blockClose) {
            var newBlock = match;
            var assetUrl = relAssetUrl;
            // Remove google analytics and other analytics files that cause stall
            if (/analytics|typepad.*stats|googleads|doubleclick|syndication/i.test(assetUrl)) return '';
            // For root-relative links, we need to add the zimitPrefix
            assetUrl = assetUrl.replace(/^\/(?!\/)/, dirNamespace + '/' + zimitPrefix + '/');
            // For Zimit assets that begin with https: or // the zimitPrefix is derived from the URL
            assetUrl = assetUrl.replace(/^(?:https?:)?\/\//i, dirNamespace + '/' + (dirNamespace === 'C' ? 'A/' : ''));
            // For fully relative links, we have to remove any '..' if we are in root directory
            if (rootDirectory) assetUrl = assetUrl.replace(/^(\.\.\/?)+/, dirNamespace + '/' + zimitPrefix + '/');
            newBlock = newBlock.replace(relAssetUrl, assetUrl);
            return newBlock;
        });

        // Deal with image srcsets
        htmlArticle = htmlArticle.replace(/<img\b[^>]+srcset=["']([^"']+)/ig, function (match, srcset) {
            var srcsetArr = srcset.split(',');
            for (var i = 0; i < srcsetArr.length; i++) {
                // For root-relative links, we need to add the zimitPrefix
                srcsetArr[i] = srcsetArr[i].replace(/^\s*\/(?!\/)/, dirNamespace + '/' + zimitPrefix + '/');
                // Zimit prefix is in the URL for absolute URLs
                srcsetArr[i] = srcsetArr[i].replace(/^(?:\s*https?:)?\/\//i, dirNamespace + '/' + (dirNamespace === 'C' ? 'A/' : ''));
                if (rootDirectory) srcsetArr[i] = srcsetArr[i].replace(/^(\.\.\/?)+/, dirNamespace + '/' + zimitPrefix + '/');
            }
            match = match.replace(srcset, srcsetArr.join(', '));
            match = match.replace(/srcset/i, 'data-kiwixsrcset');
            return match;
        });
    }

    // Replaces ZIM-style URLs of img, script, link and media tags with a data-kiwixurl to prevent 404 errors [kiwix-js #272 #376]
    // This replacement also processes the URL relative to the page's ZIM URL so that we can find the ZIM URL of the asset
    // with the correct namespace (this works for old-style -,I,J namespaces and for new-style C namespace)
    htmlArticle = htmlArticle.replace(regexpTagsWithZimUrl, function (match, blockStart, equals, quote, relAssetUrl, querystring, blockClose) {
        // Don't process data URIs (yet)
        if (/data:image/i.test(relAssetUrl)) return match;
        // We need to save the query string if any for Zimit-style archives
        querystring = querystring || '';
        var assetZIMUrlEnc;
        if (isClassicZimit) {
            assetZIMUrlEnc = relAssetUrl.replace(indexRoot, '') + querystring;
        } else {
            assetZIMUrlEnc = encodeURI(deriveZimUrlFromRelativeUrl(relAssetUrl, baseUrl));
        }
        var newBlock = blockStart + 'data-kiwixurl' + equals + assetZIMUrlEnc + blockClose;
        // Replace any srcset with data-kiwixsrcset
        newBlock = newBlock.replace(/\bsrcset\s*=/, 'data-kiwixsrcset=');
        return newBlock;
    });

    // We also need to process data:image/webp if the browser needs the WebPMachine
    if (webpMachineActive) {
        htmlArticle = htmlArticle.replace(/(<img\b[^>]*?\s)src(\s*=\s*["'])(?=data:image\/webp)([^"']+)/ig, '$1data-kiwixurl$2$3');
    }

    // Remove any empty media containers on page (they can cause layout issue in jQuery mode)
    htmlArticle = htmlArticle.replace(/(<(audio|video)\b(?:[^<]|<(?!\/\2))+<\/\2>)/ig, function (p0) {
        return /(?:src|data-kiwixurl)\s*=\s*["']/.test(p0) ? p0 : '';
    });

    return htmlArticle;
}

/**
 * Processes an array of items sequentially, waiting for each item's asynchronous
 * processing to complete before starting the next. Supports cancellation, error resilience,
 * and completion notification.
 *
 * @param {Array} items Array of items to process
 * @param {Function} processItem Function(item, next, index) called for each item.
 *                              Invokes next(err) or returns a Promise when done.
 * @param {Object} options Configuration options:
 *   - isCancelled {Function|Object}: Returns true if processing should be cancelled, or an object with status: 'cancelled'.
 *   - search {Object}: An optional search object whose status === 'cancelled' indicates cancellation.
 *   - onComplete {Function}: Called when all items have been processed or when cancelled.
 *   - onError {Function}: Called when an item encounters an error (processing continues to next item).
 * @returns {Promise} Resolves when all items are processed or processing is cancelled.
 */
function processSequentialQueue (items, processItem, options) {
    options = options || {};
    var isCancelled;
    if (typeof options.isCancelled === 'function') {
        isCancelled = options.isCancelled;
    } else if (options.isCancelled && typeof options.isCancelled === 'object') {
        isCancelled = function () { return options.isCancelled.status === 'cancelled'; };
    } else if (options.search && typeof options.search === 'object') {
        isCancelled = function () { return options.search.status === 'cancelled'; };
    } else {
        isCancelled = function () { return false; };
    }

    var onComplete = typeof options.onComplete === 'function' ? options.onComplete : null;
    var onError = typeof options.onError === 'function' ? options.onError : null;

    return new Promise(function (resolve) {
        if (!items || !items.length || isCancelled()) {
            if (onComplete) onComplete();
            resolve();
            return;
        }

        var queue = items.slice();
        var index = 0;

        function runNext () {
            if (isCancelled() || queue.length === 0) {
                if (onComplete) onComplete();
                resolve();
                return;
            }

            var item = queue.shift();
            var currentIndex = index++;
            var nextCalled = false;

            function next (err) {
                if (nextCalled) return;
                nextCalled = true;
                if (err && onError) {
                    try {
                        onError(err, item, currentIndex);
                    } catch (e) {
                        console.error('Error in processSequentialQueue onError handler', e);
                    }
                }
                runNext();
            }

            try {
                var ret = processItem(item, next, currentIndex);
                if (ret && typeof ret.then === 'function') {
                    ret.then(function () {
                        next();
                    }).catch(function (err) {
                        next(err);
                    });
                }
            } catch (err) {
                next(err);
            }
        }

        runNext();
    });
}

/**
 * Displays a Bootstrap warning alert with information about how to access content in a ZIM with unsupported active UI
 */
var activeContentWarningSetup = false;
function displayActiveContentWarning (mode) {
    // Adapt the text for other modes (e.g., ServiceWorkerLocal)
    if (mode) {
        activeContent.innerHTML = activeContent.innerHTML.replace(translateUI.t('alert-activecontentwarning-restrictedmode') || 'Restricted', mode);
        // We have to set up event listeners again
        activeContentWarningSetup = false;
    }
    activeContent.style.display = '';
    if (!activeContentWarningSetup) {
        // We are setting up the active content warning for the first time
        activeContentWarningSetup = true;
        activeContent.querySelector('button[data-hide]').addEventListener('click', function () {
            hideActiveContentWarning();
        });
        ['swModeLink', 'stop'].forEach(function (id) {
            // Define event listeners for both hyperlinks in alert box: these take the user to the Config tab and highlight
            // the options that the user needs to select
            document.getElementById(id).addEventListener('click', function () {
                var elementID = id === 'stop' ? 'hideActiveContentWarningCheck' : 'serviceworkerModeRadio';
                var thisLabel = document.getElementById(elementID).parentNode;
                thisLabel.style.borderColor = 'red';
                thisLabel.style.borderStyle = 'solid';
                var btnHome = document.getElementById('btnHome');
                [thisLabel, btnHome].forEach(function (ele) {
                    // Define event listeners to cancel the highlighting both on the highlighted element and on the Home tab
                    ele.addEventListener('mousedown', function () {
                        thisLabel.style.borderColor = '';
                        thisLabel.style.borderStyle = '';
                    });
                });
                var anchor = this.getAttribute('href');
                document.getElementById('btnConfigure').click();
                // We have to use a timeout or the scroll is cancelled by the slide transtion animation
                // @TODO This is a workaround. The regression should be fixed as it affects the aboutLinks as well
                setTimeout(function () {
                    document.querySelector(anchor).scrollIntoView();
                }, 600);
            });
        });
    }
}

/**
 * Hides the active content warning alert box with a fade-out effect
 */
function hideActiveContentWarning () {
    const alertBoxHeader = document.getElementById('alertBoxHeader');
    if (activeContent.style.display === 'none') return;
    alertBoxHeader.style.opacity = 0;
    alertBoxHeader.style.maxHeight = 0;
    setTimeout(function () {
        activeContent.style.display = 'none';
        alertBoxHeader.style.opacity = 1;
        alertBoxHeader.style.maxHeight = '';
    }, 500);
}

/**
 * Displays a Bootstrap alert box at the foot of the page to enable saving the content of the given title to the device's filesystem
 * and initiates download/save process if this is supported by the OS or Browser
 *
 * @param {String} title The path and filename to the file to be extracted
 * @param {Boolean|String} download A Bolean value that will trigger download of title, or the filename that should
 *     be used to save the file in local FS
 * @param {String} contentType The mimetype of the downloadable file, if known
 * @param {Uint8Array} content The binary-format content of the downloadable file
 */
var downloadAlertSetup = false;
function displayFileDownloadAlert (title, download, contentType, content) {
    var downloadAlert = document.getElementById('downloadAlert');
    downloadAlert.style.display = 'block';
    if (!downloadAlertSetup) {
        downloadAlert.querySelector('button[data-hide]').addEventListener('click', function () {
            // We are setting up the alert for the first time
            downloadAlert.style.display = 'none';
        });
    }
    downloadAlertSetup = true;
    // Download code adapted from https://stackoverflow.com/a/19230668/9727685
    // Set default contentType if none was provided
    if (!contentType) contentType = 'application/octet-stream';
    var a = document.createElement('a');
    var blob = new Blob([content], { type: contentType });
    // If the filename to use for saving has not been specified, construct it from title
    var filename = download === true ? title.replace(/^.*\/([^/]+)$/, '$1') : download;
    // Make filename safe
    filename = filename.replace(/[/\\:*?"<>|]/g, '_');
    a.href = window.URL.createObjectURL(blob);
    a.target = '_blank';
    a.type = contentType;
    a.download = filename;
    a.classList.add('alert-link');
    a.textContent = filename;
    var alertMessage = document.getElementById('alertMessage');
    // innerHTML required as it has HTML tags
    alertMessage.innerHTML = (translateUI.t('alert-download-message') || '<strong>Download</strong> If the download does not begin, please tap the following link:') + ' ';
    // We have to add the anchor to a UI element for Firefox to be able to click it programmatically: see https://stackoverflow.com/a/27280611/9727685
    alertMessage.appendChild(a);
    try {
        a.click();
    } catch (err) {
        // If the click fails, user may be able to download by manually clicking the link
        // But for IE11 we need to force use of the saveBlob method with the onclick event
        if (window.navigator && window.navigator.msSaveBlob) {
            a.addEventListener('click', function (e) {
                window.navigator.msSaveBlob(blob, filename);
                e.preventDefault();
            });
        } else {
            console.error('Error downloading file: ' + err);
        }
    }
    spinnerDisplay(false);
}

/**
 * Check for update of Service Worker (PWA) and display information to user
 */
var updateAlert = document.getElementById('updateAlert');
function checkUpdateStatus (appstate) {
    if ('serviceWorker' in navigator && !appstate.pwaUpdateNeeded) {
        settingsStore.getCacheNames(function (cacheNames) {
            if (cacheNames && !cacheNames.error) {
                // Store the cacheNames globally for use elsewhere
                params.cacheNames = cacheNames;
                caches.keys().then(function (keyList) {
                    updateAlert.style.display = 'none';
                    var cachePrefix = cacheNames.app.replace(/^([^\d]+).+/, '$1');
                    keyList.forEach(function (key) {
                        if (key === cacheNames.app || key === cacheNames.assets) return;
                        // Ignore any keys that do not begin with the appCache prefix (they could be from other apps using the same domain)
                        if (key.indexOf(cachePrefix)) return;
                        // If we get here, then there is a cache key that does not match our version, i.e. a PWA-in-waiting
                        appstate.pwaUpdateNeeded = true;
                        updateAlert.style.display = 'block';
                        document.getElementById('persistentMessage').textContent = (translateUI.t('alert-update-version') || 'Version') + ' ' + key.replace(cachePrefix, '') + ' ' +
                            (translateUI.t('alert-update-available') || 'is ready to install. (Re-launch app to install.)');
                    });
                });
            }
        });
    }
}
if (updateAlert) {
    updateAlert.querySelector('button[data-hide]').addEventListener('click', function () {
        updateAlert.style.display = 'none';
    });
}

/**
 * Checks if a server is accessible by attempting to load a test image from the server
 * @param {String} imageSrc The full URI of the image
 * @param {any} onSuccess A function to call if the image can be loaded
 * @param {any} onError A function to call if the image cannot be loaded
 */
function checkServerIsAccessible (imageSrc, onSuccess, onError) {
    var image = new Image();
    image.onload = onSuccess;
    image.onerror = onError;
    image.src = imageSrc;
}

// The app's own window title, and the observer that watches the displayed article's title
const appTitle = document.title || 'Kiwix';
let articleTitleObserver = null;

/**
 * Sets the window title to "Article title - Kiwix" in a browser tab or extension [kiwix-js #280]
 * Packaged apps and the installed PWA keep the app's own title
 * @param {Document} doc The document of the loaded article
 */
function setWindowTitle (doc) {
    if (articleTitleObserver) articleTitleObserver.disconnect();
    articleTitleObserver = null;
    if (!/^(https?|moz-extension|chrome-extension):$/.test(window.location.protocol) ||
        window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return;
    var updateTitle = function () {
        document.title = doc && doc.title ? doc.title + ' - ' + appTitle : appTitle;
    };
    updateTitle();
    // Some archives (e.g. Zimit) change the title without loading a new page
    if (doc && doc.head && typeof MutationObserver !== 'undefined') {
        articleTitleObserver = new MutationObserver(updateTitle);
        articleTitleObserver.observe(doc.head, { childList: true, subtree: true, characterData: true });
    }
}

/**
 * Show or hide the spinner together with a message
 * @param {Boolean} show True to show the spinner, false to hide it
 * @param {String} message A message to display, or hide the message if null
 */
function spinnerDisplay (show, message) {
    var searchingArticles = document.getElementById('searchingArticles');
    var spinnerMessage = document.getElementById('cachingAssets');
    if (show) searchingArticles.style.display = 'block';
    else searchingArticles.style.display = 'none';
    if (message) {
        spinnerMessage.textContent = message;
        spinnerMessage.style.display = 'block';
    } else {
        spinnerMessage.textContent = translateUI.t('spinner-caching-assets') || 'Caching assets...';
        spinnerMessage.style.display = 'none';
    }
}

/**
 * Checks whether an element is partially or fully inside the current viewport
 *
 * @param {Element} el The DOM element for which to check visibility
 * @param {Boolean} fully If true, checks that the entire element is inside the viewport;
 *          if false, checks whether any part of the element is inside the viewport
 * @returns {Boolean} True if the element is fully or partially (depending on the value of <fully>)
 *          inside the current viewport
 */
function isElementInView (el, fully) {
    var rect = el.getBoundingClientRect();
    if (fully) {
        return rect.top > 0 && rect.bottom < window.innerHeight && rect.left > 0 && rect.right < window.innerWidth;
    } else {
        return rect.top < window.innerHeight && rect.bottom > 0 && rect.left < window.innerWidth && rect.right > 0;
    }
}

/**
 * Show elements in bulk (using display: '')
 *
 * @param {Array<HTMLElement>} elements It takes the name of the section to which the animation is to be added
 * @example showElements(element1, element2, element3)
 * @returns {void}
*/
function showElements (...elements) {
    for (const element of elements) {
        if (element) element.style.display = '';
    }
}

/**
 * Hide elements in bulk (using display: none)
 *
 * @param {Array<HTMLElement>} elements Any element that you want to be hidden
 * @example hideElements(element1, element2, element3)
 * @returns {void}
*/
function hideElements (...elements) {
    for (const element of elements) {
        if (element) element.style.display = 'none';
    }
}

/**
 * Removes the animation classes that are added by the slide animation in previous transition
 * @returns {void}
 */
function removeAnimationClasses () {
    const config = document.getElementById('configuration');
    const about = document.getElementById('about');
    const home = document.getElementById('articleContent');
    const library = document.getElementById('library');

    const tabs = [config, about, home, library]
    tabs.forEach(tab => {
        tab.classList.remove('slideIn_L');
        tab.classList.remove('slideIn_R');
        tab.classList.remove('slideOut_L');
        tab.classList.remove('slideOut_R');
    });
}

/**
 * Adds the slide animation between different sections
 *
 * @param {HTMLElement} sectionToShow Element which is gonna be slide in from left (show)
 * @param {HTMLElement} sectionToHide Element which is gonna be slide to the left (hide)
 * @returns {void}
 */
function slideToLeft (sectionToShow, sectionToHide) {
    sectionToShow.classList.add('slideIn_L');
    setTimeout(function () {
        sectionToShow.style.display = '';
        // sectionToShow.classList.remove('slideIn_L');
    }, 300);

    sectionToHide.classList.add('slideOut_L');
    setTimeout(function () {
        sectionToHide.style.display = 'none';
        // sectionToHide.classList.remove('slideOut_L');
    }, 300);
}

/**
 * Adds the slide animation between different sections
 *
 * @param {HTMLElement} sectionToShow Element which is gonna be slide in from right (show)
 * @param {HTMLElement} sectionToHide Element which is gonna be slide to the right (hide)
 * @returns {void}
 */
function slideToRight (sectionToShow, sectionToHide) {
    sectionToHide.classList.add('slideOut_R');
    setTimeout(function () {
        sectionToHide.style.display = 'none';
        // sectionToHide.classList.remove('slideOut_R');
    }, 300);

    sectionToShow.classList.add('slideIn_R');
    setTimeout(function () {
        sectionToShow.style.display = '';
        // sectionToShow.classList.remove('slideIn_R');
    }, 300);
}

/**
 * Returns the name of the section which is currently visible
 * @returns {String} The name of the section which is currently visible
 */
function fromSection () {
    const isConfigPageVisible = document.getElementById('configuration').style.display !== 'none';
    const isAboutPageVisible = document.getElementById('about').style.display !== 'none';
    const isArticlePageVisible = document.getElementById('articleContent').style.display !== 'none';
    const isLibraryPageVisible = document.getElementById('library').style.display !== 'none';
    if (isConfigPageVisible) return 'config';
    if (isLibraryPageVisible) return 'library';
    else if (isAboutPageVisible) return 'about';
    else if (isArticlePageVisible) return 'home';
}

/**
 * Adds the slide animation between different sections
 *
 * @param {String} toSection It takes the name of the section to which the animation is to be added
 * @param {Boolean} isAnimationRequired To enable or disable the animation
 * @returns {void}
 */
function tabTransitionToSection (toSection, isAnimationRequired = false) {
    // all the references of the sections/tabs
    const config = document.getElementById('configuration');
    const about = document.getElementById('about');
    const library = document.getElementById('library');
    const home = document.getElementById('articleContent');

    // references of extra elements that are in UI but not tabs
    // prefix with extra to avoid confusion and easy identification
    const extraNavBtns = document.getElementById('navigationButtons');
    const extraArticleSearch = document.getElementById('formArticleSearch');
    const extraWelcomeText = document.getElementById('welcomeText');
    const extraSearchingArticles = document.getElementById('searchingArticles');
    const extraKiwixAlert = document.getElementById('kiwix-alert');

    // removing any classes that have been added by previous transition
    removeAnimationClasses()
    const from = fromSection();

    if (isAnimationRequired) {
        if (toSection === 'home') {
            if (from === 'config') slideToRight(home, config);
            if (from === 'about') slideToRight(home, about);
            if (from === 'library') slideToRight(home, library);

            showElements(extraNavBtns, extraArticleSearch, extraWelcomeText, extraKiwixAlert);
        } else if (toSection === 'config') {
            if (from === 'about') slideToRight(config, about);
            if (from === 'library') slideToRight(config, library);
            if (from === 'home') slideToLeft(config, home);

            hideElements(extraNavBtns, extraArticleSearch, extraWelcomeText, extraSearchingArticles, extraKiwixAlert);
        } else if (toSection === 'about') {
            if (from === 'library') slideToRight(about, library);
            if (from === 'home') slideToLeft(about, home);
            if (from === 'config') slideToLeft(about, config);

            hideElements(extraNavBtns, extraArticleSearch, extraWelcomeText, extraSearchingArticles, extraKiwixAlert);
        } else if (toSection === 'library') {
            // it will be always coming from config page
            slideToLeft(library, config);
            hideElements(extraNavBtns, extraArticleSearch, extraWelcomeText, extraSearchingArticles, extraKiwixAlert);
        }
    } else {
        if (toSection === 'home') {
            hideElements(config, about, library);
            showElements(home, extraNavBtns, extraArticleSearch, extraWelcomeText);
        }
        if (toSection === 'config') {
            hideElements(about, home, library, extraNavBtns, extraArticleSearch, extraWelcomeText, extraSearchingArticles, extraKiwixAlert);
            showElements(config);
        }
        if (toSection === 'about') {
            hideElements(config, home, library);
            showElements(about);
        }
        if (toSection === 'library') {
            hideElements(config, about, home, extraNavBtns, extraArticleSearch, extraWelcomeText, extraSearchingArticles, extraKiwixAlert);
            showElements(library);
        }
    }
    // Remove any active content warning (as we will have slidden away, we don't need to use the fade out effect)
    activeContent.style.display = 'none';
}

/**
 * Parses and validates a theme string
 * @param {String} theme The theme to parse
 * @returns {Object} Object containing appTheme, contentTheme, and requestedContentTheme
 */
function parseTheme(theme) {
    if (!theme.match(/^(light|dark|auto)(_invert|_mwInvert|_wikimediaNative)?$/)) {
        console.error('Invalid theme format:', theme);
        theme = 'light';
    }

    const appTheme = isDarkTheme(theme) ? 'dark' : 'light';
    const contentTheme = theme.replace(/^[^_]*/, '');

    return { appTheme: appTheme, contentTheme: contentTheme, requestedContentTheme: contentTheme };
}

/**
 * Gets the article document, handling replay_iframe if present
 * @returns {Document} The article document or null
 */
function getArticleDocument() {
    // Always get a fresh reference to articleContent to avoid issues with mutable articleContainer
    var container = document.getElementById('articleContent');
    var doc = container ? container.contentDocument : null;
    // Get the correct article container to operate on
    if (doc && doc.getElementById('replay_iframe')) {
        doc = doc.getElementById('replay_iframe').contentDocument;
    }
    return doc;
}

/**
 * Cleans up previously applied theme classes and stylesheets
 * @param {String} oldContentTheme The previous content theme
 * @param {Document} doc The article document
 * @param {HTMLElement} articleContent The articleContent iframe element
 */
function cleanupOldContentTheme(oldContentTheme, doc, articleContent) {
    const library = document.getElementById('libraryContent');

    if (oldContentTheme) {
        // Clean up stylesheet from current document
        if (doc) {
            const kiwixJSSheet = doc.getElementById('kiwixJSTheme');
            if (kiwixJSSheet) {
                kiwixJSSheet.disabled = true;
                kiwixJSSheet.parentNode.removeChild(kiwixJSSheet);
            }

            // Clean up native Wikimedia theme classes if we're switching away from _wikimediaNative
            if (oldContentTheme === '_wikimediaNative' && doc.documentElement) {
                // Remove classes one at a time for IE11 compatibility
                doc.documentElement.classList.remove('skin-theme-clientpref-night');
                doc.documentElement.classList.remove('skin-theme-clientpref-os');
                doc.documentElement.classList.remove('skin-theme-clientpref-day');
            }
        }

        // Also check and clean up from outer articleContent iframe (in case we switched from regular to replay ZIM)
        if (articleContent && articleContent.contentDocument) {
            var outerDoc = articleContent.contentDocument;
            // Only clean if this is a different document than the one we already processed
            if (outerDoc !== doc) {
                var outerSheet = outerDoc.getElementById('kiwixJSTheme');
                if (outerSheet) {
                    outerSheet.disabled = true;
                    outerSheet.parentNode.removeChild(outerSheet);
                }
                if (oldContentTheme === '_wikimediaNative' && outerDoc.documentElement) {
                    // Remove classes one at a time for IE11 compatibility
                    outerDoc.documentElement.classList.remove('skin-theme-clientpref-night');
                    outerDoc.documentElement.classList.remove('skin-theme-clientpref-os');
                    outerDoc.documentElement.classList.remove('skin-theme-clientpref-day');
                }
            }
        }

        // Clean up classes from articleContent iframe and library
        if (articleContent) {
            articleContent.classList.remove(oldContentTheme);
        }
        library.classList.remove(oldContentTheme);
    }
}

/**
 * Resolves the content theme, handling fallbacks for _wikimediaNative
 * @param {String} contentTheme The requested content theme
 * @param {String} appTheme The app theme (light or dark)
 * @param {Document} doc The article document
 * @returns {String|null} The resolved content theme or null
 */
function resolveContentTheme(contentTheme, appTheme, doc) {
    // Handle _wikimediaNative fallback
    if (contentTheme === '_wikimediaNative') {
        if (!params.isWikimediaZim) {
            return '_invert';
        }

        if (doc && doc.documentElement) {
            const hasNativeTheme = detectNativeZIMThemeSupport(doc);
            if (hasNativeTheme) {
                return '_wikimediaNative';
            }
            return appTheme === 'dark' ? '_mwInvert' : null;
        }

        console.warn('[resolveContentTheme] No document available! Falling back. appTheme:', appTheme);
        return appTheme === 'dark' ? '_mwInvert' : null;
    }

    return contentTheme;
}

/**
 * Updates help text and description visibility based on the theme
 * @param {String} theme The full theme string
 * @param {String} requestedContentTheme The requested content theme
 * @param {String} oldContentTheme The previous content theme
 */
function updateThemeUI(theme, requestedContentTheme, oldContentTheme) {
    // Update help text only if we have valid theme values
    if (oldContentTheme) {
        const safeOldContentTheme = oldContentTheme.replace(/[^a-zA-Z0-9-]/g, '');
        const oldHelp = document.getElementById(safeOldContentTheme + '-help');
        if (oldHelp) oldHelp.style.display = 'none';
    }

    if (requestedContentTheme) {
        const safeContentTheme = requestedContentTheme.replace(/[^a-zA-Z0-9-]/g, '');
        const help = document.getElementById(safeContentTheme + '-help');
        if (help) help.style.display = 'block';
    }

    // Update description
    const oldDescription = document.getElementById('kiwix-auto-description');
    if (oldDescription) oldDescription.style.display = 'none';

    const safeThemeBase = theme.replace(/_.*$/, '').replace(/[^a-zA-Z0-9-]/g, '');
    const description = document.getElementById('kiwix-' + safeThemeBase + '-description');
    if (description) description.style.display = 'block';
}

/**
 * Injects a content theme stylesheet into the article document
 * @param {String} contentTheme The content theme to apply
 * @param {Document} doc The article document
 */
function injectContentThemeStylesheet(contentTheme, doc) {
    if (!doc || !doc.head) {
        console.warn('[injectContentThemeStylesheet] No doc available, cannot inject stylesheet for contentTheme:', contentTheme);
        return;
    }

    const prefix = (window.location.protocol + '//' + window.location.host + window.location.pathname)
        .replace(/\/[^/]*$/, '');

    const link = doc.createElement('link');
    link.setAttribute('id', 'kiwixJSTheme');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('type', 'text/css');

    const safeContentTheme = contentTheme.replace(/[^a-zA-Z0-9_-]/g, '');
    link.setAttribute('href', prefix + '/css/kiwixJS' + safeContentTheme + '.css');

    doc.head.appendChild(link);
}

/**
 * Applies an invert-style content theme (not _wikimediaNative)
 * @param {String} contentTheme The content theme to apply
 * @param {Document} doc The article document
 * @param {HTMLElement} articleContent The articleContent iframe element
 */
function applyInvertContentTheme(contentTheme, doc, articleContent) {
    const library = document.getElementById('libraryContent');
    const kiwixJSSheet = doc ? doc.getElementById('kiwixJSTheme') : null;

    // Check if we need to inject the stylesheet
    if (!kiwixJSSheet || !~kiwixJSSheet.href.search('kiwixJS' + contentTheme + '.css')) {
        // Remove native Wikimedia theme classes if present, to prevent conflicts with invert themes
        if (doc && doc.documentElement) {
            // Remove classes one at a time for IE11 compatibility
            doc.documentElement.classList.remove('skin-theme-clientpref-night');
            doc.documentElement.classList.remove('skin-theme-clientpref-os');
            doc.documentElement.classList.remove('skin-theme-clientpref-day');
        }
        if (articleContent) {
            articleContent.classList.add(contentTheme);
        }
        library.classList.add(contentTheme);
        injectContentThemeStylesheet(contentTheme, doc);
    }
}

/**
 * Updates the colour scheme button icon to reflect the current theme
 * @param {String} theme The full theme string (e.g., 'light', 'dark_wikimediaNative', 'auto_wikimediaNative')
 */
function updateColourSchemeButton(theme) {
    // Extract base theme (light, dark, or auto)
    var baseTheme = theme.replace(/_.*$/, '');
    var isCurrentlyDark = isDarkTheme(theme); // Check if currently resolving to dark (handles auto mode)
    console.debug('[updateColourSchemeButton] theme:', theme, '| baseTheme:', baseTheme, '| isCurrentlyDark:', isCurrentlyDark);

    // Note: Font Awesome converts <i> to <svg> and uses data-icon attribute
    // We check for SVG first (modern browsers + IE11), then fall back to <i> (if SVG conversion disabled)
    var btnIcon = document.querySelector('#btnColourScheme svg') || document.querySelector('#btnColourScheme i');
    if (btnIcon) {
        var icon;
        // Use cached darkPreference MediaQueryList (defined in app.js)
        var osPrefersDark = window.darkPreference.matches;
        // Show icon for the NEXT state (what clicking will do)
        // The adjust icon appears on the forced mode that matches OS preference
        // sun icon = "click to force light", moon icon = "click to force dark", adjust = "click for auto"
        if (baseTheme === 'light') {
            // Currently forced light
            if (osPrefersDark) {
                // OS prefers dark, so from light go to dark
                icon = 'moon';
            } else {
                // OS prefers light (matches current), so from light go to auto
                icon = 'adjust';
            }
        } else if (baseTheme === 'dark') {
            // Currently forced dark
            if (osPrefersDark) {
                // OS prefers dark (matches current), so from dark go to auto
                icon = 'adjust';
            } else {
                // OS prefers light, so from dark go to light
                icon = 'sun';
            }
        } else {
            // Currently auto - show icon for opposite of what auto is showing
            icon = isCurrentlyDark ? 'sun' : 'moon';
        }
        console.debug('[updateColourSchemeButton] Setting icon to:', icon, '| osPrefersDark:', osPrefersDark);

        if (btnIcon.tagName === 'svg' || btnIcon.tagName === 'SVG') {
            // SVG element: update data-icon attribute (works in all browsers including IE11)
            btnIcon.setAttribute('data-icon', icon);
        } else {
            // <i> element: update classes (only if Font Awesome SVG conversion is disabled)
            btnIcon.classList.remove('fa-moon', 'fa-sun', 'fa-adjust');
            btnIcon.classList.add('fa-' + icon);
        }
    }
}

/**
 * Shows the return link if we're in Config and a real document is loaded
 * @param {Document} doc The article document
 */
function showReturnLinkIfConfigActive(doc) {
    // If we are in Config and a real document has been loaded already, expose return link so user can see the result of the change
    // DEV: The Placeholder string below matches the dummy article.html that is loaded before any articles are loaded
    if (document.getElementById('liConfigureNav').classList.contains('active') && doc &&
        // Check if the document contains a meta element with name="description"
        !(doc.querySelector('meta[content="Placeholder for injecting an article into the iframe or window"]'))) {
        showReturnLink();
    }
}

/**
 * Calculates relative luminance of a colour using WCAG formula
 * @param {String} rgbString RGB or RGBA colour string from getComputedStyle() (e.g., "rgb(255, 255, 255)" or "rgba(0, 0, 0, 0.5)")
 *     Note: getComputedStyle() always returns colours in rgb/rgba format, regardless of how they were originally specified
 * @returns {Number|null} Luminance value between 0 and 1, or null if parsing fails or colour is transparent
 */
function getLuminance (rgbString) {
    var match = rgbString.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!match) return null;

    // Check for transparent background (alpha = 0)
    var alpha = match[4] !== undefined ? parseFloat(match[4]) : 1;
    if (alpha === 0) return null; // Skip transparent backgrounds

    var r = parseInt(match[1]) / 255;
    var g = parseInt(match[2]) / 255;
    var b = parseInt(match[3]) / 255;

    // Apply sRGB gamma correction
    r = r <= 0.03928 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
    g = g <= 0.03928 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
    b = b <= 0.03928 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);

    // Calculate relative luminance using WCAG formula
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Detects whether the content in a document appears to be dark-themed by analyzing
 * the luminance of background and text colours of key content elements
 *
 * @param {Document} doc The document to analyze
 * @returns {Boolean} True if content appears dark-themed, false otherwise
 */
function detectDarkContent (doc) {
    if (!doc || !doc.body) return false;

    // Sample multiple key content elements to determine overall theme
    var elementsToCheck = [
        { el: doc.body, name: 'body' },
        { el: doc.querySelector('main'), name: 'main' },
        { el: doc.querySelector('article'), name: 'article' },
        { el: doc.querySelector('[role="main"]'), name: '[role="main"]' },
        { el: doc.querySelector('.content'), name: '.content' },
        { el: doc.querySelector('#content'), name: '#content' }
    ].filter(function (item) { return item.el !== null; });

    var darkCount = 0;
    var totalCount = 0;

    for (var i = 0; i < elementsToCheck.length; i++) {
        var element = elementsToCheck[i].el;
        var styles = doc.defaultView.getComputedStyle(element);
        var bgLuminance = getLuminance(styles.backgroundColor);
        var textLuminance = getLuminance(styles.color);

        if (bgLuminance !== null && textLuminance !== null) {
            totalCount++;
            var isDark = bgLuminance < 0.3 && textLuminance > bgLuminance;
            if (isDark) {
                darkCount++;
            }
        }
    }

    // Content is dark if majority of sampled elements have dark backgrounds
    return totalCount > 0 && (darkCount / totalCount) >= 0.5;
}

/**
 * Applies the requested app and content theme
 *
 * A <theme> string consists of two parts, the appTheme (theme to apply to the app shell only), and an optional
 * contentTheme beginning with an underscore: e.g. 'dark_invert' = 'dark' (appTheme) + '_invert' (contentTheme)
 * Current themes are: light, dark, dark_invert, dark_mwInvert, dark_wikimediaNative, but code below is written for extensibility
 * For each appTheme (except the default 'light'), a corresponding set of rules must be present in app.css
 * For each contentTheme (except _wikimediaNative), a stylesheet must be provided in www/css that is named 'kiwixJS' + contentTheme
 * The _wikimediaNative theme is an exception: it uses the ZIM's built-in theme system via native CSS classes
 * A rule may additionally be needed in app.css for full implementation of contentTheme
 *
 * @param {String} theme The theme to apply (light|dark|auto[_invert|_mwInvert|_wikimediaNative])
 * @returns {String} The actual theme applied (may differ from requested theme if fallback occurred)
 */
function applyAppTheme (theme) {
    // Parse and validate theme
    var parsed = parseTheme(theme);
    var appTheme = parsed.appTheme;
    var contentTheme = parsed.contentTheme;
    var requestedContentTheme = parsed.requestedContentTheme;

    // Get DOM elements
    var htmlEl = document.querySelector('html');
    var footer = document.querySelector('footer');
    var oldTheme = htmlEl.dataset.theme || '';
    const library = document.getElementById('libraryContent');
    // Get a fresh reference to articleContent to avoid issues with mutable articleContainer
    const articleContent = document.getElementById('articleContent');

    // Start with a clean slate
    // Remove classes one at a time for IE11 compatibility
    library.classList.remove('_wikimediaNative');
    library.classList.remove('_mwInvert');
    library.classList.remove('_invert');

    // Get article document
    var doc = getArticleDocument();

    // Process old theme
    var oldAppTheme = oldTheme ? isDarkTheme(oldTheme) ? 'dark' : 'light' : null;
    var oldContentTheme = oldTheme.replace(/^[^_]*/, '');

    // Remove old app theme
    if (oldAppTheme) {
        htmlEl.classList.remove(oldAppTheme);
    }
    footer.classList.remove(oldContentTheme || '_light');

    // Apply new app theme
    // Note: 'light' is the default state, so we only add a class for 'dark'
    if (appTheme === 'dark') {
        htmlEl.classList.add('dark');
    } else {
        htmlEl.classList.remove('dark');
    }

    // Add contentTheme to footer to avoid dark CSS rule being applied when content is not dark
    footer.classList.add(contentTheme || '_light');

    // Update help text and descriptions
    updateThemeUI(theme, requestedContentTheme, oldContentTheme);

    // Remove the contentTheme for auto themes whenever system is in light mode
    if (/^auto/.test(theme) && appTheme === 'light') contentTheme = null;

    // Clean up old content theme if switching themes
    if (oldContentTheme && oldContentTheme !== contentTheme) {
        cleanupOldContentTheme(oldContentTheme, doc, articleContent);
    }

    // Skip all content theme manipulation if disabled by user (purist mode)
    if (!params.enableContentTheme) {
        contentTheme = null;
        console.info('[Theme] Content theme manipulation disabled - displaying ZIM content as archived');
    } else {
        // Resolve content theme (handles _wikimediaNative fallbacks)
        contentTheme = resolveContentTheme(contentTheme, appTheme, doc);

        // Auto-detect dark content in Zimit archives to prevent UI/content theme clash
        // Skip only if user explicitly chose an invert-style theme (_invert or _mwInvert)
        // _wikimediaNative is the system default for Wikimedia ZIMs, so we still auto-detect for Zimit
        if (/zimit/.test(params.zimType) && !/_(?:mw)?[Ii]nvert/.test(requestedContentTheme) && doc) {
            // Force synchronous reflow by reading offsetHeight (prevents stale computed styles in subsequent detectDarkContent call)
            if (doc.body) {
                void doc.body.offsetHeight;
            }

            var contentAppearsDark = detectDarkContent(doc);

            if (contentAppearsDark && appTheme === 'light') {
                console.info('[Theme Auto-Detect] Zimit content appears dark-themed while app is light, applying _invert');
                contentTheme = '_invert';
            } else if (!contentAppearsDark && appTheme === 'dark') {
                console.info('[Theme Auto-Detect] Zimit content appears light-themed while app is dark, applying _invert');
                contentTheme = '_invert';
            } else if (contentAppearsDark && appTheme === 'dark') {
                // Both are dark - no inversion needed
                console.info('[Theme Auto-Detect] Zimit content appears dark-themed and app is dark, removing inversion');
                contentTheme = null;
            } else if (!contentAppearsDark && appTheme === 'light') {
                // Both are light - no inversion needed
                console.info('[Theme Auto-Detect] Zimit content appears light-themed and app is light, removing inversion');
                contentTheme = null;
            }
        }

        // Apply content theme based on type
        if (contentTheme === '_wikimediaNative' && doc && doc.documentElement) {
            // Apply native Wikimedia theme
            applyNativeWikimediaTheme(doc, appTheme);
        } else if (!contentTheme && params.isWikimediaZim && doc && doc.documentElement) {
            // Handle plain light/dark themes on Wikimedia ZIMs (no content theme suffix)
            // Apply native theme classes if ZIM supports it, to override OS preference
            var zimHasNativeTheme = detectNativeZIMThemeSupport(doc);
            if (zimHasNativeTheme) {
                applyNativeWikimediaTheme(doc, appTheme);
            }
        } else if (contentTheme && contentTheme !== '_wikimediaNative') {
            // Apply invert-style content theme
            applyInvertContentTheme(contentTheme, doc, articleContent);
        }
    }

    // Show return link if in Config
    showReturnLinkIfConfigActive(doc);

    // Update colour scheme button
    updateColourSchemeButton(theme);

    // Return the actual theme applied
    var actualTheme = appTheme + (contentTheme || '');
    htmlEl.dataset.theme = actualTheme;

    // Log theme application details for developers
    console.debug('[applyAppTheme] Requested:', theme, '| Applied:', actualTheme,
        '| App:', appTheme, '| Content:', contentTheme || 'none',
        '| Fallback:', requestedContentTheme !== (contentTheme || ''));

    return actualTheme;
}

// Helper function to apply native Wikimedia theme classes
function applyNativeWikimediaTheme(doc, appTheme) {
    if (appTheme === 'dark') {
        // Dark mode: force night theme
        if (!doc.documentElement.classList.contains('skin-theme-clientpref-night')) {
            doc.documentElement.classList.add('skin-theme-clientpref-night');
        }
        // Remove classes one at a time for IE11 compatibility
        doc.documentElement.classList.remove('skin-theme-clientpref-os');
        doc.documentElement.classList.remove('skin-theme-clientpref-day');
    } else {
        // Light mode: remove all classes then explicitly set day theme
        // Remove classes one at a time for IE11 compatibility
        doc.documentElement.classList.remove('skin-theme-clientpref-night');
        doc.documentElement.classList.remove('skin-theme-clientpref-os');
        doc.documentElement.classList.remove('skin-theme-clientpref-day');
        doc.documentElement.classList.add('skin-theme-clientpref-day');
    }
}

/**
 * Removes the max-width limit that the Vector 2022 skin applies to Wikimedia articles, if the user has enabled
 * this in Configuration. We switch the skin's own client preference class from limited (1) to full (0) width,
 * which is what the "Wide" option does on Wikipedia. In Restricted mode the class is moved from <html> to <body>.
 * @param {Document} doc The document of the loaded article
 */
function applyArticleWidth (doc) {
    if (!params.wideArticleWidth || !doc) return;
    var limitedElements = doc.querySelectorAll('.vector-feature-limited-width-clientpref-1');
    for (var i = 0; i < limitedElements.length; i++) {
        limitedElements[i].classList.remove('vector-feature-limited-width-clientpref-1');
        limitedElements[i].classList.add('vector-feature-limited-width-clientpref-0');
    }
}

/**
 * Applies the article text size chosen in Configuration. If the browser supports CSS zoom, we zoom the article iframe
 * rather than the article's own document, because this works like the browser's zoom for that frame: the article's
 * viewport becomes narrower, so responsive layouts reflow instead of overflowing, text sized in px is scaled as well
 * as text sized in em or rem, and the zoom is kept across navigation and applies to nested iframes (e.g. in Zimit).
 * Otherwise (e.g. Firefox before version 126, or IE11, whose zoom doesn't reflow the article) we fall back to setting a percentage font-size on the article's root element
 */
function applyArticleZoom () {
    const iframe = document.getElementById('articleContent');
    if (params.isArticleZoomSupported) {
        iframe.style.zoom = params.articleZoom === 100 ? '' : params.articleZoom / 100;
    } else {
        // The article may not be loaded yet or may be cross-origin, in which case it is handled when it loads
        try {
            var doc = iframe.contentDocument;
            // Classic Zimit archives show the article in a nested iframe in ServiceWorker mode
            var replay = doc && doc.getElementById('replay_iframe');
            applyArticleFontSize(replay && replay.contentDocument ? replay.contentDocument : doc);
        } catch { /* ignore */ }
    }
}

/**
 * Fallback for browsers without CSS zoom: sets the article text size as a percentage font-size on the root element of
 * the article's document. The document is replaced on every navigation, so this must be called each time an article loads.
 * It does nothing if CSS zoom is supported, because then the iframe itself is zoomed
 * @param {Document} doc The article's document
 */
function applyArticleFontSize (doc) {
    if (params.isArticleZoomSupported || !doc || !doc.documentElement) return;
    doc.documentElement.style.fontSize = params.articleZoom === 100 ? '' : params.articleZoom + '%';
}

/**
 * Gets the CSS height to set on the article iframe so that it fills the given height in the app's window,
 * because CSS zoom scales the iframe's own height as well as its contents (the fallback does not zoom the iframe)
 * @param {Number} height The height in pixels that the iframe should fill in the app's window
 * @returns {String} The height to set on the iframe, in px
 */
function getArticleIframeHeight (height) {
    return (params.isArticleZoomSupported ? height * 100 / params.articleZoom : height) + 'px';
}

// Determines whether the user has requested a dark theme based on preference and browser settings
function isDarkTheme (theme) {
    return /^auto/.test(theme) ? !!window.matchMedia('(prefers-color-scheme:dark)').matches : theme.replace(/_.*$/, '') === 'dark';
}

// Displays the return link and handles click event. Called by applyAppTheme()
function showReturnLink () {
    var viewArticle = document.getElementById('viewArticle');
    viewArticle.style.display = 'block';
}

/**
 * Detects whether the currently loaded Wikimedia article uses Wikimedia's native automatic theme system
 * Each article is checked individually as support may vary between articles in the same ZIM
 * @param {Document} zimDocument The document of the currently loaded ZIM article
 * @returns {Boolean} True if the article has Wikimedia's native automatic theme system; false otherwise
 */
function detectNativeZIMThemeSupport (zimDocument) {
    var hasProvidedWikimediaTheme = false;
    if (params.isWikimediaZim) {
        var htmlElement = zimDocument ? zimDocument.documentElement : null;
        if (htmlElement) {
            // First check if we've already detected and marked this specific article
            if (htmlElement.hasAttribute('data-kiwix-has-skin-theme-clientpref')) {
                hasProvidedWikimediaTheme = htmlElement.getAttribute('data-kiwix-has-skin-theme-clientpref') === 'true';
            } else if (htmlElement.classList) {
                // Initial detection: check if the html element has one of the dark colour scheme preference classes
                hasProvidedWikimediaTheme = /skin-theme-clientpref-(os|night)/.test(htmlElement.classList);
                // Remember this detection for subsequent theme switches on the same article
                htmlElement.setAttribute('data-kiwix-has-skin-theme-clientpref', hasProvidedWikimediaTheme ? 'true' : 'false');
            }
        }
        return hasProvidedWikimediaTheme;
    }
    return false;
}

/**
 * Opens or closes the collapsible navbar, keeping the toggler's aria-expanded state in sync.
 * Bootstrap's collapse plugin used to maintain that attribute for us, but we no longer load it,
 * so every path that opens or closes the navbar must go through this function.
 * @param {Boolean} [show] True to open the navbar, false to close it; omit to toggle current state
 */
function toggleNavbar (show) {
    var navbarCollapse = document.querySelector('.navbar-collapse');
    var toggler = document.querySelector('.navbar-toggler');
    if (!navbarCollapse) return;
    // NB the second ('force') argument of classList.toggle is unsupported in IE11, so we branch manually
    var expanded = typeof show === 'undefined' ? !navbarCollapse.classList.contains('show') : !!show;
    if (expanded) navbarCollapse.classList.add('show');
    else navbarCollapse.classList.remove('show');
    if (toggler) toggler.setAttribute('aria-expanded', expanded ? 'true' : 'false');
}

// Function to switch back to currently loaded page
function returnToCurrentPage () {
    document.getElementById('liConfigureNav').classList.remove('active');
    document.getElementById('liAboutNav').classList.remove('active');
    document.getElementById('liHomeNav').classList.add('active');
    document.getElementById('btnHome').focus();
    toggleNavbar(false);
    tabTransitionToSection('home', params.showUIAnimations);
    const welcomeText = document.getElementById('welcomeText');
    welcomeText.style.display = 'none';
    document.getElementById('viewArticle').style.display = 'none';
}

// Reports an error in loading one of the ASM or WASM machines to the UI API Status Panel
// This can't be done in app.js because the error occurs after the API panel is first displayed
function reportAssemblerErrorToAPIStatusPanel (decoderType, error, assemblerMachineType) {
    console.error('Could not instantiate any ' + decoderType + ' decoder!', error);
    params.decompressorAPI.assemblerMachineType = assemblerMachineType;
    params.decompressorAPI.errorStatus = (translateUI.t('api-decompressor-error-loading-part1') || 'Error loading') + ' ' + decoderType + ' ' +
        (translateUI.t('api-decompressor-error-loading-part2') || 'decompressor!');
    var decompAPI = document.getElementById('decompressorAPIStatus');
    decompAPI.textContent = (translateUI.t('api-decompressor-label') || 'Decompressor API:') + ' ' + params.decompressorAPI.errorStatus;
    decompAPI.className = 'apiBroken';
    document.getElementById('apiStatusDiv').className = 'card card-danger';
}

// Reports the search provider to the API Status Panel
function reportSearchProviderToAPIStatusPanel (provider) {
    var providerAPI = document.getElementById('searchProviderStatus');
    if (providerAPI) { // NB we need this so that tests don't fail
        providerAPI.textContent = (translateUI.t('api-searchprovider-label') || 'Search Provider:') + ' ' + (/^fulltext/.test(provider)
            ? (translateUI.t('api-searchprovider-title') || 'Title') + ' + Xapian [' + provider + ']'
            : /^title/.test(provider) ? (translateUI.t('api-searchprovider-titleonly') || 'Title only') + ' [' + provider + ']'
            : (translateUI.t('api-error-uninitialized_masculine') || 'Not initialized'));
        providerAPI.className = /^fulltext/.test(provider) ? 'apiAvailable' : !/ERROR/.test(provider) ? 'apiUnavailable' : 'apiBroken';
    }
}

/**
 * Warn the user that they clicked on an external link, and open it in a new tab
 *
 * @param {Event} event The click event to handle. If not provided, then clickedAnchor must be provided.
 * @param {Element} clickedAnchor The DOM anchor that has been clicked (optional, defaults to event.target)
 * @param {ZIMArchive} archive The archive object from which the link was scraped (optional)
 */
function warnAndOpenExternalLinkInNewTab (event, clickedAnchor, archive) {
    if (event) {
        // We have to prevent any blank target from firing on the original event
        event.target.removeAttribute('target');
        event.preventDefault();
        event.stopPropagation();
    }
    if (!clickedAnchor) clickedAnchor = event.target;
    // This is for Zimit-style relative links where the link isn't in the archive, so we have to reconstruct the original URL it was scraped from
    if (archive && articleContainer.contentWindow && clickedAnchor.origin === articleContainer.contentWindow.location.origin) {
        clickedAnchor.href = clickedAnchor.href.replace(clickedAnchor.origin, archive.source.replace(/\/$/, ''));
    }
    var target = clickedAnchor.target;
    if (!target) {
        target = '_blank';
    }
    let href = clickedAnchor.href;
    // @WORKAROUND: Note that for Zimit2 ZIMs (only), any querystring in an external link will be overencoded.
    // See https://github.com/kiwix/kiwix-js/issues/1258. DEV: Monitor this issue, and remove the workaround if it is fixed upstream.
    if (params.zimType === 'zimit2') {
        href = decodeURIComponent(href);
    }
    if (params.hideExternalLinkWarning) {
        window.open(href, target);
        return;
    }
    var message = translateUI.t('dialog-open-externalurl-message') || '<p>Do you want to open this external link?';
    if (target === '_blank') {
        message += ' ' + (translateUI.t('dialog-open-externalurl-newtab') || '(in a new tab)');
    }
    // The URL is shown as text: it is escaped for display only, and the original is opened below
    message += '</p><p style="word-break:break-all;">' + util.escapeHtml(href) + '</p>';
    systemAlert(message, translateUI.t('dialog-open-externalurl-title') || 'Opening external link', true, null, null, null, null, true).then(function (response) {
        if (response) {
            window.open(href, target);
        }
    });
}

/**
 * Finds the closest enclosing element matching a selector.
 * Compatible with modern browsers and legacy browsers without Element.prototype.closest (e.g. IE11).
 *
 * @param {Element} element The starting DOM element
 * @param {String} selector CSS selector to match
 * @returns {Element|null} Closest matching enclosing element or null
 */
function closestElement (element, selector) {
    if (!element || element.nodeType !== 1) return null;
    if (typeof element.closest === 'function') {
        return element.closest(selector);
    }
    // Fallback for legacy browsers such as IE11
    var current = element;
    while (current && current.nodeType === 1) {
        var matches = current.matches || current.msMatchesSelector || current.webkitMatchesSelector;
        if (matches && matches.call(current, selector)) {
            return current;
        }
        current = current.parentElement || current.parentNode;
    }
    return null;
}

/**
 * Finds the closest <a> or <area> enclosing tag of an element.
 * Returns undefined if there isn't any.
 *
 * @param {Element} element The element to test
 * @returns {Element|undefined} closest enclosing anchor tag (if any)
 */
function closestAnchorEnclosingElement (element) {
    return closestElement(element, 'a,area') || undefined;
}

/**
 * Get the base language code that has been set in the browser
 * If the browser language is unavailable, the default language is set to British English
 *
 * @returns {Object} A language object consisting of a base language code and a locale
 */

function getBrowserLanguage () {
    // This defines the default language to return if user hasn't selected one
    var language = {
        base: 'en',
        locale: 'GB'
    }
    var fullLanguage = navigator.language || navigator.userLanguage;
    if (fullLanguage) {
        language.base = fullLanguage.replace(/-.+$/, '').toLowerCase();
        language.locale = fullLanguage.replace(/^[^-]+-/, '').toUpperCase();
    }
    return language;
}

/**
 * Handles the click on the title of an article in search results
 * @param {Event} event The click event to handle
 * @param {Function} findDirEntryCallback Callback to find and launch article
 */
function handleTitleClick(event, findDirEntryCallback) {
    event.preventDefault();
    // User may have clicked on a child element of the list item if it contains HTML (for example, italics),
    // so we may need to find the closest list item
    let target = event.target;
    if (!/list-group-item/.test(target.className)) {
        console.warn('User clicked on child element of list item, looking for parent...');
        while (target && !/list-group-item/.test(target.className)) {
            target = target.parentNode;
        }
        if (!target) {
            // No list item found, so we can't do anything
            console.warn('No list item could be found for clicked event!');
            return;
        }
    }
    var dirEntryId = decodeURIComponent(target.getAttribute('dirEntryId'));
    findDirEntryCallback(dirEntryId);
}

/**
 * Creates the links of the search results list. Titles are set as text, so that a title containing angle brackets
 * (e.g. `<video>`) is shown in full instead of being parsed as HTML [kiwix-js #1610]
 * @param {Array} entriesArray Array of directory entries
 * @param {Number} length Number of items to process
 * @returns {DocumentFragment} A fragment containing one link per directory entry
 */
function createArticleListLinks (entriesArray, length) {
    var fragment = document.createDocumentFragment();
    for (var i = 0; i < length; i++) {
        var dirEntry = entriesArray[i];
        var link = document.createElement('a');
        link.setAttribute('href', '#');
        link.setAttribute('dirEntryId', encodeURIComponent(dirEntry.toStringId()));
        link.className = i === 0 ? 'list-group-item hover' : 'list-group-item';
        link.setAttribute('role', 'option');
        var title = dirEntry.title || dirEntry.getTitleOrUrl();
        // Make title bold if entry has a snippet
        if (dirEntry.snippet) {
            var strong = document.createElement('strong');
            strong.textContent = title;
            link.appendChild(strong);
        } else {
            link.textContent = title;
        }
        fragment.appendChild(link);
    }
    return fragment;
}

/**
 * Creates and inserts snippet elements for search results
 * @param {Array} entriesArray Array of directory entries
 * @param {NodeList} links The article link elements  
 * @param {Number} length Number of items to process
 */
function createSnippetElements(entriesArray, links, length) {
    for (var i = 0; i < length; i++) {
        var dirEntry = entriesArray[i];
        
        // Add snippet if it exists
        if (dirEntry.snippet && links[i]) {
            var snippetId = 'snippet-' + i;
            
            // Create snippet container
            var snippetContainer = document.createElement('div');
            snippetContainer.className = 'snippet-container';
            
            // Create and populate snippet header
            var snippetHeader = document.createElement('div');
            snippetHeader.className = 'snippet-header';
            snippetHeader.tabIndex = 0;
            snippetHeader.setAttribute('data-target', snippetId);
            snippetHeader.setAttribute('aria-expanded', 'false');
            
            var indicator = document.createElement('span');
            indicator.className = 'snippet-indicator';
            indicator.textContent = '▶';
            
            var preview = document.createElement('span');
            preview.className = 'snippet-preview';
            preview.innerHTML = dirEntry.snippet.substring(0, 80) + '...';
            
            snippetHeader.appendChild(indicator);
            snippetHeader.appendChild(preview);
            
            // Create snippet content
            var content = document.createElement('div');
            content.id = snippetId;
            content.className = 'snippet-content collapsed';
            content.innerHTML = dirEntry.snippet;
            
            // Assemble and insert
            snippetContainer.appendChild(snippetHeader);
            snippetContainer.appendChild(content);
            
            // Insert after the article link
            links[i].parentNode.insertBefore(snippetContainer, links[i].nextSibling);
        }
    }
}

/**
 * Expands or collapses fulltext search snippet content when the header is selected
 * @param {Element} ele The container element that was selected 
 * @param {Event} ev The event to handle or null if called programmatically  
*/
function toggleSnippet (ele, ev) {
    if (ev) {
        ev.preventDefault();
        ev.stopPropagation(); // Prevent triggering the article link        
    }
    var header = ele.children[0]; // Snippet header
    var content = ele.children[1]; // Snippet content
    var isExpanded = header.getAttribute('aria-expanded') === 'true';
    if (isExpanded) {
        // Collapse
        content.classList.add('collapsed');
        header.setAttribute('aria-expanded', 'false');
    } else {
        // Expand
        content.classList.remove('collapsed');
        header.setAttribute('aria-expanded', 'true');
    }
}

/**
 * Attaches event listeners to article list and snippet container elements
 * @param {Function} findDirEntryCallback Function to find and launch article by dirEntryId
 * @param {Object} appstate App state object containing search status
 */
function attachArticleListEventListeners(findDirEntryCallback, appstate) {
    // We have to use mousedown below instead of click as otherwise the prefix blur event fires first
    // and prevents this event from firing; note that touch also triggers mousedown
    document.querySelectorAll('#articleList a, .snippet-container').forEach(function (element) {
        element.addEventListener('mousedown', function (e) {
            if (element.classList.contains('snippet-container')) {
                // Handle snippet toggle
                toggleSnippet(element, e);
            } else {
                // Handle article link
                appstate.search.status = 'cancelled';
                handleTitleClick(e, findDirEntryCallback);
            }
        });
        
        // Add hover functionality for snippet containers with delay
        if (element.classList.contains('snippet-container')) {
            var hoverTimeout;
            element.addEventListener('mouseenter', function () {
                // Clear any existing timeout
                if (hoverTimeout) {
                    clearTimeout(hoverTimeout);
                }
                // Set a delay before expanding (e.g., 300ms)
                hoverTimeout = setTimeout(function() {
                    // Safety check: ensure the element still has the expected children
                    if (element.children.length < 2) return;
                    
                    var header = element.children[0];
                    var content = element.children[1];
                    var isExpanded = header.getAttribute('aria-expanded') === 'true';
                    // Only expand if not already expanded
                    if (!isExpanded) {
                        content.classList.remove('collapsed');
                        header.setAttribute('aria-expanded', 'true');
                    }
                }, 400);
            });
            
            element.addEventListener('mouseleave', function () {
                // Clear the timeout if user leaves before delay completes
                if (hoverTimeout) {
                    clearTimeout(hoverTimeout);
                    hoverTimeout = null;
                }
                // Safety check: ensure the element still has the expected children
                if (element.children.length < 2) return;
                
                // Always collapse on mouse leave
                // var header = element.children[0];
                // var content = element.children[1];
                // content.classList.add('collapsed');
                // header.setAttribute('aria-expanded', 'false');
            });
        }
    });
}


/**
 * Functions and classes exposed by this module
 */
export default {
    hideSlidingUIElements: hideSlidingUIElements,
    showSlidingUIElements: showSlidingUIElements,
    scroller: scroller,
    systemAlert: systemAlert,
    isFileAccessError: isFileAccessError,
    fileAccessErrorMessage: fileAccessErrorMessage,
    feedNodeWithDataURI: feedNodeWithDataURI,
    getDataUriFromUint8Array: getDataUriFromUint8Array,
    determineCanvasElementsWorkaround: determineCanvasElementsWorkaround,
    replaceCSSLinkWithInlineCSS: replaceCSSLinkWithInlineCSS,
    deriveZimUrlFromRelativeUrl: deriveZimUrlFromRelativeUrl,
    resolveImageUrl: resolveImageUrl,
    transformArticleHtmlForRestrictedMode: transformArticleHtmlForRestrictedMode,
    setUpTOC: setUpTOC,
    closeTOC: closeTOC,
    toggleNavbar: toggleNavbar,
    removeUrlParameters: removeUrlParameters,
    displayActiveContentWarning: displayActiveContentWarning,
    displayFileDownloadAlert: displayFileDownloadAlert,
    checkUpdateStatus: checkUpdateStatus,
    checkServerIsAccessible: checkServerIsAccessible,
    setWindowTitle: setWindowTitle,
    spinnerDisplay: spinnerDisplay,
    isElementInView: isElementInView,
    removeAnimationClasses: removeAnimationClasses,
    tabTransitionToSection: tabTransitionToSection,
    applyAppTheme: applyAppTheme,
    isDarkTheme: isDarkTheme,
    detectNativeZIMThemeSupport: detectNativeZIMThemeSupport,
    applyArticleWidth: applyArticleWidth,
    applyArticleZoom: applyArticleZoom,
    applyArticleFontSize: applyArticleFontSize,
    getArticleIframeHeight: getArticleIframeHeight,
    reportAssemblerErrorToAPIStatusPanel: reportAssemblerErrorToAPIStatusPanel,
    reportSearchProviderToAPIStatusPanel: reportSearchProviderToAPIStatusPanel,
    warnAndOpenExternalLinkInNewTab: warnAndOpenExternalLinkInNewTab,
    closestElement: closestElement,
    closestAnchorEnclosingElement: closestAnchorEnclosingElement,
    getBrowserLanguage: getBrowserLanguage,
    returnToCurrentPage: returnToCurrentPage,
    fromSection: fromSection,
    handleTitleClick: handleTitleClick,
    createArticleListLinks: createArticleListLinks,
    createSnippetElements: createSnippetElements,
    toggleSnippet: toggleSnippet,
    attachArticleListEventListeners: attachArticleListEventListeners,
    queueWebpDecode: queueWebpDecode,
    transcodeWebpToDataUri: transcodeWebpToDataUri,
    processSequentialQueue: processSequentialQueue
};
