// SPDX-License-Identifier: MPL-2.0
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {approvedPublicCurseForgeClient} from '../desktop/curseforge-public-client180.mjs';

const repository = 'ayr1k/amber-launcher';
const environmentName = 'amber-release-build';
const api = 'https://api.github.com/repos/' + repository;
const releaseEnvironment = api + '/environments/' + environmentName;

export function assertReviewedDirectRelease(env, checkoutSha, dirty, approvals) {
  const sha = env.EXPECTED_SOURCE_SHA;
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REPOSITORY !== repository ||
      env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_REF_TYPE !== 'branch' ||
      !/^[a-f0-9]{40}$/.test(sha ?? '') || env.GITHUB_SHA !== sha ||
      env.GITHUB_WORKFLOW_SHA !== sha || checkoutSha !== sha || dirty) {
    throw Error('Direct release requires a clean checkout of the exact reviewed main dispatch SHA.');
  }
  try {
    approvedPublicCurseForgeClient(env.AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID, approvals, env.AMBER_DIRECT_RELEASE_PLATFORM ?? 'win32');
  } catch {
    throw Error('The reviewed source lacks a complete authorization record for both public clients on the requested platform.');
  }
  return sha;
}

export async function assertDirectReleaseProtection(sha, fetcher = fetch, token) {
  const headers = {Accept:'application/vnd.github+json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  async function read(label, url) {
    let response;
    try {
      response = await fetcher(url,{
        method:'GET',redirect:'error',credentials:'omit',cache:'no-store',
        headers,signal:AbortSignal.timeout(12000)
      });
    } catch {
      throw Error('Unable to verify current GitHub release protection (' + label + ': request failed).');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw Error('Unable to verify current GitHub release protection (' + label + ': HTTP ' + response.status + ').');
    }
    try {
      return await response.json();
    } catch {
      throw Error('Unable to verify current GitHub release protection (' + label + ': invalid response).');
    }
  }

  const [main, environment, policies] = await Promise.all([
    read('main branch',api + '/branches/main'),
    read('environment',releaseEnvironment),
    read('environment branch policies',releaseEnvironment + '/deployment-branch-policies?per_page=100')
  ]);
  if (main?.commit?.sha !== sha) throw Error('The reviewed release SHA is no longer the main branch head.');
  const reviewers = environment?.protection_rules?.find(rule=>rule.type==='required_reviewers')?.reviewers;
  if (environment?.name !== environmentName || environment.can_admins_bypass !== false ||
      !Array.isArray(reviewers) || !reviewers.length ||
      environment.deployment_branch_policy?.custom_branch_policies !== true ||
      policies?.total_count !== 1 || policies.branch_policies?.length !== 1 ||
      policies.branch_policies[0]?.name !== 'main' || policies.branch_policies[0]?.type !== 'branch') {
    throw Error('Direct release needs environment reviewers, no administrative bypass, and one exact main branch rule.');
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  const token = process.env.AMBER_RELEASE_PROTECTION_TOKEN;
  delete process.env.AMBER_RELEASE_PROTECTION_TOKEN;
  try {
    const git = (...args) => execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    const sha = assertReviewedDirectRelease(process.env,git('rev-parse','HEAD'),Boolean(git('status','--porcelain')));
    await assertDirectReleaseProtection(sha,fetch,token);
    console.log('Reviewed direct release source and protection verified.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
