import { GoogleGenerativeAI } from '@google/generative-ai';
import { chromium } from 'playwright';
import config from '../config.js';
import { createTaskLogger } from '../logger.js';
import { getConfigManager } from '../utils/config-manager.js';

/**
 * System prompt for selector discovery
 * This prompt instructs Gemini to analyze HTML and extract CSS selectors
 */
const DISCOVERY_PROMPT = `You are an expert web scraping engineer. Your task is to analyze HTML from an e-commerce product page and identify the best CSS selectors for extracting product information.

CRITICAL RULES:
1. Output ONLY valid JSON, no explanations
2. Return the MOST SPECIFIC selectors that are likely to be stable across page updates
3. Prefer data-testid, data-*, id attributes over class names
4. If a class name is needed, prefer semantic classes over generated/obfuscated ones
5. Test your selectors mentally - would they match exactly one element?

OUTPUT SCHEMA:
{
  "siteName": "string - human readable site name",
  "selectors": {
    "productName": "string | null - CSS selector for product title/name",
    "price": "string | null - CSS selector for current/sale price",
    "originalPrice": "string | null - CSS selector for original/crossed-out price",
    "availability": "string | null - CSS selector for stock status element",
    "productImage": "string | null - CSS selector for main product image",
    "addToCart": "string | null - CSS selector for add to cart button"
  },
  "confidence": 0.0-1.0,
  "notes": "string - any important observations about the page structure"
}

EXAMPLES OF GOOD SELECTORS:
- "[data-testid='product-price']" (data attribute - very stable)
- "#product-title" (ID - unique and stable)
- "[itemprop='price']" (schema.org markup - semantic)
- ".product-price__current" (semantic class name)

EXAMPLES OF BAD SELECTORS:
- ".css-1a2b3c" (obfuscated/generated class)
- "div > div > span" (fragile structure)
- ".sc-abc123" (styled-components hash)

Now analyze the following HTML and return the JSON:`;

/**
 * SelectorDiscoveryAgent - Uses Gemini to discover CSS selectors from live pages
 * 
 * This is the "Teacher" in the Teach & Repeat architecture.
 * It runs once per new site, analyzes the page structure, and saves
 * the discovered selectors for the cheap BrowserAgent to use repeatedly.
 */
export class SelectorDiscoveryAgent {
    constructor() {
        const genAI = new GoogleGenerativeAI(config.geminiApiKey);
        this.model = genAI.getGenerativeModel({
            model: 'gemini-2.0-flash',
            generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 2000,
                responseMimeType: 'application/json',
            },
        });

