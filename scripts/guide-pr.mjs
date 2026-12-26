// Checks a pull request that adds or changes guide files, for the "Guide submissions" workflow.
// It runs the site's own code from the main branch and only ever reads the pull request's files as text.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { missing, readGuideFile } from '../src/lib/guide.ts';
import { slugOf } from '../src/lib/guides.ts';
import { decodeBuild } from '../src/lib/share.ts';

export const DIR = 'src/data/guides/';
export const MARK = '<!-- guide-check -->';
const MAX_FILES = 5, MAX_SIZE = 600_000;
/** People who look after the site may change any guide, along with anything else. */
const TRUSTED = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const quoted = (text) => `\`${String(text).replaceAll('`', '').slice(0, 80)}\``;

/**
 * Decides one pull request.
 * `ownerOf(path)` gives the account that first added the file on the main branch, '' when the file is not there, or null when that cannot be told.
 * `read(path)` gives the file's text in the pull request.
 * Returns whether it is about guides at all, whether it changes nothing else, and every reason to refuse it.
 */
export async function judge({ files, author, association, ownerOf, read, tree }) {
  const inDir = (f) => f.filename.startsWith(DIR) || (f.previous_filename ?? '').startsWith(DIR);
  const guides = files.filter(inDir), others = files.length - guides.length, trusted = TRUSTED.includes(association), problems = [];
  if (!guides.length) return { about: false, only: false, problems };
  if (!trusted && others) problems.push(`It also changes ${others} ${others === 1 ? 'file' : 'files'} outside the guides folder. A guide pull request may only add or change guide files.`);
  if (!trusted && guides.length > MAX_FILES) problems.push(`It changes ${guides.length} guide files. Send at most ${MAX_FILES} at a time.`);
  for (const f of guides.slice(0, trusted ? Infinity : MAX_FILES)) {
    const name = f.filename.slice(DIR.length), shown = quoted(f.filename.startsWith(DIR) ? name : f.filename);
    if (trusted && !name.endsWith('.json')) continue; // the folder's own notes
    if (f.status === 'renamed' || !f.filename.startsWith(DIR)) { if (!trusted) problems.push(`${shown} is renamed or moved. A guide's file name is its web address, so it cannot change.`); continue; }
    if (name.includes('/') || !slugOf(name)) { problems.push(`${shown} is not a guide file name. Use lower-case letters, numbers and dashes, ending in .guide.json, such as lightning-spear-amazon.guide.json.`); continue; }
    if (!trusted) {
      const owner = await ownerOf(f.filename);
      if (owner === null) { problems.push(`The creator of ${shown} could not be worked out, so it cannot be changed here. Ask the site's maintainer.`); continue; }
      if (owner && owner.toLowerCase() !== author.toLowerCase()) { problems.push(`${shown} was published by ${quoted(owner)}. Only that account can change or remove it. To publish your own guide, give the file another name.`); continue; }
    }
    if (f.status === 'removed') continue;
    try {
      const text = await read(f.filename);
      if (text.length > MAX_SIZE) throw new Error('The file is too large for a guide.');
      const guide = readGuideFile(text), { must } = missing(guide);
      if (must.length) throw new Error(must.join(' '));
      const unread = guide.stages.find((s) => !decodeBuild(s.b, tree));
      if (unread) throw new Error(`The passives of the stage ${quoted(unread.name || 'without a name')} cannot be read. Add the stage again from its Path of Building code.`);
    } catch (x) { problems.push(`${shown}: ${x.message}`); }
  }
  return { about: true, only: !others, problems };
}

