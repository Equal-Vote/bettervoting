# BetterVoting

The live site can be found at https://bettervoting.com

For a local single-node Kubernetes environment, start Docker and run `./start.sh`
in Bash. On Windows, run the same command inside WSL2 with Docker Desktop WSL
integration; Windows host DNS setup is also required.
Run `./update.sh` to refresh it from the production infrastructure configuration.
Source edits appear at <https://localhost.bettervoting.dev/> as soon as they
are saved. Run `./update-app.sh` after changing dependencies or build settings.
See [the kind setup](kind/README.md) for details.

Contributions are welcome! Whether you're a Developer, Tester, or Project Manager we could use your help! Follow our [onboarding documentation](https://docs.bettervoting.com/contributions/0_contribution_guide.html) to get plugged in
