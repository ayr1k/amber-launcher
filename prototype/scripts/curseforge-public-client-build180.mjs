// SPDX-License-Identifier: MPL-2.0
import {validatePublicCurseForgeCredential} from '../desktop/curseforge-public-client180.mjs';

export const directCurseForgeBuildFlag = '--curseforge-public-direct';
export const directCurseForgeInput = 'AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL';
const approvalInput = 'AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID';

export function takePublicCurseForgeBuildConfig(flags, env = process.env, approvals) {
  const enabled = flags.includes(directCurseForgeBuildFlag);
  const credential = enabled ? env[directCurseForgeInput] : undefined;
  // Only the package-placement step should receive the dedicated value.
  delete env[directCurseForgeInput];
  if (!enabled) return null;
  if (!flags.includes('--public') || flags.includes('--stage-only') || env.AMBER_CURSEFORGE_API_KEY ||
      env.AMBER_CURSEFORGE_APPROVED_API_BASE || env.AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID) {
    throw Object.assign(Error('CurseForge public direct packaging requires its own Windows release inputs.'),
      {code:'CURSEFORGE_PUBLIC_CLIENT_BUILD_MODE'});
  }
  const approvalId = env[approvalInput];
  return {schema:1,approvalId,credential:validatePublicCurseForgeCredential(approvalId,credential,approvals)};
}

export function publicCurseForgeBuildEnvironment(config, env = process.env) {
  return {...env,[approvalInput]:config.approvalId,[directCurseForgeInput]:config.credential};
}
