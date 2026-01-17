import { z } from 'zod';

/**
 * Discovered selectors schema (output of discovery agent)
 */
export const DiscoveredSelectorsSchema = z.object({
    siteName: z.string(),
    domain: z.string(),
    selectors: z.object({
        productName: z.string().nullable(),
        price: z.string().nullable(),
        originalPrice: z.string().nullable(),
        availability: z.string().nullable(),
        productImage: z.string().nullable(),
        searchInput: z.string().nullable(),
        resultContainer: z.string().nullable(),
    }),
    searchUrl: z.string().nullable(),
    confidence: z.number().min(0).max(1),
    discoveredAt: z.string().datetime(),
});

/**
 * Site configuration schema (for sites.yaml)
 */
export const SiteConfigSchema = z.object({
    name: z.string(),
    type: z.enum(['retailer', 'search_engine']),
    domains: z.array(z.string()),
    search_url: z.string().optional(),
    selectors: z.object({
        price: z.string().optional(),
        product_name: z.string().optional(),
        result_container: z.string().optional(),
        cookie_accept: z.string().optional(),
    }).optional(),
    rate_limit: z.number().default(5000),
    requires_javascript: z.boolean().default(true),
    discovered: z.boolean().default(false),
});

/**
 * Extraction result schema
 */
export const ExtractionResultSchema = z.object({
    productName: z.string(),
    price: z.number().positive(),
    currency: z.string(),
    availability: z.enum(['in_stock', 'out_of_stock', 'unknown']),
    sourceUrl: z.string().url(),
    screenshotPath: z.string().nullable(),
    timestamp: z.string().datetime(),
});

/**
 * Validate against schema with detailed errors
 */
export function validateSchema(schema, data) {
    const result = schema.safeParse(data);
    if (result.success) {
        return { valid: true, data: result.data, errors: [] };
    }

    const errors = result.error.errors.map(err =>
        `${err.path.join('.')}: ${err.message}`
    );
    return { valid: false, data: null, errors };
}

export default {
    DiscoveredSelectorsSchema,
    SiteConfigSchema,
    ExtractionResultSchema,
    validateSchema,
};
