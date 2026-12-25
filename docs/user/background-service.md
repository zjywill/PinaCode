# Running PinaCode in the background

Run PinaCode as a background user service on Linux, macOS, or Windows so your host stays reachable without keeping a terminal open.

## Manage the service

Install the `pinacode` CLI first ([Command line](./install.md#command-line)), then run these commands on the host machine:

| Task                                    | Command                                                               |
| --------------------------------------- | --------------------------------------------------------------------- |
| Set up access from other devices        | `pinacode up`                                                         |
| Check how other devices reach it        | `pinacode status`                                                     |
| Install and start (or repair)           | `pinacode service install`                                            |
| Check status and log path               | `pinacode service status`                                             |
| Update to a newer release               | `pinacode update`                                                     |
| Restart                                 | `pinacode service restart`                                            |
| Stop and remove from startup            | `pinacode service uninstall`                                          |
| Remove service, launcher, and downloads | `pinacode uninstall` (keeps `~/.pinacode/userdata` and `service.env`) |

- Pairing codes are never written to logs; run `pinacode pair` or `pinacode up` on the host to connect a device.
- `pinacode update` asks before restarting (pass `--yes` in scripts). Pin a version with `pinacode update 0.0.42`, switch tracks with `--channel nightly`, or downgrade with `--allow-downgrade`.

## Use the desktop app on the same computer

Only one server can use a PinaCode home at a time. If the service is already running when you open the desktop app, choose **Turn off and open**. This turns off **Settings → Environments → Local environment** and leaves the service running.

If your projects don't appear, run `pinacode pair` and add the link in **Settings → Environments**. To go back to the app's own server, run `pinacode service uninstall`, then turn **Local environment** back on.

## Local network access

New services bind to localhost only. Run `pinacode up --lan` (sets `T3CODE_LAN=true` in `service.env`) to listen on LAN and Tailscale addresses for direct desktop/mobile connections, or `pinacode up --no-lan` to disable it. Anyone on that network can reach the port (gated by pairing). `T3CODE_HOST` overrides `T3CODE_LAN`. Hosted `app.t3.codes` always uses T3 Connect.

## Configure the service environment

Add `KEY=VALUE` entries to `service.env` in your PinaCode home directory (`~/.pinacode/service.env` by default). Values are literal (quote spaces or `#`; no shell expansion) and survive installs and updates.

```dotenv
T3CODE_PORT=3773
T3CODE_HOST=127.0.0.1
```

- `PATH`, `PINACODE_HOME`, `T3_BOOT_SERVICE_UNIT`, and `T3_SERVICE_LAUNCHER_CONTEXT` cannot be overridden here.
- Run `pinacode service restart` after editing (and `chmod 600 ~/.pinacode/service.env` if it holds secrets).

## Platform support

- **Linux**: Requires systemd user services with lingering enabled so Pina Code starts at boot and survives logout.
- **macOS**: Starts at login, stops at logout. Keep the Mac logged in and awake for unattended access. If agents can't read Desktop/Documents/Downloads, grant Full Disk Access to the `pinacode` path in `~/Library/LaunchAgents/app.pinacode.client.service.plist`. That path stays the same across updates, so the grant carries over; a service installed by an older version moves to it on its next update and needs the grant once more.
- **Windows**: Runs windowless via Task Scheduler (`t3code-<domain>-<user>`) while signed in and auto-restarts on exit. Lock the screen instead of signing out for unattended access.

> Note: Signing out of T3 Connect does not stop or uninstall the background service.

## Keep the server responsive under memory pressure (Linux)

On Linux, agents run at lower priority than the server, but heavy memory use can still trigger the OOM killer. Run as your normal user:

```sh
pinacode service protect
```

It previews system changes, asks for confirmation and `sudo`, and optionally protects Tailscale and SSH too. Run `pinacode service restart` for OOM-killer protection to take effect, or `pinacode service protect --undo` to remove it.

When the host is in trouble, the sidebar (or a pill at the bottom of the thread
list on mobile) says so: **Low on memory** (this can happen before
memory runs out), **Almost out of disk space** (where PinaCode keeps its data and
worktrees), **Machine overloaded** (work waiting for a CPU), or **Disk I/O waits**
(some tasks are waiting for disk reads or writes).
A machine that is merely busy shows nothing. With several machines in trouble,
one notice covers them all. On Linux the warning names the agents using the most
memory or CPU, and you can force stop one there to free the machine for the
rest. Their threads also show a warning icon in the thread list.

You can hide the notice until the problem clears, for an hour, or until tomorrow
(on mobile, swipe the pill away to hide it until the problem clears). Hiding
lasts only on that device, and a different problem always shows. A notice hidden
until the problem clears also shows again if the problem comes back later, or if
no device was connected to that machine for a while. The thread warning icons
stay. A machine running an older PinaCode can't tell when a problem clears, so there only the timed choices are
offered and a swipe hides the pill for an hour.

## Troubleshooting

Run `pinacode service status` on the host to see the log path and health checks:

| Status                                 | Fix                                                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `linger-disabled`                      | Run `sudo loginctl enable-linger "$(id -un)"` (or `ssh -t your-server '...'`), then retry setup as your normal user. Never run PinaCode as root. |
| `linger-unavailable`                   | Check `loginctl show-user "$(id -un)" --property=Linger` and verify `systemd-logind`.                                                            |
| `user-manager-unavailable`             | Run `systemctl --user status` in a login session to verify systemd user support.                                                                 |
| `service-disabled` / `service-stopped` | Check the log and `systemctl --user status t3code.service`, then run `pinacode service install`.                                                 |
| `restart-pending`                      | Run `pinacode service restart` to switch to the newly installed version.                                                                         |

For T3 Connect issues, see [T3 Connect troubleshooting](./t3-connect-troubleshooting.md).

## Reclaim database space

PinaCode automatically prunes old internal history while keeping conversations.

To reduce database size, turn on **Settings → Labs → Delete old tool calls** on each machine. This setting is off by default. Once the database exceeds 1 GiB, PinaCode permanently removes old tool calls and reasoning after 2 days of inactivity for subagents and 30 days for other threads. Two days after compaction, it also shortens long tool inputs and outputs from before that compaction.

Messages, answers, plans, failed steps, checkpoints, rendered pages, side chats and content still visible in a live fork stay available. Turning the setting off stops future deletion. It cannot restore deleted data. The provider’s own session files stay unchanged.

PinaCode returns freed space to the disk in the background while you keep working. With 1 GiB or more to return, that takes minutes to a few hours. To get it back at once, use **Reclaim** in **Settings → Maintenance** on any client. PinaCode on that machine goes offline for a few minutes, and running agents stop. Databases from older versions never shrink on their own until you do this once.

For manually started servers (or CLI use), stop any hand-started server or desktop app and run:

```sh
pinacode doctor          # Interactive repair (auto-stops/restarts a background service)
pinacode doctor --dry-run
pinacode doctor --fix    # Non-interactive recommended repairs
```

- Needs free disk space of ~2× active data size (in `TMPDIR`/`/var/tmp` and beside the database). Large databases can take over an hour.
- `pinacode doctor` optionally offers to remove the legacy pre-0.1.0 `state.sqlite` backup only when all active projects and threads exist in the current database (`--fix` never deletes it automatically).
