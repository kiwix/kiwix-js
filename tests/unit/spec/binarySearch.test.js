/* eslint-disable no-undef */
/**
 * Checks that util.binarySearch always returns a Promise, including when the search range is empty.
 *
 * When end <= begin, binarySearch used to return null or begin synchronously. Callers chain .then()
 * on the result, so an empty archive (articleCount or entryCount === 0) threw an unhandled rejection.
 */

import { assert } from 'chai';
import '../js/init.js';
import util from '../../../www/js/lib/util.js';

describe('util.binarySearch', function () {
    it('returns a Promise resolving to null when end <= begin', async function () {
        const query = function () { return Promise.resolve(0); };
        const result = util.binarySearch(0, 0, query);
        assert.instanceOf(result, Promise);
        assert.isNull(await result);
    });

    it('returns a Promise resolving to begin when end <= begin and lowerBound is set', async function () {
        const query = function () { return Promise.resolve(0); };
        const equalRange = util.binarySearch(7, 7, query, true);
        assert.instanceOf(equalRange, Promise);
        assert.equal(await equalRange, 7);

        const invertedRange = util.binarySearch(10, 4, query, true);
        assert.instanceOf(invertedRange, Promise);
        assert.equal(await invertedRange, 10);
    });

    it('resolves to the matching index for a non-empty range', async function () {
        const query = function (mid) { return Promise.resolve(mid < 4 ? 1 : mid > 4 ? -1 : 0); };
        assert.equal(await util.binarySearch(0, 10, query), 4);
    });
});
