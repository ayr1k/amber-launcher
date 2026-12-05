// SPDX-License-Identifier: MPL-2.0
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {curseForgePublicClientApprovals} from './curseforge-public-client-approvals180.mjs';
import {publicCurseForgeClientApprovalId} from './curseforge-public-client-mode180.mjs';
import {publicCurseForgeClientBinding} from './curseforge-public-client-binding180.mjs';

export const curseForgePublicClientFilename = 'curseforge-public-client.json';

function configurationError() {
  return Object.assign(Error('CurseForge public direct access lacks a matching reviewed platform client configuration.'),
    {code:'CURSEFORGE_PUBLIC_CLIENT_CONFIG'});
}

export function approvedPublicCurseForgeClient(approvalId, approvals = curseForgePublicClientApprovals, platform = 'win32') {
  if (typeof approvalId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(approvalId) ||
      !Object.hasOwn(approvals,approvalId)) throw configurationError();
  const approval = approvals[approvalId];
  if (!approval || typeof approval !== 'object' || approval.scope !== 'amber-and-ambere-windows-public-api-and-edge') {
    throw configurationError();
  }
  if (approval.evidenceSource === 'maintainer-attestation') {
    if (typeof approval.attestedBy !== 'string' || !/^[a-zA-Z0-9-]{1,39}$/.test(approval.attestedBy) ||
        typeof approval.attestedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(approval.attestedOn) ||
        approval.issuerReference !== null || Object.hasOwn(approval,'credentialSha256')) throw configurationError();
  } else if ((approval.evidenceSource !== undefined && approval.evidenceSource !== 'issuer-record') ||
      typeof approval.issuerReference !== 'string' || !approval.issuerReference.trim() ||
      typeof approval.credentialSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(approval.credentialSha256)) throw configurationError();
  if (platform === 'linux') {
    const attestation = approval.linuxAttestation;
    if (approval.evidenceSource !== 'maintainer-attestation' || attestation?.attestedBy !== approval.attestedBy ||
        !/^\d{4}-\d{2}-\d{2}$/.test(attestation?.attestedOn ?? '')) throw configurationError();
  } else if (platform !== 'win32') throw configurationError();
  return approval;
}

export function validatePublicCurseForgeCredential(approvalId, credential, approvals, binding, platform) {
  const approval = approvedPublicCurseForgeClient(approvalId, approvals, platform);
  if (typeof credential !== 'string' || !/^[\x21-\x7e]{1,512}$/.test(credential)) throw configurationError();
  const sha256 = createHash('sha256').update(credential).digest('hex');
  const matches = approval.evidenceSource === 'maintainer-attestation'
    ? binding === approvalId + ':' + sha256
    : sha256 === approval.credentialSha256;
  if (!matches) throw configurationError();
  return credential;
}

export function bundledCurseForgePublicClientKey() {
  try {
    const receipt = JSON.parse(readFileSync(new URL(curseForgePublicClientFilename,import.meta.url),'utf8'));
    if (receipt.schema !== 1 || receipt.approvalId !== publicCurseForgeClientApprovalId) throw configurationError();
    return validatePublicCurseForgeCredential(publicCurseForgeClientApprovalId,receipt.credential,undefined,publicCurseForgeClientBinding,process.platform);
  } catch {
    // Never carry a parse error or its raw input into the task log or UI.
    throw configurationError();
  }
}
