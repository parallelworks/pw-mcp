#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';

// Parse command line arguments for API credentials
const args = process.argv.slice(2);
const getArg = (flag) => {
  const flagIndex = args.indexOf(flag);
  return flagIndex !== -1 && flagIndex + 1 < args.length ? args[flagIndex + 1] : null;
};

const API_BASE = getArg('--api-url') || process.env.PARALLEL_WORKS_API_URL || process.env.ACTIVATE_API_URL || 'https://activate.parallel.works';
const API_KEY = getArg('--api-key') || process.env.PARALLEL_WORKS_API_KEY || process.env.ACTIVATE_API_KEY;
const BEARER_TOKEN = getArg('--token') || process.env.PARALLEL_WORKS_TOKEN || process.env.ACTIVATE_TOKEN;

// Create axios instance with auth
const createApiClient = () => {
  const headers = {};

  if (BEARER_TOKEN) {
    headers['Authorization'] = `Bearer ${BEARER_TOKEN}`;
  } else if (API_KEY) {
    headers['Authorization'] = `Basic ${Buffer.from(`${API_KEY}:`).toString('base64')}`;
  }

  return axios.create({
    baseURL: API_BASE,
    headers,
    timeout: 30000,
  });
};

const api = createApiClient();

// Helper function to make API calls
async function apiCall(method, path, data = null, params = null) {
  const startTime = Date.now();
  console.error(`[DEBUG] API Call: ${method} ${path}`);
  if (params) console.error(`[DEBUG] Params:`, params);
  if (data) console.error(`[DEBUG] Data:`, JSON.stringify(data).substring(0, 200));

  try {
    console.error(`[DEBUG] Starting request to ${API_BASE}${path}...`);
    const response = await api.request({
      method,
      url: path,
      data,
      params,
    });
    const elapsed = Date.now() - startTime;
    console.error(`[DEBUG] Request completed in ${elapsed}ms, status: ${response.status}`);
    return { success: true, data: response.data, status: response.status };
  } catch (error) {
    const elapsed = Date.now() - startTime;
    console.error(`[DEBUG] Request failed after ${elapsed}ms:`);
    if (error.response) {
      console.error(`[DEBUG] Error response status: ${error.response.status}`);
      console.error(`[DEBUG] Error response data:`, error.response.data);
      return {
        success: false,
        error: error.response.data?.message || error.response.statusText || 'API error',
        status: error.response.status,
        details: error.response.data,
      };
    }
    console.error(`[DEBUG] Network/other error:`, error.message);
    return {
      success: false,
      error: error.message || 'Network error',
      status: null,
    };
  }
}

