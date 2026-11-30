# Local AI

Open **Settings → AI → Providers** and choose the server running the model. Local inference happens on the computer that hosts that server. For a remote app session, `127.0.0.1` refers to the machine running the workspace server.

## LM Studio

1. Start the local API server in LM Studio and download a chat model.
2. Enter the API port in the LM Studio settings panel. Use the API token only if you enabled authentication in LM Studio.
3. Select **Check connection** to read the model catalog. The check uses the submitted port and token for that request and sends no prompt. It leaves the provider configuration untouched.
4. Select **Add LM Studio**, then choose a detected model for your bot or conversation.

Current LM Studio versions list downloaded chat models and can report the context size. The app uses the size of the loaded instance when reported. Older versions can supply a model list through the OpenAI-compatible endpoint on the same server.

## Ollama

Start Ollama and pull a chat model using Ollama. The **Ollama** panel checks the default local port. To use a server you administer on your network, enter its address and select **Check again**, then **Add Ollama**. The model picker shows the model's tool and vision support when Ollama reports it.

## Privacy and troubleshooting

Select the local model directly and review the bot's fallback model list before sending private data. Remove external fallback models and disable any tools or integrations that would transmit data outside the machine. A server you configure can have its own integrations or proxy requests onward.

If the check fails, confirm the local server is running and verify its port and authentication settings. If the catalog is empty, download a chat model and check again. OpenAI-compatible local model requests require a direct endpoint because redirects can move requests to an unintended destination.