        this.browser = null;
        this.configManager = getConfigManager();
    }

    /**
     * Discover selectors for a given URL
     * 
     * @param {string} url - The product page URL to analyze
     * @param {string} taskId - Task identifier for logging
     * @returns {object} - Discovery result with selectors
     */
    async discover(url, taskId = 'discovery') {
        const logger = createTaskLogger(taskId, 'SelectorDiscoveryAgent');
        logger.info('Starting selector discovery', { url });

        try {
            // Step 1: Launch browser and navigate
            this.browser = await chromium.launch({
                headless: config.headless,
            });

            const context = await this.browser.newContext({
                viewport: { width: 1366, height: 768 },
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            });

            const page = await context.newPage();

            logger.info('Navigating to URL');
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await page.waitForTimeout(2000); // Allow dynamic content to load

            // Step 2: Handle cookie banners
            await this.handleCookieBanner(page);

            // Step 3: Extract and clean HTML
            const cleanedHtml = await this.extractCleanHtml(page);
            logger.info('HTML extracted', { length: cleanedHtml.length });

            // Step 4: Take screenshot for reference
            const screenshotPath = await this.captureScreenshot(page, taskId);

            // Step 5: Send to Gemini for analysis
            logger.info('Sending to Gemini for selector discovery');
            const prompt = `${DISCOVERY_PROMPT}\n\n${cleanedHtml}`;

            const result = await this.model.generateContent(prompt);
            const response = await result.response;
            const content = response.text();

            // Step 6: Parse and validate response
            let discoveredSelectors;
            try {
                discoveredSelectors = JSON.parse(content);
            } catch (e) {
                throw new Error(`Invalid JSON from Gemini: ${e.message}`);
            }

            // Step 7: Validate selectors against live page
            const validatedSelectors = await this.validateSelectors(page, discoveredSelectors);

            // Step 8: Extract domain info
            const urlObj = new URL(url);
            const domain = urlObj.hostname.replace('www.', '');
            const siteKey = this.configManager.generateSiteKey(domain);

            const discoveryResult = {
                success: true,
                siteKey,
                domain,
                url,
                selectors: validatedSelectors.selectors,
                validation: validatedSelectors.validation,
                confidence: discoveredSelectors.confidence || 0.7,
                notes: discoveredSelectors.notes,
                screenshotPath,
                discoveredAt: new Date().toISOString(),
            };

            logger.info('Discovery completed', {
                siteKey,
                validSelectors: Object.values(validatedSelectors.validation).filter(v => v.valid).length,
            });

            return discoveryResult;

        } catch (error) {
            logger.error('Discovery failed', { error: error.message });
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
     * Discover and save selectors to sites.yaml
     */
    async discoverAndSave(url, taskId = 'discovery') {
        const result = await this.discover(url, taskId);

        if (!result.success) {
            return result;
        }

        // Save to sites.yaml
        const saveResult = this.configManager.saveSiteConfig(result.siteKey, {
            name: result.selectors.siteName || result.siteKey,
            domain: result.domain,
            searchUrl: null, // Would need separate discovery for search
            selectors: result.selectors,
        });

        return {
            ...result,
            saved: saveResult.success,
            saveError: saveResult.error,
        };
    }

    /**
     * Extract and clean HTML for token efficiency
     * Removes scripts, styles, and non-essential content
     */
    async extractCleanHtml(page) {
        const html = await page.evaluate(() => {
            // Clone the body to avoid modifying the live page
            const clone = document.body.cloneNode(true);

            // Remove non-essential elements
            const toRemove = clone.querySelectorAll(
                'script, style, noscript, iframe, svg, canvas, ' +
                'header, footer, nav, aside, ' +
                '[role="banner"], [role="navigation"], [role="complementary"]'
            );
            toRemove.forEach(el => el.remove());

            // Find the main content area (heuristic)
            const mainContent = clone.querySelector(
                'main, [role="main"], #main, .main, ' +
                '[class*="product"], [class*="pdp"], [data-testid*="product"]'
            ) || clone;

            // Simplify the HTML
            const simplified = mainContent.innerHTML
                // Remove inline styles
                .replace(/style="[^"]*"/gi, '')
                // Remove data attributes we don't need
                .replace(/data-(?!testid|product|price|name)[a-z-]+="[^"]*"/gi, '')
                // Collapse whitespace
                .replace(/\s+/g, ' ')
                // Remove comments
                .replace(/<!--[\s\S]*?-->/g, '');

            return simplified.substring(0, 15000); // Limit to ~15k chars to stay under token limits
        });

        return html;
    }

    /**
     * Handle common cookie consent banners
     */
    async handleCookieBanner(page) {
        const cookieSelectors = [
            '#onetrust-accept-btn-handler',
            '[data-testid="cookie-banner-accept"]',
            '#uc-btn-accept-banner',
            'button:has-text("Accept")',
            'button:has-text("Accept All")',
        ];

        for (const selector of cookieSelectors) {
            try {
                const button = await page.$(selector);
                if (button && await button.isVisible()) {
                    await button.click();
                    await page.waitForTimeout(500);
                    return true;
                }
            } catch {
                // Continue trying other selectors
            }
        }
        return false;
    }

    /**
     * Validate discovered selectors against the live page
     */
    async validateSelectors(page, discovered) {
        const validation = {};
        const selectors = discovered.selectors || {};

        for (const [key, selector] of Object.entries(selectors)) {
            if (!selector) {
                validation[key] = { valid: false, reason: 'No selector provided' };
                continue;
            }

            try {
                const element = await page.$(selector);
                if (element) {
                    const text = await element.textContent();
                    validation[key] = {
                        valid: true,
                        sampleText: text?.substring(0, 50)?.trim() || '[empty]',
                    };
                } else {
                    validation[key] = { valid: false, reason: 'Element not found' };
                }
            } catch (error) {
                validation[key] = { valid: false, reason: error.message };
            }
        }

        return { selectors, validation };
    }

    /**
     * Capture screenshot for debugging/verification
     */
    async captureScreenshot(page, taskId) {
        const filename = `discovery_${taskId}_${Date.now()}.png`;
        const filepath = `${config.screenshotsDir}/${filename}`;
        await page.screenshot({ path: filepath });
        return filepath;
    }
}

/**
 * Factory function
 */
export function createDiscoveryAgent() {
    return new SelectorDiscoveryAgent();
}

export default { SelectorDiscoveryAgent, createDiscoveryAgent };
