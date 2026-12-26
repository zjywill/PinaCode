# Working with threads

Use a new thread for a separate task. Choose **New worktree** when its code changes
need a separate branch and working directory. Threads in the same checkout share its
branch, so Pina Code refuses a branch switch there while one of them is working.

## Resize or hide the sidebar

On web and desktop, drag the sidebar's right edge to resize it. Continue left past its minimum
width to preview hiding it, then release to keep it hidden. Dragging back right before releasing
shows it again and continues resizing.

Move the mouse to the middle of the left window edge to find a handle. Drag it right or click
it to show the sidebar again. Dragging back to the edge before releasing hides the preview
and leaves it hidden. The sidebar toggle and shortcut still keep it open.

## Filter the thread list

On web and desktop, open **Projects** beside Search. If you have multiple environments, expand **All environments** and uncheck the ones you want to hide. This also hides their drafts and search results. Check **All environments** to show everything again.

The app remembers your choices on this device. New environments appear by default. If you hide the last environment that contains your selected project, the filter switches to **All projects**. If you uncheck every environment, the app remembers the project and restores it when you select an environment that contains it.

## Start a thread

On web and desktop, **New thread** opens the project picker when you have more than one
open project in the default or project-grouped sidebar. Archived projects don't count. **Shift-click** to start in
the current project, or use a project's own new-thread action. A new thread carries
your model and mode selections, unless the destination project has its own model default.
Its branch and workspace mode come from your configured defaults. To continue in
an existing worktree, use **New thread in this worktree** from the branch toolbar.
While the sidebar is filtered to one project, the sidebar's **New thread** button
starts the thread in that project instead of asking which project to use.

On mobile, **New thread** starts in the current thread's project, or else in the
project the thread list is filtered to, or else in the last project you opened
or chose on that device. If none is available, the project picker opens. Turn
off **Settings → General → Use last project** to choose a project every time.
When you pick a project that is on more than one machine, the thread starts on
a connected one if any is connected.

When you change a new thread's project, PinaCode stays in the current environment
if that project exists there. Otherwise it selects an environment that has it.

### Start without a project

A thread does not need a project. To start one without a project, click **or
start without a project** under a new thread's heading, pick **No project** from
the project menu in that heading or from **New thread in...** in the command
palette, or press `mod+alt+n`. On mobile, pick **No project** from the project
list. It starts on your current machine; before sending, pick another machine
from the machine menu to move it there. To move a draft into a project, pick the
project in the heading.

Each thread without a project works in its own folder under `~/.pinacode/scratch` (the
`scratch` folder of your PinaCode data directory), named after its date, the first words
of its first message, and a short id, like
`2026-09-25-convert-these-pngs-to-webp-a1b2c3d4`. Deleting a thread keeps its
folder, so the files the agent wrote stay until you delete them. Branch, worktree, and diff controls stay hidden because
these folders are not Git repositories. This is unavailable when the data
directory itself sits inside a Git checkout.

When the work grows into something real, pick **Turn into project** from the
thread's menu. The thread's folder becomes a project where it is, so nothing
moves and the agent keeps working in the same place. Other threads in that folder
move with it. Rename the project in its settings, and use **Initialize Git** to
get branch and diff controls.

### Start in the background

In a desktop browser or the desktop app, press `Cmd+Enter` on macOS or `Ctrl+Enter`
on Windows and Linux to start a new thread and immediately open another draft. The
next draft keeps the workspace mode and base branch you selected. With **New
worktree**, each background submission creates its own worktree.

To send the same prompt to several models on web or desktop, **Shift-click** models
in a new thread's model picker to add or remove them. A regular click returns to a
single model. Choose a base branch and send. Each selection starts a separate thread
and worktree while you stay in the new thread composer. This requires a Git project.

## Move a thread on the same machine

Choose **Move to project…** from an idle thread's menu or the command palette. The thread keeps its conversation and link. The next message runs in the destination project folder. Files stay in the folder where you left them.

If a turn fails because its workspace folder is missing, PinaCode pauses sending and shows recovery options at the end of the conversation. If you restore the folder yourself, use **Check again** to re-enable sending.

- **Change project folder** opens the folder picker on the thread's machine. Threads that use the project folder pick up the new path. For a thread in a missing worktree, **Choose folder** changes that thread's workspace.
- **Continue without project** moves only this thread to an empty folder managed by PinaCode. Use **Move to project…** when you want to attach it to a project again.

