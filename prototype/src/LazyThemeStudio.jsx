// SPDX-License-Identifier: MPL-2.0
import {lazy,Suspense} from 'react';
import {t as translateText} from '../desktop/localization.mjs';

const Studio=lazy(()=>import('./ThemeStudio').then(module=>({default:module.ThemeStudio})));

export function ThemeStudio(props){
  return <Suspense fallback={<p role="status">{translateText("正在处理，请稍候…")}</p>}><Studio {...props}/></Suspense>;
}
