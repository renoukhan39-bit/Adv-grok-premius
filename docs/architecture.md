# Adv-grok-premius architecture

Adv-grok-premius uses the OpenMausBot workspace as its foundation. A React renderer connects to a Node harness. Electron embeds the same renderer and harness, with a preload bridge for platform features. A phone browser uses the same web UI and pairing flow.

| Boundary | Implementation | Responsibility |
| --- | --- | --- |
| Workspace UI | `src/`, `vite.config.ts` | Views, model selection, search, local appearance, and streaming updates |
| Desktop shell | `electron/`, `electron-builder.yml` | Window and splash lifecycle, packaged server, native permissions, and platform resources |
| HTTP and authentication | `server/index.ts`, `server/routes/` | Session and request checks, API contracts, and transport |
| Model execution | `server/harness/`, `server/drivers/` | Provider credentials, capabilities, streaming, cancellation, and tool adapters |
| Coordination and decisions | `server/coordinator.ts`, `server/runtime/`, `server/decider/` | Handoffs, bounded background work, and decisions used by the current runtime |
| Memory and export | `server/memory-store.ts`, `server/routes/bot-memory.ts`, `server/package-export.ts` | Scoped recall, edits, provenance, and portable team bundles |
| Automation | `server/app-triggers.ts`, `server/routes/webhooks.ts` | Scheduling, events, webhook authentication, and execution history |
| Shared contracts | `shared/`, `packages/phone-protocol/` | Resource shapes and settings shared by clients and the harness |

The harness owns the storage and execution boundaries. It passes model requests through the configured driver and governs tool calls through runtime checks. Provider selection affects where prompts go, and provider credentials and billing follow the chosen connection. An authorized local model can answer locally while tools or helpers may have their own configured network destinations.

The beta uses the existing configuration and data format. Product-facing names and icons are independent. Existing data directories, deep links, API fields, package identifiers, and upstream license notices remain part of the compatibility contract. An enterprise brand file still requires the white-label entitlement.

See [provider setup](custom-engines.md), [tool selection](tool-selection.md), [approval levels](approval-levels.md), [memory](memory.md), and [runtime contracts](runtime-contract.md).
