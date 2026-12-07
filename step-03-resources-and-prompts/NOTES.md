**Live `/mcp` URL:** https://learn-mcp-step-03.mr-abdullahqureshiz.workers.dev/mcp

## Why add a prompt, and when a skill fits better

MCP prompts remain in the specification, but they are rarely used because a person must find and choose one in the host's prompt menu or slash-command UI. Hosts differ in how they expose prompts, so a prompt is a less dependable way to make reusable guidance available across clients.

The `summarize_notes` prompt is intentionally user-controlled: the person chooses it and optionally supplies a tag. A skill served over MCP, as in step 10, is different: it packages reusable instructions (and optional supporting files) as a skill resource. The model can load the skill when a task calls for it, using progressive disclosure rather than placing its full procedure in every prompt or tool description. This is a better fit for reusable procedures across clients that support the Skills extension because the same guidance is served alongside the tools, and the model—not a person finding a prompt menu—can select it when relevant. Clients without that extension can still use the server's tools.

## Which primitive each feature uses

- **`list_notes` — tool.** The model chooses when to search notes, and the tool supports bounded, cursor-based pagination. It also exposes tags so the model can select notes for a tagged summary.
- **`get_note` — tool.** The model can request one note by ID when it needs a direct lookup. It also gives clients without resource support a way to retrieve note text.
- **`create_note` — tool.** Creating a note changes stored data, so it is an action the model can request through a tool rather than read-only context.
- **`delete_note` — tool.** Deletion changes stored data and is destructive, so it remains an explicitly described tool with a destructive hint.
- **`note://{id}` — resource template.** Each note is read-only content at a stable URI that the host or user can choose to attach. `resources/list` discovers saved notes and `resources/read` returns their text.
- **Resource-list changed notifications — protocol notifications, not a fourth primitive.** They tell listening clients to refresh the resource list after a note is created or deleted; they do not create or read notes.
- **`summarize_notes` — prompt.** A person chooses this reusable message template and may supply a tag. Its messages guide the model to use `list_notes` and note resources; the prompt itself does not read or change stored data.
- **Tags — note data, not an MCP primitive.** They help `list_notes` and the prompt identify the notes to summarize.

**What should move?** Nothing needs to move for this step. Keeping `list_notes` and `get_note` alongside the resource interface is intentional: tools support model-directed lookup and clients without resource support, while resources let a host or user attach notes directly. Creating and deleting are side effects and belong in tools. The prompt is appropriate as a small user-started example; a longer reusable procedure should become a skill in step 10.

Prectice MCQ : 1B ,2B ,3A ,4A ,5D, 6D, 7B ,8c 9D,10B

Reflection:in para form tree lines only

In Step 3, I learned how Claude creates a note through the connector, saves it in the store, and gets back an ID that I can use to call the note again when needed. The hard part was understanding why we were creating a test note at first, but asking questions helped me see that it checks the connector works, and I learned to trust the note only after the connector confirmed it. Next, I will read the note back with get_note, list notes with list_notes, and learn how to make a connector like this secure.