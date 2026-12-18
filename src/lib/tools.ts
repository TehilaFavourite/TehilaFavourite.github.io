import list from '../data/tools.json';
import { getCompanies } from './content';
import { getArticles, postId, type Article } from './writing';

// One entry in src/data/tools.json. The list order is the order on /tools.
export interface Tool {
  name: string;
  href: string;
  description: string;
  // Work projects the tool comes from, as "company/project", the same as the path under /work.
  work?: string[];
  // URLs of the articles the tool goes with. Each article's row links back to the tool.
  articles?: string[];
  // Text of that link on the article rows. Defaults to the tool's name.
  articleLabel?: string;
  repo?: string;
  // True when the tool is a separate app, not a page on this site.
  external?: boolean;
}

export interface ToolLinks {
  work: { name: string; href: string }[];
  articles: Article[];
}

const tools = list as Tool[];

let cached: Promise<(Tool & { links: ToolLinks })[]> | undefined;

// Every tool with its work projects and articles looked up. A slug or URL
// that matches nothing stops the build, so a typo cannot drop a link quietly.
export function getTools() {
  cached ??= (async () => {
    const [companies, articles] = await Promise.all([getCompanies(), getArticles()]);
    return tools.map((t) => ({
      ...t,
      links: {
        work: (t.work ?? []).map((slug) => {
          const [company, project] = slug.split('/');
          const p = companies.find((c) => c.slug === company)?.projects.find((p) => p.slug === project);
          if (!p) throw new Error(`tools.json: "${t.name}" lists work project "${slug}", which does not exist`);
          return { name: p.name, href: `/work/${slug}` };
        }),
        articles: (t.articles ?? []).map((url) => {
          const a = articles.find((a) => postId(a.url) === postId(url));
          if (!a) throw new Error(`tools.json: "${t.name}" lists article ${url}, which is not in the writing list`);
          return a;
        }),
      },
    }));
  })();
  return cached;
}

export async function getTool(href: string) {
  const tool = (await getTools()).find((t) => t.href === href);
  if (!tool) throw new Error(`tools.json has no entry for ${href}`);
  return tool;
}

// Tools that list the given work project, as "company/project".
export async function toolsForWork(slug: string) {
  return (await getTools()).filter((t) => t.work?.includes(slug));
}