// Create MCP server
const server = new Server(
  {
    name: 'parallel-works-mcp-server',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      // Authentication & User Info
      {
        name: 'get_auth_session',
        description: 'Get the current authentication session and user information',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_organizations',
        description: 'List organizations the user can access',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_groups',
        description: 'Get groups for the authenticated user',
        inputSchema: {
          type: 'object',
          properties: {
            provider: {
              type: 'string',
              description: 'Filter by provider (aws-slurm, google-slurm, azure-slurm, existing)',
              enum: ['aws-slurm', 'google-slurm', 'azure-slurm', 'existing'],
            },
            network: {
              type: 'string',
              description: 'Filter by network name',
            },
          },
        },
      },

      // Cluster Operations
      {
        name: 'list_clusters',
        description: 'List all clusters the user can access',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'get_cluster_nodes',
        description: 'Get nodes for a specific compute cluster',
        inputSchema: {
          type: 'object',
          properties: {
            organization: {
              type: 'string',
              description: 'Organization name',
            },
            user: {
              type: 'string',
              description: 'Username of the cluster owner',
            },
            clusterName: {
              type: 'string',
              description: 'Cluster name',
            },
            type: {
              type: 'string',
              description: 'Filter by node type (controller, compute)',
              enum: ['controller', 'compute'],
            },
          },
          required: ['organization', 'user', 'clusterName'],
        },
      },

      // Workflow Operations
      {
        name: 'list_workflows',
        description: 'List all workflows for the authenticated user',
        inputSchema: {
          type: 'object',
          properties: {
            filter: {
              type: 'string',
              description: 'Filter by type (apps, workflows)',
              enum: ['apps', 'workflows'],
            },
          },
        },
      },
      {
        name: 'get_workflow',
        description: 'Get details of a specific workflow',
        inputSchema: {
          type: 'object',
          properties: {
            workflow: {
              type: 'string',
              description: 'Workflow name',
            },
          },
          required: ['workflow'],
        },
      },
      {
        name: 'get_workflow_yaml',
        description: 'Get the YAML configuration of a workflow',
        inputSchema: {
          type: 'object',
          properties: {
            workflow: {
              type: 'string',
              description: 'Workflow name',
            },
          },
          required: ['workflow'],
        },
      },
      {
        name: 'run_workflow',
        description: 'Run a workflow with optional input parameters',
        inputSchema: {
          type: 'object',
          properties: {
            workflow: {
              type: 'string',
              description: 'Workflow name',
            },
            inputs: {
              type: 'object',
              description: 'Input variables for the workflow (key-value pairs)',
            },
          },
          required: ['workflow'],
        },
      },

      // Storage Operations
      {
        name: 'list_buckets',
        description: 'List storage buckets the user can access',
        inputSchema: {
          type: 'object',
          properties: {
            permission: {
              type: 'string',
              description: 'Filter by permission',
            },
            provisioned: {
              type: 'boolean',
              description: 'Filter by provisioned status',
            },
          },
        },
      },
      {
        name: 'list_lustre',
        description: 'List Lustre filesystems the user can access',
        inputSchema: {
          type: 'object',
          properties: {
            permission: {
              type: 'string',
              description: 'Filter by permission',
            },
            provisioned: {
              type: 'boolean',
              description: 'Filter by provisioned status',
            },
          },
        },
      },
      {
        name: 'list_nfs',
        description: 'List NFS filesystems the user can access',
        inputSchema: {
          type: 'object',
          properties: {
            permission: {
              type: 'string',
              description: 'Filter by permission (edit, mount)',
              enum: ['edit', 'mount'],
            },
            provisioned: {
              type: 'boolean',
              description: 'Filter by provisioned status',
            },
          },
        },
      },

      // Session Operations
      {
        name: 'list_sessions',
        description: 'List sessions for the authenticated user',
        inputSchema: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              description: 'Filter by session type (tunnel, link)',
              enum: ['tunnel', 'link'],
            },
            subdomain: {
              type: 'string',
              description: 'Filter by subdomain/domain name',
            },
          },
        },
      },

      // Allocation Operations
      {
        name: 'list_allocations',
        description: 'List budget allocations the user can access',
        inputSchema: {
          type: 'object',
          properties: {
            limit: {
              type: 'number',
              description: 'Maximum number of allocations to return',
            },
            skip: {
              type: 'number',
              description: 'Number of allocations to skip',
            },
            name: {
              type: 'string',
              description: 'Filter by allocation name (case-insensitive contains)',
            },
            sort: {
              type: 'string',
              enum: ['name', '-name', 'total', '-total'],
              description: 'Sort field and direction',
            },
          },
        },
      },

      // Kubernetes Operations
      {
        name: 'list_kubernetes_clusters',
        description: 'List Kubernetes clusters accessible to the user',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },

      // ML Workspace Operations
      {
        name: 'list_ml_workspaces',
        description: 'List Machine Learning Workspaces',
        inputSchema: {
          type: 'object',
          properties: {
            csp: {
              type: 'string',
              description: 'Cloud service provider filter',
            },
            region: {
              type: 'string',
              description: 'Region filter',
            },
            provisioned: {
              type: 'boolean',
              description: 'Filter by provisioned status',
            },
          },
        },
      },

      // Notifications
      {
        name: 'get_notifications',
        description: 'Get notifications for the authenticated user',
        inputSchema: {
          type: 'object',
          properties: {
            limit: {
              type: 'number',
              description: 'Maximum number of notifications to return',
            },
            skip: {
              type: 'number',
              description: 'Number of notifications to skip',
            },
            read: {
              type: 'boolean',
              description: 'Filter by read status',
            },
          },
        },
      },
    ],
  };
});

