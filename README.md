# Minecraft world loader

Minimal TypeScript + Bun web app. Upload a Minecraft world `.zip`, then run it as a Paper server in its own Docker container. Several servers can run at the same time, each on its own direct-connect port.

The default setup is portable: it needs Docker, but no proxy, homelab directories, or external configuration files. Features specific to the homelab Minecraft stack are opt-in plugins.

The page UI lives in the `packages/mc-ui` workspace package. It returns HTML helpers and inlines its stylesheet in the document. Open http://localhost:3000/components to see every registered component.

## Run with Docker

```bash
docker compose up --build
```

Open http://localhost:3000.

1. Upload a world `.zip`.
2. Click **Run** next to a saved zip.
3. Join the address shown on the page. `MC_ADVERTISE_HOST` is shown as the hostname and the first free port from the configured range is used.

Stopping a server leaves its container and world data in place. Running it again reuses them. Changing an image, setting, or plugin option recreates the container against the same named data volume.

Each world gets a persistent ID, server name, and direct port when first needed. Adding or removing other worlds does not rename existing servers or move their data. A server keeps its port across stop/start and container recreation.

### Data and volumes

Uploaded zips live in the `loader-data` volume at `/data/worlds`; the world registry is at `/data/state/worlds.json`. Each server’s Minecraft data lives in the named Docker volume `mc-world-loader-<world-id>`, mounted at `/data` in that server’s container. The zip is copied into the container through the Docker API, so there are no host-path bind mounts to configure.

The Docker socket is still required. The web process asks Docker to create, start, stop, and inspect the Minecraft containers.

## Optional plugins

Set `LOADER_PLUGINS` to a comma-separated list of bundled plugins. Plugins are disabled by default and their settings are only read when they are enabled.

### `homelab-hub`

Adds a server to Velocity and AutoStopper. It changes the Paper container to offline mode, joins the configured Docker network, and disables direct host-port publishing. Before a server starts, the plugin enables Velocity forwarding in that server's `paper-global.yml` using its own data volume, registers the stable server name in `velocity.toml` and the AutoStopper config, and restarts the proxy. Registrations are serialized so concurrent runs cannot overwrite each other.

Apply the homelab overlay:

```bash
docker compose -f docker-compose.yml -f docker-compose.homelab.yml up --build
```

The overlay supplies the homelab proxy file mounts and plugin environment. It is the only Compose file that knows about `/home/kuchi/...` paths, the proxy container, or the forwarding secret. Do not publish the direct Minecraft port when using a proxy that owns that port.

## Environment

| Variable            | Default                        | Meaning                                  |
| ------------------- | ------------------------------ | ---------------------------------------- |
| `PORT`              | `3000`                         | HTTP port                                |
| `HOST`              | `0.0.0.0`                      | Bind address                             |
| `UPLOAD_DIR`        | `./data/worlds`                | Directory for saved zips                 |
| `MAX_UPLOAD_BYTES`  | `2147483648`                   | Max zip size (2 GB)                      |
| `DOCKER_SOCKET`     | `/var/run/docker.sock`         | Docker daemon socket                     |
| `MINECRAFT_IMAGE`   | pinned `itzg/minecraft-server` | Paper container image                    |
| `MC_VERSION`        | `26.3`                         | Paper version                            |
| `MC_MEMORY`         | `1280M`                        | Container memory                         |
| `MC_PORT_START`     | `25565`                        | First direct-connect host port           |
| `MC_PORT_COUNT`     | `100`                          | Number of direct-connect ports available |
| `MC_ADVERTISE_HOST` | `localhost`                    | Hostname shown in the connection address |
| `LOADER_PLUGINS`    | empty                          | Enabled bundled plugins                  |

The registry is stored beside the upload directory (`state/worlds.json`).

Plugin `homelab-hub` settings:

| Variable                 | Default                          |
| ------------------------ | -------------------------------- |
| `HUB_NETWORK`            | `minecraft_default`              |
| `HUB_PROXY_CONTAINER`    | `mc-proxy`                       |
| `HUB_VELOCITY_TOML`      | `/hub/velocity.toml`             |
| `HUB_AUTOSTOPPER_CONFIG` | `/hub/autostopper.yml`           |
| `HUB_SECRET_FILE`        | `/run/secrets/forwarding.secret` |

Direct servers use online mode by default. The homelab plugin disables it because Velocity forwards authenticated players.

## Add a UI component

1. Create `packages/mc-ui/src/components/<name>.ts`. Export `title`, `styles`, `example()`, and the render function. Escape any text that came from a user or a file name.
2. Import that module in `packages/mc-ui/src/registry.ts` and add it to `registry`.
3. Re-export the render function from `packages/mc-ui/src/index.ts`.
4. Add `packages/mc-ui/tests/<name>.test.ts`.
5. Use the new helper from `src/page.ts`.

## Local Bun (optional)

```bash
bun run dev
```

This still needs a reachable Docker socket. Uploads default to `./data/worlds` and the registry to `./data/state`.

## Tests

The suite uses a fake Docker socket and temporary directories, so it does not start Paper or edit live hub configuration. It covers direct concurrent servers, stable names and ports, volume persistence, container reconciliation, file operations through Docker archives, plugin isolation, Velocity/AutoStopper registration, uploads, and the UI.

```bash
bun run test
npm run test:docker
```

GitHub Actions runs it for pull requests and pushes to `main`. Line coverage of `src/` and `packages/` must stay at or above 98%, and every function in those folders must be called.
