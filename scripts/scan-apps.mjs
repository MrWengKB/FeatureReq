// Finds every public repo of the owner that links to this form and writes apps.json.
// Run by .github/workflows/scan-apps.yml. Usage: node scripts/scan-apps.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OWNER = process.env.OWNER || 'MrWengKB';
const SELF = (process.env.SELF_REPO || 'FeatureReq').toLowerCase();
const TOKEN = process.env.GITHUB_TOKEN || '';
const OUT = process.env.OUT || 'apps.json';
// Any link to the form counts: github.io/FeatureReq (any case), with or without ?app=…
const LINK = `${OWNER}\\.github\\.io/${SELF}`;

async function gh(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'featurereq-scan',
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function listRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`/users/${OWNER}/repos?type=owner&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos.filter((r) => !r.fork && !r.archived && !r.private && r.name.toLowerCase() !== SELF);
}

function linksToForm(repo) {
  const dir = mkdtempSync(join(tmpdir(), 'scan-'));
  try {
    execFileSync('git', ['clone', '--quiet', '--depth', '1', '--filter=blob:limit=2m', repo.clone_url, dir], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', GIT_TERMINAL_PROMPT: '0' },
      timeout: 120000,
    });
    try {
      execFileSync('grep', ['-rIliqE', '--exclude-dir=.git', '--exclude-dir=node_modules', LINK, dir], { stdio: 'ignore' });
      return true;
    } catch {
      return false; // grep exits 1 when nothing matches
    }
  } catch (e) {
    console.warn(`Skipping ${repo.name}: ${e.message}`);
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function pagesUrl(repo) {
  if (repo.homepage) return repo.homepage;
  if (repo.has_pages) return `https://${OWNER.toLowerCase()}.github.io/${repo.name}/`;
  return repo.html_url;
}

const previous = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { apps: [] };
const prevById = new Map((previous.apps || []).map((a) => [a.id, a]));

const repos = await listRepos();
const apps = [];
for (const repo of repos) {
  const found = linksToForm(repo);
  // Keep a previously found app if its repo couldn't be read this time.
  if (found === null && prevById.has(repo.name)) apps.push(prevById.get(repo.name));
  if (!found) continue;
  console.log(`Found: ${repo.name}`);
  apps.push({
    id: repo.name,
    name: repo.name,
    description: repo.description || '',
    url: pagesUrl(repo),
    repo: repo.html_url,
  });
}
apps.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

const same = JSON.stringify(apps) === JSON.stringify(previous.apps || []);
if (same) {
  console.log(`No change (${apps.length} apps).`);
} else {
  writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), apps }, null, 2) + '\n');
  console.log(`Wrote ${OUT} with ${apps.length} apps.`);
}
