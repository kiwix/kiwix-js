/* eslint-disable no-undef */
/**
 * Checks the collapsed preview of a full-text search snippet (#1635).
 *
 * A snippet is HTML, because the full-text search wraps the matched terms in <b>. The preview used to be built
 * with `dirEntry.snippet.substring(0, 80) + '...'` assigned to innerHTML, which cut the markup rather than the
 * text. Depending on where the 80th character fell, that showed a stray '<' at the end of the preview, or had the
 * parser discard the trailing fragment along with the ellipsis, and it let markup eat into the number of
 * characters the reader actually saw.
 */

import { assert } from 'chai';
import '../js/init.js';
import uiUtil from '../../../www/js/lib/uiUtil.js';

/**
 * Builds the article list that createSnippetElements() expects, and returns the preview and expanded snippet it
 * inserts for a single result
 *
 * @param {String} snippet The snippet to render, as the full-text search would return it
 * @returns {Object} The rendered parts, as { previewText, previewHtml, expandedHtml }
 */
function renderSnippet (snippet) {
    const list = document.createElement('div');
    const link = document.createElement('a');
    link.textContent = 'An article';
    list.appendChild(link);
    uiUtil.createSnippetElements([{ snippet: snippet }], [link], 1);
    return {
        previewText: list.querySelector('.snippet-preview').textContent,
        previewHtml: list.querySelector('.snippet-preview').innerHTML,
        expandedHtml: list.querySelector('.snippet-content').innerHTML
    };
}

/**
 * Builds a snippet in which the matched term is wrapped in <b>, with the opening tag placed so that the 80th
 * character of the markup falls at the given offset into the closing </b>
 *
 * @param {Number} offsetIntoClosingTag How far into '</b>' the 80-character cut should fall, from 0 to 4
 * @returns {String} The snippet
 */
function snippetCutInsideClosingTag (offsetIntoClosingTag) {
    const term = 'pointer';
    // '<b>' + term takes 3 + term.length characters before the closing tag starts
    const padding = 80 - offsetIntoClosingTag - term.length - 3;
    return 'a'.repeat(padding) + '<b>' + term + '</b>' + ' stack; (c) a heap pointer and more text';
}

describe('Collapsed preview of a full-text search snippet (#1635)', function () {
    describe('A cut that falls inside the markup', function () {
        it('does not end with a stray "<" when the cut falls just after the "<" of "</b>"', function () {
            // This is the case in the report: the preview read "...for the pointer<..."
            const rendered = renderSnippet(snippetCutInsideClosingTag(1));
            assert.notMatch(rendered.previewText, /<\.\.\.$/, 'The preview should not show a bare angle bracket');
            assert.notInclude(rendered.previewText, '<', 'No part of the markup should be shown as text');
        });

        it('keeps its ellipsis when the cut falls inside the name of the closing tag', function () {
            // The parser used to discard the trailing fragment and the ellipsis that followed it together, so the
            // preview silently lost the '...' that marks it as shortened
            [2, 3].forEach(function (offset) {
                const rendered = renderSnippet(snippetCutInsideClosingTag(offset));
                assert.match(rendered.previewText, /\.\.\.$/,
                    'A shortened preview should end in an ellipsis, with the cut ' + offset + ' into "</b>"');
            });
        });

        it('shows the same number of characters wherever the markup falls', function () {
            const lengths = [0, 1, 2, 3, 4].map(function (offset) {
                return renderSnippet(snippetCutInsideClosingTag(offset)).previewText.length;
            });
            assert.deepEqual(lengths, lengths.map(function () { return lengths[0]; }),
                'Markup should not change how much text the preview shows');
        });
    });

    describe('What the preview shows', function () {
        it('counts the characters the reader sees, not the characters of the markup', function () {
            const plain = 'a'.repeat(200);
            const marked = 'a'.repeat(20) + '<b>term</b>' + 'a'.repeat(10) + '<b>term</b>' +
                'a'.repeat(10) + '<b>term</b>' + 'a'.repeat(140);
            // The markup used to take up part of the 80, so this snippet showed 59 characters against the 80 of a
            // snippet with no markup in it
            assert.strictEqual(renderSnippet(marked).previewText.replace(/\.\.\.$/, '').length,
                renderSnippet(plain).previewText.replace(/\.\.\.$/, '').length);
        });

        it('shows the text of the snippet, with the markup removed', function () {
            const rendered = renderSnippet('a <b>bold</b> word, and an <i>italic</i> one, and plenty more text');
            assert.include(rendered.previewText, 'a bold word, and an italic one');
            assert.strictEqual(rendered.previewHtml, rendered.previewText.replace(/&/g, '&amp;'),
                'The preview should hold text only, with no elements in it');
        });

        it('decodes the character references in the snippet', function () {
            const rendered = renderSnippet('Hoare &amp; Milner said &quot;no&quot;, &lt;mostly&gt;');
            assert.strictEqual(rendered.previewText, 'Hoare & Milner said "no", <mostly>');
        });

        it('does not append an ellipsis to a snippet that was not shortened', function () {
            const rendered = renderSnippet('A <b>short</b> snippet');
            assert.strictEqual(rendered.previewText, 'A short snippet');
        });

        it('appends an ellipsis to a snippet that was shortened', function () {
            const rendered = renderSnippet('b'.repeat(200));
            assert.strictEqual(rendered.previewText, 'b'.repeat(80) + '...');
        });
    });

    describe('The expanded snippet below the preview', function () {
        it('still shows the highlighting of the matched terms', function () {
            const rendered = renderSnippet('a <b>bold</b> word, and plenty more text to go with it');
            assert.include(rendered.expandedHtml, '<b>bold</b>',
                'The expanded snippet is where the search term highlighting is shown, and is left as it was');
        });
    });

    describe('Markup that the archive could carry', function () {
        it('does not put an element from the snippet into the app\'s own document', function () {
            // The preview is shown in the app's document, not in the sandboxed iframe that holds ZIM content, so
            // the snippet's markup must not be rendered there. An element with an event handler attribute is the
            // case that matters, since the attribute would run on the app's origin
            const rendered = renderSnippet('text <img src="x" onerror="globalThis.snippetRan = true"> more text');
            assert.notInclude(rendered.previewHtml, '<img', 'The preview should contain no elements');
            assert.notInclude(rendered.previewHtml, 'onerror');
            assert.isUndefined(globalThis.snippetRan, 'Nothing in the snippet should have run');
        });
    });
});
