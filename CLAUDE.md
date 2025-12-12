# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Open SWE is an open-source cloud-based asynchronous coding agent built with LangGraph. It autonomously understands codebases, plans solutions, and executes code changes across entire repositories—from initial planning to opening pull requests.

## Monorepo Structure

This is a Yarn v3.5.1 workspace with Turbo v2.5.0 orchestration. All apps and packages use TypeScript with ESM modules.

```
apps/
├── open-swe/          # Core LangGraph agent (v1) - multi-graph architecture
├── open-swe-v2/       # Experimental agent using deepagents library
├── web/               # Next.js 15 web interface with Shadcn UI
├── cli/               # Ink-based terminal UI for local development
└── docs/              # Documentation
packages/
└── shared/            # @openswe/shared - shared types, utilities, constants
```

## Development Commands

**Root-level (orchestrates all apps/packages):**
- `yarn dev` - Start all dev servers (uses Turbo)
- `yarn build` - Build all packages (dependencies managed automatically)
- `yarn test` - Run unit tests across all packages
- `yarn lint` / `yarn lint:fix` - ESLint enforcement
- `yarn format` / `yarn format:check` - Prettier formatting

**Agent development (apps/open-swe):**
- `yarn dev` - Start LangGraph dev server (runs `langgraphjs dev --config ../../langgraph.json`)
- `yarn test` - Run unit tests (excludes integration tests)
- `yarn test:int` - Run integration tests only
- `yarn test:single` - Run specific test with extended timeout
- `yarn get-trace-urls` - Extract LangSmith trace URLs from test runs

**Web app development (apps/web):**
- `yarn dev` - Start Next.js dev server (port 3000)
- `yarn build` - Production build
- `yarn start` - Start production server

**CLI development (apps/cli):**
- `yarn dev` - Run CLI in development mode with tsx
- `yarn cli` - Build and run CLI (runs `tsc && node dist/index.js`)
- Requires `.env` with `OPEN_SWE_LOCAL_PROJECT_PATH` pointing to a git repository

## LangGraph Agent Architecture

### Three Primary Graphs (Manager → Planner → Programmer)

**1. Manager Graph** (`apps/open-swe/src/graphs/manager/`)
- Entry point for GitHub issue handling
- Key nodes: `initialize-github-issue`, `classify-message`, `create-new-session`, `start-planner`
- Routes to planner or existing session based on message classification

**2. Planner Graph** (`apps/open-swe/src/graphs/planner/`)
- Generates task plans with human-in-the-loop approval
- Key nodes:
  - `initialize-sandbox` - Sets up Daytona sandbox
  - `generate-plan-context-action` - LLM generates tool calls for context gathering
  - `take-plan-actions` - Executes tools (shell, grep, file read)
  - `generate-plan` - Creates structured task plan
  - `interrupt-proposed-plan` - **Human approval checkpoint**
  - `notetaker` - Summarizes planning notes
- State: `PlannerGraphState` (extends `MessagesZodState` with document cache, task plan, custom rules)

**3. Programmer Graph** (`apps/open-swe/src/graphs/programmer/`)
- Executes approved plan, handles errors, opens PRs
- Key nodes:
  - `initialize` - Sandbox initialization
  - `generate-action` - LLM generates next action with tools
  - `take-action` - Executes tools (shell, file edit, grep, patch)
  - `handle-completed-task` - Tracks task completion
  - `request-help` - **Human intervention mechanism**
  - `reviewer-subgraph` - Embedded code review graph
  - `diagnose-error` - Error analysis and recovery
  - `open-pr` - Create GitHub pull request
- State: `ProgrammerGraphState` with task tracking, error counts, sandbox config

**Embedded Reviewer Subgraph** (`apps/open-swe/src/graphs/reviewer/`)
- Runs within programmer graph before PR creation
- Reviews changes, suggests fixes, generates final review
- Nodes: `initialize-state`, `generate-review-actions`, `take-review-actions`, `final-review`

### State Management Patterns

All graphs use LangGraph's `Annotation.Root` with Zod schemas:

```typescript
export const GraphAnnotation = new Annotation.Root({
  messages: new Annotation({
    reducer: messagesStateReducer,  // Handles message history
    default: () => [],
  }),
  taskPlan: { reducer: (_, update) => update },  // Replace reducer
  // ... other fields with custom reducers
})
```

**Important conventions:**
- Node functions: `async (state: GraphState, config?: GraphConfig) => Promise<GraphUpdate | Command>`
- Return `Command` for routing control (`goto`, `Send` for parallel branches)
- Use `isAIMessage()` from `@langchain/core/messages` for type guards
- State types defined in `@openswe/shared/open-swe/{manager|planner|programmer|reviewer}/types`

### Tool Architecture