## Ask Pina about your threads

Open **Pina** at the top of the thread list and ask “Which threads need my input?”
Pina can look across projects on the connected environment, read a conversation,
and send it a follow-up. To refer to a specific thread, type `@` in Pina's composer
and choose the thread. You can also choose **New thread in…** for a project and
describe what Pina should start there.
With a hardware keyboard,
press `Cmd+Option+P` on macOS or iOS, or `Ctrl+Alt+P` on Windows, Linux or Android.

Try “Tell this thread to add a regression test.” Pina links to the destination
and reports whether the message started a turn, reached the running agent, or
was queued. Pina starts with the environment’s default access mode. If a thread
requires higher access, follow its link to send the message there, or change
Pina’s access mode in the composer before asking it to send again.

Ask Pina to schedule recurring work, such as “Check the Storefront service logs
every hour and report errors.” Pina creates the schedule in the named project.
For work without a project, Pina schedules it in Scratch.

Send `/clear` in Pina to start a fresh session. When other conversations are
available, use the menu beside **Pina** to switch to them or restore an archived
conversation. Tasks report back to the conversation that sent them. Connect your
phone and desktop to the same environment to open the same conversations on both
devices.

To start a batch, give Pina the issues in one project and say what each must pass.
Pina links the project coordinator. Ask Pina how the batch is doing to see each
issue's progress, decisions you need to make, and links to its work. Give Pina any
additional requirements for the same batch and it sends them to the original coordinator.

To start from a repository link, give Pina the URL, the environment to use, and
the task. Pina opens a thread in a matching project or clones and registers the
repository first. If setup fails, retry with the same link to continue.

Paste a GitHub PR link into Pina to see the current commit, failed or pending CI
checks, and their source links. You can ask Pina to send a failure to a project
thread for repair after reviewing the results.

An external assistant connected through environment MCP can send a message with
`pinacode_pina_send` when its sign-in has permission to operate threads. Its replies
and follow-ups use the same Pina conversation. Open the returned link or find the
conversation by the assistant's name in Pina's menu. If the response is still running,
the assistant can wait for the returned run and then read the conversation.

## Coordinate independent agents

Ask your main agent to assign each issue to an independent PinaCode session, use a
separate worktree for each, and review their changes until all issues pass. This
requires a Git project on the coordinator's environment. If you have not chosen a
provider and model, the coordinator asks once for the batch; you can choose to
inherit its settings or use other available models.

Each independent session can be opened from your thread list. When its work finishes, the
coordinator wakes automatically to inspect the diff and tests. Requested fixes go
back to the same session, preserving its worktree, provider and conversation;
completion wakes the coordinator for another review. Questions or approvals still
need an answer. Stopping the coordinator stops its delegated work.

For ongoing PR follow-up, ask the coordinator to “keep these issues moving until
their PRs are ready to merge.” You can add more issues later without restarting
earlier sessions. The coordinator checks review feedback, CI and conflicts, then
returns repairs to the original session. No project-level skill installation is needed.

“Awaiting coordinator acceptance” means checks, platform-valid approvals and merge
restrictions pass for the current head, with no unresolved blocking feedback.
The coordinator still needs to accept the implementation. An agent's own review or
a bot comment is not a formal approval. Approval validity follows the repository's
rules; a new commit does not invalidate an approval that the platform retains.
New commits and blockers trigger another check; this workflow never merges a PR for you.

The coordinator's task counts and each independent session's progress reflect this
follow-up. Collapsing the list, changing threads or asking for a progress report does
not stop monitoring. Ask to stop a specific PR when you want to end its follow-up;
merged and closed PRs end automatically. If monitoring pauses or cannot read the
host, resolve the reported cause and ask the coordinator to resume the original
follow-up. Monitoring needs the environment server running and valid host access;
unfinished registrations survive a server restart.

## Pin and reorder threads

Pin a thread from its menu to keep it above your active work.

