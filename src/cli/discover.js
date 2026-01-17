#!/usr/bin/env node
/**
 * CLI tool for discovering selectors from a URL
 * 
 * Usage: node src/cli/discover.js <url>
 * Example: node src/cli/discover.js https://www.example.com/product/123
 */

import { createDiscoveryAgent } from '../agents/selector-discovery.js';
import { getConfigManager } from '../utils/config-manager.js';
import chalk from 'chalk';

async function main() {
    const url = process.argv[2];

    if (!url) {
        console.log(chalk.red('Error: URL is required'));
        console.log(chalk.gray('Usage: npm run discover <url>'));
        console.log(chalk.gray('Example: npm run discover https://www.zara.com/product/123'));
        process.exit(1);
    }

    console.log(chalk.blue('\n🔍 Starting selector discovery...'));
    console.log(chalk.gray(`   URL: ${url}\n`));

    const agent = createDiscoveryAgent();
    const result = await agent.discover(url);

    if (!result.success) {
        console.log(chalk.red(`\n❌ Discovery failed: ${result.error}`));
        process.exit(1);
    }

    console.log(chalk.green('\n✅ Discovery completed!'));
    console.log(chalk.white(`   Site: ${result.siteKey}`));
    console.log(chalk.white(`   Domain: ${result.domain}`));
    console.log(chalk.white(`   Confidence: ${(result.confidence * 100).toFixed(0)}%`));

    console.log(chalk.blue('\n📋 Discovered Selectors:'));
    const selectors = result.selectors || {};
    for (const [key, value] of Object.entries(selectors)) {
        if (value) {
            const valid = result.validation?.[key]?.valid;
            const icon = valid ? chalk.green('✓') : chalk.yellow('?');
            console.log(`   ${icon} ${key}: ${chalk.cyan(value)}`);
        }
    }

    console.log(chalk.blue('\n📊 Validation Results:'));
    for (const [key, val] of Object.entries(result.validation || {})) {
        if (val.valid) {
            console.log(chalk.green(`   ✓ ${key}: "${val.sampleText}"`));
        } else {
            console.log(chalk.red(`   ✗ ${key}: ${val.reason}`));
        }
    }

    // Ask to save
    console.log(chalk.yellow('\n💾 Save to sites.yaml? (y/n)'));

    const configManager = getConfigManager();
    const saveResult = configManager.saveSiteConfig(result.siteKey, {
        name: result.siteKey,
        domain: result.domain,
        searchUrl: null,
        selectors: result.selectors,
    });

    if (saveResult.success) {
        console.log(chalk.green(`\n✅ Saved to configs/sites.yaml as "${result.siteKey}"`));
    } else {
        console.log(chalk.red(`\n❌ Failed to save: ${saveResult.error}`));
    }

    console.log(chalk.gray(`\n📸 Screenshot saved: ${result.screenshotPath}`));
    console.log('');
}

main().catch(err => {
    console.error(chalk.red('Error:'), err.message);
    process.exit(1);
});
