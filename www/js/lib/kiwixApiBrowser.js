/**
 * kiwixApiBrowser.js: Browser adapter for the reusable Kiwix article data API.
 *
 * Licence GPL v3:
 *
 * This file is part of Kiwix.
 *
 * Kiwix is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public Licence as published by
 * the Free Software Foundation, either version 3 of the Licence, or
 * (at your option) any later version.
 *
 * Kiwix is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public Licence for more details.
 *
 * You should have received a copy of the GNU General Public Licence
 * along with Kiwix (file LICENSE-GPLv3.txt).  If not, see <http://www.gnu.org/licenses/>
 */

'use strict';

import kiwixApi from './kiwixApi.js';
import libzimWorkerManager from './libzimWorkerManager.js';
import articleText from './articleText.js';

function isSplitArchive (archive) {
    var firstFile = archive && archive.file && archive.file._files && archive.file._files[0];
    return !!(firstFile && /\.zima.$/i.test(firstFile.name));
}

function readMetadataField (archive, property, key) {
    if (archive[property]) return Promise.resolve(archive[property]);
    if (typeof archive.getMetadata !== 'function') return Promise.resolve('');
    return new Promise(function (resolve) {
        try {
            archive.getMetadata(key, function (value) {
                resolve(value || '');
            });
        } catch (err) {
            console.warn('Could not read ZIM metadata for ' + key, err);
            resolve('');
        }
    });
}

// Bridge to ZIMArchive metadata until javascript-libzim exposes metadata bindings directly
function getArchiveInfo (archive) {
    return Promise.all([
        readMetadataField(archive, 'name', 'Name'),
        readMetadataField(archive, 'title', 'Title'),
        readMetadataField(archive, 'description', 'Description'),
        readMetadataField(archive, 'language', 'Language'),
        readMetadataField(archive, 'creator', 'Creator'),
        readMetadataField(archive, 'publisher', 'Publisher'),
        readMetadataField(archive, 'date', 'Date'),
        readMetadataField(archive, 'counter', 'Counter')
    ]).then(function (values) {
        return {
            name: values[0] || archive.file.name || '',
            title: values[1],
            description: values[2],
            language: values[3],
            creator: values[4],
            publisher: values[5],
            date: values[6],
            counter: values[7],
            zimType: archive.zimType || '',
            articleCount: archive.file.articleCount == null ? null : archive.file.articleCount,
            entryCount: archive.file.entryCount == null ? null : archive.file.entryCount
        };
    });
}

function createKiwixApiBrowser (options) {
    options = options || {};
    var getSelectedArchive = options.getSelectedArchive;
    var manager = options.workerManager || libzimWorkerManager;
    var getWorkerUrl = options.getWorkerUrl;
    var extractArticle = options.extractArticle || articleText.extractArticleContent;

    function getCurrentArchive () {
        return typeof getSelectedArchive === 'function' ? getSelectedArchive() : null;
    }

    function createCoreForArchive (archive) {
        var split = isSplitArchive(archive);
        return kiwixApi.createKiwixApi({
            callWorker: function (message) {
                if (typeof getWorkerUrl !== 'function') {
                    var configError = new Error('Libzim worker configuration is unavailable');
                    configError.code = 'WORKER_UNAVAILABLE';
                    return Promise.reject(configError);
                }
                var workerUrl;
                try {
                    workerUrl = getWorkerUrl();
                } catch (urlError) {
                    urlError.code = urlError.code || 'WORKER_UNAVAILABLE';
                    return Promise.reject(urlError);
                }
                if (typeof workerUrl !== 'string' || workerUrl.length === 0) {
                    var invalidUrlError = new Error('Libzim worker configuration is unavailable');
                    invalidUrlError.code = 'WORKER_UNAVAILABLE';
                    return Promise.reject(invalidUrlError);
                }
                return manager.initialize(archive, archive.file._files, workerUrl)
                    .then(function () { return manager.call(archive, message); });
            },
            hasFullText: !!archive.file.fullTextIndex,
            extractArticle: extractArticle,
            getArchiveInfo: function () {
                return getArchiveInfo(archive).then(function (info) {
                    if (getCurrentArchive() !== archive) {
                        var changedError = new Error('The loaded archive changed while reading archive information');
                        changedError.code = 'ARCHIVE_CHANGED';
                        throw changedError;
                    }
                    return info;
                });
            },
            getLibzimState: function () { return manager.getState(archive); },
            isZimit: /zimit/i.test(archive.zimType || ''),
            isSupported: !split,
            unsupportedReason: split ? 'split_zim' : null
        });
    }

    function call (method, params) {
        var archive = getCurrentArchive();
        if (!archive || !archive.file || typeof archive.isReady !== 'function' || !archive.isReady()) {
            return Promise.resolve({ ok: false, error: { code: 'NO_ZIM_LOADED', message: 'No ZIM archive is currently loaded' } });
        }
        return createCoreForArchive(archive).call(method, params);
    }

    var emptyCore = kiwixApi.createKiwixApi({});

    return {
        call: call,
        search: function (params) { return call('search', params); },
        suggest: function (params) { return call('suggest', params); },
        getArticle: function (params) { return call('getArticle', params); },
        getInfo: function (params) { return call('getInfo', params); },
        describe: function () { return emptyCore.describe(); },
        errorCodes: emptyCore.errorCodes,
        errorDescriptions: emptyCore.errorDescriptions
    };
}

export default {
    createKiwixApiBrowser: createKiwixApiBrowser
};
