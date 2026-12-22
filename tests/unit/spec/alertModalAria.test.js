/* eslint-disable no-undef */

/**
 * Regression test for the shared alert/confirmation dialog in www/index.html.
 *
 * The dialog is labelled with aria-labelledby, which is ignored when it points at an id that does
 * not exist. That leaves screen readers without an accessible name even though the visible title is
 * present. This reads the real page so a renamed id or a stale reference is caught.
 */

import { JSDOM } from 'jsdom';
import { assert } from 'chai';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';

const INDEX_HTML = readFileSync(fileURLToPath(new URL('../../../www/index.html', import.meta.url)), 'utf8');

describe('alert modal accessible name', () => {
    it('points aria-labelledby at the visible title element', () => {
        const dom = new JSDOM(INDEX_HTML);
        const document = dom.window.document;
        const dialog = document.getElementById('alertModal');
        assert.exists(dialog, 'expected #alertModal in www/index.html');

        const labelledBy = dialog.getAttribute('aria-labelledby');
        assert.isString(labelledBy, 'expected aria-labelledby on #alertModal');

        const label = document.getElementById(labelledBy);
        assert.exists(label, 'aria-labelledby must reference an existing element');
        assert.equal(label.textContent, 'Modal title goes here');
    });
});
