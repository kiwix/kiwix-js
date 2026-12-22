/**
 * articleText.js: Decode article bytes and extract structured text from HTML.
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

import utf8 from './utf8.js';

var HTML_TYPES = ['text/html', 'application/xhtml+xml'];
var TEXT_TYPES = ['text/plain'];
var REMOVED_ELEMENTS = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED'];
var REMOVED_SELECTORS = ['nav', '[role="navigation"]', '.navbox', '.navigation', '.navbar', '.mw-navigation', '.mw-editsection', '.toc'];
var BLOCK_ELEMENTS = [
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'CAPTION', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET',
    'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN',
    'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'THEAD', 'TFOOT', 'TR', 'UL'
];

function normalizeContentType (mimetype) {
    return typeof mimetype === 'string' ? mimetype.split(';')[0].trim().toLowerCase() : '';
}

function decodeArticleContent (content) {
    if (typeof content === 'string') return content;
    if (content instanceof ArrayBuffer) content = new Uint8Array(content);
    if (!content || typeof content.length !== 'number') throw new TypeError('Article content must be a string or byte array');
    if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(content);
    return utf8.parse(content);
}

function hasElement (element, names) {
    return names.indexOf(element.tagName) !== -1;
}

function cleanDocument (document) {
    REMOVED_ELEMENTS.forEach(function (tagName) {
        Array.prototype.slice.call(document.getElementsByTagName(tagName.toLowerCase())).forEach(function (element) {
            if (element.parentNode) element.parentNode.removeChild(element);
        });
    });
    REMOVED_SELECTORS.forEach(function (selector) {
        Array.prototype.slice.call(document.querySelectorAll(selector)).forEach(function (element) {
            if (element.parentNode) element.parentNode.removeChild(element);
        });
    });
}

function chooseArticleContainer (document) {
    var selectors = [
        '.mw-parser-output',
        'article',
        '[role="main"]',
        'main',
        '#content',
        '.content',
        'body'
    ];
    for (var i = 0; i < selectors.length; i++) {
        var candidate = document.querySelector(selectors[i]);
        if (candidate && (candidate.textContent || '').trim()) return candidate;
    }
    return document.body || document.documentElement;
}

function appendText (parts, text) {
    text = text.replace(/[\t\r\n\f ]+/g, ' ');
    if (!text) return;
    parts.push(text);
}

function appendPreformattedText (parts, text) {
    if (parts.length && parts[parts.length - 1] !== '\n') parts.push('\n');
    parts.push({ preformatted: true, text: text });
    parts.push('\n');
}

function appendBlockBreak (parts) {
    if (parts.length && parts[parts.length - 1] !== '\n') parts.push('\n');
}

function updateBuffers (buffers, method, value) {
    buffers.forEach(function (buffer) { method(buffer, value); });
}

function cleanExtractedText (parts) {
    var merged = [];
    parts.forEach(function (part) {
        if (typeof part === 'string') {
            if (merged.length && typeof merged[merged.length - 1] === 'string') {
                merged[merged.length - 1] += part;
            } else {
                merged.push(part);
            }
        } else {
            merged.push(part);
        }
    });
    var chunks = merged.map(function (chunk) {
        if (typeof chunk !== 'string') return chunk;
        return chunk
            .replace(/ {2,}/g, ' ')
            .replace(/[ \t]+/g, function (spaces, offset, text) {
                return text.charAt(offset - 1) === '\n' || text.charAt(offset + spaces.length) === '\n' ? '' : spaces;
            })
            .replace(/\n{3,}/g, '\n\n');
    });
    if (chunks.length && typeof chunks[0] === 'string') {
        chunks[0] = chunks[0].replace(/^\s+/, '');
    }
    if (chunks.length && typeof chunks[chunks.length - 1] === 'string') {
        var last = chunks[chunks.length - 1];
        chunks[chunks.length - 1] = last.trimEnd ? last.trimEnd() : last.trimRight();
    }
    return chunks.map(function (chunk) {
        return typeof chunk === 'string' ? chunk : chunk.text;
    }).join('');
}

function headingLevel (element) {
    return /^H[1-6]$/.test(element.tagName) ? Number(element.tagName.slice(1)) : 0;
}

function slugify (text) {
    var slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return slug || 'section';
}

function hasClass (element, className) {
    var classes = element && typeof element.getAttribute === 'function' ? (element.getAttribute('class') || '') : '';
    return (' ' + classes + ' ').indexOf(' ' + className + ' ') !== -1;
}

function findImageCaption (image) {
    var current = image.parentElement;
    while (current) {
        if (current.tagName === 'FIGURE') {
            var figcaption = typeof current.querySelector === 'function' ? current.querySelector('figcaption') : null;
            return figcaption ? (figcaption.textContent || '') : '';
        }
        if (hasClass(current, 'thumbinner') || hasClass(current, 'thumb')) {
            var thumbCaption = typeof current.querySelector === 'function' ? current.querySelector('.thumbcaption') : null;
            return thumbCaption ? (thumbCaption.textContent || '') : '';
        }
        if (current.tagName === 'TD' || current.tagName === 'TH' || hasClass(current, 'infobox-image')) {
            var infoboxCaption = typeof current.querySelector === 'function' ? current.querySelector('.infobox-caption, .thumbcaption') : null;
            if (infoboxCaption) return infoboxCaption.textContent || '';
            var table = current.parentElement;
            while (table && table.tagName !== 'TABLE') table = table.parentElement;
            if (table && hasClass(table, 'infobox')) {
                var cellText = (current.textContent || '').replace(/[\t\r\n\f ]+/g, ' ').trim();
                if (cellText) return cellText;
            }
            return '';
        }
        current = current.parentElement;
    }
    return '';
}

function extractContentInOrder (container, articlePath) {
    var usedIds = Object.create(null);
    var authoredIds = Object.create(null);
    var sections = [];
    var activeSections = [];
    var articleParts = [];
    var images = [];
    var seenImages = Object.create(null);
    Array.prototype.forEach.call(container.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]'), function (heading) {
        authoredIds[heading.id] = true;
    });

    function uniqueSectionId (heading, title) {
        var authoredId = heading.id;
        var baseId = authoredId || 'section-' + slugify(title);
        var id = baseId;
        var suffix = 2;
        while (usedIds[id] || !authoredId && authoredIds[id]) {
            id = baseId + '-' + suffix;
            suffix++;
        }
        usedIds[id] = true;
        heading.id = id;
        return id;
    }

    function imageMetadata (image) {
        var rawCaption = findImageCaption(image);
        var rawPath = image.getAttribute('src') || '';
        var isExternal = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(rawPath) && !/^data:/i.test(rawPath);
        var isEmbedded = /^data:/i.test(rawPath);
        var path = isEmbedded ? '' : isExternal ? rawPath : resolveArchivePath(rawPath, articlePath);
        var source = isExternal ? 'external' : isEmbedded ? 'embedded' : 'archive';
        var metadata = {
            path: path,
            alt: image.getAttribute('alt') || '',
            caption: rawCaption.replace(/[\t\r\n\f ]+/g, ' ').trim(),
            source: source,
            isExternal: isExternal,
            isEmbedded: isEmbedded
        };
        return { key: JSON.stringify(metadata), metadata: metadata };
    }

    function addImage (image) {
        var result = imageMetadata(image);
        var imageRecord = seenImages[result.key];
        if (!imageRecord) {
            imageRecord = { key: result.key, metadata: result.metadata };
            seenImages[result.key] = imageRecord;
            images.push(imageRecord);
        }
        activeSections.forEach(function (section) {
            if (!section.images.some(function (item) { return item.key === imageRecord.key; })) section.images.push(imageRecord);
        });
    }

    function walk (node) {
        if (node.nodeType === 3) {
            var text = node.nodeValue || '';
            appendText(articleParts, text);
            updateBuffers(activeSections.map(function (section) { return section.parts; }), appendText, text);
            return;
        }
        if (node.nodeType !== 1 || hasElement(node, REMOVED_ELEMENTS)) return;
        if (node.tagName === 'IMG') addImage(node);

        if (node.tagName === 'PRE') {
            appendPreformattedText(articleParts, node.textContent || '');
            updateBuffers(activeSections.map(function (section) { return section.parts; }), appendPreformattedText, node.textContent || '');
            return;
        }

        var level = headingLevel(node);
        if (level) {
            while (activeSections.length && activeSections[activeSections.length - 1].level >= level) activeSections.pop();
            var title = (node.textContent || '').replace(/[\t\r\n\f ]+/g, ' ').trim();
            var section = {
                id: uniqueSectionId(node, title),
                title: title,
                level: level,
                parts: [],
                images: []
            };
            sections.push(section);
            activeSections.push(section);
        }

        var isBlock = hasElement(node, BLOCK_ELEMENTS);
        var isCell = node.tagName === 'TD' || node.tagName === 'TH';
        if (node.tagName === 'BR' || node.tagName === 'HR') {
            appendBlockBreak(articleParts);
            updateBuffers(activeSections.map(function (item) { return item.parts; }), appendBlockBreak);
            return;
        }
        if (isBlock) {
            appendBlockBreak(articleParts);
            updateBuffers(activeSections.map(function (item) { return item.parts; }), appendBlockBreak);
        }
        if (isCell) {
            var precedingCell = node.previousElementSibling;
            while (precedingCell && precedingCell.tagName !== 'TD' && precedingCell.tagName !== 'TH') precedingCell = precedingCell.previousElementSibling;
            if (precedingCell) {
                articleParts.push(' | ');
                updateBuffers(activeSections.map(function (item) { return item.parts; }), function (parts) { parts.push(' | '); });
            }
        }
        Array.prototype.forEach.call(node.childNodes, walk);
        if (isBlock) {
            appendBlockBreak(articleParts);
            updateBuffers(activeSections.map(function (item) { return item.parts; }), appendBlockBreak);
        }
    }

    walk(container);
    return {
        text: cleanExtractedText(articleParts),
        images: images.map(function (image) { return image.metadata; }),
        sections: sections.map(function (section) {
            return {
                id: section.id,
                title: section.title,
                level: section.level,
                text: cleanExtractedText(section.parts) || section.title,
                images: section.images.map(function (image) { return image.metadata; })
            };
        })
    };
}

function resolveArchivePath (targetPath, articlePath, decodeTarget) {
    if (!targetPath || targetPath.charAt(0) === '#') return targetPath;
    if (!articlePath && !decodeTarget) return targetPath;
    var base = articlePath ? articlePath.split('/') : [];
    if (base.length) base.pop();
    var segments = targetPath.charAt(0) === '/' ? [] : base;
    targetPath.replace(/\\/g, '/').split('/').forEach(function (segment) {
        if (!segment || segment === '.') return;
        if (segment === '..') segments.pop();
        else segments.push(decodeTarget ? decodeArchivePath(segment) : segment);
    });
    return segments.join('/');
}

function extractMetaRefreshTarget (document) {
    var metaElements = document.getElementsByTagName('meta');
    for (var metaIndex = 0; metaIndex < metaElements.length; metaIndex++) {
        var metaElement = metaElements[metaIndex];
        if (!/^refresh$/i.test(metaElement.getAttribute('http-equiv') || '')) continue;
        var content = metaElement.getAttribute('content') || '';
        var match = /(?:^|;)\s*url\s*=/i.exec(content);
        if (!match) continue;
        var raw = content.slice(match.index + match[0].length).trim();
        if (/[\r\n\u2028\u2029]/.test(raw)) continue;
        if ((raw.charAt(0) === "'" && raw.charAt(raw.length - 1) === "'") ||
            (raw.charAt(0) === '"' && raw.charAt(raw.length - 1) === '"')) {
            raw = raw.slice(1, -1).trim();
        }
        if (raw) return raw;
    }
    return null;
}

function decodeArchivePath (path) {
    try {
        return decodeURIComponent(path);
    // eslint-disable-next-line no-unused-vars
    } catch (_e) {
        return path;
    }
}

function extractHtmlArticle (html, articlePath) {
    if (typeof html !== 'string') throw new TypeError('HTML article extraction expects a string');
    if (typeof DOMParser !== 'function') throw new Error('DOMParser is unavailable');
    var document = new DOMParser().parseFromString(html, 'text/html');
    cleanDocument(document);
    var container = chooseArticleContainer(document);
    var extracted = extractContentInOrder(container, articlePath);
    if (!extracted.text.trim()) {
        var refreshTarget = extractMetaRefreshTarget(document);
        if (refreshTarget) {
            var isExternalOrHash = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(refreshTarget);
            if (!isExternalOrHash) {
                var strippedTarget = refreshTarget.split(/[?#]/, 1)[0];
                var resolvedTarget = strippedTarget ? resolveArchivePath(strippedTarget, articlePath, true) : '';
                if (resolvedTarget) {
                    return { redirectPath: resolvedTarget };
                }
            }
            var renderError = new Error('The article redirects through a meta refresh and requires browser rendering');
            renderError.code = 'CONTENT_REQUIRES_RENDERING';
            throw renderError;
        }
        var emptyError = new Error('The article contains no extractable text');
        emptyError.code = 'NO_EXTRACTABLE_TEXT';
        throw emptyError;
    }
    return {
        text: extracted.text,
        sections: extracted.sections,
        images: extracted.images
    };
}

function extractArticleContent (content, mimetype, articlePath) {
    var type = normalizeContentType(mimetype);
    if (HTML_TYPES.indexOf(type) !== -1) return extractHtmlArticle(decodeArticleContent(content), articlePath);
    if (TEXT_TYPES.indexOf(type) !== -1) {
        var text = decodeArticleContent(content).trim();
        if (!text) {
            var error = new Error('The article contains no extractable text');
            error.code = 'NO_EXTRACTABLE_TEXT';
            throw error;
        }
        return { text: text, sections: [], images: [] };
    }
    var unsupportedTypeError = new Error('Unsupported article content type: ' + (type || 'unknown'));
    unsupportedTypeError.code = 'UNSUPPORTED_CONTENT_TYPE';
    throw unsupportedTypeError;
}

/*
 * The following definitions are intentionally exported for focused tests and
 * alternate Kiwix browser adapters.
 */
function getArticleContentType (mimetype) {
    var type = normalizeContentType(mimetype);
    if (HTML_TYPES.indexOf(type) !== -1) return 'html';
    if (TEXT_TYPES.indexOf(type) !== -1) return 'text';
    return null;
}

export default {
    decodeArticleContent: decodeArticleContent,
    extractHtmlArticle: extractHtmlArticle,
    extractArticleContent: extractArticleContent,
    getArticleContentType: getArticleContentType
};
