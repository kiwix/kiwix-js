/* eslint-disable no-undef */
/**
 * Checks that the service worker handles suffix byte ranges ("bytes=-N"), ignores unparseable
 * ranges instead of throwing, and clamps a suffix longer than the content.
 */

import { assert } from 'chai';

describe('service worker range requests', function () {
    const content = '0123456789';
    let originalSelf;
    let originalCaches;
    let listeners;
    let payload;

    before(async function () {
        originalSelf = globalThis.self;
        originalCaches = globalThis.caches;
        listeners = {};
        payload = { content: Buffer.from(content), mimetype: 'video/mp4' };

        const client = {
            frameType: 'top-level',
            postMessage: function (message, transfer) {
                if (message.action === 'askForContent' && transfer && transfer[0]) {
                    transfer[0].postMessage({
                        action: 'giveContent',
                        content: payload.content,
                        mimetype: payload.mimetype,
                        zimType: payload.zimType
                    });
                }
            }
        };

        const mockSelf = {
            registration: { scope: 'http://localhost/' },
            clients: {
                matchAll: function () {
                    return Promise.resolve([client]);
                },
                claim: function () {
                    return Promise.resolve();
                },
                get: function () {
                    return Promise.resolve({ frameType: 'top-level' });
                }
            },
            addEventListener: function (type, listener) {
                listeners[type] = listener;
            }
        };

        const mockCache = {
            match: function () {
                return Promise.resolve(undefined);
            },
            put: function () {
                return Promise.resolve();
            },
            keys: function () {
                return Promise.resolve([]);
            }
        };

        globalThis.self = mockSelf;
        globalThis.caches = {
            open: function () {
                return Promise.resolve(mockCache);
            },
            keys: function () {
                return Promise.resolve([]);
            },
            delete: function () {
                return Promise.resolve(true);
            }
        };

        await import(new URL('../../../service-worker.js', import.meta.url).href + '?test=' + Date.now());
    });

    after(function () {
        globalThis.self = originalSelf;
        if (originalCaches === undefined) {
            delete globalThis.caches;
        } else {
            globalThis.caches = originalCaches;
        }
    });

    beforeEach(function () {
        payload = { content: Buffer.from(content), mimetype: 'video/mp4' };
    });

    function requestRange(range) {
        let responsePromise;
        const headers = range ? { range: range } : {};
        const event = {
            request: new Request('http://localhost/test.zim/A/video.mp4', { headers: headers }),
            respondWith: function (promise) {
                responsePromise = promise;
            },
            waitUntil: function () {}
        };
        listeners.fetch(event);
        return responsePromise;
    }

    async function readBody(response) {
        return Buffer.from(await response.arrayBuffer()).toString();
    }

    it('serves the last N bytes of a suffix range', async function () {
        const response = await requestRange('bytes=-4');
        assert.equal(response.status, 206);
        assert.equal(response.headers.get('Content-Range'), 'bytes 6-9/10');
        assert.equal(response.headers.get('Content-Length'), '4');
        assert.equal(await readBody(response), '6789');
    });

    it('serves the final byte of a single-byte suffix range', async function () {
        const response = await requestRange('bytes=-1');
        assert.equal(response.status, 206);
        assert.equal(response.headers.get('Content-Range'), 'bytes 9-9/10');
        assert.equal(response.headers.get('Content-Length'), '1');
        assert.equal(await readBody(response), '9');
    });

    it('clamps a suffix range longer than the content to the start', async function () {
        const response = await requestRange('bytes=-6000');
        assert.equal(response.status, 206);
        assert.equal(response.headers.get('Content-Range'), 'bytes 0-9/10');
        assert.equal(response.headers.get('Content-Length'), '10');
        assert.equal(await readBody(response), content);
    });

    it('keeps serving explicit offset ranges to the end of the content', async function () {
        const response = await requestRange('bytes=4-');
        assert.equal(response.status, 206);
        assert.equal(response.headers.get('Content-Range'), 'bytes 4-9/10');
        assert.equal(response.headers.get('Content-Length'), '6');
        assert.equal(await readBody(response), '456789');
    });

    it('falls back to a full 200 response for an unparseable range', async function () {
        const response = await requestRange('bytes=abc');
        assert.equal(response.status, 200);
        assert.isNull(response.headers.get('Content-Range'));
        assert.equal(response.headers.get('Content-Length'), '10');
        assert.equal(await readBody(response), content);
    });

    it('still returns 404 for a missing entry requested with a suffix range', async function () {
        payload = { content: null, mimetype: 'video/mp4' };
        const response = await requestRange('bytes=-4');
        assert.equal(response.status, 404);
        assert.equal(await readBody(response), '');
    });

    it('preserves Zimit range responses', async function () {
        payload = { content: Buffer.from(content), mimetype: 'video/mp4', zimType: 'zimit' };
        const response = await requestRange('bytes=-4');
        assert.equal(response.status, 206);
        assert.equal(response.headers.get('Content-Range'), 'bytes=-4/*');
        assert.equal(await readBody(response), content);
    });
});
