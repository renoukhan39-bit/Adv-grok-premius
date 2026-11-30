# Research tools

Bots can discover and call research endpoints through an authorized treg connection. Add your own key in **Settings → AI → Other services**, or use a hosted research allowance when the workspace offers one. A bot's research switch and active conversation capability govern access to research tools.

Catalog search and endpoint details help the bot compare available sources. A research call may charge the configured account or allowance. Results include the call identifier and reported cost when the service provides them. Pending costs are estimated until the service settles the charge.

Each research operation has a 60-second deadline that covers catalog lookup, response reading, and any retry. If an eligible call is retried, it uses the original idempotency key. Stopping the turn prevents further outgoing research requests when its capability is revoked. A provider may already have accepted the in-flight call and may still charge for it.

Ask the bot to include the URLs and evidence it actually found. Review those sources before treating claims as verified. Saved research plans, a source viewer, evidence verification, and report export are tracked in the [roadmap](../ROADMAP.md).
