# Reviewing code and patches

On a Team Cloud, open **Tools → Team files** and select a shared source file or patch. The preview uses the existing code viewer. It highlights supported languages and offers copy, line wrap, and download. HTML source appears as code. The preview keeps the existing team file access rules and reads at most 1 MB. The code viewer skips highlighting larger text to keep the interface responsive.

Bots can work on configured project folders through their normal file and terminal permissions. Use those existing approvals for changes. The file preview does not apply a patch or execute code. An integrated editor, Git diff and patch approval workflow, isolated build runner, and draft PR flow are tracked in the [roadmap](../ROADMAP.md).
