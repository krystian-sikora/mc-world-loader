# Minecraft world zip uploader

Minimal TypeScript + Bun web app. Upload a Minecraft world `.zip`, save it on disk, and run one Paper container per zip behind the hub.

The page UI lives in the `packages/mc-ui` workspace package. It returns HTML helpers and inlines its stylesheet in the document, so the app can import `mc-ui` now and extract that folder later. Open http://localhost:3000/components to see every registered component.

## Add a component

1. Create `packages/mc-ui/src/components/<name>.ts`. Export `title`, `styles`, `example()`, and the render function. Escape any text that came from a user or a file name.
2. Import that module in `packages/mc-ui/src/registry.ts` and add it to `registry`. The catalog and the inlined stylesheet pick it up from there.
3. Re-export the render function from `packages/mc-ui/src/index.ts`.
4. Add `packages/mc-ui/tests/<name>.test.ts`. Coverage requires every exported function to be called.
5. Use the new helper from `src/page.ts` when the upload page should show it.

## Run with Docker

```bash
docker compose up --build
```

Open http://localhost:3000.

1. Upload a world `.zip`
2. Click **Run** next to a saved zip
3. Join the hub and use `/server <name>`

Saved zips land in `./data/worlds/`. Each run creates `minecraft-<name>` on `minecraft_default`, registers `<name>` with Velocity and AutoStopper, and bind-mounts `/home/kuchi/game-servers/minigames/<name>/data`.

Stop leaves the container in place so AutoStopper can wake it later.

## Environment

| Variable             | Default                              | Meaning                                       |
| -------------------- | ------------------------------------ | --------------------------------------------- |
| `PORT`               | `3000`                               | HTTP port                                     |
| `HOST`               | `0.0.0.0`                            | Bind address                                  |
| `UPLOAD_DIR`         | `./data/worlds`                      | Directory for saved zips                      |
| `MAX_UPLOAD_BYTES`   | `2147483648`                         | Max zip size (2 GB)                           |
| `MC_RCON_PASSWORD`   | from homelab `.env`                  | RCON password for new Paper containers        |
| `HOST_UPLOAD_DIR`    | host path of `./data/worlds`         | Bind source for `/worlds` in Paper containers |
| `HOST_MINIGAMES_DIR` | `/home/kuchi/game-servers/minigames` | Bind source for Paper `/data`                 |

## Local Bun (optional)

World deploy needs the Docker socket and the hub mounts from `docker-compose.yml`. Prefer Docker.

## Tests

The suite covers uploads, the page, the `mc-ui` helpers, world names, hub registration, and run/stop. It talks to a fake Docker socket, so it does not start Paper or edit the live hub.

GitHub Actions runs it on every push to `main` and every pull request. Line coverage of `src/` and `packages/` has to stay at or above 98%, and every function in those folders has to be called.

```bash
npm run test:docker
```
