/* eslint-disable no-undef */
/**
 * Checks the URLs of the links and the image in a popover preview in ServiceWorker mode.
 *
 * A '?' or '#' in a ZIM path has to be percent-encoded, or the browser reads it as the start of the querystring or the
 * anchor and requests the path without it. encodeURI does not encode either character [kiwix-js #1595].
 *
 * Links that lead outside the ZIM have to be left as they are, or they open a blank page [kiwix-js #1648].
 */

import { assert } from 'chai';
import '../js/init.js';
import popovers from '../../../www/js/lib/popovers.js';

const lede = '<p><img src="./Question%3F.png" width="100"> The quick brown fox jumps over the lazy dog while the program asked ' +
    '<a href="./What_Is_Love%3F">What Is Love?</a>, <a href="./C%23_(language)">C#</a> and <a href="./Caf%C3%A9">Café</a>, and nobody answered.</p>';

const ledeWithExternalLinks = '<p>The quick brown fox jumps over the lazy dog, as told by <a href="https://de.wikipedia.org/wiki/Fuchs_(Tier)">(de)</a>, ' +
    '<a href="http://example.com/fox?a=1#top">a website</a>, <a href="//fr.wiktionary.org/wiki/renard">Wiktionary</a>, ' +
    '<a href="mailto:fox@example.com">the fox</a>, <a href="tel:+123456789">its phone</a>, <a href="./HTTP_404">HTTP 404</a>, ' +
    '<a href="HTTP_cookie">HTTP cookie</a> and <a href="./Portal:Fox">Portal:Fox</a>.</p>';

const archive = {
    getDirEntryByPath: function (path) {
        return Promise.resolve({ redirect: false, namespace: 'A', url: path.replace(/^A\//, '') });
    },
    readUtf8File: function (entry, callback) {
        const content = entry.url === 'External_Links' ? ledeWithExternalLinks : lede;
        callback(entry, '<html><body>' + content + '</body></html>');
    }
};

// The popover is filled in after a 600 ms hover delay, so each test polls for it for up to 2 s
const POLL_INTERVAL_MS = 20;
const POLL_ATTEMPTS = 100;

/**
 * Opens the popover for a link and waits until it has been filled in
 * @param {String} href The href of the link to hover
 * @returns {Promise<Element>} A Promise for the popover element, or null if it was not filled in
 */
async function openPopover (href) {
    document.body.innerHTML = '<a id="src" href="' + href + '">Some Article</a>';
    const link = document.getElementById('src');
    link.touched = true;
    const ev = { target: link, type: 'mouseover', clientX: 10, clientY: 10 };
    await popovers.populateKiwixPopoverDiv(ev, link, { baseUrl: 'A/' }, false, archive);
    for (let i = 0; i < POLL_ATTEMPTS; i++) {
        const popover = document.querySelector('.kiwixtooltip');
        if (popover && popover.dataset.href === href && popover.querySelector('p a')) return popover;
        await new Promise(function (resolve) { setTimeout(resolve, POLL_INTERVAL_MS); });
    }
    return null;
}

describe('Popover previews (ServiceWorker mode)', function () {
    let savedMode;
    let savedUseLibzim;
    let addedStyle = false;
    let addedParser = false;
    beforeEach(function () {
        if (typeof globalThis.getComputedStyle === 'undefined') {
            globalThis.getComputedStyle = window.getComputedStyle.bind(window);
            addedStyle = true;
        }
        if (typeof globalThis.DOMParser === 'undefined') {
            globalThis.DOMParser = window.DOMParser;
            addedParser = true;
        }
        savedMode = params.contentInjectionMode;
        savedUseLibzim = params.useLibzim;
        params.contentInjectionMode = 'serviceworker';
        params.useLibzim = false;
    });
    afterEach(function () {
        params.contentInjectionMode = savedMode;
        params.useLibzim = savedUseLibzim;
        if (addedStyle) delete globalThis.getComputedStyle;
        if (addedParser) delete globalThis.DOMParser;
    });

    it('keeps a "?" or "#" in a linked title as part of the ZIM path', async function () {
        const popover = await openPopover('./Some_Article');
        assert.isNotNull(popover, 'the popover was not filled in');
        const hrefs = Array.from(popover.querySelectorAll('p a')).map(a => a.getAttribute('href'));
        assert.deepEqual(hrefs, ['/A/What_Is_Love%3F', '/A/C%23_(language)', '/A/Caf%C3%A9']);
    });

    it('keeps a "?" in the image file name as part of the ZIM path', async function () {
        const popover = await openPopover('./Some_Article');
        assert.isNotNull(popover, 'the popover was not filled in');
        const srcs = Array.from(popover.querySelectorAll('img')).map(img => img.getAttribute('src'));
        assert.include(srcs, '/A/Question%3F.png');
    });

    it('resolves links against a previewed article whose folder name contains a "?"', async function () {
        const popover = await openPopover('./Why%3F/Some_Article');
        assert.isNotNull(popover, 'the popover was not filled in');
        assert.equal(popover.querySelector('p a').getAttribute('href'), '/A/Why%3F/What_Is_Love%3F');
    });

    it('does not rewrite links that lead outside the ZIM', async function () {
        const popover = await openPopover('./External_Links');
        assert.isNotNull(popover, 'the popover was not filled in');
        const hrefs = Array.from(popover.querySelectorAll('p a')).map(a => a.getAttribute('href'));
        assert.deepEqual(hrefs, [
            'https://de.wikipedia.org/wiki/Fuchs_(Tier)',
            'http://example.com/fox?a=1#top',
            '//fr.wiktionary.org/wiki/renard',
            'mailto:fox@example.com',
            'tel:+123456789',
            '/A/HTTP_404',
            '/A/HTTP_cookie',
            '/A/Portal%3AFox'
        ]);
    });
});
