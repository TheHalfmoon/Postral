# Postral on Ubuntu x86-64

This private engineering archive contains a debug CLI and an optional personal web server. Both target the GNU Linux runtime and were exercised on Ubuntu in WSL2. There is no Linux desktop GUI in this package. Use synthetic text. Schedules create local simulation records only. The profiles and database snapshots are unencrypted.

Extract into an empty local directory and open the Postral folder. The CLI needs an existing private parent directory. Use a separate profile for the server. In Bash, the following creates a disposable working directory under the system temporary directory. No subscription or browser account is needed.

```bash
umask 077
work=$(mktemp -d)
printf '%s\n' '{"op":"brand","name":"Example"}' | ./postral --db "$work/local.db" json
./postral --db "$work/local.db" snapshot
./postral --db "$work/local.db" backup "$work/copy.db"
./postral restore "$work/copy.db" "$work/held.db"
./postral --db "$work/held.db" verify
```

For the optional web studio, use a random 32-byte secret encoded as 64 hex digits from a trusted password manager. The token covers every brand in the profile. Enter it at the prompt and then in the local browser page. Use an isolated machine. Access from another device and network port forwarding are unsupported. Stop with Ctrl+C.

```bash
(
  umask 077
  export POSTRAL_SERVER_HOME=$(mktemp -d)
  export POSTRAL_SERVER_PORT=3737
  read -rsp 'Personal token ' POSTRAL_SERVER_TOKEN
  echo
  export POSTRAL_SERVER_TOKEN
  ./postral-personal
)
```

Open http://127.0.0.1:3737/ locally. The browser workflow was checked in Edge on Windows. The WSL2 tests covered the native HTTP API and worker. The examples use temporary directories that may disappear after reboot. See docs/local-api.md and docs/personal-server.md for the interface and limitations. Replace the Windows executable paths with the corresponding files in this folder.

To rebuild, use the source archive and run bash tools/linux-check.sh from the repository root with Rust, Cargo, build-essential and Node 22 installed. Use a new POSTRAL_LINUX_STAGE directory path to request staged binaries. The script uses a separate Cargo target directory. Rust 1.97.1 and Node 22.22.1 were used here. See evidence/P21 for the observed results.
