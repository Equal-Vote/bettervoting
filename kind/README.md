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

Prerequisites: Bash, Docker, Git, curl, tar, Python 3, OpenSSL, administrator
access for one-time host setup, and free local ports 80 and 443. Allow roughly
6 GiB of RAM for Docker. Docker must be installed, running with Linux
containers, and accessible to your user; the script does not install or
configure Docker. On Windows, Git Bash includes the required shell utilities
and the launcher downloads Python locally.

The launcher checks for curl, tar, Python 3, Git, and OpenSSL. If any are
missing on Linux or macOS, it lists the corresponding packages and asks before
installing them using apt, dnf, yum, pacman, zypper, or Homebrew. System
installation may ask for sudo credentials. If no supported package manager is available, install the
missing tools manually. Noninteractive runs do not install system packages
unless `INSTALL_MISSING_DEPS=1` is set. Node.js and npm do not need to be
installed on the host for this workflow; they run inside the images.
`start.sh` downloads pinned kind, kubectl, Helm, and mkcert binaries into the
ignored `.kind-tools/` directory; downloads are not currently checksum-verified.
It treats the ignored `.kind-upstream/` checkout as disposable and resets it
to the upstream main branch on each full update. When run in a terminal it adds local names
to the host's hosts file and asks mkcert to trust its local CA. The generated TLS key
stays in ignored `.kind-local/`.
If the setup ran without an interactive terminal, run `./setup-local-domain.sh`
in your own terminal once to add the hostnames and trust the certificate.

On Linux or macOS:

```sh
./start.sh
```

On Windows, start Docker Desktop with Linux containers and run `./start.sh`
in Git Bash. Git Bash runs the Windows versions of the tools and does not
require a WSL distribution; Docker Desktop itself still needs a supported Linux
container backend, such as Hyper-V or WSL2. During interactive setup, approve
the Windows administrator prompt for the hosts file and the certificate trust
prompt. Run `./update.sh` and `./update-app.sh` from the same shell.
Container images normalize the startup script's line endings even if an existing
Windows checkout still has CRLF line endings.

Alternatively, install WSL2 with a Linux distribution, enable Docker Desktop
integration for it, and run those commands in its Bash shell. Keep the checkout
in the Linux filesystem for best file watching. Ports 80 and 443 must be
reachable from Windows through WSL's localhost forwarding.

The kind domains use HTTPS; local CA trust is required rather than an HTTP
fallback. In Git Bash, interactive host setup adds Windows hosts
entries and runs mkcert to install its local CA into the system and NSS browser
stores. It skips the host Java trust store, which may require administrator
access. To include Java, run `TRUST_STORES=system,nss,java ./setup-local-domain.sh`
from an appropriately privileged shell. WSL's `/etc/hosts` and
certificate store are separate from Windows. WSL interactive host setup also
imports the mkcert **public** CA into the current Windows
user's root store via `certutil.exe`, when Windows interop is available. If
that step is unavailable, import `rootCA.pem` from `$(mkcert -CAROOT)` into
the Windows current-user Trusted Root Certification Authorities store; the
downloaded mkcert is at `.kind-tools/linux-<arch>/mkcert`. Never share
`rootCA-key.pem`: it can issue certificates trusted by your machine.
On Windows, the launcher's local HTTPS checks use best-effort certificate
revocation because the local CA has no revocation service; they still verify
the certificate chain and hostname.

For WSL users, Windows browsers also need Windows host entries. Open Notepad
**as administrator**, edit
`C:\Windows\System32\drivers\etc\hosts`, and add this line if no conflicting
entries exist:

```text
127.0.0.1 bettervoting.local auth.bettervoting.local prod.bettervoting.local mail.bettervoting.local
```

Restart the browser if needed. Chrome and Edge typically use the Windows user
trust store; Firefox behavior depends on its version, profile and enterprise
policies, and it may require importing the public CA into its own authorities
store. Verify each browser without bypassing certificate errors. WSL's HTTPS
checks do not verify Windows DNS or Windows browser trust.

Open <https://bettervoting.local/>. The live frontend and backend run
in kind with the checkout mounted from the host. Frontend files use HMR and
backend files restart the watch process on save. Shared TypeScript is watched
and recompiled in the same pod. Shared type changes do not regenerate the JSON
schema or API documentation automatically; run `./update-app.sh` for those.
The live frontend does not inject election-specific social metadata; use the
production-image endpoint to test that backend behavior.
The production Docker image is available at
<https://prod.bettervoting.local/> for comparison. Keycloak is at
<https://auth.bettervoting.local/> (`admin` / `admin`). The test realm
uses the existing local `web` client secret. No production data or credentials
are used.