// Handle tool execution
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      // Authentication & User Info
      case 'get_auth_session': {
        const result = await apiCall('GET', '/api/auth/session');
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'get_organizations': {
        const result = await apiCall('GET', '/api/organizations');
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'get_groups': {
        const params = {};
        if (args.provider) params.provider = args.provider;
        if (args.network) params.network = args.network;

        const result = await apiCall('GET', '/api/groups', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // Cluster Operations
      case 'list_clusters': {
        const result = await apiCall('GET', '/api/clusters');
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'get_cluster_nodes': {
        const result = await apiCall(
          'GET',
          `/api/organizations/${args.organization}/users/${args.user}/clusters/${args.clusterName}/nodes`,
          null,
          args.type ? { type: args.type } : undefined
        );
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // Workflow Operations
      case 'list_workflows': {
        const params = {};
        if (args.filter) params.filter = args.filter;

        const result = await apiCall('GET', '/api/workflows', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'get_workflow': {
        const result = await apiCall('GET', `/api/workflows/${args.workflow}`);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'get_workflow_yaml': {
        const result = await apiCall('GET', `/api/workflows/${args.workflow}/yaml`);
        return {
          content: [
            {
              type: 'text',
              text: result.success
                ? `# Workflow YAML for ${args.workflow}\n\n${result.data}`
                : JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'run_workflow': {
        const result = await apiCall('POST', `/api/workflows/${args.workflow}/runs`, {
          inputs: args.inputs || {},
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // Storage Operations
      case 'list_buckets': {
        const params = {};
        if (args.permission !== undefined) params.permission = args.permission;
        if (args.provisioned !== undefined) params.provisioned = args.provisioned;

        const result = await apiCall('GET', '/api/buckets', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'list_lustre': {
        const params = {};
        if (args.permission !== undefined) params.permission = args.permission;
        if (args.provisioned !== undefined) params.provisioned = args.provisioned;

        const result = await apiCall('GET', '/api/lustre', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case 'list_nfs': {
        const params = {};
        if (args.permission) params.permission = args.permission;
        if (args.provisioned !== undefined) params.provisioned = args.provisioned;

        const result = await apiCall('GET', '/api/nfs', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // Session Operations
      case 'list_sessions': {
        const params = {};
        if (args.type) params.type = args.type;
        if (args.subdomain) params.subdomain = args.subdomain;

        const result = await apiCall('GET', '/api/sessions', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // Allocation Operations
      case 'list_allocations': {
        const params = {};
        if (args.limit) params.limit = args.limit;
        if (args.skip) params.skip = args.skip;
        if (args.name) params.name = args.name;
        if (args.sort) params.sort = args.sort;

        const result = await apiCall('GET', '/api/allocations', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // Kubernetes Operations
      case 'list_kubernetes_clusters': {
        const result = await apiCall('GET', '/api/kubernetes');
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // ML Workspace Operations
      case 'list_ml_workspaces': {
        const params = {};
        if (args.csp) params.csp = args.csp;
        if (args.region) params.region = args.region;
        if (args.provisioned !== undefined) params.provisioned = args.provisioned;

        const result = await apiCall('GET', '/api/mlworkspaces', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      // Notifications
      case 'get_notifications': {
        const params = {};
        if (args.limit) params.limit = args.limit;
        if (args.skip) params.skip = args.skip;
        if (args.read !== undefined) params.read = args.read;

        const result = await apiCall('GET', '/api/notifications', null, params);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            success: false,
            error: error.message || 'Unknown error',
          }, null, 2),
        },
      ],
      isError: true,
    };
  }
});

// Start the server
async function main() {
  console.error('Parallel Works MCP Server starting...');
  console.error('API_BASE:', API_BASE);
  console.error('API_KEY:', API_KEY ? `${API_KEY.substring(0, 10)}...` : 'NOT SET');
  console.error('BEARER_TOKEN:', BEARER_TOKEN ? 'SET' : 'NOT SET');

  if (!API_KEY && !BEARER_TOKEN) {
    console.error('Warning: No API credentials provided. Set PARALLEL_WORKS_API_KEY or PARALLEL_WORKS_TOKEN environment variable.');
    console.error('Usage: node src/index.js --api-key YOUR_KEY --api-url https://activate.parallel.works');
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error('Parallel Works MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
