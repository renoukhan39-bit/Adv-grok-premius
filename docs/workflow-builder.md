# Local workflow builder

Set `VITE_WORKFLOW_BUILDER=1` when starting Vite or building the renderer. In a workspace served on loopback, open **Automations → Workflow builder**.

1. Name the workflow. The input supplies text and the output displays the result.
2. Add text or match steps. The connection selector on each card chooses a source. Text steps trim whitespace, convert to uppercase, or add text at either end. Match steps choose one of two sources by looking for a case-sensitive substring.
3. Enter sample text and select **Run workflow**. The result shows its text and the steps it used.
4. Select **Save** to keep the workflow in this browser, or **Export workflow** to download a version 1 JSON file. **Import workflow** opens a copy for editing. Remove a saved workflow to free a slot while keeping its draft open.

The editor accepts up to 24 nodes per workflow, 12 saved workflows per browser origin, and imports up to 128 KiB. It checks for unsupported nodes, malformed data, missing connections, and cycles before execution. Run inputs and results stay in memory while the editor is open. Saved definitions include text written into the step fields, so keep sensitive text out of saved or shared definitions.

The preview runs pure text operations in the renderer, with no scheduled or external actions. Scheduled routines, webhooks, and app actions use the existing [automation flows](routine-schedules.md).
