import { error } from 'selenium-webdriver';

/**
 * Waits for a condition to be true in the article iframe, and leaves the driver attached to that iframe. The iframe may still be
 * reloading when we attach to it, in which case some drivers (e.g. Safari 14) report that the frame no longer exists. We therefore
 * attach to it again on each attempt, until the condition is met or we run out of time
 *
 * @param {import('selenium-webdriver').WebDriver} driver Selenium WebDriver object
 * @param {Function} condition An async function that returns a truthy value when the condition is met
 * @param {Number} timeout The maximum time to wait, in milliseconds
 * @param {String} message The message to show if the condition is not met in time
 * @returns {Promise<*>} A Promise for the value returned by the condition
 */
export default function waitInArticleFrame (driver, condition, timeout, message) {
    return driver.wait(async function () {
        try {
            await driver.switchTo().defaultContent();
            await driver.switchTo().frame('articleContent');
            return await condition();
        } catch (err) {
            if (err instanceof error.NoSuchFrameError) return false;
            throw err;
        }
    }, timeout, message);
}
