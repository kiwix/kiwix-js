import { strict as assert } from 'node:assert';
import uiUtil from '../../../www/js/lib/uiUtil.js';

/* global describe, it */

describe('Inline CSS url() helpers', function () {
    it('resolves double-quoted, single-quoted, and unquoted local URLs with whitespace', function () {
        const css = [
            '.a { background: url(  "../img/a.png"  ); }',
            '.b { background: url(\'../img/b.png\'); }',
            '.c { background: url(  ../img/c.png  ); }'
        ].join('\n');
        const paths = uiUtil.extractLocalCssAssetPaths(css, 'C/css/app.css', 'open');
        assert.deepEqual(paths, ['C/img/a.png', 'C/img/b.png', 'C/img/c.png']);
    });

    it('resolves ../../ relative paths across ZIM namespaces', function () {
        const resolved = uiUtil.resolveLocalCssUrl('../../I/s/Sound-icon.svg', '-/s/style.css', 'open');
        assert.deepEqual(resolved, { zimPath: 'I/s/Sound-icon.svg', fragment: '' });
    });

    it('ignores CSS comments, empty url(), #anchors, data:, http(s):, blob:, and // URLs', function () {
        const css = [
            '/* background: url("../img/commented.png"); */',
            '.a { background: url(); }',
            '.b { background: url(""); }',
            '.c { clip-path: url(#clip); }',
            '.d { background: url("data:image/png;base64,AAAA"); }',
            '.e { background: url("http://example.com/a.png"); }',
            '.f { background: url("https://example.com/b.png"); }',
            '.g { background: url("blob:https://example.com/123"); }',
            '.h { background: url("//cdn.example.com/c.png"); }',
            '@font-face { src: local("Open Sans"), url("../fonts/real.woff") format("woff"); }'
        ].join('\n');
        const paths = uiUtil.extractLocalCssAssetPaths(css, 'C/css/app.css', 'open');
        assert.deepEqual(paths, ['C/fonts/real.woff']);

        const out = uiUtil.replaceLocalCssUrls(css, 'C/css/app.css', 'open', {
            'C/img/commented.png': 'data:image/png;base64,NOPE',
            'C/fonts/real.woff': 'data:font/woff;base64,YES'
        });
        assert.ok(out.includes('/* background: url("../img/commented.png"); */'));
        assert.ok(out.includes('url("data:font/woff;base64,YES")'));
        assert.ok(out.includes('url(#clip)'));
        assert.ok(out.includes('url("data:image/png;base64,AAAA")'));
    });

    it('deduplicates query-string variants and preserves #fragments when replacing', function () {
        const css = [
            '@font-face {',
            '  src: url("../fonts/fa.eot?v=4.1.0");',
            '  src: url("../fonts/fa.eot?#iefix&v=4.1.0") format("embedded-opentype"),',
            '       url("../fonts/fa.svg?v=4.1.0#fontawesomeregular") format("svg");',
            '}'
        ].join('\n');
        const paths = uiUtil.extractLocalCssAssetPaths(css, 'C/css/fa.css', 'open');
        assert.deepEqual(paths, ['C/fonts/fa.eot', 'C/fonts/fa.svg']);

        const out = uiUtil.replaceLocalCssUrls(css, 'C/css/fa.css', 'open', {
            'C/fonts/fa.eot': 'data:application/vnd.ms-fontobject;base64,EOT',
            'C/fonts/fa.svg': 'data:image/svg+xml;base64,SVG'
        });
        assert.ok(out.includes('url("data:application/vnd.ms-fontobject;base64,EOT")'));
        assert.ok(out.includes('url("data:application/vnd.ms-fontobject;base64,EOT#iefix&v=4.1.0")'));
        assert.ok(out.includes('url("data:image/svg+xml;base64,SVG#fontawesomeregular")'));
    });

    it('strips literal query strings via URL.pathname in modern environments even for zimit', function () {
        // deriveZimUrlFromRelativeUrl uses URL.pathname (dropping .search) when URL exists;
        // IE11 fallback uses a.href and keeps the querystring if removeUrlParameters was skipped.
        const openRes = uiUtil.resolveLocalCssUrl('../img/logo.png?v=1#top', 'C/css/site.css', 'open');
        const zimitRes = uiUtil.resolveLocalCssUrl('../img/logo.png?v=1#top', 'C/css/site.css', 'zimit');
        assert.deepEqual(openRes, { zimPath: 'C/img/logo.png', fragment: '#top' });
        assert.deepEqual(zimitRes, { zimPath: 'C/img/logo.png', fragment: '#top' });
    });

    it('decodes encoded %3Fv%3D query strings into the resolved ZIM key', function () {
        const raw = '../../earthscience.stackexchange.com/Content/Img/unified/sprites.svg%3Fv%3Dfcc0ea44ba27';
        const cssUrl = 'C/earthscience.stackexchange.com/Content/primary.css';
        const resolved = uiUtil.resolveLocalCssUrl(raw, cssUrl, 'open');
        assert.deepEqual(resolved, {
            zimPath: 'C/earthscience.stackexchange.com/Content/Img/unified/sprites.svg?v=fcc0ea44ba27',
            fragment: ''
        });
    });

    it('leaves missing assets untouched and avoids throwing on malformed percent-encoding', function () {
        const css = '.a{background:url("../img/missing.png")}.b{background:url("../img/bad%E0%A4%A.png")}';
        const out = uiUtil.replaceLocalCssUrls(css, 'C/css/app.css', 'open', {});
        assert.equal(out, css);
        assert.equal(uiUtil.resolveLocalCssUrl('../img/bad%E0%A4%A.png', 'C/css/app.css', 'open'), null);
    });

    it('does not interpret $-patterns in data URIs and ignores Object.prototype keys', function () {
        const css = '.a{background:url("../img/s.svg")}.b{background:url("../../toString")}';
        const out = uiUtil.replaceLocalCssUrls(css, 'C/css/app.css', 'open', {
            'C/img/s.svg': 'data:image/svg+xml;utf8,<svg>$&$$</svg>'
        });
        assert.ok(out.includes('url("data:image/svg+xml;utf8,<svg>$&$$</svg>")'));
        assert.ok(out.includes('url("../../toString")'));
    });
});