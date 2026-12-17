import config from '../data/projects.json';

export interface Repo {
  slug: string;
  name: string;
  description: string;
  language: string;
  stack: string;
  status: 'active' | 'in progress' | 'complete' | 'learning';
  url: string;
  demo: string;
  updated?: string;
  diagrams: { file: string; title: string }[];
  // A caveat shown under the description, such as an audit warning.
  notice: string;
  // An extra link shown under the description.
  more?: { label: string; url: string };
}

// One entry in src/data/projects.json. The list order is the display order.
interface RepoConfig {
  repo: string;
  description: string;
  stack: string;
  status: string;
  demo: string;
  diagrams?: Repo['diagrams'];
  notice?: string;
  more?: Repo['more'];
}

async function fetchRepo(repo: string) {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
  if (import.meta.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${import.meta.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/repos/${config.github}/${repo}`, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub returned ${res.status} for ${repo}`);
  return res.json();
}

let cached: Promise<Repo[]> | undefined;

export function getRepos(): Promise<Repo[]> {
  cached ??= Promise.all(
    (config.repos as RepoConfig[]).map(async (r) => {
      let gh: Record<string, any> = {};
      try {
        gh = await fetchRepo(r.repo);
      } catch (err) {
        console.warn(`[projects] ${(err as Error).message}; using local data`);
      }
      return {
        slug: r.repo.toLowerCase(),
        name: gh.name ?? r.repo,
        description: r.description || gh.description || '',
        language: gh.language ?? '',
        stack: r.stack,
        status: r.status as Repo['status'],
        url: gh.html_url ?? `https://github.com/${config.github}/${r.repo}`,
        demo: r.demo || gh.homepage || '',
        updated: gh.pushed_at?.slice(0, 10),
        diagrams: r.diagrams ?? [],
        notice: r.notice ?? '',
        more: r.more,
      };
    }),
  );
  return cached;
}

export const tracks = config.tracks;
