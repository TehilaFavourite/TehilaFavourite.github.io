import type { APIRoute } from 'astro';
import { getCompanies } from '../lib/content';
import { getRepos } from '../lib/github';

export const GET: APIRoute = async ({ site }) => {
  const companies = await getCompanies();
  const repos = await getRepos();
  const paths = [
    '/',
    '/security',
    '/work',
    '/projects',
    '/writing',
    '/about',
    '/contact',
    '/tools',
    '/tools/erc4626-inflation-attack',
    '/tools/constant-product-swap',
    ...companies.flatMap((c) => [`/work/${c.slug}`, ...c.projects.map((p) => `/work/${c.slug}/${p.slug}`)]),
    ...repos.filter((r) => r.diagrams.length).map((r) => `/projects/${r.slug}`),
  ];
  const urls = paths.map((p) => `  <url><loc>${new URL(p, site)}</loc></url>`).join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
};