On web and desktop, unpinning, settling, snoozing, and archiving a thread each show
a notification with **Undo** for five seconds. Undo restores the thread's previous
state, including its pinned position, and reopens an archived thread you were
viewing. Discarding an unsent draft from the sidebar works the same way: Undo brings
back its text and attachments. `mod+z` triggers the most recent Undo, even from the composer; see
[Keybindings](./keybindings.md#commands-with-special-behavior).

On web and desktop, you can also drag files from your computer onto any thread row:
the thread opens and the files are attached in its composer, ready for
your next message. The same per-message file limits apply as when attaching
files directly; see [Attach files](./composer.md#attach-files).

On web and desktop, the pin button appears when you hover over or focus a thread card.
On web and desktop, pinning or unpinning a thread keeps the sidebar at your current
scroll position instead of following the thread to its new place in the list.

Pinning does not prevent automatic settlement. Settling a thread removes its pin.

On web and desktop, drag a thread between sections to change its state. Drag a thread up into
the pinned section to pin it at the spot you drop it; drag a pinned thread down into the active
list to unpin it. Dragging a thread onto the **Settled** header settles it, and dragging a settled
thread into the active list un-settles it. A snoozed thread can be dragged out of the snoozed
shelf, which wakes it, but threads cannot be dragged into the shelf because snoozing needs a wake
time. Dragging a pinned thread out of the pinned section does not ask for unpin confirmation.
Pinned and active boundary labels appear only while dragging, without moving the rows. The
other rows slide aside to show where the thread will land. When you cross into another section,
the dragged thread shows the action the drop performs, with its icon: **Pin**, **Unpin**,
**Settle**, **Un-settle**, or **Wake**. Its status and hover actions hide during the drag. A pinned
thread keeps its pin only while it stays in the pinned section; once it leaves, the badge takes
over. Reordering within the same section shows no badge. When there are no pins, drag to the top
edge to pin a thread. Section labels stay readable for the whole drag, and the section the
thread is over takes the accent color. Section labels also
identify empty sections and a collapsed settled shelf.

Drag within the pinned or active section to change its order. Other rows slide aside to show the
spot where the thread will land. Drops into either section keep the position you choose. On
mobile, open a thread's menu and choose **Arrange threads**. Drag a handle within or between
**Pinned** and **Active** to reorder, pin, or unpin. Drop onto the **Settled** divider to
settle a thread. The dragged card shows the action before you release it. Expand **Snoozed**
or **Settled** to drag a parked thread back into either live section. Each drop saves; close the sheet to return to the thread list.
**Move up** and **Move down** are also available in the thread menu. The server
saves the order, so it survives a refresh and appears on your other connected devices.

On web and desktop, the list also animates section changes made with thread actions such as
**Pin**, **Settle**, and **Snooze**. These transitions respect your system's reduced-motion
preference. While dragging, rows follow the insertion gap without replaying a second transition
after the drop.

New threads appear above the active threads you have arranged. Settling clears a thread's active
position, so using **Un-settle** returns it to the top. Pinning and snoozing preserve its active
position until you move it again. Thread activity does not change the order. The settled shelf
continues to use settlement time.

If dragging is unavailable for one environment, update the PinaCode server running in that
environment. Pinned and active reordering require server support. Threads from older servers keep
their default order until the server is updated.

To generate a fresh title from the conversation, open a thread's menu and choose
**Regenerate title**. The action is unavailable while title generation is in progress
or when the connected environment needs a server update.

To change how titles are written, add **Thread title instructions** in **Settings → Threads →
Text generation**, under Advanced, such as a length limit or an identifier to put first. They apply to new and
regenerated titles. Select a project to give it its own instructions.

Agents connected through PinaCode can use the same server-owned metadata workflow to
rename a thread, regenerate its title, or link and unlink a pull request. These changes
appear on web, desktop, and mobile without requiring the originating browser to remain
open.

### Fold working threads (beta)

Threads that are working or waiting on work they will resume from move into a collapsed
**Working** section below the active list.
That includes subagents, watched pull requests with checks still running, Claude monitors and
`sleep` timers, and background commands or other monitors the agent says it is waiting on. A dev server or other process an agent leaves running does not keep a thread
there. A thread returns to the top of the active list when it finishes, fails, or needs an approval or
answer. The Working section lists the thread you last sent work to first. Pinned threads stay in
the pinned section.

This is on by default. Turn it off with **Settings → General → Working section** on web and desktop,
or **Settings → General → Working section** on iOS and Android. Each device keeps its own
choice.

While this is on, the active list is ordered by when each thread last came back to you, so you
cannot drag or move threads within it. Your saved order returns when you turn it off.

### Thread groups (beta)

Enable **Settings → Labs → Thread groups** for each machine. The setting belongs to the machine, so web, desktop, and mobile all follow it. A group keeps threads with a shared goal together in the sidebar. Its threads can be in different projects and on different machines.

**Add to group** and **Move to group** hide a group once all its threads are settled. Reopen a thread to list the group again. Typing a listed group's name joins it. Typing a settled group's name creates a separate group.

- **Add threads** (web/desktop): Open a thread's sidebar menu and choose **Add to group…**. When the menu has more organize actions, it is under **Organize**. In the dialog, pick a group, or type a name and click **Create group**. **Remove from group** takes a thread out.
- **Add threads** (mobile): Long press a thread and open **More** (iOS) or **More → Organize** (Android). **Add to group** lists the groups to join and **New group…**, which asks for a name. When there is no group to join, **Add to group…** asks for a name right away. For a thread already in a group, **More → Group** (iOS) lists the other groups, **New group…**, and **Remove from group**; on Android, **Move to group** and **Remove from group** show.
- **Add several threads** (web/desktop): Select the threads and right-click one of them. Choose **Add to group**, then pick a group or **New group…**. When there is no group to join, **Add to group…** opens the same dialog. In both menus, **Add** becomes **Move** when the thread, or any selected thread, is already in a group.
- **Start a thread in a group**: Choose **New thread in group** in the group's **⋯** menu. It opens a draft that joins the group when you send it. When the group's threads are in more than one project or on more than one machine, pick where the thread starts. The draft is separate from the project's normal new-thread draft.
- **Drag** (web/desktop): In **Pinned** and **Active**, drop a thread on a group's heading or between its threads to add it. Drag a thread out of the group to remove it. Drag the heading to move the whole group. In **Active**, groups list above ungrouped threads.
- **Threads an agent starts**: When a thread starts another thread, the new thread joins its group. If the first thread has no group, both join a new group named after it. This also applies to a thread started on a linked machine when both machines have the setting on. A fork joins the group of the thread you forked, and a thread with no group joins a new group with its first fork. Subagents, side chats, delegated tasks, and workflow steps do not join groups, and a thread one of them starts gets no new group. A thread you take out of a group stays out. If you take the first thread out, the next thread it starts joins a new group with it.
- **Ask an agent**: Agents can read each thread's group and add or remove threads, on this machine and on linked machines. Ask one to organize your threads, or schedule a task that keeps them organized. Agents can also choose an icon for a group.
- **What each row shows**: On web and desktop, grouped rows follow your sidebar row settings and show the provider icon without the model name. On mobile, rows show only the details that differ between the group's threads.
- **Collapse a group**: Click or tap its heading. Groups in **Snoozed** and **Settled** start collapsed. On web and desktop, a collapsed group shows its most urgent thread status in place of the count. Mobile shows a status dot. Working and waiting threads take priority over unread results. The thread you have open stays visible. Each device remembers which groups you opened or closed.
- **Act on the group**: Right-click the group's heading or open its **⋯** menu (web/desktop), or long press the heading or tap its **⋯** (mobile). It ungroups the group's threads, or opens **Edit group** to change its name and icon. Pin, settle, reopen, snooze, and wake act on the threads under that heading. **Unpin group** in **Pinned** unpins every pinned thread in the group, also threads in other projects and snoozed threads. Snoozed threads stay snoozed. A group with threads in more than one section has a heading in each. Each thread still has its own menu and hover controls. **Settled** lists a large group one page at a time: a count such as **10+** means more of the group's settled threads are below **Show more**.
- **Order**: A group stays in place while its threads run, ask for input, or finish, also with the **Working** section on. The first thread in the group lists first, and new threads join below the others. Snoozed and settled threads stay in their sections.

While the setting is off for a machine, its threads list as normal threads on every device, and its agents cannot see or change groups. The threads keep their groups, which show again when you turn the setting on. A group with threads on several machines shows only the threads from machines that have it on.

Mobile cannot drag threads or add several selected threads to a group; use web or desktop for those. Threads on a machine with an older server cannot join a group until you update it. Rename and ungroup do not reach archived threads, or older settled threads this device has not loaded.

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** on web, desktop, or mobile (per device) to group active threads into collapsible project folders. Pinned threads stay above; Snoozed and Settled stay below. In this mode, the Working section and active thread reordering are disabled (dragging a thread onto the composer on web/desktop still works). On web and desktop, drop a thread on another project's folder to open **Move to project…** with that project first.

On web and desktop, set **Settings → General → Project order** to **Manual**, then drag a project heading onto another heading to move the folder and its threads. Pinned projects stay above unpinned projects.

## Settle, snooze, and archive

| Action      | When to use          | Effect                                                                                                                                         |
| ----------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Settle**  | Task is done for now | Moves to **Settled**; stays searchable; any new message reactivates it. Closes idle terminals (and stops actions with `stopOnSettle: true`).   |
| **Snooze**  | Defer until later    | Hides until wake time (thread keeps working in the background). Wakes early on approvals, questions, errors, or new messages.                  |
| **Archive** | Out of the way       | Leaves sidebar and search; lives in **Settings → Archive**. Refuses new messages (including from agents and scheduled tasks) until unarchived. |

> Tip: If a scheduled task targets a thread, settle it instead of archiving—archiving causes scheduled runs to fail.

### Settlement rules and hooks

- **Automatic settlement** runs even while your apps are closed. By default, the server settles a thread after 7 days of inactivity or when [its PR](#link-a-pull-request) merges or closes. Active work, pending questions or approvals, and background work the agent is waiting for block automatic settlement. Configure rules in **Settings → Threads** (per environment or **All environments**), including **Keep threads with a PR**. When an agent merges a PR or is woken by its merge or close, it can keep the thread open if work or a question for you is left.
- **Per-thread override**: Click the thread's title above the chat → **Auto-settle behavior → Never** to exempt a single thread.
- **Drag-to-settle** (web/desktop): Press and drag down/up from a thread's **Settle**, **Un-settle**, or **Wake** button to act on a contiguous range (`Esc` cancels).
- **Offline settle/snooze**: Queues locally (**Pending** / **Waiting to sync**) and syncs on reconnect; remote changes take precedence if the thread changed in the meantime.
- **Worktree cleanup on settle**: Enable **Run in the thread's worktree when the thread settles** on a project action (or `"runOnSettle": true` in `t3.json`), e.g. `cargo clean`, to reclaim disk space automatically in worktree threads.

![Dragging down from one thread's Settle button selects the threads below it; releasing settles all of them and the Settled count goes up](./images/drag-to-settle.webp)

### Snooze options

Customize presets in **Settings → Threads → Snooze options** (durations like `3 hours` or times like `9:00 PM tomorrow`), or pick **Snooze → Custom…** for an exact date/time or duration. **Snooze → Indefinitely** keeps a thread snoozed until you wake it (it still wakes early on approvals, questions, errors, or new messages). Choose **Wake thread** to bring a thread back early.

## Link a pull request

The server automatically links open PRs matching an unsettled thread's branch. On web/desktop, right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread** to override it.

Merging or closing a PR can settle the thread if you opened it there, checked it out there, or linked it yourself. This also applies to other PRs in the same stack. While any linked PR is open, merging or closing another PR cannot settle the thread.

An agent can also designate a PR for review when it launches a dedicated thread. That PR can settle the review thread even in a separate worktree. A fork keeps the PR link but loses the review designation. Asking for a review in an existing thread or having the agent link a PR for context doesn’t give it that designation.

## Find and reference work

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, PR, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy reference**: Copies the linked PR URL if one exists, otherwise a thread link that pastes into any composer as a thread chip. Use **Copy link** in the thread menu (or **Copy thread** on mobile) to force a thread link, or **Copy other → Thread ID** for scripts and the `pinacode` CLI.

On web and desktop, a subagent, a side chat, and a
[thread on a linked machine](remote-access.md#read-a-linked-machines-threads)
all open the same way. Click one to open it as a tab in the right panel, so the
thread you are in stays in view. Hold ⌘ (Ctrl on Windows and Linux) while you
click, or middle-click, to open it in the main view instead. With the keyboard,
Enter and ⌘/Ctrl + Enter do the same. Right-click for **Open in side panel** and
**Open in main view**.

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**—or enable defaults in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**). If the provider refuses a scheduled resume without giving a new reset time, PinaCode retries after 2, 5, and 15 minutes. Choose **Cancel auto-resume** or stop the thread to cancel the next retry.
- **Subagents**: Follow delegated work in the conversation or tap the agent count beside the collapsed work duration on mobile. On web and desktop, you can also use **Lineage** or the right panel's **Subagents** tab. With proactive panels enabled, the tab opens automatically when a new subagent starts. After you dismiss it, it stays closed until another subagent starts or you reopen it. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only. Message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Customize thread details**: Right-click the thread details card or open **Settings → Appearance → Thread details** to show or hide rows. [Git actions](./source-control.md#show-git-actions) is hidden by default on web and desktop.

To make the main view the place a plain click opens them, set **Settings → Chat →
Open subagents and side chats in** to **Main view**. The modifier then opens
the side panel.

From a tab, **Open in main view** at the top of the tab, or in the tab's
right-click menu, moves it to the main view. The bottom of the view depends on
the thread: a side chat or a subagent you delegated has a composer, a subagent
the agent started is read-only, and a thread on a linked machine is read-only
with **Connect to interact**.

Other thread links open in the main view as before.

On mobile these threads open in the inspector on layouts that have one, where
Maximize fills the screen, and full screen everywhere else.

## Pop a thread out into its own window (beta)

In the desktop app, enable **Settings → Labs → Thread pop-out windows**. Then choose **Pop out into window** from the thread's title menu, its right-click menu in the sidebar, or the command palette. You can also bind a key to `thread.popout`. The thread opens in its own window, so you can keep it on another screen while you work in the main window.

- A pop-out shows one thread with its thread details, terminal, and right panel. Files, diffs, pull requests, and commands you open or run there stay in that window. It has no thread list.
- To bring a thread back, choose **Return to main window** from the pop-out's title menu, or **Bring back here** in the main window. Closing the pop-out also returns the thread, and leaves the main window where it is. A running turn and open terminals continue.
- When you follow a link to another thread from a pop-out, its own window comes forward if it has one. Otherwise, the thread opens in the main window. A quote takes you to the quoted text in the window that shows it.
- New threads, Settings, and the command palette open in the main window. The pop-out stays open.
- A browser tab that the desktop app hosts stays in the main window. Its tab in the pop-out offers **Return to main window to view browser**. Side chats and other threads opened as right-panel tabs show again when the thread returns.
- Pop-outs close with the main window.

## Side chats

A side chat lets you ask a question about a thread without adding to it. It starts
with what the thread knows, and the thread keeps working while you ask.

On web and desktop, start a message with `/side` or `/btw`, then your question.
You can also choose **Side chat** from the **+** menu in the right panel. The side
chat opens as a tab there, with its own composer. Side chats do not show in the
sidebar. Find one again under **Side chats** in thread details, where it opens
[like a subagent does](#open-a-thread-beside-the-one-you-are-in).

To ask about a passage, select text in an assistant message and choose
**Ask in side chat**. Review the quoted text in the side chat composer before sending.

A side chat works in the same folder as the thread and starts with the permissions,
model, and reasoning level shown in the thread's composer, including for its first
reply. Change them for an individual side chat in its composer. Later changes to the
parent do not change existing side chats.

To use what you learned, choose **Add to chat** at the top of the side chat, or type
`@` and a word from its title in the thread's composer. The thread's message gets a
link to the side chat, and the agent reads as much of it as it needs. This works
while the thread is busy, once you have sent a message in the side chat. An agent on
an external OpenCode server cannot read the link, so put the details in your message
instead.

Closing a side chat you never sent a message in deletes it. To delete one you used,
choose **Delete** at the top of the side chat. Deleting a thread also deletes its
side chats. Archiving a thread also archives its side chats and stops their work, and
unarchiving the thread brings them back.

On mobile, a thread lists its side chats above the composer. Tap one to open it and
answer its questions.

## Snooze until later

To change the choices in the snooze menu, open **Settings → Threads → Snooze options**.
Each option is a duration, such as 3 hours, or a time on a day, such as 9:00 PM
tomorrow. A weekday means the next one after today. Menus list the options soonest
first and hide a today option after its time passes. Saved with **All environments**
selected, the options apply to every connected environment, and the mobile app uses them too.

Choose **Snooze → Custom…** from a thread's menu to pick a date and time in your
local time zone, or a duration in minutes, hours, or days. Durations start when
you confirm; one day means 24 hours. On web and desktop, you can also snooze
several selected threads together. Choose **Wake thread** to bring a thread back early.

A snoozed thread keeps working and stays hidden until its wake time, even while
its agent wakes itself for background work. It comes back early for an approval,
a new question, a failed run, or a message or answer you send. You can snooze an existing
question and answer when the thread wakes; the question stays unanswered.
