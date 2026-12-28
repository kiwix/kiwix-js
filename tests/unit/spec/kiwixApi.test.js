import { expect } from 'chai';
import { describe, it } from 'mocha';
import kiwixApiModule from '../../../www/js/lib/kiwixApi.js';

describe('kiwixApi', function () {
    function createApi (overrides) {
        return kiwixApiModule.createKiwixApi(Object.assign({
            callWorker: function () { return Promise.resolve({}); },
            hasFullText: true,
            extractArticle: function (content) { return 'article:' + Array.from(content).join(','); },
            getArchiveInfo: function () { return { title: 'Test archive' }; },
            getLibzimState: function () { return 'ready'; }
        }, overrides));
    }

    function createArticleApi (article, overrides) {
        return createApi(Object.assign({
            callWorker: function () {
                return { content: new Uint8Array([1]), mimetype: 'text/html' };
            },
            extractArticle: function () { return article; }
        }, overrides));
    }

    it('describes each method as an LLM tool definition using the shared limits and documents all error codes', function () {
        const api = createApi();
        const tools = api.describe();
        const limits = kiwixApiModule.limits;

        expect(tools).to.be.an('array');
        expect(tools.map(function (t) { return t.name; })).to.deep.equal(['search', 'suggest', 'getArticle', 'getInfo']);
        tools.forEach(function (tool) {
            expect(tool.description).to.be.a('string').and.not.be.empty;
            expect(tool.inputSchema).to.be.an('object');
            expect(tool.inputSchema.type).to.equal('object');
        });
        const searchTool = tools.find(function (t) { return t.name === 'search'; });
        const articleTool = tools.find(function (t) { return t.name === 'getArticle'; });
        expect(searchTool.inputSchema.properties.limit.maximum).to.equal(limits.LIMIT_MAX);
        expect(articleTool.inputSchema.properties.maxChars.maximum).to.equal(limits.MAX_CHARS_MAX);
        expect(articleTool.inputSchema.properties.includeImages.type).to.equal('boolean');

        Object.keys(kiwixApiModule.errorCodes).forEach(function (code) {
            expect(api.errorDescriptions[code]).to.be.a('string').and.not.be.empty;
        });
    });

    it('dispatches only registered methods and rejects invalid arguments before calling the worker', async function () {
        let workerCalls = 0;
        let infoCalls = 0;
        const api = createApi({
            callWorker: function () { workerCalls++; return {}; },
            getArchiveInfo: function () { infoCalls++; return {}; }
        });
        const cases = [
            ['constructor', {}],
            ['search', { query: '   ' }],
            ['search', { query: 'term', limit: 101 }],
            ['search', { query: 'term', unexpected: true }],
            ['suggest', { prefix: 'term', unexpected: true }],
            ['getArticle', { path: 'A/Article', unexpected: true }],
            ['getArticle', { path: 'A/Article', maxChars: 0 }],
            ['getArticle', { path: 'A/Article', maxChars: 100001 }],
            ['getArticle', { path: 'A/Article', offset: -1 }],
            ['getArticle', { path: 'A/Article', section: '   ' }],
            ['getArticle', { path: 'A/Article', includeImages: 'yes' }],
            ['getInfo', { unexpected: true }]
        ];

        for (const [method, params] of cases) {
            const result = await api.call(method, params);
            expect(result.ok, method + ' ' + JSON.stringify(params)).to.equal(false);
            expect(result.error.code).to.equal('INVALID_ARGUMENT');
        }
        expect(workerCalls).to.equal(0);
        expect(infoCalls).to.equal(0);
    });

    it('maps search and suggest results to public shapes and removes libzim highlights from snippets', async function () {
        const api = createApi({
            callWorker: function (message) {
                if (message.action === 'searchWithSnippets') {
                    return {
                        results: [{
                            path: 'A/Offline',
                            title: 'Offline',
                            snippet: 'Works <b>offline</b> &amp; fast &#39;today&#39;',
                            score: 99,
                            wordCount: 420
                        }]
                    };
                }
                return {
                    suggestions: [{ path: 'A/Kiwix', title: 'Kiwix', extra: 'drop' }]
                };
            }
        });

        const searchResult = await api.search({ query: ' offline ', limit: 3 });
        expect(searchResult).to.deep.equal({
            ok: true,
            data: [{ path: 'A/Offline', title: 'Offline', snippet: "Works offline & fast 'today'" }]
        });

        const suggestResult = await api.suggest({ prefix: ' kiwix ', limit: 4 });
        expect(suggestResult).to.deep.equal({
            ok: true,
            data: [{ path: 'A/Kiwix', title: 'Kiwix' }]
        });
    });

    it('preserves literal comparisons and decodes escaped markup only once', async function () {
        const api = createApi({
            callWorker: () => ({ results: [
                { snippet: '2 < 3 and <B>5</B> > 4' },
                { snippet: '&lt;b&gt;literal&lt;/b&gt; &amp;lt; <b>match</b>' }
            ] })
        });
        const result = await api.search({ query: 'match' });
        expect(result.data.map(item => item.snippet)).to.deep.equal([
            '2 < 3 and 5 > 4',
            '<b>literal</b> &lt; match'
        ]);
    });

    it('returns FULLTEXT_UNAVAILABLE when the archive has no full-text index', async function () {
        const api = createApi({ hasFullText: false });
        const result = await api.search({ query: 'offline' });

        expect(result.ok).to.equal(false);
        expect(result.error.code).to.equal('FULLTEXT_UNAVAILABLE');
    });

    it('returns sections only on offset 0 of full-article reads and images only when includeImages is true', async function () {
        const api = createArticleApi({
            text: '0123456789',
            sections: [
                { id: 'intro', title: 'Intro', text: 'Intro text', images: [{ path: 'I/intro.jpg', alt: 'Intro', caption: '' }] }
            ],
            images: [
                { path: 'I/image.jpg', alt: 'Cover', caption: 'An image', data: 'BINARY_PAYLOAD' },
                { path: 'data:image/png;base64,EMBEDDED_PAYLOAD', alt: 'Inline', caption: 'Data image' }
            ]
        }, { isZimit: true });

        const page1 = await api.getArticle({ path: 'A/Article.html', maxChars: 4, offset: 0 });
        expect(page1.ok).to.equal(true);
        expect(page1.data).to.include({ text: '0123', offset: 0, totalLength: 10, truncated: true, nextOffset: 4, textExtractionMayBeImperfect: true });
        expect(page1.data.sections).to.deep.equal([{ id: 'intro', title: 'Intro' }]);
        expect(page1.data).to.not.have.property('images');

        const page2 = await api.getArticle({ path: 'A/Article.html', maxChars: 4, offset: 4 });
        expect(page2.ok).to.equal(true);
        expect(page2.data).to.include({ text: '4567', offset: 4, totalLength: 10, truncated: true, nextOffset: 8 });
        expect(page2.data).to.not.have.property('sections');
        expect(page2.data).to.not.have.property('images');

        const withImages = await api.getArticle({ path: 'A/Article.html', includeImages: true });
        expect(withImages.ok).to.equal(true);
        expect(withImages.data.images).to.deep.equal([
            { path: 'I/image.jpg', alt: 'Cover', caption: 'An image', source: 'archive', isExternal: false, isEmbedded: false },
            { path: '', alt: 'Inline', caption: 'Data image', source: 'embedded', isExternal: false, isEmbedded: true }
        ]);
        expect(JSON.stringify(withImages)).to.not.contain('PAYLOAD');

        const sectionRes = await api.getArticle({ path: 'A/Article.html', section: 'Intro', maxChars: 5, includeImages: true });
        expect(sectionRes.ok).to.equal(true);
        expect(sectionRes.data).to.include({ text: 'Intro', section: 'Intro', totalLength: 10, truncated: true, nextOffset: 5 });
        expect(sectionRes.data).to.not.have.property('sections');
        expect(sectionRes.data.images).to.deep.equal([
            { path: 'I/intro.jpg', alt: 'Intro', caption: '', source: 'archive', isExternal: false, isEmbedded: false }
        ]);
    });

    it('follows both libzim and meta-refresh redirects and guards against redirect loops', async function () {
        const api = createApi({
            callWorker: function (message) {
                if (message.path === 'A/Alias') return { isRedirect: true, redirectPath: 'A/Stub' };
                if (message.path === 'A/Stub') return { content: new Uint8Array([1]), mimetype: 'text/html' };
                if (message.path === 'A/Target') return { content: new Uint8Array([2]), mimetype: 'text/html' };
                if (message.path === 'A/LoopA') return { isRedirect: true, redirectPath: 'A/LoopB' };
                if (message.path === 'A/LoopB') return { content: new Uint8Array([3]), mimetype: 'text/html' };
                return { content: new Uint8Array(), mimetype: 'unknown', isRedirect: false };
            },
            extractArticle: function (content, mimetype, path) {
                if (path === 'A/Stub') return { redirectPath: 'A/Target' };
                if (path === 'A/LoopB') return { redirectPath: 'A/LoopA' };
                return 'Final body';
            }
        });

        const redirected = await api.getArticle({ path: 'A/Alias' });
        expect(redirected.ok).to.equal(true);
        expect(redirected.data).to.include({ path: 'A/Target', redirectedFrom: 'A/Alias', text: 'Final body' });

        const loop = await api.getArticle({ path: 'A/LoopA' });
        expect(loop.ok).to.equal(false);
        expect(loop.error.code).to.equal('REDIRECT_LOOP');
    });

    it('maps manager archive-change and timeout errors to stable API codes', async function () {
        const archiveChanged = new Error('Archive switched');
        archiveChanged.code = 'ARCHIVE_CHANGED';
        const timeout = new Error('Timed out');
        timeout.code = 'WORKER_TIMEOUT';

        expect((await createApi({ callWorker: function () { return Promise.reject(archiveChanged); } }).suggest({ prefix: 'a' })).error.code)
            .to.equal('NO_ZIM_LOADED');
        expect((await createApi({ callWorker: function () { return Promise.reject(timeout); } }).search({ query: 'a' })).error.code)
            .to.equal('WORKER_TIMEOUT');
    });

    it('accepts undefined, null, and {} for getInfo and reports unsupported archives with metadata', async function () {
        const supportedApi = createApi({
            hasFullText: false,
            getArchiveInfo: function () { return { title: 'Test ZIM' }; },
            getLibzimState: function () { return 'initializing'; }
        });

        for (const params of [undefined, null, {}]) {
            const res = await supportedApi.call('getInfo', params);
            expect(res).to.deep.equal({
                ok: true,
                data: {
                    title: 'Test ZIM',
                    hasFullText: false,
                    supported: true,
                    libzim: { state: 'initializing' }
                }
            });
        }

        const unsupportedApi = createApi({
            hasFullText: false,
            isSupported: false,
            unsupportedReason: 'split_zim',
            getArchiveInfo: function () { return { title: 'Split ZIM' }; }
        });
        expect(await unsupportedApi.getInfo()).to.deep.equal({
            ok: true,
            data: {
                title: 'Split ZIM',
                hasFullText: false,
                supported: false,
                libzim: { state: 'unsupported', reason: 'split_zim' }
            }
        });
        expect((await unsupportedApi.suggest({ prefix: 'a' })).error.code).to.equal('UNSUPPORTED_ARCHIVE');
    });
});
