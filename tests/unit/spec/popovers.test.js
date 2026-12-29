/* eslint-disable no-undef */
/**
 * Tests popover hover/touch delays, single-instance enforcement, nested markup anchor tracking,
 * and loading-state cleanup retries (#1579).
 */

import { assert } from 'chai';
import sinon from 'sinon';
import '../js/init.js';
import popovers from '../../../www/js/lib/popovers.js';

/**
 * Creates an anchor element with optional inner HTML and appends it to document.body
 * @param {String} href Link href attribute
 * @param {String} [innerHTML] Optional markup inside the anchor
 * @returns {HTMLAnchorElement} The created anchor element
 */
function createAnchor (href, innerHTML) {
    const anchor = document.createElement('a');
    anchor.setAttribute('href', href);
    anchor.innerHTML = innerHTML || href;
    document.body.appendChild(anchor);
    return anchor;
}

/**
 * Creates a mock archive whose getDirEntryByPath can resolve immediately or be controlled manually
 * @param {Object} [options] Configuration for article content or deferred resolution
 * @returns {Object} Mock ZIMArchive with a flush/resolve helper when deferred
 */
function createMockArchive (options) {
    const opts = options || {};
    const pending = [];
    return {
        pending: pending,
        getDirEntryByPath: function (zimURL) {
            if (opts.defer) {
                return new Promise(function (resolve, reject) {
                    pending.push({ zimURL: zimURL, resolve: resolve, reject: reject });
                });
            }
            return Promise.resolve({ namespace: 'A', url: zimURL.replace(/^A\//, ''), redirect: false });
        },
        readUtf8File: function (dirEntry, callback) {
            const html = '<html><body><p>Sample lede text for ' + dirEntry.url +
                ' containing enough non-whitespace characters to exceed the fifty character minimum.</p></body></html>';
            callback(dirEntry, html);
        }
    };
}

describe('popovers.js', function () {
    let clock;
    let savedParams;
    let addedGetComputedStyle = false;
    let addedDOMParser = false;

    before(function () {
        if (typeof globalThis.getComputedStyle === 'undefined') {
            globalThis.getComputedStyle = window.getComputedStyle.bind(window);
            addedGetComputedStyle = true;
        }
        if (typeof globalThis.DOMParser === 'undefined') {
            globalThis.DOMParser = window.DOMParser;
            addedDOMParser = true;
        }
    });

    after(function () {
        if (addedGetComputedStyle) delete globalThis.getComputedStyle;
        if (addedDOMParser) delete globalThis.DOMParser;
    });

    beforeEach(function () {
        savedParams = {
            useLibzim: params.useLibzim,
            contentInjectionMode: params.contentInjectionMode,
            appType: params.appType
        };
        params.useLibzim = false;
        params.contentInjectionMode = 'serviceworker';
        params.appType = 'HTML5';

        const origMatches = Element.prototype.matches;
        sinon.stub(Element.prototype, 'matches').callsFake(function (selector) {
            if (selector === ':hover') {
                return Boolean(this.dataset && this.dataset.testHover === 'true');
            }
            return origMatches.call(this, selector);
        });
        sinon.stub(console, 'debug');
        sinon.stub(console, 'warn');

        clock = sinon.useFakeTimers();
        document.body.innerHTML = '';
    });

    afterEach(function () {
        popovers.removeKiwixPopoverDivs(document, true);
        clock.restore();
        sinon.restore();
        params.useLibzim = savedParams.useLibzim;
        params.contentInjectionMode = savedParams.contentInjectionMode;
        params.appType = savedParams.appType;
        cleanupDOM();
    });

    it('waits 1200ms before showing a popover on desktop mouseover', async function () {
        const link = createAnchor('Article_A');
        link.dataset.testHover = 'true';
        const archive = createMockArchive();

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: link, clientX: 100 }, link, { baseUrl: 'A/' }, false, archive);

        await clock.tickAsync(600);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);

        await clock.tickAsync(599);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);

        await clock.tickAsync(1);
        const tooltips = document.querySelectorAll('.kiwixtooltip');
        assert.equal(tooltips.length, 1);
        assert.equal(tooltips[0].dataset.href, 'Article_A');
        assert.strictEqual(tooltips[0].anchor, link);
        assert.include(tooltips[0].innerHTML, 'Sample lede text for Article_A');
    });

    it('shows a popover after 600ms of keyboard focus without mouse hover', async function () {
        const link = createAnchor('Article_A');
        link.focus();
        popovers.populateKiwixPopoverDiv({ type: 'focus', target: link }, link, { baseUrl: 'A/' }, false, createMockArchive());

        await clock.tickAsync(599);
        assert.isNull(document.querySelector('.kiwixtooltip'));

        await clock.tickAsync(1);
        assert.strictEqual(document.querySelector('.kiwixtooltip').anchor, link);
    });

    it('keeps 600ms delay for touch events while using 1200ms for mouse pointerdown', async function () {
        const touchLink = createAnchor('Touch_Article');
        touchLink.touched = true;
        const archive = createMockArchive();

        popovers.populateKiwixPopoverDiv({ type: 'touchstart', target: touchLink, touches: [{ clientX: 80 }] }, touchLink, { baseUrl: 'A/' }, false, archive);

        await clock.tickAsync(600);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 1);
        assert.equal(document.querySelector('.kiwixtooltip').dataset.href, 'Touch_Article');

        popovers.removeKiwixPopoverDivs(document, true);

        const mousePointerLink = createAnchor('Mouse_Pointer_Article');
        mousePointerLink.dataset.testHover = 'true';
        popovers.populateKiwixPopoverDiv({ type: 'pointerdown', pointerType: 'mouse', target: mousePointerLink, clientX: 80 }, mousePointerLink, { baseUrl: 'A/' }, false, archive);

        await clock.tickAsync(600);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);

        await clock.tickAsync(600);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 1);
        assert.equal(document.querySelector('.kiwixtooltip').dataset.href, 'Mouse_Pointer_Article');
    });

    it('preserves the pending timer when hovering nested markup inside the same anchor', async function () {
        const link = createAnchor('Nested_Article', '<span id="first">One</span><span id="second">Two</span>');
        link.dataset.testHover = 'true';
        const firstSpan = link.querySelector('#first');
        const secondSpan = link.querySelector('#second');
        const archive = createMockArchive();

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: firstSpan, clientX: 90 }, link, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(800);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: secondSpan, clientX: 95 }, link, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(400);

        const tooltips = document.querySelectorAll('.kiwixtooltip');
        assert.equal(tooltips.length, 1);
        assert.equal(tooltips[0].dataset.href, 'Nested_Article');
    });

    it('cancels the previous pending timer when moving quickly to another link', async function () {
        const linkA = createAnchor('Article_A');
        const linkB = createAnchor('Article_B');
        linkA.dataset.testHover = 'true';
        const archive = createMockArchive();

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: linkA, clientX: 50 }, linkA, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(700);

        linkA.dataset.testHover = 'false';
        linkB.dataset.testHover = 'true';
        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: linkB, clientX: 120 }, linkB, { baseUrl: 'A/' }, false, archive);

        // At 1200ms since linkA hover (500ms since linkB hover), nothing should appear yet
        await clock.tickAsync(500);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);

        // At 1200ms since linkB hover, only linkB's popover should appear
        await clock.tickAsync(700);
        const tooltips = document.querySelectorAll('.kiwixtooltip');
        assert.equal(tooltips.length, 1);
        assert.equal(tooltips[0].dataset.href, 'Article_B');
    });

    it('spares an open popover while crossing another link and replaces it once the new hover settles', async function () {
        const linkA = createAnchor('Article_A');
        const linkB = createAnchor('Article_B');
        linkA.dataset.testHover = 'true';
        const archive = createMockArchive();

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: linkA, clientX: 50 }, linkA, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(1200);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 1);

        // Briefly cross linkB (e.g., on the line above while moving toward the popover)
        linkA.dataset.testHover = 'false';
        linkB.dataset.testHover = 'true';
        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: linkB, clientX: 120 }, linkB, { baseUrl: 'A/' }, false, archive);

        await clock.tickAsync(500);
        let tooltips = document.querySelectorAll('.kiwixtooltip');
        assert.equal(tooltips.length, 1);
        assert.equal(tooltips[0].dataset.href, 'Article_A');

        // Resting on linkB for the full 1200ms replaces Article_A with a single Article_B popover
        await clock.tickAsync(700);
        tooltips = document.querySelectorAll('.kiwixtooltip');
        assert.equal(tooltips.length, 1);
        assert.equal(tooltips[0].dataset.href, 'Article_B');
    });

    it('retries cleanup when removeKiwixPopoverDivs runs while a popover is still loading', async function () {
        const link = createAnchor('Slow_Article');
        link.dataset.testHover = 'true';
        const archive = createMockArchive({ defer: true });

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: link, clientX: 100 }, link, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(1200);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 1);

        // User moves away while the popover is still loading
        link.dataset.testHover = 'false';
        popovers.removeKiwixPopoverDivs(document);

        // After initial 400ms delay + one 250ms retry, the loading popover is still kept while loading
        await clock.tickAsync(400);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 1);
        await clock.tickAsync(250);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 1);

        // Complete loading and let the 900ms loading grace period expire
        archive.pending[0].resolve({ namespace: 'A', url: 'Slow_Article', redirect: false });
        await clock.tickAsync(900);

        // Retry loop + 200ms fadeout removes the previously loading popover instead of orphaning it
        await clock.tickAsync(250);
        await clock.tickAsync(200);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);
    });

    it('handles getArticleLede settling after the popover div was already removed', async function () {
        const linkA = createAnchor('Removed_Before_Resolve');
        linkA.dataset.testHover = 'true';
        const archive = createMockArchive({ defer: true });

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: linkA, clientX: 100 }, linkA, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(1200);
        const divA = document.querySelector('.kiwixtooltip');
        assert.ok(divA);

        popovers.removeKiwixPopoverDivs(document, true);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);

        archive.pending[0].resolve({ namespace: 'A', url: 'Removed_Before_Resolve', redirect: false });
        await clock.tickAsync(0);
        assert.isNull(divA.parentElement);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);

        const linkB = createAnchor('Removed_Before_Reject');
        linkB.dataset.testHover = 'true';
        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: linkB, clientX: 100 }, linkB, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(1200);
        const divB = document.querySelector('.kiwixtooltip');
        assert.ok(divB);

        popovers.removeKiwixPopoverDivs(document, true);
        archive.pending[1].reject(new Error('load failed'));
        await clock.tickAsync(0);
        assert.isFalse(divB.popoverisloading);
        assert.equal(document.querySelectorAll('.kiwixtooltip').length, 0);
    });

    it('does not trigger a new popover for links inside an existing popover', async function () {
        const outerLink = createAnchor('Outer_Article');
        outerLink.dataset.testHover = 'true';
        const archive = createMockArchive();

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: outerLink, clientX: 100 }, outerLink, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(1200);

        const outerDiv = document.querySelector('.kiwixtooltip');
        assert.ok(outerDiv);

        const innerLink = document.createElement('a');
        innerLink.setAttribute('href', 'Inner_Article');
        innerLink.dataset.testHover = 'true';
        outerDiv.appendChild(innerLink);

        popovers.populateKiwixPopoverDiv({ type: 'mouseover', target: innerLink, clientX: 110 }, innerLink, { baseUrl: 'A/' }, false, archive);
        await clock.tickAsync(1200);

        const tooltips = document.querySelectorAll('.kiwixtooltip');
        assert.equal(tooltips.length, 1);
        assert.equal(tooltips[0].dataset.href, 'Outer_Article');
    });
});