Mailpit is available at <https://mail.bettervoting.local/>. Its SMTP
service is available inside the cluster at `mailpit.starvote.svc.cluster.local:1025`;
the app is not configured to send to it. Messages are lost when the Mailpit
pod is replaced.

If upgrading an existing setup, rerun `./start.sh` to add the hostname and
update the certificate and ingress. Restart `./phone.sh` if it is running so
it advertises the new hostname.

### Phone access (opt-in)

Start the kind environment and run host setup first. Connect the phone and
computer to the same trusted Wi-Fi network. Find the computer's IPv4 address
on that network (on Windows, run `ipconfig` and look for the Wi-Fi IPv4
address).

#### Android USB-assisted setup

Install [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools)
and add `adb` to your PATH. Connect and unlock the phone, enable USB debugging,
and approve the debugging authorization prompt on the phone. Run in Git Bash
(or Bash on Linux or macOS):

```sh
bash ./phone-usb.sh 192.168.1.123
```

Replace the example with the computer's address. If multiple devices are
connected, set `ANDROID_SERIAL` to the desired device's serial from
`adb devices`. The script copies only the public CA certificate to the
phone's Downloads folder, opens security settings, and starts the same
foreground phone listener after you confirm. Android requires you to install
and trust the certificate yourself; follow the on-screen instructions and
press Enter in the terminal afterward. A screen lock may be required.
Delete the copied certificate from Downloads after installing it. USB is
needed for the transfer, not for Wi-Fi access after setup. On later runs,
when the CA is already trusted, use the manual listener command below.

#### Manual setup

Run in Git Bash:

```sh
./phone.sh 192.168.1.123
```

Replace the example address with your own. Keep the terminal open; Ctrl+C
stops the listener and mDNS advertisements. The listener binds only the
specified interface and forwards HTTPS to the existing loopback-only kind
ingress. Approve a Windows firewall prompt for private networks if needed.
Some Unix systems require elevated privileges to bind port 443.

On the phone, install and trust **only** the public `rootCA.pem` file whose
path the script prints. Transfer it securely, for example by USB. On Android,
look under Settings > Security > Encryption & credentials > Install a
certificate > CA certificate (names vary by device). A screen lock may be
required. If the certificate picker does not show the PEM file, rename a copy
to `rootCA.crt`. Installing a CA allows it to authenticate other sites too;
remove it when no longer needed. Never transfer or share `rootCA-key.pem`.

Open <https://bettervoting.local/> and sign in; Mailpit is at
<https://mail.bettervoting.local/>. Certificate trust is normally a one-time
setup per device, until the CA changes or is removed. Do not bypass browser
certificate errors.

Phone access exposes the app, Keycloak (including its known local admin
credentials), and Mailpit contents to the network. Only enable it on a trusted
network and stop it when finished. It downloads pinned, checksum-verified mDNS
dependencies into `.kind-tools/` only when first used.

mDNS support varies by Android version and browser. Guest Wi-Fi, client
isolation, multicast filtering, a VPN, private DNS settings, or firewall
rules can prevent discovery. `bettervoting.local`, `auth.bettervoting.local`,
and `mail.bettervoting.local` must resolve to the computer's address. If they do
not, use a network/device DNS configuration that can resolve these names, or
test on a supported network/device; entering the IP alone cannot work with
the configured HTTPS certificate and login redirects.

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
applied to existing data. The launcher adds its local redirect URLs to the
existing Keycloak `Dev` realm's `web` client without replacing other redirects.
If the local admin credentials have been changed, set `KEYCLOAK_ADMIN_USER` and
`KEYCLOAK_ADMIN_PASSWORD` when running the launcher.

The local Keycloak runs in production mode with a local cache for this
single-node environment. HTTPS terminates at the ingress and Keycloak receives
HTTP inside the cluster; its known local credentials still make it unsuitable
for production. Targeted logging can be enabled separately when debugging.
The local environment uses a local TLS certificate, a single PostgreSQL instance for both
databases, and the repository's Keycloak test realm. These two services use
local manifests and official images at production's software versions, rather
than the production Bitnami charts and image builds. The PostgreSQL 17 seed
dump has one incompatible setting removed when loading into PostgreSQL 16.
Production uses TLS, separate PostgreSQL installations, two app replicas
across nodes, and external email and blob storage services.
