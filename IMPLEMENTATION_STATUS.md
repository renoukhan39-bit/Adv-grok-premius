# Adv-grok-premius v1.0.0-beta.1 implementation status

Branch `feat/adv-grok-premius-v1` started from `b23d42cf1`. The baseline web build passed with Node.js 24 and pnpm 10.33.0. These statuses describe the work on this branch. Current upstream capabilities are mapped in the [architecture](docs/architecture.md).

## Milestones

| Priority | Feature | Status | Changes and validation |
| --- | --- | --- | --- |
| P0 | Independent web, mobile web, and desktop identity | TESTED | Shared product name, HTML and PWA metadata, original icons, native splash, tray and installer display metadata. Branding, boot title, PWA and Electron module checks cover the display changes. Native package verification remains below. |
| P0 | Command palette | TESTED | Existing Ctrl/Cmd+K entry, workspace commands, IME-safe keyboard controls, focus restoration, and cancellable message search. Palette interaction and IME regressions passed. |
| P0 | Appearance and accents | TESTED | AMOLED with desktop caption colors, persistent appearance, improved custom accent contrast, and searchable controls. Scoped appearance, keyboard, persistence, theme contrast and overlay tests passed. |
| P0 | Initial provider and model setup | TESTED | First-run connection tests require a deliberate click and explain possible provider usage. The chief setup chooses an available model through the normal checked bot update. Scoped onboarding tests passed. |
| P0 | Analytics consent | TESTED | Analytics default off. Saved opt-ins are retained and the existing recipient is disclosed. Tests exercised the actual PostHog client with a stubbed transport, local preferences, and launch gating. |
| P1 | LM Studio discovery | TESTED | Owner-only loopback catalog check, real model listings, loaded context when reported, and local redirect rejection. Driver, HTTP route, renderer and isolated streaming checks passed. |
| P1 | Model recommendations | TESTED | Picker recommendations use actual readiness and reported capabilities with a visible reason and explicit acceptance. Tests cover keyboard and provider approval flows. |
| P1 | Two-model comparison | TESTED | Experimental comparison uses two distinct configured models in locked Ask conversations. Tests verify separate turns, stop controls, and failure without switching to a backup model. |
| P1 | Folder knowledge | TESTED | Bounded text import, duplicate detection, scoped keyword retrieval, citations, and deliberate draft insertion. Isolated tests include a server restart and cross-folder access checks. |
| P1 | Memory export | TESTED | Per-bot JSON download from authorized memory reads. Tests verify that the personal Team Cloud scope excludes shared memory and admin journal data. |
| P1 | Research request lifecycle | TESTED | Per-operation deadline and cancellation tied to the active conversation capability. Scoped research, route, revoked-turn and HTTP tests passed. |
| P1 | Built-in team templates | TESTED | Eight templates in the existing gallery and additive import flow. Catalog, renderer, import, and isolated repeated-install checks passed. |
| P1 | Automation run history | TESTED | Authorized, stable, paginated run history for scheduled, webhook, and connected-app runs. Renderer and isolated Team Cloud visibility checks passed. |
| P2 | Source and patch preview | TESTED | Team files opens bounded source, HTML and patches in the existing code viewer. Test coverage includes inert HTML and a late response after the preview is closed. |
| P2 | Usage Insights export | TESTED | A selected-range JSON download from the authorized chart data. The report labels costs as estimates and excludes raw trace and conversation data. Tests verify stale ranges, connection changes, and report content. |
| P0 | Beta version and release routing | TESTED | `1.0.0-beta.1` metadata, matched data format record, manual prerelease dispatch and stable channel protection. Version and workflow guards passed. Native release jobs remain unverified. |

## Files and test coverage

