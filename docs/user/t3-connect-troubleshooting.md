# T3 Connect troubleshooting

This guide covers existing T3 Connect hosts with a configured relay. To connect a new device, use [direct pairing](remote-access.md#pair-over-a-lan-or-private-network).

A T3 Connect connection goes through four parts, in this order:

1. **This device** reaches T3 Connect over the internet.
2. **T3 Connect** checks your sign-in and the host's link.
3. **The host's tunnel** (cloudflared on the host) carries the request to the host.
4. **PinaCode on the host** answers.

When a connection fails, open **Settings > Environments**, find the environment,
and select **Details**. The first part marked as failed is the cause. Find its
section below.

Run `pinacode connect status` on the host to check its T3 Connect address and diagnose failures. This check cannot test another device's network. For a
problem on one device, use **Details** on that device.

## The host's tunnel is offline

T3 Connect could not reach the host's tunnel. This means one of these:

- The host is asleep, turned off, or offline.
- PinaCode is not running on the host.
- The host's network blocks the tunnel. See
  [Port 7844 is blocked on the host](#port-7844-is-blocked-on-the-host).

Fix:

1. Make sure the host is awake and PinaCode runs on it.
2. On the host, run `pinacode connect status`. It names the problem on the host's side.
3. If the host was offline for a long time, T3 Connect removes its tunnel. Start
   PinaCode on the host and update it to the latest version. It gets a new tunnel.

## Port 7844 is blocked on the host

The tunnel on the host connects out to Cloudflare on port 7844, with TCP and
UDP. Both tunnel protocols (QUIC and HTTP/2) use this port. When the host's
network blocks it, the tunnel cannot start, but normal web traffic still works.
The host looks online, so this problem is easy to miss.

Common causes:

- **A Tailscale exit node on the host.** All of the host's internet traffic goes
  through the exit node, and that network blocks port 7844. Turn off the exit
  node on the host with `tailscale set --exit-node=`, or allow outbound port
  7844 on the exit node's network.
- **A VPN on the host.** Work VPNs often block unknown ports. Ask for port 7844
  to be allowed, or use a direct route instead (see below).
- **A firewall or strict network.** Allow outbound TCP and UDP port 7844.

If you cannot unblock the port, you can connect without T3 Connect. When the
host and this device are on the same Tailscale network, add the host's
Tailscale address as a direct route. See
[Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways).

## The tunnel works, but PinaCode does not answer

The host's tunnel is up, but it cannot reach PinaCode on the host. Common causes:

- PinaCode on the host stopped, crashed, or is still starting.
- PinaCode restarted on a different port, for example after an update, and the
  tunnel still points at the old port.
- The server binds only one network address with `T3CODE_HOST`. The tunnel
  sends requests to `127.0.0.1`, so the server must also listen there.

Fix: restart PinaCode on the host. For the background service, run
`pinacode service restart`. Then run `pinacode connect status` on the host.

## PinaCode on the host returned an error

The host answered but couldn't complete the request. A full disk on the host is one cause.

1. Check that the host has free disk space.
2. Restart PinaCode on the host (`pinacode service restart` for a background service).
3. If it keeps failing, copy the diagnostics from **Details** and look for the trace ID in PinaCode's log on the host.

## The T3 Connect address does not resolve or answer

The host's T3 Connect address did not resolve, refused the connection, failed a
secure (TLS) connection, or did not answer in time.

Fix:

1. Confirm the host is online and run `pinacode connect status`.
2. If only the host fails, check DNS/VPN/proxy (stale DNS caches clear in ~30 minutes).
3. If the address is missing from public DNS, wait: the host asks T3 Connect to publish it again after 5 minutes, and it can take 30 more to appear everywhere.
4. If the address no longer points to this host, re-link it: run `pinacode connect link` and restart the server.

## This device can't reach T3 Connect

If the app says **T3 Connect did not answer in time**, T3 Connect itself may be slow. Wait a few minutes while Pina Code retries.

If it keeps failing, or the app says **This device can't reach T3 Connect**, check the client device's network:

Fix:

1. Check this device's internet connection. On a captive or dead Wi-Fi network,
   the device can look online but cannot reach anything.
2. A VPN, firewall, ad blocker, or DNS filter on this device can block T3
   Connect. Turn it off for a moment to test.
3. On iPhone, Connectivity Assist in the Wi-Fi settings can break T3 Connect.
   Turn it off to test.
4. Try another network, or add a direct route to the host, such as its
   Tailscale address. See
   [Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways).

## Sign-in, account, or link problems

Check that the client and the host are signed in to the same Pina Connect account. If the host was removed from the account, link it again from the host before retrying the connection.

## The clock is off

T3 Connect signs requests with short-lived proofs. When the clock on this
device or the host is a few minutes wrong, T3 Connect rejects them. Turn on
automatic date and time on both devices, then retry.

## The host runs an older PinaCode

This app needs a newer PinaCode on the host. Update PinaCode on the host. See
[Updating PinaCode](./updating.md).

## T3 Connect returned an error

| Error                                                     | Fix                                                                                                                                                                                                   |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `environment_link_limit_exceeded` or managed tunnel limit | Remove an unused environment, then restart PinaCode on the host, or use direct pairing.                                                                                                               |
| `auth_invalid` or `invalid_bearer`                        | Use a pairing link for direct access. New T3 account sign-ins are unavailable in PinaCode.                                                                                                            |
| Expired or invalid link proof                             | Check the host's date and time, update PinaCode, then restart it.                                                                                                                                     |
| HTTP 403 without a recognized error                       | If the host requires approval for new devices, update PinaCode on this device and approve it. Otherwise check relay access, proxies, and firewall rules. Keep any Cloudflare Ray ID for a bug report. |
| HTTP 408, 429, or 5xx                                     | Wait a few minutes. PinaCode retries temporary failures on its own.                                                                                                                                   |

After you fix a permanent rejection, restart the host's server with
`pinacode service restart`. For a foreground server, stop it and run `pinacode serve` again.

If PinaCode on the host disappears when SSH closes, see
[background-service troubleshooting](./background-service.md#troubleshooting).

## Report a problem

If none of this helps, open an issue on
[GitHub](https://github.com/pingdotgg/t3code/issues). Include:

- The text from **Copy diagnostics** in the environment's **Details**.
- The output of `pinacode connect status` on the host.
- The trace ID, if one is shown.
- If the tunnel dropped earlier, the host's tunnel log, `relay-client.ndjson`
  in the logs folder (`~/.t3/userdata/logs` by default). It records when the
  tunnel connected, warned, exited, and restarted, with the tunnel token
  removed.
