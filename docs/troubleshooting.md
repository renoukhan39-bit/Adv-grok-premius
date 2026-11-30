# Troubleshooting

## The web app opens but the harness is unavailable

From the checkout root, install with `pnpm install --frozen-lockfile` using Node 24 and pnpm 10.33.0. Start `pnpm dev:server` and `pnpm dev` in separate shells. The default ports are 8799 for the harness and 5199 for Vite. Check the harness at `http://127.0.0.1:8799/api/health`, then check the same path through Vite on port 5199. If you change `OMB_PORT`, set the same value for both processes.

## My model is missing

Check that the configured provider is signed in or has a valid API credential. The picker uses models reported by the authorized connection. For a local model, start the model server on the machine running the harness and follow [local AI setup](local-ai.md).

## A desktop bundle is blocked

Use the platform and prerequisites in [releasing](releasing.md). Desktop packaging fetches verified platform assets, including pinned Chrome for Testing from `storage.googleapis.com`. On a managed build worker, allow that destination through its network policy. Use a supported desktop runner with an available Chromium sandbox for GUI verification.

## A test needs platform support

See [CI](ci.md) for the platform and feature-specific shards, and [verification](verification/README.md) for isolated server fixtures. Use those fixtures for requests that create or change workspace data.
