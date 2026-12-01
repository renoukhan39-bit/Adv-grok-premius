# Research tools

Bots can discover and call research endpoints through an authorized treg connection. Add your own key in **Settings → AI → Other services**, or use a hosted research allowance when the workspace offers one. A bot's research switch and active conversation capability govern access to research tools.

Catalog search and endpoint details help the bot compare available sources. A research call may charge the configured account or allowance. Results include the call identifier and reported cost when the service provides them. Pending costs are estimated until the service settles the charge.

Each research operation has a 60-second deadline that covers catalog lookup, response reading, and any retry. If an eligible call is retried, it uses the original idempotency key. Stopping the turn prevents further outgoing research requests when its capability is revoked. A provider may already have accepted the in-flight call and may still charge for it.

## Research plans

On a local or self-hosted server, owners and administrators can open **Research plan** from the More menu of a saved direct conversation. Save an objective, up to 12 questions, and up to 12 source records. Record the evidence, uncertainties, and your own review of each source. The app stores these notes with the server and opens a source only when you choose **Open source**.

**Add plan to draft** places the saved objective and questions into that conversation's draft. Review and send when ready. Evidence notes stay in the plan. **Download report** exports the saved plan, source references, and review marks as JSON. Review marks describe your own assessment.

Plans stay with their conversation across restarts. Deleting the conversation removes its plan. If another window saves first, reload the saved plan before editing again. Ask the bot to include the URLs and evidence it actually found, then check the sources yourself. Automated evidence verification, staged research runs, and formatted reports remain in the [roadmap](../ROADMAP.md).