- Branding adds `shared/product-name.ts`, `electron/product.cjs`, and `build/render-icons.mjs`. It updates the web metadata and `public/` assets, the Electron splash, menu and tray, the platform icons and `electron-builder.yml`. Checks cover the server's existing white-label entitlement, mobile web manifest, renderer titles, packaged metadata and Electron startup presentation.
- Navigation updates `src/components/CommandPalette.tsx` and `src/hooks/use-modal-dialog.ts`. The palette test suite includes the original four IME cases and new interaction checks.
- Appearance updates `src/styles.css`, `src/lib/skins.ts`, `src/lib/theme/`, `src/components/ThemeRow.tsx`, the shared settings protocol, and the native skin overlay. It adds `ThemeRow.dom.test.ts` and extends contrast, settings search and persistence coverage.
- Connection consent updates `src/components/onboarding/` and `server/tested-ai.ts`. Tests exercise explicit consent, the optional next step, and saving the chief's model. Automatic checks can be enabled by an operator with `OMB_AI_CHECKS=1`.
- Analytics updates renderer and Electron preferences and `docs/analytics.md`. Tests cover an unset choice, storage errors, legacy preference migration, previously saved choices, and transport behavior.
- Models extend `server/drivers/openai-compat.ts`, `server/drivers/openai-chat.ts`, and the existing provider routes and settings. New modules include `server/drivers/lm-studio.ts`, `src/components/ModelRecommendation.tsx`, `src/components/ModelComparison.tsx`, and their selection/comparison helpers. Scoped tests exercise real loopback catalogs, authorization, redirect rejection, and an isolated comparison turn.
- Knowledge adds `server/project-knowledge.ts`, `server/routes/project-knowledge.ts`, `shared/project-knowledge.ts`, and `src/components/ProjectKnowledge.tsx`. Tests cover folder isolation and server persistence, and scoped quote insertion in the UI.
- Memory export adds `src/lib/memory-export.ts` and `src/components/MemoryExportButton.tsx`. It reads the current bot's published memory or the signed-in Team Cloud member's own layer using existing APIs. Tests cover data scope and export structure.
- Research updates `server/research.ts`, the internal routes, and the existing turn signal integration. Tests cover deadline scope, retry idempotency, and cancellation before a paid provider request.
- Templates add `shared/built-in-teams.ts` and update `TeamLibraryPanel.tsx`. Tests cover authorizations, portable content, repeated import, and the built-in gallery with catalog connectivity unavailable.
- Automation history adds `shared/routine-history.ts` and `AutomationRunHistory.tsx`, and extends the existing authenticated routines endpoint. Tests cover stable pagination, status, visibility and actor scoping.
- Source preview extends `TeamFilesPage.tsx` and its component tests. It uses the existing authorized download endpoint and bounded text reader.
- Usage Insights export updates `UsageInsights.tsx`, adds `src/lib/usage-insights-export.ts` and `UsageInsights.dom.test.ts`, and shares the download helper with memory export. It uses the already-loaded chart response and needs no new endpoint.

The existing database format is retained. The release data format record tracks the beta version. New project knowledge is stored separately from existing conversations and settings. New comparisons add an optional model lock to their conversations. The local preference changes preserve explicit analytics choices and use the existing theme storage. Upstream license notices, desktop application identifiers, deep links, and package names remain in use.

## Open scope

| Priority | Feature | Status | Remaining work |
| --- | --- | --- | --- |
| P0 | Full onboarding and UX checklist | NOT_STARTED | Continue the wizard through privacy, memory, integrations and local demo. Verify mobile and native store flows. Complete the requested loading, toast, recovery, and accessibility polish. |
| P1 | Unified gateway and smart routing | NOT_STARTED | Complete provider validation matrix, automatic task category and budget-aware routing, consent for cross-provider fallback, and enforced local-only routing across helpers and tools. |
| P1 | Comparison and reasoning modes | NOT_STARTED | Add more than two models, preferred-answer selection, synthesis, export, and provider-supported reasoning modes. |
| P1 | Project knowledge and memory expansion | NOT_STARTED | Add PDF/DOCX extraction, local embeddings and hybrid retrieval, project memory consolidation, retention, and incognito behavior. |
| P2 | Staged Deep Research | NOT_STARTED | Add saved editable plans, bounded source collection, cross-checking, progress controls, evidence links, and report export. |
| P2 | Agent Swarm and custom template marketplace | NOT_STARTED | Add dependency-aware supervisor scheduling, checkpoints, verification roles, mission control, and first-class custom template editing. |
| P2 | Workflow builder and automation expansion | NOT_STARTED | Add visual graph editing, import validation, execution, versioning, manual/scheduled triggers, and per-workflow approval and budget enforcement. |
| P2 | Development Studio and artifacts | NOT_STARTED | Add scoped editing, Git reviews and patch approval, isolated builds and tests, versioned artifacts, and project activity. |
| P2 | Voice, evaluations and resource limits | NOT_STARTED | Complete requested voice controls, evaluation dashboard, model and project budgets, and measured performance work. |
| P2 | Security, privacy and recovery expansion | NOT_STARTED | Complete the requested permission audit, retention and data deletion, provider disclosures, checkpoints, backup and corruption recovery checks. |
| P0 | Native beta build verification | BLOCKED | The Debian Cloud host lacks a supported Electron GUI sandbox configuration. The proxy currently denies the pinned Chrome download from `storage.googleapis.com`. Windows and macOS native release verification require their respective runners. |

## Validation notes

The early full `pnpm test` run reported 43,600 passes, 193 failures, 355 skips, and three todos. It preceded the integration fixes. An untouched baseline replay reproduced 56 representative failures in tests for process and filesystem controls, inherited provider environment, and desktop runtime assumptions. The full matrix and native jobs remain release gates.

The repository's frozen install, focused Vitest suites, isolated API fixtures, and locale and contrast checks passed. The broker had 139 passing tests. Electron's Node suite had 2,305 passes and 12 skips, and its syntax checker validated 479 modules. The packaged-server smoke started the bundle without workspace dependencies and verified startup, API, backup, and trust behavior. See [releasing](docs/releasing.md) for build commands and platform prerequisites.

The beta web build and its isolated production smoke passed. Vite reported the main app chunk at 767.87 kB gzip for the first beta checkpoint, up from 760.77 kB gzip on the base build. Runtime performance and native packaging are still tracked as release work.
