import { readFileSync } from 'fs';
import zimfile from '../../../www/js/lib/zimfile.js';
import { expect } from 'chai';
import { describe, it, beforeEach, afterEach } from 'mocha';
import libzimWorkerManager from '../../../www/js/lib/libzimWorkerManager.js';
import zimArchiveModule from '../../../www/js/lib/zimArchive.js';

describe('libzimWorkerManager archive switching', function () {
    let originalWorker;
    let workers;

    class ControlledWorker {
        constructor (url) {
            this.url = url;
            this.actions = [];
            workers.push(this);
        }

        postMessage (message, ports) {
            this.actions.push(message.action);
            if (message.action === 'init') this.initPort = ports[0];
            else if (message.action === 'search' && this.deferSearch) this.searchPort = ports[0];
            else if (message.action === 'search') ports[0].postMessage({ error: 'full-text index unavailable' });
            else ports[0].postMessage({ action: message.action });
        }

        terminate () {
            this.terminated = true;
        }

        finishInitialization () {
            this.initPort.postMessage('ready');
        }
    }

    beforeEach(function () {
        originalWorker = globalThis.Worker;
        workers = [];
        globalThis.Worker = ControlledWorker;
    });

    afterEach(function () {
        libzimWorkerManager.terminate();
        globalThis.Worker = originalWorker;
    });

    it('keeps the current reader usable when the next archive fails to read its listings', async function () {
        const current = Object.create(zimArchiveModule.ZIMArchive.prototype);
        libzimWorkerManager.setArchive(current);
        const init = libzimWorkerManager.initialize(current, [], 'worker.js');
        workers[0].finishInitialization();
        await init;

        const blob = new Blob([readFileSync('tests/zims/foo-zstd/foo-zstd.zim')]);
        blob.name = 'broken.zim';
        const file = await zimfile.fromFileArray([blob]);
        const failure = new Error('Cannot read directory');
        file.dirEntryByUrlIndex = () => Promise.reject(failure);
        const original = zimfile.fromFileArray;
        zimfile.fromFileArray = () => Promise.resolve(file);
        try {
            const error = await new Promise((resolve, reject) => {
                new zimArchiveModule.ZIMArchive([blob], null, reject, resolve);
            });
            expect(error).to.equal(failure);
            expect(workers[0].terminated).not.to.equal(true);
            expect(await current.callLibzimWorker({ action: 'getEntryByPath', path: 'A/Home' }))
                .to.deep.equal({ action: 'getEntryByPath' });
        } finally {
            zimfile.fromFileArray = original;
        }
    });

    it('ignores late metadata while the newer archive is still reading its header', async function () {
        const original = zimArchiveModule.ZIMArchive.prototype.addMetadataToZIMFile;
        const originalUseLibzim = globalThis.params.useLibzim;
        globalThis.params.useLibzim = false;
        let finishMetadata;
        const pending = new Promise(resolve => { finishMetadata = resolve; });
        let started;
        const reading = new Promise(resolve => { started = resolve; });
        zimArchiveModule.ZIMArchive.prototype.addMetadataToZIMFile = function (key) {
            if (key === 'Creator') {
                started();
                return pending;
            }
            return Promise.resolve();
        };
        try {
            const blob = new Blob([readFileSync('tests/zims/foo-zstd/foo-zstd.zim')]);
            blob.name = 'older.zim';
            const ready = [];
            const older = new zimArchiveModule.ZIMArchive([blob], null, archive => ready.push(archive), started);
            await reading;
            const storage = { get: () => new Promise(() => {}) };
            const newer = new zimArchiveModule.ZIMArchive(storage, 'newer.zim', () => {}, () => {});
            finishMetadata();
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(libzimWorkerManager.isActive(older)).to.equal(true);
            expect(libzimWorkerManager.isLatestLoad(newer)).to.equal(true);
            expect(ready).to.deep.equal([]);
        } finally {
            zimArchiveModule.ZIMArchive.prototype.addMetadataToZIMFile = original;
            globalThis.params.useLibzim = originalUseLibzim;
        }
    });

    it('tracks latest archive load so an older load does not reclaim ownership', function () {
        const archiveA = {};
        const archiveB = {};
        libzimWorkerManager.beginArchiveLoad(archiveA);
        libzimWorkerManager.beginArchiveLoad(archiveB);

        expect(libzimWorkerManager.isLatestLoad(archiveA)).to.equal(false);
        expect(libzimWorkerManager.isLatestLoad(archiveB)).to.equal(true);

        libzimWorkerManager.setArchive(archiveB);
        expect(libzimWorkerManager.isActive(archiveB)).to.equal(true);
        expect(libzimWorkerManager.isLatestLoad(archiveA)).to.equal(false);
    });

    it('restores direct callLibzimWorker reads on the selected archive after a failed switch', async function () {
        const archiveA = Object.create(zimArchiveModule.ZIMArchive.prototype);
        archiveA.file = { _files: [{ name: 'a.zim' }] };
        archiveA._libzimInitOwner = true;
        const archiveB = Object.create(zimArchiveModule.ZIMArchive.prototype);
        archiveB.file = { _files: [{ name: 'b.zim' }] };

        libzimWorkerManager.setArchive(archiveA);
        const initA = libzimWorkerManager.initialize(archiveA, archiveA.file._files, 'worker-a.js');
        workers[0].finishInitialization();
        await initA;

        // Switching to B terminates A's worker, then B fails during initialization
        libzimWorkerManager.setArchive(archiveB);
        const initB = libzimWorkerManager.initialize(archiveB, archiveB.file._files, 'worker-b.js');
        workers[1].onerror({ message: 'B init failed' });
        await initB.catch(function () {});

        // Recovery restores A and re-initializes its worker so direct reader calls succeed
        libzimWorkerManager.setArchive(archiveA);
        const reinitA = libzimWorkerManager.initialize(archiveA, archiveA.file._files, 'worker-a.js');
        const directRead = archiveA.callLibzimWorker({ action: 'getEntryByPath', path: 'A/Home', follow: true });
        workers[2].finishInitialization();
        await reinitA;

        expect(await directRead).to.deep.equal({ action: 'getEntryByPath' });
    });

    it('ignores late worker init failure from B after C has started loading so C becomes selected', async function () {
        const originalUseLibzim = globalThis.params.useLibzim;
        const originalLibzimMode = globalThis.params.libzimMode;
        globalThis.params.useLibzim = true;
        globalThis.params.libzimMode = 'wasm';
        try {
            let resolveCFile;
            const fs = await import('fs');
            const path = await import('path');
            const zimBuf = fs.readFileSync(path.resolve('tests/zims/foo-zstd/foo-zstd.zim'));
            const makeBlob = function (name) {
                const blob = new Blob([zimBuf]);
                blob.name = name;
                return blob;
            };
            const storageB = { get: function () { return Promise.resolve(makeBlob('b.zim')); } };
            const storageC = { get: function () { return new Promise(function (resolve) { resolveCFile = resolve; }); } };

            const bErrors = [];
            const cReady = [];
            const archiveB = new zimArchiveModule.ZIMArchive(storageB, 'b.zim', function () {}, function (msg) { bErrors.push(msg); });
            while (workers.length < 1) await new Promise(function (resolve) { setTimeout(resolve, 5); });
            expect(libzimWorkerManager.isActive(archiveB)).to.equal(true);

            // Start loading C while B's worker is still initializing and C's file read is pending
            const archiveC = new zimArchiveModule.ZIMArchive(storageC, 'c.zim', function (archive) { cReady.push(archive); }, function () {});
            expect(libzimWorkerManager.isLatestLoad(archiveC)).to.equal(true);

            // B's worker fails while B is still activeArchive
            workers[0].onerror({ message: 'B worker init failed' });
            await new Promise(function (resolve) { setTimeout(resolve, 10); });

            expect(bErrors).to.deep.equal([]);
            expect(libzimWorkerManager.isLatestLoad(archiveC)).to.equal(true);

            // Now C's file read resolves and C's worker initializes cleanly
            resolveCFile(makeBlob('c.zim'));
            while (workers.length < 2) await new Promise(function (resolve) { setTimeout(resolve, 5); });
            workers[1].finishInitialization();
            while (cReady.length < 1) await new Promise(function (resolve) { setTimeout(resolve, 5); });

            expect(cReady).to.deep.equal([archiveC]);
            expect(libzimWorkerManager.isActive(archiveC)).to.equal(true);
        } finally {
            globalThis.params.useLibzim = originalUseLibzim;
            globalThis.params.libzimMode = originalLibzimMode;
        }
    });

    it('suppresses late file-read errors from an older ZIMArchive load after a newer load starts', async function () {
        let rejectOldRead;
        const oldStorage = {
            get: function () {
                return new Promise(function (resolve, reject) { rejectOldRead = reject; });
            }
        };
        const newStorage = {
            get: function () { return new Promise(function () {}); }
        };
        const errors = [];
        const oldArchive = new zimArchiveModule.ZIMArchive(oldStorage, 'old.zim', function () {}, function (msg) { errors.push(msg); });
        const newArchive = new zimArchiveModule.ZIMArchive(newStorage, 'new.zim', function () {}, function (msg) { errors.push(msg); });

        expect(libzimWorkerManager.isLatestLoad(oldArchive)).to.equal(false);
        expect(libzimWorkerManager.isLatestLoad(newArchive)).to.equal(true);

        rejectOldRead(new Error('old file vanished'));
        await Promise.resolve();
        await Promise.resolve();

        expect(errors).to.deep.equal([]);
        expect(libzimWorkerManager.isLatestLoad(newArchive)).to.equal(true);
    });

    it('ignores errors from an old worker after a replacement is active', async function () {
        const oldArchive = {};
        const currentArchive = {};
        libzimWorkerManager.setArchive(oldArchive);
        const oldInit = libzimWorkerManager.initialize(oldArchive, [], 'old-worker.js');
        oldInit.catch(function () {});

        libzimWorkerManager.setArchive(currentArchive);
        const currentInit = libzimWorkerManager.initialize(currentArchive, [], 'current-worker.js');
        const oldWorker = workers[0];
        const currentWorker = workers[1];
        oldWorker.onerror({ message: 'late worker failure' });
        currentWorker.finishInitialization();
        await currentInit;

        expect(libzimWorkerManager.hasWorker(currentArchive)).to.equal(true);
        expect(await libzimWorkerManager.call(currentArchive, { action: 'ping' })).to.deep.equal({ action: 'ping' });
        expect(currentWorker.actions).to.deep.equal(['init', 'ping']);
    });

    it('tracks not-initialized, initializing, and ready states for the active archive', async function () {
        const archive = {};
        libzimWorkerManager.setArchive(archive);
        expect(libzimWorkerManager.getState(archive)).to.equal('not-initialized');

        const init = libzimWorkerManager.initialize(archive, [], 'state-worker.js');
        expect(libzimWorkerManager.getState(archive)).to.equal('initializing');
        workers[0].finishInitialization();
        await init;

        expect(libzimWorkerManager.getState(archive)).to.equal('ready');
        expect(libzimWorkerManager.getState({})).to.equal('inactive');
    });

    it('does not send a queued old-archive call to the replacement worker', async function () {
        const oldArchive = {};
        const currentArchive = {};
        libzimWorkerManager.setArchive(oldArchive);
        const oldInit = libzimWorkerManager.initialize(oldArchive, [], 'old-worker.js');
        oldInit.catch(function () {});
        const queuedCall = libzimWorkerManager.call(oldArchive, { action: 'old-call' });
        const queuedCallResult = queuedCall.then(function () { return null; }, function (error) { return error; });

        libzimWorkerManager.setArchive(currentArchive);
        const currentInit = libzimWorkerManager.initialize(currentArchive, [], 'current-worker.js');
        const oldWorker = workers[0];
        const currentWorker = workers[1];
        oldWorker.finishInitialization();
        currentWorker.finishInitialization();
        await currentInit;

        const result = await queuedCallResult;
        expect(result).to.be.instanceOf(Error);
        expect(currentWorker.actions).to.deep.equal(['init']);
    });

    it('does not send a queued call to a replacement worker for the same archive object', async function () {
        const archive = {};
        libzimWorkerManager.setArchive(archive);
        const firstInit = libzimWorkerManager.initialize(archive, [], 'first-worker.js');
        const firstWorker = workers[0];
        firstWorker.finishInitialization();
        await firstInit;

        const queuedCall = libzimWorkerManager.call(archive, { action: 'queued-call' });
        const queuedCallResult = queuedCall.then(function () { return null; }, function (error) { return error; });
        libzimWorkerManager.terminate(archive);
        libzimWorkerManager.setArchive(archive);
        const replacementInit = libzimWorkerManager.initialize(archive, [], 'replacement-worker.js');
        const replacementWorker = workers[1];
        replacementWorker.finishInitialization();
        await replacementInit;

        const result = await queuedCallResult;
        expect(result).to.be.instanceOf(Error);
        expect(replacementWorker.actions).to.deep.equal(['init']);
    });

    it('keeps a ready worker alive on runtime error while rejecting pending requests', async function () {
        const archive = {};
        libzimWorkerManager.setArchive(archive);
        const init = libzimWorkerManager.initialize(archive, [], 'runtime-error-worker.js');
        const worker = workers[0];
        worker.deferSearch = true;
        worker.finishInitialization();
        await init;

        const failingCall = libzimWorkerManager.call(archive, { action: 'search' });
        await Promise.resolve();
        worker.onerror({ message: 'handler threw' });

        let caughtError = null;
        try {
            await failingCall;
        } catch (err) {
            caughtError = err;
        }
        expect(caughtError).to.be.instanceOf(Error);
        expect(caughtError.code).to.equal('WORKER_ERROR');
        expect(worker.terminated).to.not.equal(true);
        expect(libzimWorkerManager.getState(archive)).to.equal('ready');
        expect(await libzimWorkerManager.call(archive, { action: 'ping' })).to.deep.equal({ action: 'ping' });
    });

    it('terminates the worker when an error occurs during initialization', async function () {
        const archive = {};
        libzimWorkerManager.setArchive(archive);
        const init = libzimWorkerManager.initialize(archive, [], 'init-error-worker.js');
        const worker = workers[0];
        worker.onerror({ message: 'init crashed' });

        let caughtError = null;
        try {
            await init;
        } catch (err) {
            caughtError = err;
        }
        expect(caughtError).to.be.instanceOf(Error);
        expect(caughtError.code).to.equal('WORKER_ERROR');
        expect(worker.terminated).to.equal(true);
        expect(libzimWorkerManager.getState(archive)).to.equal('error');
    });

    it('does not route app search to libzim when the archive did not opt in', async function () {
        const archive = Object.create(zimArchiveModule.ZIMArchive.prototype);
        archive.file = { fullTextIndex: true, minorVersion: 0 };
        archive._libzimInitOwner = false;
        archive.findDirEntriesWithPrefixCaseSensitive = function (prefix, search, callback) {
            callback([], false, false);
        };
        libzimWorkerManager.setArchive(archive);
        const init = libzimWorkerManager.initialize(archive, [], 'api-only-worker.js');
        const worker = workers[0];
        worker.finishInitialization();
        await init;

        const search = { prefix: 'query', size: 2, status: 'new' };
        await new Promise(function (resolve) {
            archive.findDirEntriesWithPrefix(search, resolve, true);
        });

        expect(archive.libzimReady).to.equal(null);
        expect(worker.actions).to.deep.equal(['init']);
        expect(search.status).to.equal('complete');
    });

    it('completes title search when the libzim full-text action returns an error', async function () {
        const archive = Object.create(zimArchiveModule.ZIMArchive.prototype);
        archive.file = { fullTextIndex: true, minorVersion: 0 };
        archive._libzimInitOwner = true;
        archive.findDirEntriesWithPrefixCaseSensitive = function (prefix, search, callback) {
            callback([], false, false);
        };
        libzimWorkerManager.setArchive(archive);
        const init = libzimWorkerManager.initialize(archive, [], 'search-worker.js');
        const worker = workers[0];
        worker.finishInitialization();
        await init;

        expect(archive.libzimReady).to.equal('ready');
        const search = { prefix: 'query', size: 2, status: 'new' };
        const results = await new Promise(function (resolve) {
            archive.findDirEntriesWithPrefix(search, function (entries, result) {
                if (result.status === 'complete') resolve(entries);
            }, true);
        });

        expect(results).to.deep.equal([]);
        expect(search.status).to.equal('complete');
        expect(worker.actions).to.include('search');
    });

    it('completes pending full-text search after title search finishes', async function () {
        const archive = Object.create(zimArchiveModule.ZIMArchive.prototype);
        archive.file = { fullTextIndex: true, minorVersion: 0 };
        archive._libzimInitOwner = true;
        archive.findDirEntriesWithPrefixCaseSensitive = function (prefix, search, callback) {
            callback([], false, false);
        };
        libzimWorkerManager.setArchive(archive);
        const init = libzimWorkerManager.initialize(archive, [], 'deferred-search-worker.js');
        const worker = workers[0];
        worker.finishInitialization();
        await init;
        worker.deferSearch = true;

        const search = { prefix: 'query', size: 2, status: 'new' };
        const searchComplete = new Promise(function (resolve) {
            archive.findDirEntriesWithPrefix(search, function (entries, result) {
                if (result.status === 'complete') resolve(entries);
            }, true);
        });

        await Promise.resolve();
        await Promise.resolve();
        expect(search.type).to.equal('fulltext');
        expect(worker.searchPort).to.exist;

        worker.searchPort.postMessage({ results: [] });
        expect(await searchComplete).to.deep.equal([]);
        expect(search.status).to.equal('complete');
    });
});