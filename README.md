# favour-ajaye-site

My personal site. Astro, static output, plain CSS.

```sh
npm install
npm run dev      # http://localhost:4321
npm run build    # output in dist/
```

## Adding content

- **Security entry**: add a Markdown file to `src/content/security/`. Front matter fields are defined in `src/content.config.ts`.
- **Company**: add a JSON file to `src/content/companies/`. The file name is the URL slug.
- **Project**: add a JSON file to `src/content/work/<company>/` and put its SVG diagrams in `src/diagrams/<company>/<project>/`.
- **Now block**: edit `src/data/now.json`.
- **Links, email, CV**: `src/data/site.json`.
- **Repos shown on /projects**: `src/data/projects.json`. Give a repo a `diagrams` list (SVGs in `src/diagrams/projects/<repo>/`) and it gets its own page.
- **Tools shown on /tools**: `src/data/tools.json`. Give a tool `articles` (article URLs) and `work` (`company/project`) and the links show on both sides.
- **Feeds and writing topics**: `src/data/feeds.json`. If a feed can't be reached at build time, articles come from `src/data/writing-fallback.json`.

Every push to `main` builds and deploys to GitHub Pages at https://tehilafavourite.github.io. A `GITHUB_TOKEN` env var is optional and only raises the GitHub API rate limit.