/** What the pull request does to guides, so the comment can say it in the right words: 'remove' when it only takes guides down, 'mixed' when it also adds or changes some. */
export function kindOf(files) {
  const guides = files.filter((f) => f.filename.startsWith(DIR)), removed = guides.filter((f) => f.status === 'removed').length;
  return !removed ? 'publish' : removed === guides.length ? 'remove' : 'mixed';
}
const WORDS = {
  publish: { passed: 'The guide files are in order, and you are the creator of every guide this changes.', draft: 'This is a draft, so it is saved but not published. Choose **Ready for review** to publish it.', done: 'Published. The guide will be on the site in a few minutes.', wait: 'It will be on the site once the maintainer accepts it.' },
  remove: { passed: 'You are the creator of every guide this removes.', draft: 'This is a draft, so nothing changes on the site yet. Choose **Ready for review** to take the guide down.', done: 'Taken down. The guide will be off the site in a few minutes.', wait: 'The guide comes off the site once the maintainer accepts this.' },
  mixed: { passed: 'The guide files are in order, and you are the creator of every guide this changes or removes.', draft: 'This is a draft, so nothing changes on the site yet. Choose **Ready for review** to apply it.', done: 'Done. The site will show the changes in a few minutes.', wait: 'The site will show the changes once the maintainer accepts this.' },
};

async function main() {
  const repo = process.env.GITHUB_REPOSITORY, number = process.env.PR_NUMBER, token = process.env.GH_TOKEN;
  const api = async (path, init = {}) => {
    const r = await fetch(path.startsWith('http') ? path : `https://api.github.com${path}`, { ...init, headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...init.headers } });
    if (!r.ok) throw Object.assign(new Error(`${init.method ?? 'GET'} ${path}: ${r.status}`), { status: r.status });
    return r;
  };
  const json = async (path, init) => (await api(path, init)).json();
  const send = (method, path, body) => api(path, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

  const pr = await json(`/repos/${repo}/pulls/${number}`), files = await json(`/repos/${repo}/pulls/${number}/files?per_page=100`);
  const ownerOf = async (path) => {
    let first;
    for (let page = 1; ; page++) {
      const list = await json(`/repos/${repo}/commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(pr.base.ref)}&per_page=100&page=${page}`);
      if (list.length) first = list.at(-1);
      if (list.length < 100) break;
    }
    return first ? first.author?.login ?? null : '';
  };
  const read = async (path) => {
    if (!pr.head.repo) throw new Error('The branch this pull request came from is gone.');
    return (await api(`/repos/${pr.head.repo.full_name}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${pr.head.sha}`, { headers: { accept: 'application/vnd.github.raw+json' } })).text();
  };
  const tree = JSON.parse(readFileSync(new URL('../public/data/tree.json', import.meta.url), 'utf8'));
  const result = await judge({ files, author: pr.user.login, association: pr.author_association, ownerOf, read, tree });
  if (!result.about) return;
  if (files.length >= 100) result.problems.push('It changes too many files to check.');

  const ok = !result.problems.length, words = WORDS[kindOf(files)];
  let note = ok ? words.passed : `This cannot be accepted yet:\n\n${result.problems.map((p) => `- ${p}`).join('\n')}\n\nFix the file in the guide editor, download it again and upload it to this pull request's branch.`;
  if (ok && result.only && process.env.AUTO_MERGE === 'true') {
    if (pr.draft) note += `\n\n${words.draft}`;
    else try {
      await send('PUT', `/repos/${repo}/pulls/${number}/merge`, { merge_method: 'squash', sha: pr.head.sha });
      // A merge made by this workflow does not start the deploy by itself.
      await send('POST', `/repos/${repo}/actions/workflows/deploy.yml/dispatches`, { ref: pr.base.ref });
      note += `\n\n${words.done}`;
    } catch (x) { note += `\n\nThis could not be applied automatically (${x.status ?? 'error'}), so the site's maintainer will need to accept it.`; }
  } else if (ok) note += `\n\n${words.wait}`;

  const body = `${MARK}\n**Guide check${ok ? ' passed' : ''}.** ${note}`;
  const old = (await json(`/repos/${repo}/issues/${number}/comments?per_page=100`)).find((c) => c.body?.startsWith(MARK) && c.user?.type === 'Bot');
  await (old ? send('PATCH', `/repos/${repo}/issues/comments/${old.id}`, { body }) : send('POST', `/repos/${repo}/issues/${number}/comments`, { body }));
  console.log(body);
  if (!ok) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
