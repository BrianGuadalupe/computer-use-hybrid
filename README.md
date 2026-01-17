# Computer Use Hybrid

A hybrid web scraping architecture that uses **AI-powered discovery** for new sites and **traditional selectors** for production extraction.

## 🧠 The "Teach & Repeat" Architecture

This project implements a cost-effective hybrid approach:

1. **Discovery Phase** (AI - runs once per site)
   - Uses Gemini 2.0 Flash to analyze page HTML
   - Automatically discovers CSS selectors for product data
   - Saves selectors to `configs/sites.yaml`

2. **Extraction Phase** (Traditional - runs thousands of times)
   - Uses Playwright with pre-discovered selectors
   - Fast, cheap, and reliable
   - No AI costs for routine extractions

### Cost Comparison

| Approach | Cost per extraction | Time |
|----------|---------------------|------|
| Pure AI (Computer Use) | ~$0.50 | 2-3 min |
| **Hybrid (this project)** | ~$0.001 | < 5 sec |

## 🚀 Quick Start

```bash
# Install dependencies
npm install

# Set up environment
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY

# Start the server
npm start
```

## 📡 API Endpoints

### Extract Data (Auto-discovers if needed)
```bash
curl -X POST http://localhost:3000/api/extract \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/product/123"}'
```

### Discover Selectors Only
```bash
curl -X POST http://localhost:3000/api/discover \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/product/123"}'
```

### List Known Sites
```bash
curl http://localhost:3000/api/sites
```

## 🛠️ CLI Discovery

```bash
npm run discover https://www.zara.com/product/12345
```

## 📁 Project Structure

```
computer-use-hybrid/
├── src/
│   ├── agents/
│   │   ├── selector-discovery.js  # AI agent (Gemini Flash)
│   │   ├── browser-agent.js       # Traditional scraper (Playwright)
│   │   └── task-orchestrator.js   # Hybrid logic controller
│   ├── utils/
│   │   └── config-manager.js      # sites.yaml read/write
│   ├── cli/
│   │   └── discover.js            # CLI tool
│   ├── config.js
│   ├── logger.js
│   ├── schemas.js
│   └── index.js                   # Express server
├── configs/
│   └── sites.yaml                 # Site selector configurations
└── outputs/
    └── screenshots/               # Discovery screenshots
```

## 🔧 How It Works

```
                      ┌─────────────────┐
                      │  User Request   │
                      │  (URL)          │
                      └────────┬────────┘
                               │
                      ┌────────▼────────┐
                      │  Orchestrator   │
                      │  Check: Known?  │
                      └────────┬────────┘
                               │
              ┌────────────────┼────────────────┐
              │ NO                              │ YES
              ▼                                 ▼
    ┌─────────────────┐               ┌─────────────────┐
    │  Discovery AI   │               │  Browser Agent  │
    │  (Gemini Flash) │               │  (Playwright)   │
    └────────┬────────┘               └────────┬────────┘
             │                                  │
             │ Save selectors                   │
             ▼                                  │
    ┌─────────────────┐                        │
    │  sites.yaml     │◄───────────────────────┘
    └─────────────────┘         Use selectors
```

## 📄 License

MIT
