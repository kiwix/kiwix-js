/* eslint-disable no-undef */
/**
 * Unit tests for Zimit2 URL resolution in Restricted mode [kiwix-js #1476].
 *
 * Covers the real-world URL forms encountered in static Zimit2 archives produced by
 * warc2zim 2.0-2.3 (C/<domain>/...) and warc2zim 2.4+ (C/-/<domain>/...):
 *   - stylesheets and assets with query strings (both %3F-encoded and literal ?)
 *   - article links with percent-encoded spaces/characters (stored decoded per OpenZIM spec)
 *   - root-relative (/...) and protocol-relative (//...) URLs
 *   - same-domain http(s):// links
 */

import { expect } from 'chai';
import '../js/init.js';
import uiUtil from '../../../www/js/lib/uiUtil.js';

describe('Zimit2 Restricted mode URL resolution (#1476)', function () {
    describe('getZimit2Roots', function () {
        it('extracts roots for standard warc2zim paths (C/<domain>/...)', function () {
            expect(uiUtil.getZimit2Roots({
                namespace: 'C',
                url: 'tonedear.com/ear-training/absolute-perfect-pitch-test'
            })).to.deep.equal({
                contentRoot: 'C/',
                siteRoot: 'C/tonedear.com/',
                domain: 'tonedear.com'
            });

            expect(uiUtil.getZimit2Roots({
                namespace: 'C',
                url: 'based.cooking/eggs/'
            })).to.deep.equal({
                contentRoot: 'C/',
                siteRoot: 'C/based.cooking/',
                domain: 'based.cooking'
            });
        });

        it('extracts roots for warc2zim 2.4+ paths with -/ replay prefix', function () {
            expect(uiUtil.getZimit2Roots({
                namespace: 'C',
                url: '-/devhints.io/bash'
            })).to.deep.equal({
                contentRoot: 'C/-/',
                siteRoot: 'C/-/devhints.io/',
                domain: 'devhints.io'
            });

            expect(uiUtil.getZimit2Roots({
                namespace: 'C',
                url: '-/top10.owasp.org/2025/es/A02_2025-Security_Misconfiguration/'
            })).to.deep.equal({
                contentRoot: 'C/-/',
                siteRoot: 'C/-/top10.owasp.org/',
                domain: 'top10.owasp.org'
            });
        });

        it('handles bare domain entries with or without trailing slash and invalid inputs', function () {
            expect(uiUtil.getZimit2Roots({ namespace: 'C', url: 'tonedear.com/' })).to.deep.equal({
                contentRoot: 'C/',
                siteRoot: 'C/tonedear.com/',
                domain: 'tonedear.com'
            });
            expect(uiUtil.getZimit2Roots({ namespace: 'C', url: '-/devhints.io' })).to.deep.equal({
                contentRoot: 'C/-/',
                siteRoot: 'C/-/devhints.io/',
                domain: 'devhints.io'
            });
            expect(uiUtil.getZimit2Roots(null)).to.be.null;
            expect(uiUtil.getZimit2Roots({ namespace: 'C', url: '' })).to.be.null;
        });
    });

    describe('resolveZimit2Url', function () {
        it('resolves stylesheets with %3F-encoded query strings (ethanweed, lesscss, owasp)', function () {
            // ethanweed_en_all_2026-11.zim
            const ethanEntry = { namespace: 'C', url: 'ethanweed.github.io/pythonbook/landingpage.html' };
            expect(uiUtil.resolveZimit2Url(
                '_static/styles/bootstrap.css%3Fdigest=e353d410970836974a52',
                'C/ethanweed.github.io/pythonbook/',
                ethanEntry
            )).to.equal('C/ethanweed.github.io/pythonbook/_static/styles/bootstrap.css?digest=e353d410970836974a52');

            // lesscss.org_en_all_2025-09.zim
            const lessEntry = { namespace: 'C', url: 'lesscss.org/' };
            expect(uiUtil.resolveZimit2Url(
                '../fonts.googleapis.com/css%3Ffamily%3DNoto%20Serif%7COxygen',
                'C/lesscss.org/',
                lessEntry
            )).to.equal('C/fonts.googleapis.com/css?family=Noto Serif|Oxygen');

            // owasp.org_mul_top10_2026-12c.zim (-/ replay prefix)
            const owaspEntry = { namespace: 'C', url: '-/top10.owasp.org/2025/' };
            expect(uiUtil.resolveZimit2Url(
                '../../fonts.googleapis.com/css%3Ffamily=Roboto%3A300,300i,400,400i,700,700i%7CRoboto%20Mono%3A400,400i,700,700i%26display=fallback',
                'C/-/top10.owasp.org/2025/',
                owaspEntry
            )).to.equal('C/-/fonts.googleapis.com/css?family=Roboto:300,300i,400,400i,700,700i|Roboto Mono:400,400i,700,700i&display=fallback');
        });

        it('preserves literal query strings passed inline or separately and strips fragments', function () {
            const entry = { namespace: 'C', url: 'example.com/docs/intro.html' };
            expect(uiUtil.resolveZimit2Url('styles/main.css', 'C/example.com/docs/', entry, '?v=1.2&mode=dark'))
                .to.equal('C/example.com/docs/styles/main.css?v=1.2&mode=dark');
            expect(uiUtil.resolveZimit2Url('page.html?foo=hello%20world#section-2', 'C/example.com/docs/', entry))
                .to.equal('C/example.com/docs/page.html?foo=hello world');
        });

        it('returns decoded paths for links with spaces or C/ mid-path (owasp_top10)', function () {
            const owaspEntry = {
                namespace: 'C',
                url: '-/top10.owasp.org/2025/es/A02_2025-Security_Misconfiguration/'
            };
            expect(uiUtil.resolveZimit2Url(
                'AWS%20S3%20Bucket%20Discovery',
                'C/-/top10.owasp.org/2025/es/A02_2025-Security_Misconfiguration/',
                owaspEntry
            )).to.equal('C/-/top10.owasp.org/2025/es/A02_2025-Security_Misconfiguration/AWS S3 Bucket Discovery');

            const cEntry = { namespace: 'C', url: 'example.com/' };
            expect(uiUtil.resolveZimit2Url('ANSI_C/intro.html', 'C/example.com/', cEntry))
                .to.equal('C/example.com/ANSI_C/intro.html');
        });

        it('resolves root-relative URLs against siteRoot for both standard and -/ layouts', function () {
            // tests/zims/tonedear/tonedear.com_en_2024-09.zim
            const tonedearEntry = { namespace: 'C', url: 'tonedear.com/ear-training/absolute-perfect-pitch-test' };
            expect(uiUtil.resolveZimit2Url('/imgs/purepitch.jpg', 'C/tonedear.com/ear-training/', tonedearEntry))
                .to.equal('C/tonedear.com/imgs/purepitch.jpg');

            // devhints.io_en_all_2026-11.zim (-/ replay prefix)
            const devhintsEntry = { namespace: 'C', url: '-/devhints.io/docker' };
            expect(uiUtil.resolveZimit2Url('/bash', 'C/-/devhints.io/', devhintsEntry))
                .to.equal('C/-/devhints.io/bash');
            expect(uiUtil.resolveZimit2Url('/assets/favicon.png', 'C/-/devhints.io/', devhintsEntry, '?v=2'))
                .to.equal('C/-/devhints.io/assets/favicon.png?v=2');
        });

        it('resolves protocol-relative and same-domain http(s) URLs into contentRoot', function () {
            const basedEntry = { namespace: 'C', url: 'based.cooking/eggs/' };
            expect(uiUtil.resolveZimit2Url('https://based.cooking/index.html', 'C/based.cooking/eggs/', basedEntry))
                .to.equal('C/based.cooking/index.html');
            expect(uiUtil.resolveZimit2Url('https://based.cooking', 'C/based.cooking/eggs/', basedEntry))
                .to.equal('C/based.cooking/');
            expect(uiUtil.resolveZimit2Url('//cdn.example.com/logo.png', 'C/based.cooking/eggs/', basedEntry, '?w=200'))
                .to.equal('C/cdn.example.com/logo.png?w=200');

            const devhintsEntry = { namespace: 'C', url: '-/devhints.io/docker' };
            expect(uiUtil.resolveZimit2Url('https://devhints.io/bash#loops', 'C/-/devhints.io/', devhintsEntry))
                .to.equal('C/-/devhints.io/bash');
            expect(uiUtil.resolveZimit2Url('//cdn.devhints.io/logo.png', 'C/-/devhints.io/', devhintsEntry))
                .to.equal('C/-/cdn.devhints.io/logo.png');
        });

        it('round-trips cleanly through encodeURI and decodeURIComponent without throwing on malformed %', function () {
            const lessEntry = { namespace: 'C', url: 'lesscss.org/' };
            const resolved = uiUtil.resolveZimit2Url(
                '../fonts.googleapis.com/css%3Ffamily%3DNoto%20Serif%7COxygen',
                'C/lesscss.org/',
                lessEntry
            );
            expect(decodeURIComponent(encodeURI(resolved)))
                .to.equal('C/fonts.googleapis.com/css?family=Noto Serif|Oxygen');

            const malformed = uiUtil.resolveZimit2Url('style.css', 'C/lesscss.org/', lessEntry, '?w=100%');
            expect(malformed).to.equal('C/lesscss.org/style.css?w=100%');
            expect(decodeURIComponent(encodeURI(malformed))).to.equal('C/lesscss.org/style.css?w=100%');
        });
    });
});