**Built-in Tools** (`apps/open-swe/src/tools/`):
- `shell.ts` - Execute bash commands in sandbox
- `text-editor.ts` - Line-based file editing
- `apply-patch.ts` - Git patch application
- `grep.ts` - Content search
- `url-content.ts` - Fetch web content
- `search-documents-for/` - Document retrieval
- `install-dependencies.ts` - Dependency installation

**Tool Safety:**
- `command-safety-evaluator.ts` validates commands before execution
- MCP (Model Context Protocol) integration via `@langchain/mcp-adapters`
- Dynamic MCP tools loaded via `getMcpTools()` utility

### Logging Convention

**CRITICAL:** Never use `console.log()` directly (ESLint enforces this in open-swe).

**Required pattern:**
```typescript
import { createLogger, LogLevel } from "../utils/logger.ts";
const logger = createLogger(LogLevel.INFO, "NodeName");
logger.info("Message");
```

## Shared Package (@openswe/shared)

**Must be imported via workspace namespace:**
```typescript
import { Task, TaskPlan } from "@openswe/shared/open-swe/types";
import { getActivePlanItems } from "@openswe/shared/open-swe/tasks";
```

**Key modules:**
- `types.ts` - Core types (`Task`, `TaskPlan`, `PlanItem`, `TargetRepository`, `ModelTokenData`)
- `open-swe/manager/types.ts` - `ManagerGraphState`
- `open-swe/planner/types.ts` - `PlannerGraphState`
- `open-swe/programmer/types.ts` - `ProgrammerGraphState`
- `open-swe/reviewer/types.ts` - `ReviewerGraphState`
- `open-swe/tasks.ts` - Task management helpers
- `open-swe/tools.ts` - Tool field creators
- `open-swe/models.ts` - Model configuration (`MODEL_OPTIONS`)
- `open-swe/mcp.ts` - MCP integration utilities
- `caching.ts` - Prompt caching with metrics
- `github/` - GitHub API integration (auth, webhooks)

## Testing

**Framework:** Jest with ts-jest for ESM support

**Test types:**
- Unit tests: `**/*.test.ts` (run with `yarn test`)
- Integration tests: `**/*.int.test.ts` (run with `yarn test:int`)

**Configuration notes:**
- Default timeout: 20 seconds
- ESM module mapping required (`.js` extension rewrites)
- `@openswe/shared` path mapping configured in jest.config.js
- Use `--testPathPattern` to run specific tests

**Example test commands:**
```bash
# Run single test file
yarn test:single path/to/file.test.ts

# Run integration tests only
yarn test:int
```

## Environment Setup

**Required for all apps:**
1. Copy `.env.example` to `.env` in relevant app directory
2. Set LLM API keys (defaults to Anthropic)
3. Configure LangSmith tracing (optional but recommended)

**Agent-specific (apps/open-swe/.env):**
- `ANTHROPIC_API_KEY` - Primary LLM provider
- `DAYTONA_API_KEY` - Sandbox environment
- `GITHUB_APP_*` - GitHub App credentials (for webhook mode)
- `SECRETS_ENCRYPTION_KEY` - Must match web app key (32-byte hex for AES-256)
- `OPEN_SWE_APP_URL` - Web app URL for run links
- `SKIP_CI_UNTIL_LAST_COMMIT` - Append "[skip ci]" to commits

**Web app-specific (apps/web/.env):**
- `NEXT_PUBLIC_ALLOWED_USERS_LIST` - JSON array of GitHub usernames

**CLI-specific (apps/cli/.env):**
- `OPEN_SWE_LOCAL_PROJECT_PATH` - Path to git repository for local mode

## LangGraph Deployment

**Configuration file:** `langgraph.json` (root level)

```json
{
  "node_version": "20",
  "graphs": {
    "programmer": "./apps/open-swe/src/graphs/programmer/index.ts:graph",
    "planner": "./apps/open-swe/src/graphs/planner/index.ts:graph",
    "manager": "./apps/open-swe/src/graphs/manager/index.ts:graph"
  },
  "auth": { "path": "./apps/open-swe/src/security/auth.ts:auth" },
  "http": {
    "app": "./apps/open-swe/src/routes/app.ts:app",
    "configurable_headers": {
      "include": ["x-github-access-token", "x-local-mode", ...]
    }
  }
}
```

**Deployment command:** `langgraphjs dev --config langgraph.json` (run from apps/open-swe)

## Code Patterns & Conventions

### Human-in-the-Loop Integration
- Planner: `interrupt-proposed-plan` node requires approval before execution
- Programmer: `request-help` tool for runtime intervention
- Inbox mechanism for message passing during execution
- `autoAcceptPlan` configuration flag to skip interrupts

### Error Handling
- `diagnose-error` node analyzes failures and suggests fixes
- Tracks error counts to prevent infinite loops
- Graceful degradation via `request-help` when stuck
- Integration tests validate error recovery logic

### Prompt Caching
- Use `convertMessagesToCacheControlledMessages()` from `@openswe/shared/caching`
- Implements Anthropic prompt caching for cost savings
- Tracks cache metrics via `CacheablePromptSegment` type
- Cache control added to messages state

