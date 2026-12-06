import { expect } from 'chai';
import { describe, it, before, after } from 'mocha';
import { createRequire } from 'module';
import path from 'path';
import kiwixApiModule from '../../../www/js/lib/kiwixApi.js';
import articleText from '../../../www/js/lib/articleText.js';

const require = createRequire(import.meta.url);
const { createLibzimNodeWorker } = require('../helpers/libzimNodeWorker.cjs');

describe('kiwixApi with real libzim WASM worker', function () {
    this.timeout(15000);

    let originalDOMParser;

    before(function () {
        originalDOMParser = globalThis.DOMParser;
        globalThis.DOMParser = window.DOMParser;
    });

    after(function () {
        globalThis.DOMParser = originalDOMParser;
    });

    describe('tonedear.com_en_2024-09.zim', function () {
        let host;
        let api;

        before(async function () {
            const zimPath = path.resolve('tests/zims/tonedear/tonedear.com_en_2024-09.zim');
            host = createLibzimNodeWorker(zimPath);
            await host.ready;
            api = kiwixApiModule.createKiwixApi({
                callWorker: host.call,
                hasFullText: true,
                extractArticle: articleText.extractArticleContent,
                getArchiveInfo: function () { return { title: 'Tonedear' }; },
                getLibzimState: function () { return 'ready'; },
                isZimit: true
            });
        });

        after(async function () {
            if (host) await host.terminate();
        });

        it('returns normalized { path, title } suggestions from real libzim', async function () {
            const res = await api.suggest({ prefix: 'Ear', limit: 5 });
            expect(res.ok).to.equal(true);
            expect(res.data).to.be.an('array').that.is.not.empty;
            res.data.forEach(function (item) {
                expect(Object.keys(item).sort()).to.deep.equal(['path', 'title']);
                expect(item.path).to.be.a('string').and.not.be.empty;
                expect(item.title).to.be.a('string');
            });
        });

        it('returns normalized { path, title, snippet } plain-text search results without HTML tags or worker internals', async function () {
            const res = await api.search({ query: 'chord', limit: 3 });
            expect(res.ok).to.equal(true);
            expect(res.data).to.be.an('array').that.is.not.empty;
            res.data.forEach(function (item) {
                expect(Object.keys(item).sort()).to.deep.equal(['path', 'snippet', 'title']);
                expect(item.snippet).to.not.match(/<\/?b>/i);
                expect(item.snippet).to.not.contain('&amp;');
            });
        });

        it('retrieves and paginates an article returned by suggest without repeating sections or images', async function () {
            const suggested = await api.suggest({ prefix: 'Ear', limit: 1 });
            const targetPath = suggested.data[0].path;

            const page1 = await api.getArticle({ path: targetPath, maxChars: 200 });
            expect(page1.ok).to.equal(true);
            expect(page1.data.path).to.equal(targetPath);
            expect(page1.data.text).to.be.a('string').and.not.be.empty;
            expect(page1.data.text).to.not.match(/\n +\n/);
            expect(page1.data.text).to.not.match(/\n{3,}/);
            expect(page1.data.sections).to.be.an('array');
            expect(page1.data).to.not.have.property('images');
            expect(page1.data.textExtractionMayBeImperfect).to.equal(true);

            if (page1.data.truncated) {
                const page2 = await api.getArticle({ path: targetPath, maxChars: 200, offset: page1.data.nextOffset });
                expect(page2.ok).to.equal(true);
                expect(page2.data.offset).to.equal(page1.data.nextOffset);
                expect(page2.data).to.not.have.property('sections');
                expect(page2.data).to.not.have.property('images');
            }

            const withImages = await api.getArticle({ path: targetPath, maxChars: 200, includeImages: true });
            expect(withImages.ok).to.equal(true);
            expect(withImages.data.images).to.be.an('array');
        });

        it('returns NOT_FOUND for a non-existent path', async function () {
            const res = await api.getArticle({ path: 'definitely/does-not-exist-12345' });
            expect(res.ok).to.equal(false);
            expect(res.error.code).to.equal('NOT_FOUND');
        });
    });

    describe('gutenberg_ro_all_2023-08.zim', function () {
        let host;
        let api;

        before(async function () {
            const zimPath = path.resolve('tests/zims/gutenberg-ro/gutenberg_ro_all_2023-08.zim');
            host = createLibzimNodeWorker(zimPath);
            await host.ready;
            api = kiwixApiModule.createKiwixApi({
                callWorker: host.call,
                hasFullText: true,
                extractArticle: articleText.extractArticleContent,
                getArchiveInfo: function () { return { title: 'Project Gutenberg' }; },
                getLibzimState: function () { return 'ready'; }
            });
        });

        after(async function () {
            if (host) await host.terminate();
        });

        it('searches and retrieves a real book article with clean pagination', async function () {
            const searchRes = await api.search({ query: 'brain', limit: 2 });
            expect(searchRes.ok).to.equal(true);
            expect(searchRes.data).to.be.an('array').that.is.not.empty;
            expect(searchRes.data[0].snippet).to.not.contain('<b>');

            const articleRes = await api.getArticle({ path: searchRes.data[0].path, maxChars: 500 });
            expect(articleRes.ok).to.equal(true);
            expect(articleRes.data.text.length).to.equal(500);
            expect(articleRes.data.truncated).to.equal(true);
            expect(articleRes.data.nextOffset).to.equal(500);
            expect(articleRes.data.totalLength).to.be.greaterThan(500);
            expect(articleRes.data.text).to.not.match(/\n +\n/);
        });
    });
});
