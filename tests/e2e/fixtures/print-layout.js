/**
 * Browser fixture for full-article printing and DevDocs layout regressions.
 * Copyright 2026 Kiwix contributors. Licence GPL v3 (see LICENSE-GPLv3.txt).
 */

// Keep this function self-contained: WebDriver executes it in the application page.
export default function measurePrintLayout () {
    var original = document.getElementById('articleContent');
    var originalId = original.id;
    var frame = document.createElement('iframe');
    var result = { calls: 0, printed: null };
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:400px;border:0;';
    original.removeAttribute('id');
    frame.id = originalId;
    try {
        document.body.appendChild(frame);
        var doc = frame.contentDocument;
        doc.open();
        doc.write('<!doctype html><html><head><style>' +
            'html,body{margin:0;padding:0;font:16px sans-serif;}' +
            '._app{height:240px;overflow:hidden;}' +
            '._container{height:100%;margin-left:320px;}' +
            '._content{height:100%;overflow-y:scroll;margin-left:14px;}' +
            '._page{padding-left:16px;}' +
            'h1{margin-left:-16px;}pre{white-space:pre;}' +
            '</style></head><body><div class="_app"><devdocs-navbar>Navigation</devdocs-navbar>' +
            '<div class="_container"><main class="_content"><div class="_page"><h1>Print regression</h1>' +
            '<pre>' + new Array(180).join('x') + '</pre>' +
            new Array(80).join('<p>Full article content that must remain printable.</p>') +
            '</div></main></div></div></body></html>');
        doc.close();
        var articleWindow = frame.contentWindow;
        var main = doc.querySelector('main');
        function measure () {
            var content = doc.querySelector('._page');
            var pre = doc.querySelector('pre');
            return {
                width: content.getBoundingClientRect().width,
                left: content.getBoundingClientRect().left,
                // Exclude screen scrollbars while exercising print CSS without a native dialog.
                viewport: doc.documentElement.clientWidth,
                height: main.clientHeight,
                scrollHeight: main.scrollHeight,
                scrollTop: main.scrollTop,
                headingLeft: doc.querySelector('h1').getBoundingClientRect().left,
                navigationDisplay: articleWindow.getComputedStyle(doc.querySelector('devdocs-navbar')).display,
                codeFits: pre.scrollWidth <= pre.clientWidth + 1,
                overrides: doc.querySelectorAll('[data-kiwix-print-expand], style[data-kiwix-print-layout]').length
            };
        }
        main.scrollTop = 120;
        result.reading = measure();
        articleWindow.focus = function () {};
        articleWindow.print = function () {
            result.calls++;
            var style = doc.querySelector('style[data-kiwix-print-layout]');
            if (!style) return;
            // Activate the application's print CSS without opening a system dialog in CI.
            style.media = 'all';
            result.printed = measure();
            var afterPrint = doc.createEvent('Event');
            afterPrint.initEvent('afterprint', false, false);
            articleWindow.dispatchEvent(afterPrint);
        };
        document.getElementById('printButton').click();
        result.restored = measure();
        return result;
    } finally {
        if (frame.parentNode) frame.parentNode.removeChild(frame);
        original.id = originalId;
    }
}
