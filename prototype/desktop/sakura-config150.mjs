// SPDX-License-Identifier: MPL-2.0
import {atomicJson,retryWindowsRename} from './core.mjs';

// Retry only a Windows replacement that was denied or busy. atomicJson keeps
// the old file intact and removes its temporary file after a failed rename.
// Callers retain the configuration queue; remote requests are never retried.
export function writeSakuraConfig150(path,value,options){
 return retryWindowsRename(()=>atomicJson(path,value),options);
}
