# Model connections and comparison

The model picker uses configured account connections and their reported model catalogs. Use [provider setup](custom-engines.md) or [local AI](local-ai.md) to configure connections.

## Compare two models

Set `VITE_MODEL_COMPARISON=1` when starting Vite or building the renderer. Open a bot with at least two available models and choose **Compare models** in the conversation menu or the bot's Details panel. Choose two models, enter a text prompt, and select **Send to both models**. The selected connections receive the same prompt as independent turns and may bill separately.

The comparison opens two new Ask conversations under the same bot. It checks each selected model before either prompt is sent. Each conversation keeps the selected model if it becomes unavailable or refuses a request. Both turns use the usual provider authorization, spending admission, tool permissions, and scheduling. The normal thread limits can queue a response. Existing conversations and the bot's default model are preserved.

Open either conversation for the full transcript, approvals, and normal follow-ups. The app saves each thread independently. The comparison shows text replies alongside one another, with elapsed time, token counts and estimated costs when the runtime records those fields. Stop applies to a single response. Closing the comparison leaves accepted work running.

When both turns settle, choose **Download comparison (JSON)** to save the prompt, separate text responses, and available usage and elapsed time. Mark a finished answer as preferred to include that choice in the download. The file is created in the browser and may contain private prompt and reply text.

This preview compares two text turns. Attachments, other thread history, and synthesized replies are outside its scope.
