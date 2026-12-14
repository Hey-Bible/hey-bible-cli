<p align="center">
  <img alt="Hey Bible" src="assets/og-image.png" width="1200" />
</p>

# @hey-bible/cli

> Give your terminal — and your AI agents — access to the Bible.

The Hey Bible command-line interface. A thin, scriptable wrapper over the
[`@hey-bible/client`](https://www.npmjs.com/package/@hey-bible/client) SDK that
lets you look up Scripture, browse translations, and read your saved Hey Bible
data straight from the shell. Every command supports `--json`, so it doubles as
a clean, structured **gateway for AI agents**.

Part of the Hey Bible developer platform — alongside the
[REST API](https://docs.heybible.app), the
[`@hey-bible/mcp`](https://www.npmjs.com/package/@hey-bible/mcp) server, and the
[`@hey-bible/client`](https://www.npmjs.com/package/@hey-bible/client) SDK.

## Installation

```bash
npm install -g @hey-bible/cli
```

Or run it on demand with `npx` (no install required):

```bash
npx -y @hey-bible/cli search John 3
```

## Configuration

Set your Hey Bible API key as an environment variable:

```bash
export HEY_BIBLE_API_KEY=your_api_key_here
```

You can also pass it per-command with `--api-key`. Get your key from
[Hey Bible](https://heybible.app) under **Account > API Keys**.

| Variable | Description |
|----------|-------------|
| `HEY_BIBLE_API_KEY` | Your API key (required). |
| `HEY_BIBLE_API_URL` | Override the API base URL (defaults to `https://api.heybible.app`). |

## Quick start

```bash
# Look up a verse range
hey-bible search John 3 --start-verse 16 --end-verse 18

# Look up a passage that crosses chapters (Genesis 8:20-9:17)
hey-bible search Genesis 8 --start-verse 20 --end-chapter 9 --end-verse 17

# List available translations and books
hey-bible bibles
hey-bible books

# Get raw JSON for scripting or AI agents
hey-bible search "1 Corinthians" 13 --json
```

## Commands

| Command | Description |
|---------|-------------|
| `bibles` | List available Bible translations. |
| `books` | List the 66 books with their 3-letter codes and chapter counts. |
| `search <book> <chapter>` | Look up verses. Saves the lookup to your account. |
| `verses` | List the verses you've looked up, most recent first (`--id` adds its notes and images). |
| `favorites` | List favorited verses with notes, images, conversations, and tags. |
| `notes` | List your verse notes. |
| `images` | List AI-generated verse images (use `--id` for a signed URL). |
| `generate-image <book> <chapter>` | Draw a new AI picture for a verse and save it to your account. **Spends credits.** |
| `credits` | Show your credit balance and what an image costs with each model. |
| `chats` | List chat conversations with verse context. |
| `tags` | List the tags you use to organize favorites. |

### `search` options

| Flag | Description |
|------|-------------|
| `-s, --start-verse <n>` | Starting verse number. |
| `-e, --end-verse <n>` | Ending verse number (in `--end-chapter`, if set). |
| `--end-chapter <n>` | Chapter the passage ends in, for a passage that crosses chapters (at most five chapters). |
| `-b, --bible-id <id>` | Translation ID (defaults to CSB; see `hey-bible bibles`). |

### `generate-image` options

Each run spends your account's credits (the cost depends on the model; credits
are refunded if drawing fails). It prints the new image ID, the credits charged,
and a signed URL that works for 24 hours. Run `hey-bible credits` first to see
your balance and what each `--model` costs.

```bash
hey-bible generate-image Isaiah 40 --start-verse 31 --theme watercolor --size portrait
```

| Flag | Description |
|------|-------------|
| `-s, --start-verse <n>` | First verse of the passage. |
| `-e, --end-verse <n>` | Last verse of the passage (defaults to `--start-verse`). |
| `-b, --bible-id <id>` | Translation ID (see `hey-bible bibles`). |
| `--theme <theme>` | Picture style: `hey_bible`, `animals`, `celestial`, `custom`, `fantasy`, `flowers`, `landscape`, `literal`, `medieval`, `minimalist`, `stained_glass`, `watercolor`. |
| `--theme-content <text>` | What to draw. Required with `--theme custom`. |
| `--size <size>` | `portrait` (9:16), `square` (1:1) or `landscape` (16:9). |
| `--model <id>` | Image model ID. Models cost different numbers of credits. |
| `--quote <text>` | Text printed on the picture (defaults to the verse text). |
| `--source <text>` | Citation under the quote (defaults to the verse reference). |
| `--copyright <text>` | Copyright line (ignored when the translation has its own). |

### Global options

| Flag | Description |
|------|-------------|
| `--json` | Output raw JSON (recommended for scripts and AI agents). |
| `--api-key <key>` | API key (or set `HEY_BIBLE_API_KEY`). |
| `--api-url <url>` | Override the API base URL (or set `HEY_BIBLE_API_URL`). |
| `-v, --version` | Print the version. |
| `-h, --help` | Show help for any command. |

List endpoints (`favorites`, `notes`, `images`, `chats`) accept
`-l, --limit <n>` and `-o, --offset <n>` for pagination, and `notes`/`images`/
`chats` accept `-i, --id` to fetch a single record.

## For AI agents

Pair the CLI with the [`hey-bible` Agent Skill](./skills/hey-bible) (published to
[ClawHub](https://clawhub.ai/hey-bible/skills/hey-bible)) to give any OpenClaw-compatible agent first-class
access to Scripture. The skill calls this CLI under the hood:

```bash
npx -y @hey-bible/cli search John 3 --json
```

Because every command emits structured JSON with `--json`, the output is trivial
for an LLM to parse and reason over.

## Development

Requires Node.js `20.19+` or `22.12+` (the test toolchain pulls in Vite 7). CI
and releases run on Node 22.

```bash
# Install dependencies
npm install

# Run the CLI from source
npm run dev -- search John 3

# Run tests
npm test

# Build
npm run build
```

## Releasing

Releases are automated via GitHub Actions. Pushing a `v*` tag runs the tests,
builds, creates a GitHub release, and publishes to npm with the version from the
tag. npm accepts the publish through
[trusted publishing](https://docs.npmjs.com/trusted-publishers) from
`release.yml`, so no npm token is stored in the repository.

1. Tag `main` and push the tag:

   ```bash
   git tag v1.3.0
   git push origin v1.3.0
   ```

2. Once npm has the release, set `package.json` to that version and pin every
   `npx` call in `skills/hey-bible/` to it. `test/skill.test.ts` fails until
   the two match, so the skill only ever runs a version that's on npm.

   ```bash
   npm version 1.3.0 --no-git-tag-version   # then update the @hey-bible/cli@… pins in skills/
   ```

3. After that's merged, republish the skill:

   ```bash
   clawhub publish skills/hey-bible --owner hey-bible
   ```

## License

MIT © Working Dev's Hero LLC
