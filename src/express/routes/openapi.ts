import * as express from 'express';
import { mcpServer } from 'src/mcp/server';
import { normalizeObjectSchema } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';

const router = express.Router();

const EMPTY_OBJECT_JSON_SCHEMA = { type: 'object' as const, properties: {} };

const getTools = () => (mcpServer as any)._registeredTools as Record<string, any>;

router.get('/openapi.json', (req, res) => {
    const tools = getTools();

    const paths: Record<string, any> = {};

    for (const [name, tool] of Object.entries(tools)) {
        if (!tool.enabled) continue;

        const normalized = normalizeObjectSchema(tool.inputSchema);
        const jsonSchema = normalized
            ? toJsonSchemaCompat(normalized, { strictUnions: true, pipeStrategy: 'input' })
            : EMPTY_OBJECT_JSON_SCHEMA;

        const hasProperties = jsonSchema.properties && Object.keys(jsonSchema.properties).length > 0;

        const operation: any = {
            operationId: name,
            summary: tool.title || name,
            description: tool.description || '',
        };

        if (tool.annotations?.readOnlyHint === true) {
            operation['x-readOnly'] = true;
        }

        if (hasProperties) {
            operation.requestBody = {
                required: true,
                content: {
                    'application/json': {
                        schema: jsonSchema,
                    },
                },
            };
        }

        const output = normalizeObjectSchema(tool.outputSchema);

        operation.responses = {
            '200': output
                ? {
                    description: 'Tool result',
                    content: {
                        'application/json': {
                            schema: toJsonSchemaCompat(output, { strictUnions: true, pipeStrategy: 'output' }),
                        },
                    },
                }
                : {
                    description: 'Tool result as markdown',
                    content: {
                        'text/markdown': {
                            schema: { type: 'string' },
                        },
                    },
                },
            '400': {
                description: 'Invalid input',
            },
            '409': {
                description: 'Omnivox refused to return data: the student must act in Omnivox (mandatory document, survey), a maintenance window is in progress, the module is unavailable, or the Omnivox session is logged out and the student must log in again. Relay the error message to the user.',
                content: {
                    'application/json': {
                        schema: {
                            type: 'object',
                            properties: {
                                error: { type: 'string', description: 'Explanation to relay to the user' },
                                page: { type: ['string', 'null'], description: 'Omnivox page the app would navigate to, when known' },
                            },
                            required: ['error'],
                        },
                    },
                },
            },
            '500': {
                description: 'Tool execution error',
            },
        };

        paths[`/tools/${name}`] = { post: operation };
    }

    const spec = {
        openapi: '3.1.0',
        info: {
            title: 'Omnivox MCP Tools',
            version: '1.0.0',
            description: 'Omnivox college portal tools — courses, grades, assignments, MIO messaging, calendar, and more.',
        },
        servers: [
            {
                url: `${req.protocol}://${req.get('host')}`,
            },
        ],
        components: {
            securitySchemes: {
                BearerAuth: {
                    type: 'http',
                    scheme: 'bearer',
                },
            },
        },
        security: [{ BearerAuth: [] }],
        paths,
    };

    res.json(spec);
});

export default router;
