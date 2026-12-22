import { expect } from 'chai';
import { describe, it, beforeEach, afterEach } from 'mocha';
import articleText from '../../../www/js/lib/articleText.js';

describe('articleText', function () {
    let originalDOMParser;

    beforeEach(function () {
        originalDOMParser = globalThis.DOMParser;
        globalThis.DOMParser = window.DOMParser;
    });

    afterEach(function () {
        globalThis.DOMParser = originalDOMParser;
    });

    it('decodes bytes separately and extracts paragraph and table structure in document order', function () {
        const html = '<main><p>First paragraph.</p><table><tr><th>Name</th><th>Value</th></tr><tr><td>Speed</td><td>Fast</td></tr></table><p>Last paragraph.</p></main>';
        const bytes = new TextEncoder().encode(html);
        const decoded = articleText.decodeArticleContent(bytes);
        const extracted = articleText.extractHtmlArticle(decoded);

        expect(decoded).to.equal(html);
        expect(extracted.text).to.equal('First paragraph.\nName | Value\nSpeed | Fast\nLast paragraph.');
    });

    it('does not insert spaces between inline text nodes or reformat literal pipes', function () {
        const extracted = articleText.extractHtmlArticle('<article><p>inter<strong>rup</strong>t<span>ed</span>a|b</p></article>');

        expect(extracted.text).to.equal('interrupteda|b');
    });

    it('preserves multiline preformatted text and literal pipe characters', function () {
        const preformatted = '  first | value\n    indented line\nlast';
        const extracted = articleText.extractHtmlArticle('<article><pre>' + preformatted + '</pre><p>After</p></article>');

        expect(extracted.text).to.equal(preformatted + '\nAfter');
    });

    it('selects article content and removes scripts and navigation while preserving data tables', function () {
        const html = '<body><nav>Outside navigation</nav><article>' +
            '<div class="navbox"><table><tr><td>Inside navigation</td></tr></table></div>' +
            '<p>Keep this.</p><script>drop()</script><style>.x{}</style><noscript>fallback</noscript><iframe>frame</iframe>' +
            '<table class="infobox"><tr><th>Population</th><td>100</td></tr></table></article></body>';
        const extracted = articleText.extractHtmlArticle(html);

        expect(extracted.text).to.contain('Keep this.');
        expect(extracted.text).to.contain('Population | 100');
        expect(extracted.text).to.not.match(/navigation|drop\(\)|fallback|frame|\.x\{\}/);
    });

    it('builds ordered heading sections with existing and generated unique ids', function () {
        const html = '<article><p>Lead.</p><h2 id="history">History</h2><p>First part.</p><h3>Early years</h3><p>Details.</p><h2 id="history">History</h2><p>Second part.</p></article>';
        const extracted = articleText.extractHtmlArticle(html);

        expect(extracted.sections).to.deep.equal([
            { id: 'history', title: 'History', level: 2, text: 'History\nFirst part.\nEarly years\nDetails.', images: [] },
            { id: 'section-early-years', title: 'Early years', level: 3, text: 'Early years\nDetails.', images: [] },
            { id: 'history-2', title: 'History', level: 2, text: 'History\nSecond part.', images: [] }
        ]);
    });

    it('does not let an early generated section id shadow a later authored id', function () {
        const extracted = articleText.extractHtmlArticle('<article><h2>History</h2><p>First.</p><h2 id="section-history">History</h2><p>Second.</p></article>');

        expect(extracted.sections.map(function (section) { return section.id; }))
            .to.deep.equal(['section-history-2', 'section-history']);
    });

    it('resolves article images and returns external and embedded metadata without payloads', function () {
        const html = '<article><figure><img src="../I/local.jpg" alt="Local"><figcaption>Local caption</figcaption></figure>' +
            '<img src="https://images.example/external.png" alt="Remote"><img src="data:image/png;base64,SECRET" alt="Inline"></article>';
        const extracted = articleText.extractHtmlArticle(html, 'A/redirected/final.html');

        expect(extracted.images).to.deep.equal([
            { path: 'A/I/local.jpg', alt: 'Local', caption: 'Local caption', source: 'archive', isExternal: false, isEmbedded: false },
            { path: 'https://images.example/external.png', alt: 'Remote', caption: '', source: 'external', isExternal: true, isEmbedded: false },
            { path: '', alt: 'Inline', caption: '', source: 'embedded', isExternal: false, isEmbedded: true }
        ]);
        expect(JSON.stringify(extracted)).to.not.contain('SECRET');
    });

    it('deduplicates identical images while retaining section-specific descriptions', function () {
        const html = '<article><h2>One</h2><img src="same.jpg"><img src="same.jpg">' +
            '<h2>Two</h2><figure><img src="same.jpg" alt="Described"><figcaption>Second caption</figcaption></figure>' +
            '<figure><img src="same.jpg" alt="Described"><figcaption>Second caption</figcaption></figure><img src="two.jpg"></article>';
        const extracted = articleText.extractHtmlArticle(html, 'A/page.html');

        expect(extracted.images).to.have.length(3);
        expect(extracted.sections[0].images).to.deep.equal([
            { path: 'A/same.jpg', alt: '', caption: '', source: 'archive', isExternal: false, isEmbedded: false }
        ]);
        expect(extracted.sections[1].images.map(function (image) {
            return { path: image.path, alt: image.alt, caption: image.caption };
        })).to.deep.equal([
            { path: 'A/same.jpg', alt: 'Described', caption: 'Second caption' },
            { path: 'A/two.jpg', alt: '', caption: '' }
        ]);
    });

    it('handles content types explicitly and keeps plain text out of the HTML parser', function () {
        const plain = articleText.extractArticleContent(new TextEncoder().encode('Plain\ntext'), 'text/plain; charset=utf-8');

        expect(plain).to.deep.equal({ text: 'Plain\ntext', sections: [], images: [] });
        expect(articleText.getArticleContentType('application/xhtml+xml')).to.equal('html');
        expect(articleText.getArticleContentType('application/pdf')).to.equal(null);
        expect(function () { articleText.extractArticleContent(new Uint8Array([0]), 'application/pdf'); })
            .to.throw('Unsupported article content type');
    });

    it('cleans long whitespace runs without changing preformatted spacing', function () {
        const padding = ' \t'.repeat(10000);
        const html = '<article><p>First' + padding + '</p><pre>  a\t b  </pre><p>Last' + padding + '</p></article>';
        expect(articleText.extractHtmlArticle(html).text).to.equal('First\n  a\t b  \nLast');
    });

    it('skips empty refresh targets and preserves quoted paths with delimiters', function () {
        const html = '<meta http-equiv="refresh" content="0;url=' + ' '.repeat(10000) + '">' +
            '<meta http-equiv="refresh" content="0; URL = &quot;New%20York;a.html#one?two&quot;">';
        expect(articleText.extractHtmlArticle(html, 'A/stub').redirectPath).to.equal('A/New York;a.html');
    });

    it('collapses whitespace runs across adjacent block and inline nodes', function () {
        const html = '<article><h2>Section</h2><div> \n </div><ul><li>First</li><li>Second</li></ul><div>   </div><p>After</p></article>';
        const extracted = articleText.extractHtmlArticle(html);

        expect(extracted.text).to.not.match(/\n +\n/);
        expect(extracted.text).to.not.match(/\n{3,}/);
        expect(extracted.sections[0].text).to.not.match(/^\s/);
        expect(extracted.text).to.equal('Section\n\nFirst\nSecond\n\nAfter');
    });

    it('extracts captions from Wikipedia thumbnails and infoboxes', function () {
        const html = '<article>' +
            '<table class="infobox"><tbody><tr><td><span><img src="../I/hero.jpg" alt="Hero"></span><div>Infobox caption</div></td></tr></tbody></table>' +
            '<div class="thumb tright"><div class="thumbinner"><img src="../I/thumb.jpg" alt="Thumb"><div class="thumbcaption">Thumb caption</div></div></div>' +
            '<p>Body text.</p></article>';
        const extracted = articleText.extractHtmlArticle(html, 'A/Article.html');

        expect(extracted.images).to.deep.equal([
            { path: 'I/hero.jpg', alt: 'Hero', caption: 'Infobox caption', source: 'archive', isExternal: false, isEmbedded: false },
            { path: 'I/thumb.jpg', alt: 'Thumb', caption: 'Thumb caption', source: 'archive', isExternal: false, isEmbedded: false }
        ]);
    });

    it('resolves internal meta-refresh stubs with spaces, semicolons, query/fragment, and percent-encoding over a base containing %', function () {
        expect(articleText.extractHtmlArticle(
            '<html><head><meta HTTP-EQUIV="ReFrEsH" content="0;URL=Caf%C3%A9.html?view=1#topic"></head><body></body></html>',
            'A/100%/stub'
        )).to.deep.equal({ redirectPath: 'A/100%/Café.html' });

        expect(articleText.extractHtmlArticle(
            '<html><head><meta http-equiv="refresh" content="0;url=New York.html"></head><body></body></html>',
            'A/stub.html'
        )).to.deep.equal({ redirectPath: 'A/New York.html' });

        expect(articleText.extractHtmlArticle(
            '<html><head><meta http-equiv="refresh" content="0;url=a;b.html"></head><body></body></html>',
            'A/stub.html'
        )).to.deep.equal({ redirectPath: 'A/a;b.html' });
    });

    it('requires rendering for an empty HTML body redirected externally by meta refresh', function () {
        let error;
        try {
            articleText.extractHtmlArticle('<html><head><meta http-equiv="refresh" content="0;url=https://example.org/app"></head><body></body></html>', 'A/stub.html');
        } catch (caught) {
            error = caught;
        }

        expect(error).to.be.instanceOf(Error);
        expect(error.code).to.equal('CONTENT_REQUIRES_RENDERING');
    });

    it('returns NO_EXTRACTABLE_TEXT for empty pages without a meta-refresh redirect', function () {
        let error;
        try {
            articleText.extractHtmlArticle('<html><head><meta http-equiv="refresh" content="5"></head><body><script>run()</script></body></html>');
        } catch (caught) {
            error = caught;
        }

        expect(error).to.be.instanceOf(Error);
        expect(error.code).to.equal('NO_EXTRACTABLE_TEXT');
    });

    it('preserves successful extraction when a text-bearing page contains meta refresh', function () {
        const extracted = articleText.extractHtmlArticle('<html><head><meta http-equiv="refresh" content="0;url=next.html"></head><body><article><p>Readable article content.</p></article></body></html>');

        expect(extracted.text).to.equal('Readable article content.');
    });
});
