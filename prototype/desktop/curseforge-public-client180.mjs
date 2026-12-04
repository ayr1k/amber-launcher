// SPDX-License-Identifier: MPL-2.0
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {curseForgePublicClientApprovals} from './curseforge-public-client-approvals180.mjs';
import {publicCurseForgeClientApprovalId} from './curseforge-public-client-mode180.mjs';

export const curseForgePublicClientFilename = 'curseforge-public-client.json';

function configurationError() {
  return Object.assign(Error('CurseForge public direct access lacks a matching issuer-approved Windows client configuration.'),
    {code:'CURSEFORGE_PUBLIC_CLIENT_CONFIG'});
}

export function approvedPublicCurseForgeClient(approvalId, approvals = curseForgePublicClientApprovals) {
  if (typeof approvalId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(approvalId) ||
      !Object.hasOwn(approvals,approvalId)) throw configurationError();
  const approval = approvals[approvalId];
  if (!approval || typeof approval !== 'object' || approval.scope !== 'amber-and-ambere-windows-public-api-and-edge' ||
      typeof approval.issuerReference !== 'string' || !approval.issuerReference.trim() ||
      typeof approval.credentialSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(approval.credentialSha256)) throw configurationError();
  return approval;
}

export function validatePublicCurseForgeCredential(approvalId, credential, approvals) {
  const approval = approvedPublicCurseForgeClient(approvalId, approvals);
  if (typeof credential !== 'string' || !/^[\x21-\x7e]{1,512}$/.test(credential) ||
      createHash('sha256').update(credential).digest('hex') !== approval.credentialSha256) throw configurationError();
  return credential;
}

export function bundledCurseForgePublicClientKey() {
  try {
    const receipt = JSON.parse(readFileSync(new URL(curseForgePublicClientFilename,import.meta.url),'utf8'));
    if (receipt.schema !== 1 || receipt.approvalId !== publicCurseForgeClientApprovalId) throw configurationError();
    return validatePublicCurseForgeCredential(publicCurseForgeClientApprovalId,receipt.credential);
  } catch {
    // Never carry a parse error or its raw input into the task log or UI.
    throw configurationError();
  }
}
