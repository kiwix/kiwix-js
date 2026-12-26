/**
 * kiwixApi.js: Reusable API dispatcher for article and search data.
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

var ERROR_CODES = {
    INVALID_ARGUMENT: 'INVALID_ARGUMENT',
    NO_ZIM_LOADED: 'NO_ZIM_LOADED',
    FULLTEXT_UNAVAILABLE: 'FULLTEXT_UNAVAILABLE',
    NOT_FOUND: 'NOT_FOUND',
    UNSUPPORTED_ARCHIVE: 'UNSUPPORTED_ARCHIVE',
    UNSUPPORTED_CONTENT_TYPE: 'UNSUPPORTED_CONTENT_TYPE',
    CONTENT_REQUIRES_RENDERING: 'CONTENT_REQUIRES_RENDERING',
    NO_EXTRACTABLE_TEXT: 'NO_EXTRACTABLE_TEXT',
    REDIRECT_LOOP: 'REDIRECT_LOOP',
    WORKER_TIMEOUT: 'WORKER_TIMEOUT',
    WORKER_ERROR: 'WORKER_ERROR',
    INTERNAL_ERROR: 'INTERNAL_ERROR'
};

var ERROR_DESCRIPTIONS = {
    INVALID_ARGUMENT: 'The requested method name or one or more parameters failed validation.',
    NO_ZIM_LOADED: 'No ZIM archive is currently loaded, or the loaded archive changed during the call.',
    FULLTEXT_UNAVAILABLE: 'The loaded ZIM archive does not include a full-text search index.',
    NOT_FOUND: 'The requested article path or section could not be found in the archive.',
    UNSUPPORTED_ARCHIVE: 'The loaded ZIM archive format (such as a split ZIM) is not supported by the libzim worker.',
    UNSUPPORTED_CONTENT_TYPE: 'The entry MIME type is not supported for text extraction.',
    CONTENT_REQUIRES_RENDERING: 'The entry requires browser rendering or redirects outside the archive and cannot be extracted as plain text.',
    NO_EXTRACTABLE_TEXT: 'The entry was decoded as HTML or plain text but contained no extractable text.',
    REDIRECT_LOOP: 'Following article redirects encountered a cycle or exceeded the maximum redirect depth.',
    WORKER_TIMEOUT: 'The libzim worker did not respond before the request timeout expired.',
    WORKER_ERROR: 'The libzim worker reported an error while processing the request.',
    INTERNAL_ERROR: 'An unexpected internal error occurred while handling the API request.'
};

var LIMITS = {
    LIMIT_MIN: 1,
    LIMIT_MAX: 100,
    SEARCH_LIMIT_DEFAULT: 20,
    SUGGEST_LIMIT_DEFAULT: 10,
    MAX_CHARS_MIN: 1,
    MAX_CHARS_MAX: 100000,
    MAX_CHARS_DEFAULT: 10000,
    OFFSET_MIN: 0,
    OFFSET_DEFAULT: 0,
    MAX_REDIRECTS: 20
};

var API_TOOLS = [
    {
        name: 'search',
        description: 'Full-text search across article content in the loaded ZIM archive. Returns plain-text { path, title, snippet } matches.',
        inputSchema: {
            type: 'object',
            properties: {
                query: { type: 'string', minLength: 1, description: 'Full-text search query.' },
                limit: {
                    type: 'integer',
                    minimum: LIMITS.LIMIT_MIN,
                    maximum: LIMITS.LIMIT_MAX,
                    default: LIMITS.SEARCH_LIMIT_DEFAULT,
                    description: 'Maximum number of search results to return.'
                }
            },
            required: ['query'],
            additionalProperties: false
        }
    },
    {
        name: 'suggest',
        description: 'Suggest article titles matching a prefix. Returns { path, title } entries.',
        inputSchema: {
            type: 'object',
            properties: {
                prefix: { type: 'string', minLength: 1, description: 'Title prefix to match.' },
                limit: {
                    type: 'integer',
                    minimum: LIMITS.LIMIT_MIN,
                    maximum: LIMITS.LIMIT_MAX,
                    default: LIMITS.SUGGEST_LIMIT_DEFAULT,
                    description: 'Maximum number of title suggestions to return.'
                }
            },
            required: ['prefix'],
            additionalProperties: false
        }
    },
    {
        name: 'getArticle',
        description: 'Retrieve extracted plain text and metadata for an article by canonical libzim path. Section headings are returned on the first page (offset 0) of full-article reads; image metadata is returned when includeImages is true.',
        inputSchema: {
            type: 'object',
            properties: {
                path: { type: 'string', minLength: 1, description: 'Canonical libzim path; passed through unchanged.' },
                maxChars: {
                    type: 'integer',
                    minimum: LIMITS.MAX_CHARS_MIN,
                    maximum: LIMITS.MAX_CHARS_MAX,
                    default: LIMITS.MAX_CHARS_DEFAULT,
                    description: 'Maximum number of characters to return in this page.'
                },
                offset: {
                    type: 'integer',
                    minimum: LIMITS.OFFSET_MIN,
                    default: LIMITS.OFFSET_DEFAULT,
                    description: 'Character offset into the article or selected section.'
                },
                section: { type: 'string', minLength: 1, description: 'Exact section id or heading title to retrieve.' },
                includeImages: {
                    type: 'boolean',
                    default: false,
                    description: 'Include image metadata (without binary payloads) for the article or selected section.'
                }
            },
            required: ['path'],
            additionalProperties: false
        }
    },
    {
        name: 'getInfo',
        description: 'Get metadata, archive support status, and libzim initialization state for the currently loaded ZIM archive.',
        inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false
        }
    }
];

var NAMED_HTML_ENTITIES = {
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    hellip: '...',
    mdash: '\u2014',
    ndash: '\u2013',
    amp: '&'
};

function decodeHtmlEntities (text) {
    return text.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z]+));/g, function (match, dec, hex, name) {
        if (dec) {
            var decCode = parseInt(dec, 10);
            return decCode >= 0 && decCode <= 0x10FFFF ? String.fromCodePoint(decCode) : match;
        }
        if (hex) {
            var hexCode = parseInt(hex, 16);
            return hexCode >= 0 && hexCode <= 0x10FFFF ? String.fromCodePoint(hexCode) : match;
        }
        var key = name.toLowerCase();
        return Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, key) ? NAMED_HTML_ENTITIES[key] : match;
    });
}

function snippetToPlainText (snippet) {
    if (typeof snippet !== 'string') return '';
    // libzim wraps matches in <b> tags. Remove only those markers before decoding
    // literal text. Like titles, snippets are untrusted text and must be rendered with textContent.
    var text = snippet.split(/<\/?b>/i).join('');
    return decodeHtmlEntities(text).replace(/[\t\r\n\f ]+/g, ' ').trim();
}

function makeError (code, message) {
    return { ok: false, error: { code: code, message: message } };
}

function normalizeError (error) {
    if (error && (error.code === 'ARCHIVE_CHANGED' || error.code === 'WORKER_UNAVAILABLE')) {
        return makeError(ERROR_CODES.NO_ZIM_LOADED, error.message || 'No ZIM archive is currently loaded');
    }
    if (error && Object.prototype.hasOwnProperty.call(ERROR_CODES, error.code)) {
        return makeError(error.code, error.message || 'The API call failed');
    }
    return makeError(ERROR_CODES.INTERNAL_ERROR, error && error.message ? error.message : 'The API call failed');
}

function validateObject (params) {
    return params !== null && typeof params === 'object' && !Array.isArray(params);
}

function hasOnlyProperties (params, allowedProperties) {
    return Object.keys(params).every(function (key) {
        return allowedProperties.indexOf(key) !== -1;
    });
}

function validateString (params, key) {
    return typeof params[key] === 'string' && params[key].trim().length > 0;
}

function validateLimit (params) {
    return params.limit === undefined ||
        Number.isInteger(params.limit) && params.limit >= LIMITS.LIMIT_MIN && params.limit <= LIMITS.LIMIT_MAX;
}

function validateArticleOptions (params) {
    return (params.maxChars === undefined ||
            Number.isInteger(params.maxChars) && params.maxChars >= LIMITS.MAX_CHARS_MIN && params.maxChars <= LIMITS.MAX_CHARS_MAX) &&
        (params.offset === undefined ||
            Number.isInteger(params.offset) && params.offset >= LIMITS.OFFSET_MIN) &&
        (params.section === undefined ||
            typeof params.section === 'string' && params.section.trim().length > 0) &&
        (params.includeImages === undefined ||
            typeof params.includeImages === 'boolean');
}

function createKiwixApi (options) {
    options = options || {};
    var callWorker = options.callWorker;
    var hasFullText = options.hasFullText === true;
    var extractArticle = options.extractArticle;
    var getArchiveInfo = options.getArchiveInfo;
    var getLibzimState = typeof options.getLibzimState === 'function' ? options.getLibzimState : function () { return 'unavailable'; };
    var isZimit = options.isZimit === true;
    var isSupported = options.isSupported !== false;
    var unsupportedReason = typeof options.unsupportedReason === 'string' ? options.unsupportedReason : null;

    function checkAvailable () {
        if (!isSupported) {
            return makeError(ERROR_CODES.UNSUPPORTED_ARCHIVE, 'This ZIM archive is not supported by the libzim worker');
        }
        if (typeof callWorker !== 'function') {
            return makeError(ERROR_CODES.NO_ZIM_LOADED, 'The libzim worker is unavailable');
        }
        return null;
    }

    function search (params) {
        if (!validateObject(params) || !hasOnlyProperties(params, ['query', 'limit']) || !validateString(params, 'query') || !validateLimit(params)) {
            return Promise.resolve(makeError(ERROR_CODES.INVALID_ARGUMENT,
                'search expects a non-empty query and an optional limit from ' + LIMITS.LIMIT_MIN + ' to ' + LIMITS.LIMIT_MAX));
        }
        var unavailable = checkAvailable();
        if (unavailable) return Promise.resolve(unavailable);
        if (!hasFullText) {
            return Promise.resolve(makeError(ERROR_CODES.FULLTEXT_UNAVAILABLE, 'Full-text search is unavailable for the loaded archive'));
        }
        return Promise.resolve().then(function () {
            return callWorker({
                action: 'searchWithSnippets',
                text: params.query.trim(),
                numResults: params.limit || LIMITS.SEARCH_LIMIT_DEFAULT
            });
        }).then(function (response) {
            if (!response || response.error) return makeError(ERROR_CODES.WORKER_ERROR, response && response.error || 'Search returned no response');
            if (!Array.isArray(response.results)) return makeError(ERROR_CODES.INTERNAL_ERROR, 'Search returned an invalid response');
            return {
                ok: true,
                data: response.results.map(function (item) {
                    return {
                        path: item && typeof item.path === 'string' ? item.path : '',
                        title: item && typeof item.title === 'string' ? item.title : '',
                        snippet: snippetToPlainText(item && item.snippet)
                    };
                })
            };
        }).catch(normalizeError);
    }

    function suggest (params) {
        if (!validateObject(params) || !hasOnlyProperties(params, ['prefix', 'limit']) || !validateString(params, 'prefix') || !validateLimit(params)) {
            return Promise.resolve(makeError(ERROR_CODES.INVALID_ARGUMENT,
                'suggest expects a non-empty prefix and an optional limit from ' + LIMITS.LIMIT_MIN + ' to ' + LIMITS.LIMIT_MAX));
        }
        var unavailable = checkAvailable();
        if (unavailable) return Promise.resolve(unavailable);
        return Promise.resolve().then(function () {
            return callWorker({
                action: 'suggest',
                text: params.prefix.trim(),
                numResults: params.limit || LIMITS.SUGGEST_LIMIT_DEFAULT
            });
        }).then(function (response) {
            if (!response || response.error) return makeError(ERROR_CODES.WORKER_ERROR, response && response.error || 'Suggestions returned no response');
            if (!Array.isArray(response.suggestions)) return makeError(ERROR_CODES.INTERNAL_ERROR, 'Suggestions returned an invalid response');
            return {
                ok: true,
                data: response.suggestions.map(function (item) {
                    return {
                        path: item && typeof item.path === 'string' ? item.path : '',
                        title: item && typeof item.title === 'string' ? item.title : ''
                    };
                })
            };
        }).catch(normalizeError);
    }

    function getArticle (params) {
        if (!validateObject(params) || !hasOnlyProperties(params, ['path', 'maxChars', 'offset', 'section', 'includeImages']) ||
            !validateString(params, 'path') || !validateArticleOptions(params)) {
            return Promise.resolve(makeError(ERROR_CODES.INVALID_ARGUMENT, 'getArticle expects a non-empty path and valid pagination, section, or image options'));
        }
        var unavailable = checkAvailable();
        if (unavailable) return Promise.resolve(unavailable);
        if (typeof extractArticle !== 'function') {
            return Promise.resolve(makeError(ERROR_CODES.INTERNAL_ERROR, 'Article extraction is unavailable'));
        }

        function fetchAndExtract (path, visitedPaths) {
            if (visitedPaths.indexOf(path) !== -1 || visitedPaths.length >= LIMITS.MAX_REDIRECTS) {
                return Promise.reject({ code: ERROR_CODES.REDIRECT_LOOP, message: 'Article redirect loop or redirect limit reached' });
            }
            return Promise.resolve().then(function () {
                return callWorker({ action: 'getEntryByPath', path: path, follow: false });
            }).then(function (response) {
                if (!response || response.error) {
                    throw { code: ERROR_CODES.WORKER_ERROR, message: response && response.error || 'Article retrieval returned no response' };
                }
                if (response.isRedirect) {
                    if (typeof response.redirectPath !== 'string' || response.redirectPath.length === 0) {
                        throw { code: ERROR_CODES.WORKER_ERROR, message: 'Worker returned a redirect without a destination path' };
                    }
                    return fetchAndExtract(response.redirectPath, visitedPaths.concat(path));
                }
                if (!response.content || response.mimetype === 'unknown') {
                    throw { code: ERROR_CODES.NOT_FOUND, message: 'Article was not found' };
                }
                return Promise.resolve(extractArticle(response.content, response.mimetype, path)).then(function (article) {
                    if (article && typeof article.redirectPath === 'string' && article.redirectPath.length > 0) {
                        return fetchAndExtract(article.redirectPath, visitedPaths.concat(path));
                    }
                    return { path: path, article: article };
                });
            });
        }

        return fetchAndExtract(params.path, []).then(function (resolved) {
            var article = resolved.article;
            var articleText = typeof article === 'string' ? article : article && article.text;
            var sections = article && Array.isArray(article.sections) ? article.sections : [];
            if (typeof articleText !== 'string') return makeError(ERROR_CODES.INTERNAL_ERROR, 'Article extraction returned an invalid response');
            var selectedSection = null;
            if (params.section !== undefined) {
                selectedSection = sections.find(function (section) {
                    return section && (section.id === params.section || section.title === params.section);
                });
                if (!selectedSection || typeof selectedSection.text !== 'string') {
                    return makeError(ERROR_CODES.NOT_FOUND, 'Article section was not found');
                }
                articleText = selectedSection.text;
            }
            var offset = params.offset === undefined ? LIMITS.OFFSET_DEFAULT : params.offset;
            var maxChars = params.maxChars === undefined ? LIMITS.MAX_CHARS_DEFAULT : params.maxChars;
            if (offset > articleText.length) return makeError(ERROR_CODES.INVALID_ARGUMENT, 'offset exceeds the article text length');
            var end = Math.min(offset + maxChars, articleText.length);
            var data = {
                path: resolved.path,
                text: articleText.slice(offset, end),
                offset: offset,
                totalLength: articleText.length,
                truncated: end < articleText.length,
                nextOffset: end < articleText.length ? end : null,
                textExtractionMayBeImperfect: isZimit
            };
            if (offset === 0 && params.section === undefined) {
                data.sections = sections.map(function (section) {
                    return { id: section.id, title: section.title };
                });
            }
            if (params.includeImages === true) {
                var articleImages = selectedSection ? selectedSection.images : article && article.images;
                data.images = Array.isArray(articleImages) ? articleImages.map(function (image) {
                    var imagePath = image && typeof image.path === 'string' ? image.path : '';
                    var isEmbedded = !!(image && image.isEmbedded) || /^data:/i.test(imagePath);
                    var isExternal = !!(image && image.isExternal);
                    return {
                        path: isEmbedded ? '' : imagePath,
                        alt: image && typeof image.alt === 'string' ? image.alt : '',
                        caption: image && typeof image.caption === 'string' ? image.caption : '',
                        source: isEmbedded ? 'embedded' : isExternal ? 'external' : image && typeof image.source === 'string' ? image.source : 'archive',
                        isExternal: isExternal,
                        isEmbedded: isEmbedded
                    };
                }) : [];
            }
            if (resolved.path !== params.path) data.redirectedFrom = params.path;
            if (params.section !== undefined) data.section = params.section;
            return { ok: true, data: data };
        }).catch(normalizeError);
    }

    function getInfo (params) {
        if (params !== undefined && params !== null && (!validateObject(params) || !hasOnlyProperties(params, []))) {
            return Promise.resolve(makeError(ERROR_CODES.INVALID_ARGUMENT, 'getInfo does not accept parameters'));
        }
        if (typeof getArchiveInfo !== 'function') {
            return Promise.resolve(makeError(ERROR_CODES.INTERNAL_ERROR, 'Archive info bridge is unavailable'));
        }
        return Promise.resolve().then(function () {
            return getArchiveInfo();
        }).then(function (info) {
            if (!validateObject(info)) return makeError(ERROR_CODES.INTERNAL_ERROR, 'Archive info bridge returned an invalid response');
            var libzimInfo;
            if (!isSupported) {
                libzimInfo = { state: 'unsupported' };
                if (unsupportedReason) libzimInfo.reason = unsupportedReason;
            } else {
                var state = getLibzimState();
                if (state === null || state === undefined || state === 'pending') state = 'initializing';
                if (['not-initialized', 'initializing', 'ready', 'error', 'inactive', 'unavailable'].indexOf(state) === -1) state = 'unavailable';
                libzimInfo = { state: state };
            }
            return {
                ok: true,
                data: Object.assign({}, info, {
                    hasFullText: hasFullText,
                    supported: isSupported,
                    libzim: libzimInfo
                })
            };
        }).catch(normalizeError);
    }

    var methods = {
        search: search,
        suggest: suggest,
        getArticle: getArticle,
        getInfo: getInfo
    };

    function call (method, params) {
        if (typeof method !== 'string' || !Object.prototype.hasOwnProperty.call(methods, method)) {
            return Promise.resolve(makeError(ERROR_CODES.INVALID_ARGUMENT, 'Unknown API method'));
        }
        try {
            return Promise.resolve(methods[method](params)).catch(normalizeError);
        } catch (error) {
            return Promise.resolve(normalizeError(error));
        }
    }

    return {
        call: call,
        search: search,
        suggest: suggest,
        getArticle: getArticle,
        getInfo: getInfo,
        describe: function () { return JSON.parse(JSON.stringify(API_TOOLS)); },
        errorCodes: Object.assign({}, ERROR_CODES),
        errorDescriptions: Object.assign({}, ERROR_DESCRIPTIONS)
    };
}

export default {
    createKiwixApi: createKiwixApi,
    errorCodes: ERROR_CODES,
    errorDescriptions: ERROR_DESCRIPTIONS,
    limits: LIMITS
};