### LLM Configuration
- Model selection via `getModelManager()` and `loadModel(Provider)`
- Providers: Anthropic, OpenAI, Google
- Default model: Claude Sonnet 4.5 (as of latest update)
- Parallel tool calls detection via `supportsParallelToolCallsParam()`
- Model options in `@openswe/shared/open-swe/models.ts`

### Conditional Routing
- Check last AI message for tool calls to determine routing
- Pattern: Conditional edges use routing functions returning node names
- Use `Command` return type for complex routing (goto, Send)

### Message Processing
- Message history managed via `messagesStateReducer`
- Tool results wrapped in `ToolMessage`
- Use `convertMessagesToCacheControlledMessages()` for caching

## Web Application Stack

**Framework:** Next.js 15 with React 19
**UI Library:** Shadcn UI (Radix UI primitives + Tailwind CSS)
**State Management:** Zustand
**API Integration:** LangGraph SDK for streaming

**Key API routes:**
- `/api/auth/` - GitHub OAuth flow
- `/api/github/` - GitHub App integration (installations, repositories)
- `/api/chat/` or `/api/v2/chat/` - Chat endpoints with streaming

**Client features:**
- Real-time streaming via LangGraph SDK
- Thread management for conversations
- Settings configuration UI
- Dark mode support (next-themes)

## GitHub Integration

**Webhook handling** (`apps/open-swe/src/routes/unified-webhook.ts`):
- Listens for issue labels (`open-swe`, `open-swe-auto`, `open-swe-max`, `open-swe-max-auto`)
- Auto-accept plan with `-auto` suffix
- Use Opus 4.1 with `-max` suffix
- PR comment interactions

**Authentication:**
- JWT-based auth in `apps/open-swe/src/security/auth.ts`
- GitHub App credentials required for webhook mode
- Configurable headers pass tokens to LangGraph runtime

## Build Order & Dependencies

**Critical:** `packages/shared` must build before apps can build.

Turbo handles this automatically via `dependsOn: ["^build"]` in turbo.json.

**Manual build order:**
1. `yarn install` (root)
2. `cd packages/shared && yarn build`
3. `cd apps/open-swe && yarn build` (or any app)

**Or simply:** `yarn build` from root (Turbo orchestrates correctly)

## Azure Support

Open SWE supports using models via Azure OpenAI and Azure AI Foundry (for Claude models).

### Supported Azure Providers

1. **azure-openai**: GPT models via Azure OpenAI service
2. **azure-anthropic**: Claude models via Azure AI Foundry

### Configuration

Azure credentials are configured in the web UI Settings page (API Keys tab):

**Azure OpenAI:**
- API Key
- Endpoint (e.g., `https://your-resource.openai.azure.com`)
- Deployment Name (e.g., `gpt-4o`)

**Azure AI Foundry (Claude):**
- API Key
- Endpoint (e.g., `https://your-resource.services.ai.azure.com/models`)

### How It Works

- **Azure OpenAI**: Uses LangChain's native `azure_openai` provider with custom deployment name
- **Azure Anthropic**: Uses standard Anthropic provider with custom `baseURL` pointing to Azure AI Foundry endpoint
- **API Version**: Fixed at `2024-08-01-preview` (not user-configurable)
- **Model Selection**: Available in model dropdowns in Settings > Configuration tab

### Implementation Details

**Provider Mapping** (`apps/open-swe/src/utils/llms/model-manager.ts`):
- `azure-openai` → Uses OpenAI-style tools and messages
- `azure-anthropic` → Uses Anthropic-style tools and messages (with prompt caching)

**Model Options** (`packages/shared/src/open-swe/models.ts`):
- "Azure OpenAI (Custom Deployment)" - Uses deployment name from settings
- "Claude Sonnet 4.5 (Azure AI Foundry)" - Claude via Azure
- "Claude Sonnet 4 (Azure AI Foundry)" - Claude via Azure

**Validation** (`apps/web/src/lib/api-keys.ts`):
- Azure OpenAI requires: API key, endpoint, AND deployment name
- Azure Anthropic requires: API key and endpoint

## Troubleshooting

**Module resolution errors:**
- Ensure `@openswe/shared` is built: `cd packages/shared && yarn build`
- Check import paths use workspace namespace: `from "@openswe/shared/..."`
- TypeScript requires `.js` extensions in imports despite using `.ts` files

**LangGraph dev server issues:**
- Run from `apps/open-swe`: `yarn dev`
- Check `langgraph.json` paths are relative to root
- Verify `.env` file exists in `apps/open-swe`

**Test failures:**
- Integration tests require API keys in `.env`
- Check timeout settings for slow tests
- Use `yarn test:single` with extended timeout for debugging

**Sandbox errors:**
- Verify `DAYTONA_API_KEY` is set
- Check sandbox initialization in planner/programmer graphs
- Review logs from `initialize-sandbox` node
