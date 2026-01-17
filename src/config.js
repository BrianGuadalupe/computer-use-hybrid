import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import YAML from 'yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Force load .env from project root
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

/**
 * Load YAML configuration file
 */
function loadYamlConfig(filename) {
    const configPath = path.join(ROOT_DIR, 'configs', filename);
    if (!fs.existsSync(configPath)) {
        return null;
    }
    const content = fs.readFileSync(configPath, 'utf-8');
    return YAML.parse(content);
}

/**
 * Ensure directory exists
 */
function ensureDir(dirPath) {
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
    return dirPath;
}

/**
 * Application configuration
 */
export const config = {
    // Server
    port: parseInt(process.env.PORT || '3000', 10),
    host: process.env.HOST || 'localhost',

    // API Keys - Google Gemini
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',

    // Modes
    dryRun: process.env.DRY_RUN === 'true',
    debugMode: process.env.DEBUG_MODE === 'true',

    // Browser
    headless: process.env.HEADLESS !== 'false',

    // Directories
    rootDir: ROOT_DIR,
    configsDir: path.join(ROOT_DIR, 'configs'),
    outputsDir: ensureDir(path.join(ROOT_DIR, 'outputs')),
    screenshotsDir: ensureDir(path.join(ROOT_DIR, 'outputs', 'screenshots')),
    logsDir: ensureDir(path.join(ROOT_DIR, 'logs')),

    // Loaded configs
    sites: loadYamlConfig('sites.yaml') || { sites: {} },

    // Discovery settings
    discoveryMaxTokens: parseInt(process.env.DISCOVERY_MAX_TOKENS || '4000', 10),
};

/**
 * Validate required configuration
 */
export function validateConfig() {
    const errors = [];

    if (!config.geminiApiKey && !config.dryRun) {
        errors.push('GEMINI_API_KEY is required for production mode');
    }

    if (errors.length > 0) {
        return { valid: false, errors };
    }

    return { valid: true, errors: [] };
}

export default config;
