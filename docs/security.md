# Security and privacy

The harness checks sessions and tool permissions at execution time. Provider connections keep their own authentication, quotas, and billing. Workspace access and approval rules are described in [approval levels](approval-levels.md), [tool selection](tool-selection.md), and [Team Cloud](team-cloud.md).

## Beta controls

- First-run inference tests require a labeled confirmation. Usage analytics start disabled and the recipient of opt-in events is disclosed in [analytics](analytics.md).
- The owner or administrator can check an LM Studio catalog on a loopback port. The check sends no conversation prompt and stores no token. Local generation and catalog requests reject redirects.
- Each model comparison requires an explicit send. Both Ask conversations use the selected connection and keep it through model failures, so a backup provider does not receive a copy.
- Folder knowledge import and search use the owning bot and folder. Imported text is untrusted. Adding a passage to a draft is explicit and uses the conversation's existing send and permission checks.
- Memory export uses the viewer's current scope. Team Cloud personal downloads read only that member's own layer. Automation history filters results by the caller's existing access before pagination.
- Built-in template imports use the current package validator. Their roles and rooms arrive without credentials, private memory, or additional permissions.
- Team file previews show HTML and patches as text. The existing file endpoints retain their session checks, download behavior, and content security headers.
- Research calls have an operation deadline and use the turn capability's cancellation signal. Providers may charge an accepted call even when the turn stops.

Keep active data and backups in directories only authorized accounts can access. Native computer control follows the platform capability checks in the [Linux desktop guide](linux-desktop.md). See [SECURITY.md](../SECURITY.md) for vulnerability reporting.
