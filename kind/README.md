# Single-node kind environment

This runs the production Dockerfile in Kubernetes with ingress-nginx, PostgreSQL,
and Keycloak. `start.sh` refreshes the public
[Argo CD repository](https://github.com/Equal-Vote/argocd), then installs the
same app and ingress charts at the versions specified there. Production values
are applied first; files in `kind/` override the settings needed for one local
node. PostgreSQL and Keycloak image versions are read from their production
chart defaults. The app keeps production resource requests, limits, and HTTP probes.
Data is local to the kind node; the app database starts from `test-data.sql`
and the Keycloak `Dev` realm comes from `dev-realm.json`.

Prerequisites: Bash, Docker, Git, curl, tar, Python 3, OpenSSL, sudo for
one-time host setup, and free local ports 80 and 443. Allow roughly 6 GiB of
RAM for Docker. Docker must be installed, running, and accessible to your user;
the script does not install or configure Docker. On Windows, WSL2 and a Linux
distribution are separate prerequisites: Git and Docker Desktop do not guarantee
they are installed.

The launcher checks for curl, tar, Python 3, Git, and OpenSSL. If any are
missing, it lists the corresponding packages and asks before installing them
using apt, dnf, yum, pacman, zypper, or Homebrew. System installation may ask
for sudo credentials. If no supported package manager is available, install the
missing tools manually. Noninteractive runs do not install system packages
unless `INSTALL_MISSING_DEPS=1` is set. Node.js and npm do not need to be
installed on the host for this workflow; they run inside the images.
`start.sh` downloads pinned kind, kubectl, Helm, and mkcert binaries into the
ignored `.kind-tools/` directory; downloads are not currently checksum-verified.
It treats the ignored `.kind-upstream/` checkout as disposable and resets it
to the upstream main branch on each full update. When run in a terminal it adds three names
to `/etc/hosts` and asks mkcert to trust its local CA. The generated TLS key
stays in ignored `.kind-local/`.
If the setup ran without an interactive terminal, run `./setup-local-domain.sh`
in your own terminal once to add the hostnames and trust the certificate.

On Linux or macOS:

```sh
./start.sh
```

On Windows, install WSL2 with a Linux distribution and enable Docker Desktop
integration for that distribution. Open a Bash shell in that distribution,
keep the checkout in its Linux filesystem for best file watching, and run the
same `./start.sh`, `./update.sh`, and `./update-app.sh` commands there. Use
Docker Desktop's WSL 2 engine; other Docker Desktop backends may not support
bind mounts from the distribution's filesystem. Ports 80 and 443 must also be
reachable from Windows through WSL's localhost forwarding.

The `.dev` domain enforces HTTPS in browsers; local CA trust is required rather
than an HTTP fallback. WSL's `/etc/hosts` and certificate store are separate from Windows. Interactive
host setup also imports the mkcert **public** CA into the current Windows
user's root store via `certutil.exe`, when Windows interop is available. If
that step is unavailable, import `rootCA.pem` from `$(mkcert -CAROOT)` into
the Windows current-user Trusted Root Certification Authorities store; the
downloaded mkcert is at `.kind-tools/linux-<arch>/mkcert`. Never share
`rootCA-key.pem`: it can issue certificates trusted by your machine.

For Windows browsers, open Notepad **as administrator**, edit
`C:\Windows\System32\drivers\etc\hosts`, and add this line if no conflicting
entries exist:

```text
127.0.0.1 localhost.bettervoting.dev auth.localhost.bettervoting.dev prod.localhost.bettervoting.dev
```

Restart the browser if needed. Chrome and Edge typically use the Windows user
trust store; Firefox behavior depends on its version, profile and enterprise
policies, and it may require importing the public CA into its own authorities
store. Verify each browser without bypassing certificate errors. WSL's HTTPS
checks do not verify Windows DNS or Windows browser trust.

Open <https://localhost.bettervoting.dev/>. The live frontend and backend run
in kind with the checkout mounted from the host. Frontend files use HMR and
backend files restart the watch process on save. Shared TypeScript is watched
and recompiled in the same pod. Shared type changes do not regenerate the JSON
schema or API documentation automatically; run `./update-app.sh` for those.
The production Docker image is available at
<https://prod.localhost.bettervoting.dev/> for comparison. Keycloak is at
<https://auth.localhost.bettervoting.dev/> (`admin` / `admin`). The test realm
uses the existing local `web` client secret. No production data or credentials
are used.

Normal source edits appear automatically. Run `./update-app.sh` after changing
dependencies or build configuration; it rebuilds both app images. Run
`./update.sh` after a production infrastructure change; it fetches current Argo
CD values and chart versions, reapplies the local overrides, and rebuilds the
app images. To
inspect workloads, use `.kind-tools/<system>-<arch>/kubectl --context kind-bettervoting get pods -A`.
To remove the cluster and its data, use `.kind-tools/<system>-<arch>/kind delete cluster --name bettervoting`.
This does not remove hosts entries, trusted CAs, generated certificates, tools,
or cached images. Remove those separately if desired; the mkcert CA may be
shared with other projects. New clusters bind their ingress ports to loopback;
existing clusters retain their original bindings until recreated, which deletes
their data. Check Docker's published ports and firewall rules before exposing
the local services, especially because Keycloak has known development credentials.
PostgreSQL initialization and Keycloak realm import only run on a fresh
database; updates to the seed data or realm configuration are not automatically
applied to existing data.

The local environment uses a local TLS certificate, a single PostgreSQL instance for both
databases, and the repository's Keycloak test realm. These two services use
local manifests and official images at production's software versions, rather
than the production Bitnami charts and image builds. The PostgreSQL 17 seed
dump has one incompatible setting removed when loading into PostgreSQL 16.
Production uses TLS, separate PostgreSQL installations, two app replicas
across nodes, and external email and blob storage services.
