import { v4 as uuidv4 } from 'uuid';
import config from '../config.js';
import logger, { createTaskLogger } from '../logger.js';
import { getConfigManager } from '../utils/config-manager.js';
import { createDiscoveryAgent } from './selector-discovery.js';
import { createBrowserAgent } from './browser-agent.js';

/**
 * TaskOrchestrator - The brain of the Hybrid Architecture
 * 
 * Decision logic:
 * 1. Check if site is known (has selectors in sites.yaml)
 * 2. If known -> Use BrowserAgent (fast, cheap)
 * 3. If unknown -> Trigger DiscoveryAgent first -> Save selectors -> Then use BrowserAgent
 */
export class TaskOrchestrator {
    constructor() {
        this.configManager = getConfigManager();
    }

    /**
     * Process a scraping request
     * 
     * @param {string} url - The URL to scrape
     * @returns {object} - Extraction result
     */
    async processUrl(url) {
        const taskId = uuidv4();
        const taskLogger = createTaskLogger(taskId, 'TaskOrchestrator');

        taskLogger.info('Processing URL', { url });

        try {
            // Parse URL
            const urlObj = new URL(url);
            const domain = urlObj.hostname.replace('www.', '');

            // Step 1: Check if site is known
            const siteInfo = this.configManager.isSiteKnown(domain);

            if (siteInfo.known) {
                // FAST PATH: Site is configured, use browser agent directly
                taskLogger.info('Site is known, using BrowserAgent', { siteKey: siteInfo.key });
                return await this.runBrowserAgent(url, taskId);
            }

            // DISCOVERY PATH: Site is unknown, need to learn first
            taskLogger.info('Site is unknown, triggering discovery', { domain });

            // Step 2: Run discovery
            const discoveryResult = await this.runDiscoveryAgent(url, taskId);

            if (!discoveryResult.success) {
                return {
                    success: false,
                    error: `Discovery failed: ${discoveryResult.error}`,
                    url,
                    taskId,
                };
            }

            // Step 3: Save discovered selectors
            const saveResult = this.configManager.saveSiteConfig(discoveryResult.siteKey, {
                name: discoveryResult.siteKey,
                domain: discoveryResult.domain,
                searchUrl: null,
                selectors: discoveryResult.selectors,
            });

            if (!saveResult.success) {
                taskLogger.warn('Failed to save selectors, but continuing', { error: saveResult.error });
            }

            // Step 4: Now run browser agent with newly saved selectors
            taskLogger.info('Discovery complete, running extraction');

            // Reload config to pick up new site
            this.configManager.sitesCache = null;

            return await this.runBrowserAgent(url, taskId, discoveryResult);

        } catch (error) {
            taskLogger.error('Task failed', { error: error.message });
            return {
                success: false,
                error: error.message,
                url,
                taskId,
            };
        }
    }

    /**
     * Run the browser agent for extraction
     */
    async runBrowserAgent(url, taskId, discoveryData = null) {
        const agent = createBrowserAgent();
        const result = await agent.extract(url, taskId);

        return {
            ...result,
            taskId,
            mode: 'extraction',
            discoveryData: discoveryData ? {
                newSiteDiscovered: true,
                selectors: discoveryData.selectors,
            } : null,
        };
    }

    /**
     * Run the discovery agent for learning selectors
     */
    async runDiscoveryAgent(url, taskId) {
        const agent = createDiscoveryAgent();
        return await agent.discover(url, taskId);
    }

    /**
     * Get all known sites
     */
    getKnownSites() {
        const sites = this.configManager.loadSites();
        return Object.keys(sites.sites || {});
    }
}

// Singleton
let orchestratorInstance = null;

export function getOrchestrator() {
    if (!orchestratorInstance) {
        orchestratorInstance = new TaskOrchestrator();
    }
    return orchestratorInstance;
}

export default { TaskOrchestrator, getOrchestrator };
