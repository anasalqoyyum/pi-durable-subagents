# pi-durable-subagents

Persistent subagents for [pi](https://github.com/earendil-works/pi). Delegate a task, keep working, and inspect or steer the child from your terminal. Reopen the same pi session to recover pending work and retrieve saved results.

Built on [`@earendil-works/pi-durable`](https://www.npmjs.com/package/@earendil-works/pi-durable). Your main conversation stays in pi; Durable manages the child conversations and their SQLite storage.

- Run tasks in the background, or wait for a child's answer in the foreground.
- Watch output, tool calls, thinking, token usage, and estimated cost in an inspector.
- Send steering messages and follow-ups without starting a new child.
- Keep transcripts and results across reloads and restarts.
- Give a child its own Git worktree when it should work separately from your checkout.

## Installation

Requires Node.js **22.19 or later**, a working pi installation, and configured model credentials. Git is required for GitHub installation and worktree isolation. Tested with Durable, Chord, and pi 1.0.0. Durable and Chord accept compatible `1.x` updates; the lockfile records the versions used for development.

### Install from GitHub

```sh
pi install git:github.com/anasalqoyyum/pi-durable-subagents
```

Pi clones the repository, installs its runtime dependencies, and registers the extension in your personal configuration. No manual clone or npm command is needed. Restart pi or run `/reload` after installation.

To install for one project instead:

```sh
pi install --local git:github.com/anasalqoyyum/pi-durable-subagents
```

Project installations load after you trust the project. To update an installed copy:

```sh
pi update git:github.com/anasalqoyyum/pi-durable-subagents
```

Pi also accepts `https://github.com/anasalqoyyum/pi-durable-subagents` as the source. `github@anasalqoyyum/pi-durable-subagents` is not a supported Pi source format.

### Install a local checkout

From a checkout of this repository:

```sh
npm ci --workspaces=false --ignore-scripts
pi install .
```

This registers the checkout as a local pi package. Keep it at that path. Local packages do not install dependencies automatically, so run the npm command first. Restart pi or run `/reload` in an existing session.

To try it without registering the package, run this from your project directory:

```sh
pi -e /absolute/path/to/pi-durable-subagents
```

To register it for one project instead of your personal configuration:

```sh
pi install --local /absolute/path/to/pi-durable-subagents
```

If you only need runtime dependencies in a deployment checkout, use this instead of the full `npm ci` command:

```sh
npm ci --workspaces=false --omit=dev --omit=peer --ignore-scripts
```

Pi supplies the host SDK, TUI, and TypeBox packages. This extension does not patch your pi installation.

## Quick start

Ask pi to delegate a bounded task:

```text
Use an Explore subagent named auth-scout to find the authentication entry
points and their tests. Run it in the background and report exact file paths.
Do not change files.
```

The child appears below the editor. You can keep working while it runs. A background result arrives as a message when the child finishes; if pi is busy, the message queues for the next turn.

Open `/agents` to see every child in the current session, or `/agents auth-scout` to inspect that child directly. To retrieve the full answer, ask pi:

```text
Get auth-scout's result and summarize the relevant files.
```

For a foreground task, ask pi to set `run_in_background` to `false`. The tool waits for that request's answer, independently of later background follow-ups on the same child. Pressing Esc while the foreground request is waiting stops that child and its queued requests; unrelated background children continue.

Prompts should include the task and constraints the child needs. Parent conversation history is off by default. Enable `inherit_context` only when needed, since history can include sensitive tool output.

## Commands and inspector

| Command                                    | Action                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `/agents`                                  | Open the full overview for this parent session.                                             |
| `/agents ID_OR_NAME`                       | Open a child's inspector.                                                                   |
| `/agents stop ID_OR_NAME`                  | Stop active work and queued requests; keep the transcript and worktree.                     |
| `/agents implement on`                     | Allow write-capable launches and model-issued continuations in the current session history. |
| `/agents implement off`                    | Restore the authorization prompt for those calls.                                           |
| `/agents model [MODEL\|reset] [--save]`    | Set the subagent model for this session, or save it for future sessions.                    |
| `/agents thinking [LEVEL\|reset] [--save]` | Set the subagent thinking level the same way.                                               |
| `/agents config`                           | Pick the subagent model and thinking level from the available models.                       |
| `/agents cleanup ID_OR_NAME EXACT_PATH`    | Remove a clean, owned, idle worktree after confirmation.                                    |

Ctrl+Alt+A also opens the overview. With an empty editor, press Down or Left to select `main`, then Up/Down to select a child and Enter to inspect it. Esc returns to the editor. Typing returns to the editor without losing the typed key. Navigation does not intercept dialogs or nonempty prompts.

Finished children remain in the compact list for four seconds. Their results and transcripts remain available in `/agents`. A child you are inspecting stays visible until you close the inspector.

Inside the inspector:

| Key                            | Action                                               |
| ------------------------------ | ---------------------------------------------------- |
| Arrows, Page Up/Down, Home/End | Scroll output.                                       |
| `m`                            | Toggle Markdown and raw text.                        |
| Enter or `s`                   | Compose a steering message.                          |
| `f`                            | Compose a follow-up, including for a finished child. |
| Enter in the composer          | Send the message.                                    |
| Esc in the composer            | Cancel the draft without closing the inspector.      |
| `x`, then `x` again            | Stop the child.                                      |
| Esc outside the composer       | Close the inspector.                                 |

A rejected message keeps your draft so you can retry. The inspector shows saved messages and current activity, including tool arguments and output. Usage totals belong to the child and are not separately included in the parent's pi totals.

The overview and inspector require terminal mode. The tools also work in SDK, print, JSON, and RPC use, subject to the authorization rules below.

## Roles

Three roles are built in:

| Role              | Intended use                                             | Tools                           |
| ----------------- | -------------------------------------------------------- | ------------------------------- |
| `Explore`         | Find files, symbols, and references.                     | `read`, `bash`                  |
| `Plan`            | Propose an implementation plan without making changes.   | `read`, `bash`                  |
| `general-purpose` | Research or carry out an authorized implementation task. | `read`, `write`, `edit`, `bash` |

The parent sees each role's description when choosing a child. It is instructed to prefer investigation roles, make implementation changes itself unless you ask for a subagent, and verify delegated work before reporting it done.

### Custom roles

Add Markdown files to either directory:

- `~/.pi/agent/agents/` for personal roles.
- `.pi/agents/` in the directory where you launch pi for project roles.

`PI_CODING_AGENT_DIR` changes the personal agent directory. Project definitions override personal definitions with the same name; both override built-ins.

For example, save this as `.pi/agents/reviewer.md`:

```markdown
---
name: reviewer
description: Review code for correctness and missing tests
tools: [read, bash]
---

Review the requested files. Report concrete issues with file paths and evidence.
Do not change files or Git state. Use bash only for read-only inspection.
```

Supported frontmatter fields are `name`, `description`, `model`, `thinking`, `tools`, and `approved`. `tools` accepts a YAML string array or a comma-separated string. Without `name`, the filename supplies it. Without `tools`, a role receives all four coding tools, so set an explicit list for investigation roles.

Unknown fields fail when the role is selected. Malformed YAML and invalid field types fail discovery. Overrides of `Explore` and `Plan` cannot include `write` or `edit`.

### Repository instructions

Children load instructions even when `inherit_context` is off. Discovery reads the personal agent directory, then each ancestor from the filesystem root through the launch directory:

- `AGENTS.md` and `CLAUDE.md`.
- `.claude/CLAUDE.md` and Markdown files under `.claude/rules/`.
- `AGENTS.override.md`, which replaces `AGENTS.md` and `CLAUDE.md` in that directory.

Symlinked copies of the same instruction file load once. Nested instruction files below the launch directory are not automatically discovered.

Rules support a `paths` glob or YAML array:

```yaml
---
paths: ['src/**/*.{ts,tsx}', 'test/**/*.ts']
---
Follow the project's TypeScript conventions in these files.
```

Globs are relative to the directory containing `.claude`. Scoped rules are supplied as instructions with their path conditions, not activated dynamically or enforced as filesystem permissions. Other Claude rule frontmatter is unsupported.

## Models and credentials

Children use pi's model registry and existing authentication, including custom endpoints and provider overrides. You do not need another credential file. Credentials are resolved at request time and are not copied into the child's database.

Model and thinking settings are selected independently, in this order:

1. Explicit `model` and `thinking` arguments on the `Agent` call.
2. The selected role's frontmatter.
3. The `/agents model` and `/agents thinking` settings, session or saved.
4. The extension's defaults: `gpt-6-luna` with `max` thinking for parents whose model ID starts with `gpt-`; otherwise the parent's model and thinking level.

A role that pins a model keeps it, since the role file is the more deliberate statement. Use `/agents model reset` to fall back to the extension default when a role has no model of its own.

The GPT default is hard-coded. If that model is unavailable for your account, specify a supported model and thinking level in the call, the role definition, or `/agents model` and `/agents thinking`. The extension reports an error rather than silently choosing a different model.

Use `provider/modelId` for an unambiguous selection. A bare exact model ID prefers the parent's provider. The selected model must be available for your credentials and support the requested thinking level. Deferred model requests are unsupported.

A child saves its model, thinking, instructions, tool list, history, and working directory at creation. Continuing it uses that saved configuration. Changing a role file does not change an existing child's tools or instructions, and neither does changing a subagent setting; only new children pick it up.

### Subagent model settings

```
/agents model                      Show the current model and the available ones
/agents model provider/modelId     Use that model for new children this session
/agents model provider/modelId --save   Also save it for future sessions
/agents model reset                Drop the setting and fall back to the role or default
/agents thinking high              Set the thinking level the same way
/agents config                     Pick model and thinking interactively
```

Session settings are stored in the session history, so they survive `/reload` and `/tree` navigation like `/agents implement on`. `--save` writes `~/.pi/agent/durable-subagents/config.json`; that file applies to every project and every future session. A saved value loads silently, and a malformed file is reported without blocking the extension. `reset` clears the session override, so a saved default applies again until you reset it with `--save` too.

The footer shows the active model setting next to the write policy when either is set.

## Permissions and safety

Children run with your operating-system permissions. Neither a tool list nor a worktree is a security sandbox.

`Explore` and `Plan` omit `write` and `edit`, but `bash` can still mutate files, read credentials, access the network, and call external services. Their read-only behavior depends on the model following instructions. A custom role with only `read` removes shell access as well.

The authorization check considers a role write-capable when it includes `write` or `edit`:

- Personal roles are treated as trusted.
- Project roles skip the prompt when their frontmatter contains `approved: true`. Review a role before approving it.
- The built-in `general-purpose` role requires authorization unless session authorization is on.

In interactive use, the prompt offers `Allow once`, `Allow for this session`, or `Deny`. Authorization is persisted in the active session history and survives reloads and reopening. Navigating with `/tree` restores the policy from the selected history. While authorization is on, the footer shows `subagents: writes allowed`.

Print and JSON modes cannot show that prompt and block calls that need approval. Authorize the session interactively beforehand, use a trusted role, or keep implementation in the parent.

Model-issued `Agent` resumes and `steer_subagent` messages use the child's saved tools and role provenance for authorization, including when the child is idle. Editing or removing a role file does not change that decision. Saved personal-role trust and project-role approval remain valid. Older children without saved provenance require approval if they retain `write` or `edit` tools.

Direct human messages from the inspector use a separate authorization path. Turning authorization off does not stop active children or revoke their tools. Stop a child to halt its work; do not rely on this setting as a permission boundary.

File writes and edits coordinate with pi's file-mutation queue. Shell commands and other processes do not, so avoid concurrent shell mutations of the same files.

## Worktree isolation

Ask pi to set `isolation: "worktree"` when a child needs a separate checkout:

```text
Use a general-purpose subagent in a worktree to make the agreed change in
src/parser.ts and add the regression test. Do not commit or merge anything.
```

The checkout starts at the parent repository's recorded HEAD commit. It does not include your uncommitted changes. Roles and instructions resolve from the launch project; the child's tools run inside the new checkout.

Results include the retained path, branch, base commit, and working-tree status. Inspect the files and run the relevant checks before accepting the work. The extension itself does not commit or merge changes.

Worktrees remain on disk until you explicitly request cleanup. Cleanup requires the exact recorded path, checks ownership and Git identity, and refuses active agents or tracked, untracked, and ignored dirty files. It keeps the branch and ownership records. There is no force-cleanup option. After cleanup, the child cannot continue unless you explicitly restore its recorded checkout.

Missing or mismatched checkouts fail rather than falling back to your main working directory.

Symlinked storage directories are supported. New ownership records use canonical paths. Existing records with equivalent noncanonical paths remain usable without rewriting them; verification still checks the owner, repository, branch, and base commit. Missing checkouts and unrelated preexisting worktrees are never adopted or silently recreated.

## Recovery and storage

State lives in `~/.pi/agent/durable-subagents/`, or `<PI_CODING_AGENT_DIR>/durable-subagents/` when overridden. Each parent session has a separate SQLite database and agent roster. Only one runtime can own a session's storage at a time.

Reopen the same pi session to recover pending work. Closing pi pauses execution; no daemon keeps children running while pi is closed. A foreground tool call lost in a crash cannot reattach its original waiter, but you can retrieve the child's saved result after reopening. New children use a persistent background conversation owner, separate from each request. Older foreground-owned conversations retain their identity and ownership; their saved per-request outcomes are retrievable without waiting for later work to finish.

If an active model run fails, accepted inputs left queued behind it are cancelled and receive stopped results and background reports. They do not automatically start more model work. Reopening also cancels already stranded queued inputs. Submit a new continuation explicitly after inspecting the failure.

Interrupted tools have different recovery behavior:

| Tool            | Recovery                                                               |
| --------------- | ---------------------------------------------------------------------- |
| `read`          | May repeat. The file may have changed.                                 |
| `write`, `edit` | Not automatically repeated. The child receives an interruption result. |
| `bash`          | Not automatically repeated, even for a read-only command.              |

A mutation may have taken effect before its result was saved. Inspect files and external effects before retrying. Normal shutdown cancels running shell processes; abrupt process termination cannot guarantee that every shell process has stopped.

Background reports include a preview, with full output available through `get_subagent_result` or the inspector. Reports are deduplicated against the parent's saved conversation, but a crash during delivery can still produce a duplicate. Delivery is not exactly once. A failed delivery attempt leaves reports pending, and later flushes retry. Failures in background observation and fault reconciliation are reported without disabling later updates.

Treat the stored transcripts as sensitive. Opting into parent history can copy tool output and other private context into child storage.

## Tool reference

These are model-callable tools, not slash commands. Names and IDs both work for targeting a child, provided the name is unique.

| Tool                        | Required arguments      | Optional arguments                                                                                          |
| --------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| `Agent`                     | `prompt`, `description` | `subagent_type`, `name`, `run_in_background`, `model`, `thinking`, `inherit_context`, `isolation`, `resume` |
| `get_subagent_result`       | `agent_id`              | `wait`, `verbose`                                                                                           |
| `steer_subagent`            | `agent_id`, `message`   | `follow_up`                                                                                                 |
| `stop_subagent`             | `agent_id`              | None                                                                                                        |
| `cleanup_subagent_worktree` | `agent_id`, `path`      | None                                                                                                        |

- `Agent` defaults to `general-purpose`, background execution, no inherited history, and no isolation. Set `resume` to continue a child with its saved configuration; omit new role, name, model, thinking, history, and isolation settings.
- `get_subagent_result` retrieves the saved answer. `wait: true` waits for the latest request. Cancelling that retrieval stops only the wait, not the child; its eventual result remains available. `verbose: true` includes saved conversation entries. Failed and stopped results are errors, not successful answers.
- `steer_subagent` delivers at the next tool-round boundary. With `follow_up: true`, it queues after the current answer. Either mode can continue an idle child.
- `stop_subagent` cancels active work and queued requests, retaining the transcript and checkout.
- `cleanup_subagent_worktree` is for explicitly authorized cleanup only. Interactive callers also receive a confirmation dialog.

Children have only the selected Durable coding tools. They do not inherit MCP, fff, codemode, or other parent extensions. Scheduling, workflows, nested delegation, and legacy `isolated` or `max_turns` arguments are unsupported. Unknown arguments fail validation rather than being ignored.

## Development

Use npm and the included lockfile:

```sh
npm ci --workspaces=false --ignore-scripts
npm run typecheck
npm run lint
npm run format:check
npm test
```

To refresh Durable and Chord within their compatible version ranges, run:

```sh
npm update @earendil-works/chord @earendil-works/pi-durable
```

Run the checks above and commit the updated lockfile after an update.

The tests cover persistence, crash recovery, cancellation, tool replay, steering, role configuration, worktree ownership, reporting, terminal UI, SDK session changes, and installed-CLI loading. They use a local faux model provider and run sequentially. The CLI test requires `pi` on your PATH. Regression tests include deliberately symlinked storage, saved-capability authorization, tree navigation, wait-only cancellation, failed queued inputs, independent foreground completion, and transient delivery and observer failures.

For automatic lint fixes and formatting:

```sh
npm run lint:fix
npm run format
```

Oxlint uses the vendored rules under `tools/oxlint/anti-slop/`. Oxfmt uses two-space indentation and a 100-column print width. See [the vendored rules' upstream notes](tools/oxlint/anti-slop/UPSTREAM.md) for their source and checksums.

The optional live check makes a billable model request through your configured pi credentials:

```sh
npm run test:live
```

It requests `DURABLE_OK` from `openai/gpt-6-luna` at `max` thinking, limits output to 512 tokens, and deletes its temporary database afterward. It is not part of `npm test`.

## License

[MIT](LICENSE). Vendored code retains its own license notices.
