import { strict as assert } from 'node:assert';
import uiUtil from '../../../www/js/lib/uiUtil.js';

/* global describe, it */

describe('Zimit replay link lookup', function () {
    const root = 'http://localhost/archive.zim/';
    const modern = { zimType: 'zimit2', zimitPrefix: '-/' };
    const older = { zimType: 'zimit2', zimitPrefix: '100r.co/' };
    const classic = { zimType: 'zimit', zimitPrefix: 'A/100r.co/' };

    function lookup (href, pseudoDomainPath, archive = modern, namespace = 'C/') {
        const anchor = new URL(href);
        return uiUtil.getReplayLinkZimUrl(anchor, root, namespace, pseudoDomainPath, archive, archive.zimType);
    }

    it('keeps the marker for a modern Zimit2 destination', function () {
        assert.equal(lookup('https://100r.co/site/about.html', '100r.co/site/about.html'), 'C/-/100r.co/site/about.html');
    });

    it('preserves an older unprefixed Zimit2 path', function () {
        assert.equal(lookup('https://100r.co/site/about.html', '100r.co/site/about.html', older), 'C/100r.co/site/about.html');
    });

    it('does not duplicate an existing marker', function () {
        assert.equal(lookup('https://100r.co/site/about.html', '-/100r.co/site/about.html'), 'C/-/100r.co/site/about.html');
    });

    it('uses the destination host for another captured site', function () {
        assert.equal(lookup('https://other.example/page', 'other.example/page'), 'C/-/other.example/page');
    });

    it('constructs a candidate for an external URL for the existing archive check', function () {
        assert.equal(lookup('https://outside.example/path', 'outside.example/path'), 'C/-/outside.example/path');
    });

    it('retains the Classic replay namespace', function () {
        assert.equal(lookup('https://100r.co/site/about.html', '100r.co/site/about.html', classic, 'C/A/'), 'C/A/100r.co/site/about.html');
    });

    it('keeps a query in the key and excludes a fragment on a web-facing URL', function () {
        assert.equal(lookup('https://100r.co/page?x=one%20two#section', '100r.co/page'), 'C/-/100r.co/page?x=one two');
    });

    it('retains the existing fragment behavior for resolved local URLs', function () {
        const href = root + 'C/-/100r.co/page#section';
        assert.equal(lookup(href, '-/archive.zim/C/-/100r.co/page'), 'C/-/100r.co/page#section');
    });

    it('decodes encoded paths and query values as before', function () {
        assert.equal(lookup('https://100r.co/a%20b?x=%2B', '100r.co/a%20b'), 'C/-/100r.co/a b?x=+');
    });

    it('uses the global type for decoding when it differs from the selected archive', function () {
        const anchor = new URL('https://100r.co/a%20b');
        assert.equal(uiUtil.getReplayLinkZimUrl(anchor, root, 'C/', '100r.co/a%20b', modern, 'open'), 'C/-/100r.co/a%20b');
    });

    it('keeps an already resolved local archive path', function () {
        const href = root + 'C/-/100r.co/site/about.html';
        assert.equal(lookup(href, '-/archive.zim/C/-/100r.co/site/about.html'), 'C/-/100r.co/site/about.html');
    });

    it('keeps the existing pseudo-relative archive URL handling', function () {
        const href = 'https://host.example/archive.zim/C/-/100r.co/page';
        assert.equal(lookup(href, 'host.example/archive.zim/C/-/100r.co/page'), 'C/-/100r.co/page');
    });
});
