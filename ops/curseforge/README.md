# AMBER CurseForge relay for Linux and Nginx

The service listens only on /run/amber-curseforge/relay.sock. Nginx terminates HTTPS and connects through a dedicated local group. Use Node 24, systemd with encrypted credential support, and Nginx with ngx_http_realip_module. Install the reviewed repository checkout as root-owned read-only code. The service uses the existing metadata and CDN adapters.

- Provision a dedicated amber-curseforge system account and amber-cf-ingress group. The relay process and the selected Nginx worker account need the socket group. Keep membership limited to those accounts, and verify it in the running workers. The systemd unit creates the runtime directory with mode 0750. The service sets the socket to 0660.
- Install the unit and root-owned config.example.json as /etc/amber-curseforge/config.json, readable by the relay account. The example is disabled. Keep the production credential drop-in and public location detached during the local preflight.
- Add nginx.locations.conf only inside the reviewed HTTPS vhost. It strips client-supplied headers and sets X-Amber-Ingress-Peer from the original Nginx socket peer. The only other forwarded request fields are the canonical host and Range. Keep the socket inaccessible to other local services. Disable caches and compression on the route at any additional ingress layer.
- Validate the vhost with nginx -t. Verify the effective location and original peer semantics. $realip_remote_addr is the raw peer even when the real-IP module rewrites $remote_addr. Behind a CDN or other shared proxy it identifies that proxy. Do not approve a shared proxy's IP as a substitute for an authorized end client.

For the initially disabled preflight, run the following on a designated test or deployment host. These checks use no credential or upstream request.

```sh
/usr/bin/node /opt/amber-curseforge/prototype/worker/curseforge-production180.mjs \
  --check-config /etc/amber-curseforge/config.json
sudo systemd-analyze verify amber-curseforge.service
sudo nginx -t
# After starting just the disabled service on the authorized host:
sudo stat -c '%a %U %G' /run/amber-curseforge /run/amber-curseforge/relay.sock
sudo curl --unix-socket /run/amber-curseforge/relay.sock -i \
  'http://localhost/api/curseforge/v1/categories?gameId=432'
```

Expect CURSEFORGE_RELAY_DISABLED, directory mode 750, socket mode 660 and HTTP 503. Run the focused test on a developer system from the repository root with node --test prototype/tests/curseforge-production180.test.mjs. The test communicates through local IPC and supplies an in-memory upstream fixture.

## Enablement inputs

- publicBase is the approved canonical HTTPS address ending in /api/curseforge/v1/.
- authorization.mode is approved-direct-peer-ip only when the approved policy identifies audiences by the direct ingress IP. authorization.reference is a non-secret reference to the approved scope. Each entry in authorization.audiences supplies an id, a region label from the approved policy and exact sourceAddresses. Multiple approved addresses for an audience share its limit. Static labels describe the approved mapping, with no IP geolocation inference. If the assignment requires authenticated identity or platform-backed geolocation, keep the service disabled until an approved authenticated ingress adapter is implemented.
- limits.perMinute and limits.perAudience are the approved limits in the existing request cost units. The current adapter caps these at 60 and 12 respectively and uses a single relay instance.
- Only after the policy is complete, install the credential drop-in. The custodian provisions a dedicated production credential with ID amber-curseforge-production via the systemd encrypted credential store. The drop-in binds the ID to the encrypted file on that host. The service reads only this credential from CREDENTIALS_DIRECTORY when enabled.

To activate after approval, validate the populated config, load the production credential drop-in, set enabled to true, restart the service, and enable only the reviewed HTTPS location. The existing release probe and both installed-edition acceptance paths are in [CurseForge release access](../../docs/CURSEFORGE-ACCESS.md). For immediate stop, stop amber-curseforge.service and withdraw the location. Disable the config before a later restart.
