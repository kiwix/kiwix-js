/* global describe, it, beforeEach, afterEach */
import { expect } from 'chai';
import sinon from 'sinon';
import uiUtil from '../../../www/js/lib/uiUtil.js';

describe('Article printing', function () {
    let iframe;
    let focus;
    let print;

    beforeEach(function () {
        iframe = document.createElement('iframe');
        iframe.id = 'articleContent';
        document.body.appendChild(iframe);
        iframe.contentDocument.body.innerHTML = '<h1>Offline article</h1>';
        focus = sinon.stub(iframe.contentWindow, 'focus');
        print = sinon.stub(iframe.contentWindow, 'print');
    });

    afterEach(function () {
        if (iframe.contentWindow) iframe.contentWindow.dispatchEvent(new iframe.contentWindow.Event('afterprint'));
        sinon.restore();
        iframe.remove();
    });

    it('focuses and prints the article instead of the application window', function () {
        const outerPrint = sinon.stub(window, 'print');
        expect(uiUtil.printArticleContent()).to.equal(true);
        expect(focus.calledBefore(print)).to.equal(true);
        expect(print.calledOnce).to.equal(true);
        expect(outerPrint.called).to.equal(false);
    });

    it('prints the nested Zimit replay article instead of its wrapper', function () {
        const replayIframe = iframe.contentDocument.createElement('iframe');
        replayIframe.id = 'replay_iframe';
        iframe.contentDocument.body.appendChild(replayIframe);
        replayIframe.contentDocument.body.innerHTML = '<p>Zimit article</p>';
        const replayFocus = sinon.stub(replayIframe.contentWindow, 'focus');
        const replayPrint = sinon.stub(replayIframe.contentWindow, 'print');
        expect(uiUtil.printArticleContent()).to.equal(true);
        expect(replayFocus.calledBefore(replayPrint)).to.equal(true);
        expect(replayPrint.calledOnce).to.equal(true);
        expect(print.called).to.equal(false);
    });

    it('does not print an empty placeholder or a missing iframe', function () {
        iframe.contentDocument.body.innerHTML = '';
        expect(uiUtil.printArticleContent()).to.equal(false);
        expect(print.called).to.equal(false);
        iframe.remove();
        expect(uiUtil.printArticleContent()).to.equal(false);
    });

    it('handles an inaccessible article without throwing', function () {
        sinon.stub(console, 'warn');
        sinon.stub(iframe, 'contentDocument').get(function () {
            throw new Error('Blocked frame');
        });
        expect(uiUtil.printArticleContent()).to.equal(false);
        expect(print.called).to.equal(false);
    });

    it('prints on a button click and prevents the default action', function () {
        const event = new window.MouseEvent('click', { cancelable: true });
        uiUtil.handlePrintEvent(event);
        expect(print.calledOnce).to.equal(true);
        expect(event.defaultPrevented).to.equal(true);
    });

    [
        { name: 'Ctrl+P', key: 'p', ctrlKey: true },
        { name: 'Cmd+P', key: 'p', metaKey: true },
        { name: 'Cmd+Shift+P', key: 'P', metaKey: true, shiftKey: true }
    ].forEach(function (shortcut) {
        it('prints with ' + shortcut.name, function () {
            const event = new window.KeyboardEvent('keydown', Object.assign({ cancelable: true }, shortcut));
            uiUtil.handlePrintEvent(event);
            expect(print.calledOnce).to.equal(true);
            expect(event.defaultPrevented).to.equal(true);
        });
    });

    [
        { name: 'P without a modifier', key: 'p' },
        { name: 'Ctrl+S', key: 's', ctrlKey: true },
        { name: 'Ctrl+Alt+P', key: 'p', ctrlKey: true, altKey: true },
        { name: 'a repeated Ctrl+P keydown', key: 'p', ctrlKey: true, repeat: true }
    ].forEach(function (shortcut) {
        it('ignores ' + shortcut.name, function () {
            const event = new window.KeyboardEvent('keydown', Object.assign({ cancelable: true }, shortcut));
            uiUtil.handlePrintEvent(event);
            expect(print.called).to.equal(false);
            expect(event.defaultPrevented).to.equal(false);
        });
    });

    it('respects a shortcut already handled by article content', function () {
        const event = new window.KeyboardEvent('keydown', { key: 'p', ctrlKey: true, cancelable: true });
        event.preventDefault();
        uiUtil.handlePrintEvent(event);
        expect(print.called).to.equal(false);
    });

    it('preserves native printing if the article print call fails', function () {
        sinon.stub(console, 'warn');
        print.throws(new Error('Printing unavailable'));
        const event = new window.KeyboardEvent('keydown', { key: 'p', metaKey: true, cancelable: true });
        uiUtil.handlePrintEvent(event);
        expect(event.defaultPrevented).to.equal(false);
        expect(iframe.contentDocument.querySelector('[data-kiwix-print-expand]')).to.equal(null);
        expect(iframe.contentDocument.querySelector('style[media="print"]')).to.equal(null);
    });

    it('preserves native printing before an article has loaded', function () {
        iframe.contentDocument.body.innerHTML = '';
        const event = new window.KeyboardEvent('keydown', { key: 'p', metaKey: true, cancelable: true });
        uiUtil.handlePrintEvent(event);
        expect(print.called).to.equal(false);
        expect(event.defaultPrevented).to.equal(false);
    });

    it('expands a scroll container and its clipping ancestors only for printing', function () {
        const doc = iframe.contentDocument;
        doc.body.innerHTML = '<div style="height: 200px; overflow: hidden"><main style="height: 200px; overflow-y: scroll"><p>Long article</p></main></div>';
        const main = doc.querySelector('main');
        const wrapper = main.parentElement;
        main.scrollTop = 900;
        sinon.stub(main, 'clientHeight').get(function () { return 200; });
        sinon.stub(main, 'scrollHeight').get(function () { return 8000; });
        print.callsFake(function () {
            const style = doc.querySelector('style[media="print"]');
            expect(style).not.to.equal(null);
            expect(style.textContent).to.include('height: auto !important');
            expect(style.textContent).to.include('overflow: visible !important');
            [doc.documentElement, doc.body, wrapper, main].forEach(function (element) {
                expect(element.hasAttribute('data-kiwix-print-expand')).to.equal(true);
            });
            // Reading styles remain intact even while the print dialog is open.
            expect(main.style.height).to.equal('200px');
            expect(wrapper.style.overflow).to.equal('hidden');
            main.scrollTop = 0;
        });
        expect(uiUtil.printArticleContent()).to.equal(true);
        expect(print.calledOnce).to.equal(true);
        iframe.contentWindow.dispatchEvent(new iframe.contentWindow.Event('afterprint'));
        expect(doc.querySelector('[data-kiwix-print-expand]')).to.equal(null);
        expect(doc.querySelector('style[media="print"]')).to.equal(null);
        expect(main.style.height).to.equal('200px');
        expect(main.scrollTop).to.equal(900);
    });

    it('preserves existing attributes and removes print overrides on page hide', function () {
        const doc = iframe.contentDocument;
        doc.body.setAttribute('data-kiwix-print-expand', 'original');
        uiUtil.printArticleContent();
        iframe.contentWindow.dispatchEvent(new iframe.contentWindow.Event('pagehide'));
        expect(doc.body.getAttribute('data-kiwix-print-expand')).to.equal('original');
        expect(doc.documentElement.hasAttribute('data-kiwix-print-expand')).to.equal(false);
        expect(doc.querySelector('style[media="print"]')).to.equal(null);
    });

    it('keeps non-clipping article elements out of the layout override', function () {
        const doc = iframe.contentDocument;
        doc.body.innerHTML = '<section style="overflow-y: visible"><p>Flowing text</p></section>';
        const section = doc.querySelector('section');
        sinon.stub(section, 'clientHeight').get(function () { return 200; });
        sinon.stub(section, 'scrollHeight').get(function () { return 8000; });
        uiUtil.printArticleContent();
        expect(section.hasAttribute('data-kiwix-print-expand')).to.equal(false);
    });

    it('cleans up an earlier print attempt before preparing another', function () {
        const doc = iframe.contentDocument;
        uiUtil.printArticleContent();
        uiUtil.printArticleContent();
        expect(doc.querySelectorAll('style[data-kiwix-print-layout]').length).to.equal(1);
        iframe.contentWindow.dispatchEvent(new iframe.contentWindow.Event('afterprint'));
        expect(doc.querySelector('[data-kiwix-print-expand]')).to.equal(null);
        expect(doc.querySelector('style[data-kiwix-print-layout]')).to.equal(null);
    });
});
