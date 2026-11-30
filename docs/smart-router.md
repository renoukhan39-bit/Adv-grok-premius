# Model recommendations

Open the conversation's model picker and choose **Suggest a model**. Set what matters for the next conversation, review the named connection and model, and choose **Use this model** to apply the recommendation. The picker uses the same thread or bot-default scope as a manual pick and shows its existing approval dialog when the selected driver requires it.

| Goal | Evidence |
| --- | --- |
| Ready to use | Available provider connection and a confirmed catalog model. Favors the current choice and connection. |
| Already loaded | The model server reports that the model is loaded. |
| Large context | The largest positive context window reported in tokens. |
| Image input | The model server reports image support for that model and the driver supports image input. |
| Reasoning controls | The driver and that model both list support for reasoning options. |

The recommendation uses the catalogs, policy flags, provider state, and usage holds already returned to this browser. Opening the recommendation sends no prompts and changes no selection. Models with missing capability data are omitted from capability-specific matches. Account limits, permissions, and spending checks still apply when a turn starts.

A reported context window can exceed the application's usable context. Loaded status is a snapshot. The recommendation makes no latency or pricing estimate and provides no automatic failover or local-only mode. Selecting a different connection can change where future messages are processed and which provider bills for them.
