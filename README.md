# BetterVoting

The live site can be found at https://bettervoting.com

The existing Docker Compose workflow remains available with `docker compose up`;
it does not require kind or the Kubernetes setup below.

For a local single-node Kubernetes environment, start Docker and run `./start.sh`
in Bash. On Windows, use Git Bash with Docker Desktop, or run it inside WSL2
with Docker Desktop WSL integration.
Run `./update.sh` to refresh it from the production infrastructure configuration.
Source edits appear at <https://bettervoting.local/> as soon as they
are saved. Run `./update-app.sh` after changing dependencies or build settings.
See [the kind setup](kind/README.md) for details, optional phone access,
and Android USB-assisted setup.

Contributions are welcome! Whether you're a Developer, Tester, or Project Manager we could use your help! Follow our [onboarding documentation](https://docs.bettervoting.com/contributions/0_contribution_guide.html) to get plugged in
