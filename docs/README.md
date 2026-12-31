# Documentation website

This workspace builds the English SDK introduction, interactive examples and installation guide with Vite, Lit JSX and Tailwind CSS. The examples use local data and can run without a collector. See the [SDK reference](../sentry/README.md) for the complete API and the [workspace guide](../README.md) for prerequisites.

## Develop and preview

Run from the repository root after `pnpm install --frozen-lockfile`.

```sh
pnpm docs:dev
pnpm sdk:build
pnpm --filter docs check
pnpm docs:build
pnpm docs:preview
```

The docs check validates all four TypeScript examples against the built SDK. Vite loads their source as text, so the site can build and run independently of the SDK build.

Development serves `/`. The default build and preview use `/yukino-sentry/` for GitHub Pages. To serve at the domain root, use `DOCS_BASE=/ pnpm docs:build` and `DOCS_BASE=/ pnpm docs:preview`. Use the same leading and trailing slashes for any custom path. Deploy the contents of `docs/dist`.

## Editing checklist

- Edit section components in `src/components/sections`, including the framework and runtime snippets. Keep the code consistent with the exported package paths and defaults.
- Update English copy through the message keys in `src/lib/i18n.ts` and the English JSON dictionary. Keep demo data in `src/lib/data.ts`. The displayed SDK version comes from the workspace package.
- Use the shared style utilities, theme and motion helpers. Check keyboard focus, menu behavior, copy buttons, FAQ expansion and tab switching on narrow and wide screens. Check both themes and reduced motion.
- Verify the built site at its deployment path. Check links, image URLs and the browser console. Keep the collector URL in examples aligned with the [sample configuration](../server/config.yml).
