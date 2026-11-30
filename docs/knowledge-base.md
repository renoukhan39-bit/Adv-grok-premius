# Folder knowledge

Folder knowledge is available to the owner or an admin of a desktop or self-hosted workspace. Create a conversation folder under a bot, open its menu, and choose **Folder settings → Knowledge**.

1. Choose **Import document** and select a UTF-8 text file. The supported extensions include TXT, Markdown, JSON, JSONL, CSV, and several common source-code formats.
2. Search for keywords in that folder. A result shows the source filename and line range.
3. Open a conversation in that folder to use **Add to draft** on a result. This appends the passage as a quoted reference. Review it and choose **Send** when ready.

Each folder stores up to 16 documents, 128 KiB per document and 512 KiB total. Importing the same content again leaves the existing entry in place. Import an updated file with the same name to replace its previous version. Remove a document to remove it from search. Deleting its folder also deletes the search index and leaves its conversations intact. Text already added to a draft, sent to a conversation, or included in a backup follows that copy's retention.

The workspace server stores and searches the text. It searches case-insensitive whole words and ranks nearby words before other matches. Search reads only the selected folder. Uploaded text is displayed as text, and a quoted reference grants no new permissions. Sending it uses the conversation’s selected model, which may be hosted by an external provider.

PDF and DOCX extraction, folder imports, semantic retrieval, configurable limits, and shared Cloud permission support are outside this version. For long or binary files, export the relevant section as text before importing.
