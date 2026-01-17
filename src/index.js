import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import config, { validateConfig } from './config.js';
import logger from './logger.js';
import { getOrchestrator } from './agents/task-orchestrator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/screenshots', express.static(config.screenshotsDir));

/**
 * Health check
 */
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        mode: config.dryRun ? 'dry-run' : 'live',
        timestamp: new Date().toISOString(),
    });
});

/**
 * Get known sites
 */
app.get('/api/sites', (req, res) => {
    const orchestrator = getOrchestrator();
    res.json({
        sites: orchestrator.getKnownSites(),
    });
});

/**
 * Main extraction endpoint
 * Automatically triggers discovery for unknown sites
 */
app.post('/api/extract', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        logger.info('Extract request received', { url });

        const orchestrator = getOrchestrator();
        const result = await orchestrator.processUrl(url);

        const status = result.success ? 200 : 500;
        res.status(status).json(result);

    } catch (error) {
        logger.error('Extract request failed', { error: error.message });
        res.status(500).json({
            error: 'Internal server error',
            message: error.message,
        });
    }
});

/**
 * Discovery-only endpoint
 * Learns selectors without extracting data
 */
app.post('/api/discover', async (req, res) => {
    try {
        const { url } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        logger.info('Discovery request received', { url });

        const { createDiscoveryAgent } = await import('./agents/selector-discovery.js');
        const agent = createDiscoveryAgent();
        const result = await agent.discoverAndSave(url);

        const status = result.success ? 200 : 500;
        res.status(status).json(result);

    } catch (error) {
        logger.error('Discovery request failed', { error: error.message });
        res.status(500).json({
            error: 'Internal server error',
            message: error.message,
        });
    }
});

/**
 * Start server
 */
async function startServer() {
    const configValidation = validateConfig();
    if (!configValidation.valid) {
        console.log('\n⚠️  Configuration warnings:', configValidation.errors.join(', '));
        if (!config.dryRun) {
            console.log('Set DRY_RUN=true or provide GEMINI_API_KEY\n');
        }
    }

    console.log(`
╔════════════════════════════════════════════════════════════╗
║                                                            ║
║   🤖  Computer Use Hybrid v1.0.0                          ║
║                                                            ║
║   Mode: ${config.dryRun ? 'DRY-RUN' : 'LIVE'}                                          ║
║   Discovery: Gemini 2.0 Flash                             ║
║   Extraction: Playwright + CSS Selectors                  ║
║                                                            ║
╚════════════════════════════════════════════════════════════╝
    `);

    app.listen(config.port, config.host, () => {
        logger.info('Server started', { port: config.port, host: config.host });
        console.log(`🚀 Server running at http://${config.host}:${config.port}`);
        console.log(`\n📡 API Endpoints:`);
        console.log(`   POST /api/extract   - Extract data (auto-discovers if needed)`);
        console.log(`   POST /api/discover  - Discover selectors only`);
        console.log(`   GET  /api/sites     - List known sites`);
        console.log('');
    });
}

startServer().catch(err => {
    logger.error('Failed to start server', { error: err.message });
    console.error('Failed to start server:', err);
    process.exit(1);
});

export default app;
