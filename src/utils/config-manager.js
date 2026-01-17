import fs from 'fs';
import path from 'path';
import YAML from 'yaml';
import config from '../config.js';
import { createTaskLogger } from '../logger.js';

const logger = createTaskLogger('config-manager', 'ConfigManager');

/**
 * ConfigManager - Handles reading and writing site configurations
 * This is the core of the "Teach & Repeat" architecture:
 * - Discovery agents write new site configs here
 * - Browser agents read configs from here
 */
export class ConfigManager {
    constructor() {
        this.configPath = path.join(config.configsDir, 'sites.yaml');
        this.sitesCache = null;
    }

    /**
     * Load all site configurations
     */
    loadSites() {
        if (this.sitesCache) {
            return this.sitesCache;
        }

        try {
            const content = fs.readFileSync(this.configPath, 'utf-8');
            this.sitesCache = YAML.parse(content);
            return this.sitesCache;
        } catch (error) {
            logger.error('Failed to load sites.yaml', { error: error.message });
            return { sites: {}, defaults: {} };
        }
    }

    /**
     * Check if a site is known (has selectors configured)
     */
    isSiteKnown(domain) {
        const sites = this.loadSites();
        const normalizedDomain = this.normalizeDomain(domain);

        for (const [key, siteConfig] of Object.entries(sites.sites || {})) {
            if (siteConfig.domains?.some(d => d.includes(normalizedDomain))) {
                return { known: true, key, config: siteConfig };
            }
        }

        return { known: false, key: null, config: null };
    }

    /**
     * Get configuration for a specific site
     */
    getSiteConfig(siteKey) {
        const sites = this.loadSites();
        return sites.sites?.[siteKey] || null;
    }

    /**
     * Save a newly discovered site configuration
     * This is called by the SelectorDiscoveryAgent after successful discovery
     */
    saveSiteConfig(siteKey, newConfig) {
        try {
            // Load current config
            const content = fs.readFileSync(this.configPath, 'utf-8');
            const doc = YAML.parseDocument(content);

            // Get or create sites map
            let sitesNode = doc.get('sites');
            if (!sitesNode) {
                doc.set('sites', {});
                sitesNode = doc.get('sites');
            }

            // Add the new site
            const siteData = {
                name: newConfig.name,
                type: 'retailer',
                domains: [newConfig.domain],
                search_url: newConfig.searchUrl || null,
                selectors: {
                    price: newConfig.selectors.price,
                    product_name: newConfig.selectors.productName,
                    result_container: newConfig.selectors.resultContainer,
                    cookie_accept: newConfig.selectors.cookieAccept || null,
                },
                rate_limit: 5000,
                requires_javascript: true,
                discovered: true,
                discovered_at: new Date().toISOString(),
            };

            // Set the new site in the document
            sitesNode.set(siteKey, siteData);

            // Write back to file
            fs.writeFileSync(this.configPath, doc.toString(), 'utf-8');

            // Clear cache
            this.sitesCache = null;

            logger.info('Site configuration saved', { siteKey, domain: newConfig.domain });

            return { success: true, siteKey };
        } catch (error) {
            logger.error('Failed to save site config', { error: error.message });
            return { success: false, error: error.message };
        }
    }

    /**
     * Normalize domain for matching
     */
    normalizeDomain(domain) {
        return domain
            .replace(/^https?:\/\//, '')
            .replace(/^www\./, '')
            .split('/')[0]
            .toLowerCase();
    }

    /**
     * Generate a site key from domain
     */
    generateSiteKey(domain) {
        const normalized = this.normalizeDomain(domain);
        return normalized.split('.')[0].replace(/[^a-z0-9]/g, '_');
    }
}

// Singleton instance
let configManagerInstance = null;

export function getConfigManager() {
    if (!configManagerInstance) {
        configManagerInstance = new ConfigManager();
    }
    return configManagerInstance;
}

export default { ConfigManager, getConfigManager };
