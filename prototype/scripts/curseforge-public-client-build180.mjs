// SPDX-License-Identifier: MPL-2.0
import {approvedPublicCurseForgeClient, validatePublicCurseForgeCredential} from '../desktop/curseforge-public-client180.mjs';

export const directCurseForgeBuildFlag = '--curseforge-public-direct';
export const directCurseForgeInput = 'AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL';
const approvalInput = 'AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID';
export const directCurseForgeBindingInput = 'AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING';

export function takePublicCurseForgeBuildConfig(flags, env = process.env, approvals, platform = 'win32') {
  const enabled = flags.includes(directCurseForgeBuildFlag);
  const credential = enabled ? env[directCurseForgeInput] : undefined;
  const binding = enabled ? env[directCurseForgeBindingInput] : undefined;
  // Only the package-placement step should receive the dedicated values.
  delete env[directCurseForgeInput];
  delete env[directCurseForgeBindingInput];
  if (!enabled) return null;
  if (!flags.includes('--public') || flags.includes('--stage-only') || env.AMBER_CURSEFORGE_API_KEY ||
      env.AMBER_CURSEFORGE_APPROVED_API_BASE || env.AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID) {
    throw Object.assign(Error('CurseForge public direct packaging requires its own protected release inputs.'),
      {code:'CURSEFORGE_PUBLIC_CLIENT_BUILD_MODE'});
  }
  const approvalId = env[approvalInput];
  const approval = approvedPublicCurseForgeClient(approvalId,approvals,platform);
  return {schema:1,approvalId,credential:validatePublicCurseForgeCredential(approvalId,credential,approvals,binding,platform),
    ...(approval.evidenceSource === 'maintainer-attestation' ? {binding} : {})};
}

export function publicCurseForgeBuildEnvironment(config, env = process.env) {
  return {...env,[approvalInput]:config.approvalId,[directCurseForgeInput]:config.credential,
    ...(config.binding ? {[directCurseForgeBindingInput]:config.binding} : {})};
}
