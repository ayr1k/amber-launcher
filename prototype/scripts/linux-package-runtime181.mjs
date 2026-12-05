// SPDX-License-Identifier: MPL-2.0
import {access,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

export async function linuxPackagingArguments(root, electronVersion, editions) {
  const cache = resolve(process.env.AMBER_PLATFORM_CACHE || join(root,'../.qa/platform135-downloads'));
  await mkdir(cache,{recursive:true});
  const release = 'https://github.com/electron/electron/releases/download/v'+electronVersion+'/';
  for (const filename of ['SHASUMS256.txt','electron-v'+electronVersion+'-linux-x64.zip']) {
    const path = join(cache,filename);
    try {
      await access(path);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const response = await fetch(release+filename);
      if (!response.ok) throw Error('Runtime download failed: '+response.status);
      await writeFile(path,Buffer.from(await response.arrayBuffer()));
    }
  }
  return [join(root,'scripts/package-platforms135.py'),'--cache',cache,'--linux-only',...editions];
}

