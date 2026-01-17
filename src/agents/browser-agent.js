import { chromium } from 'playwright';
import config from '../config.js';
import { createTaskLogger } from '../logger.js';
import { getConfigManager } from '../utils/config-manager.js';

/**
 * BrowserAgent - The "Worker" in the Teach & Repeat architecture
 * 
 * This agent uses pre-discovered CSS selectors to quickly extract data.
 * It's cheap, fast, and runs thousands of times after initial discovery.
 */
export class BrowserAgent {
    constructor() {
        this.browser = null;
        this.configManager = getConfigManager();
    }

    /**
     * Extract product data from a URL using known selectors
     */
    async extract(url, taskId = 'extraction') {
        const logger = createTaskLogger(taskId, 'BrowserAgent');

        // Get site configuration
        const urlObj = new URL(url);
        const domain = urlObj.hostname.replace('www.', '');
        const siteInfo = this.configManager.isSiteKnown(domain);

        if (!siteInfo.known) {
            return {
                success: false,
                needsDiscovery: true,
                error: `Site not configured: ${domain}`,
                url,
            };
        }

        const siteConfig = siteInfo.config;
        logger.info('Starting extraction', { site: siteInfo.key, url });

        try {
            // Launch browser
            this.browser = await chromium.launch({
                headless: config.headless,
            });

            const context = await this.browser.newContext({
                viewport: { width: 1366, height: 768 },
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            });

            const page = await context.newPage();

            // Navigate
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await page.waitForTimeout(1500);

            // Handle cookies
            await this.handleCookieBanner(page, siteConfig);

            // Extract data using configured selectors
            const selectors = siteConfig.selectors || {};
            const extractedData = {};

            // Product name
            if (selectors.product_name) {
                extractedData.productName = await this.extractText(page, selectors.product_name);
            }

            // Price
            if (selectors.price) {
                const priceText = await this.extractText(page, selectors.price);
                extractedData.price = this.parsePrice(priceText);
                extractedData.priceRaw = priceText;
            }

            // Availability
            if (selectors.availability) {
                extractedData.availability = await this.extractText(page, selectors.availability);
            } else {
                extractedData.availability = 'unknown';
            }

            // Screenshot
            const screenshotPath = await this.captureScreenshot(page, taskId);

            logger.info('Extraction completed', {
                productName: extractedData.productName?.substring(0, 30),
                price: extractedData.price,
            });

            return {
                success: true,
                url,
                siteName: siteConfig.name,
                data: extractedData,
                screenshotPath,
                timestamp: new Date().toISOString(),
            };

        } catch (error) {
            logger.error('Extraction failed', { error: error.message });
            return {
                success: false,
                error: error.message,
                url,
            };
        } finally {
            if (this.browser) {
                await this.browser.close();
                this.browser = null;
            }
        }
    }

    /**
     * Extract text from a selector
     */
    async extractText(page, selector) {
        try {
            const element = await page.$(selector);
            if (element) {
                return (await element.textContent())?.trim() || null;
            }
        } catch {
            // Selector not found
        }
        return null;
    }

    /**
     * Parse price from text
     */
    parsePrice(text) {
        if (!text) return null;
        const match = text.match(/[\d,.]+/);
        if (match) {
            return parseFloat(match[0].replace(',', '.'));
        }
        return null;
    }

    /**
     * Handle cookie banners
     */
    async handleCookieBanner(page, siteConfig) {
        const selector = siteConfig.selectors?.cookie_accept;
        if (selector) {
            try {
                const button = await page.$(selector);
                if (button && await button.isVisible()) {
                    await button.click();
                    await page.waitForTimeout(500);
                }
            } catch {
                // Continue
            }
        }
    }

    /**
     * Capture screenshot
     */
    async captureScreenshot(page, taskId) {
        const filename = `extraction_${taskId}_${Date.now()}.png`;
        const filepath = `${config.screenshotsDir}/${filename}`;
        await page.screenshot({ path: filepath });
        return filepath;
    }
}

export function createBrowserAgent() {
    return new BrowserAgent();
}

export default { BrowserAgent, createBrowserAgent };
