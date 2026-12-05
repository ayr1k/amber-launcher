// SPDX-License-Identifier: MPL-2.0
import {ControlButton as Button} from './ControlButton.mjs';
import {Select} from './Select';
import {t as translateText,getLocale} from '../desktop/localization.mjs';

export function CatalogFilters({types,type,onType,categories=[],category,onCategory,sort,onSort,query,onQuery,busy,searching,onSearch,categoriesLoading,categoryError,onRetry,categoryLabels={}}){
 return <form className="store-search" onSubmit={e=>{e.preventDefault();onSearch();}}>
 <label>{translateText('类型')}<Select value={type} onChange={e=>onType(e.target.value)}>{Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label>
 <label>{translateText('分类')}<Select loading={categoriesLoading} error={categoryError} onRetry={onRetry} value={category} onChange={e=>onCategory(e.target.value)}><option value="">{translateText('全部分类')}</option>{categories.filter(c=>c.project_type===type).map(c=><option key={c.name} value={c.name}>{categoryLabels[c.name]?`${categoryLabels[c.name]} · ${c.name}`:c.title||c.name}</option>)}</Select></label>
 <label>{translateText('排序')}<Select value={sort} onChange={e=>onSort(e.target.value)}>{[['relevance','相关程度'],['downloads','最多下载'],['newest','最新发布'],['updated','最近更新'],['follows','最多关注']].map(([key,label])=><option key={key} value={key}>{translateText(label)}</option>)}</Select></label>
 <label>{translateText('搜索')}<input value={query} onChange={e=>onQuery(e.target.value)} placeholder={translateText('输入即查找兼容内容')}/></label><Button className="button secondary" disabled={busy||searching}>{searching?translateText('自动查找中…'):translateText('刷新结果')}</Button>
 </form>;
}
export function CatalogSource({source}){
 if(!source?.host)return null;
 const english=getLocale()==='en-US';
 const cacheReasons={stale:english?'stale cache':'缓存过期','cache-miss':english?'cache miss':'缓存未命中',
  'cache-unverified':english?'cache date unverified':'无法确认缓存时间'};
 return <p className="muted">{english?'Metadata source':'元数据来源'} · {source.host}{source.browseOnly && <small> · {english?'Browse only':'仅供浏览'}</small>}{source.failures?.map((attempt,i)=>
  <small key={i}> · {english?'Fallback after':'回退前'} {attempt.host} ({cacheReasons[attempt.reason]||
    (attempt.status?'HTTP '+attempt.status:attempt.reason)})</small>)}</p>;
}
export function CatalogResults({results,local=[],busy,onProject,onVersions}){
 const installedProjects=new Set(local.filter(file=>file.projectId&&!file.missing).map(file=>file.projectId));
 return <div className="store-results">{results.hits.map(p=><article key={p.id}><Button className="project-icon" title={p.id.startsWith('cf-')?'CurseForge':translateText('在 Modrinth 打开项目')} aria-label={(p.id.startsWith('cf-')?'CurseForge ':translateText('在 Modrinth 打开 '))+p.title} onClick={()=>onProject(p.id)}>{p.icon?<img src={p.icon} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/>:<span>{p.title.slice(0,1)}</span>}<small>↗</small></Button><div><h3>{p.title}</h3><p>{p.description}</p><small>{p.author} · {(p.downloads||0).toLocaleString(getLocale())}{translateText('次下载')}{installedProjects.has(p.id)?translateText(' · 已安装'):''}</small></div><Button className="button secondary" disabled={busy} onClick={()=>onVersions(p)}>{translateText('查看兼容版本')}</Button></article>)}</div>;
}
export function CatalogVersionPicker({versions,value,onChange}){
 return <label>{translateText('兼容版本')}<Select value={value} onChange={e=>onChange(e.target.value)}>{versions.map((v,i)=><option key={v.id} value={v.id}>{v.version_number} · {{release:translateText('正式版'),beta:translateText('测试版'),alpha:translateText('预览版')}[v.version_type]||v.version_type}{i===0?(getLocale()==='en-US'?' · Launcher default':' · 启动器默认'):''}</option>)}</Select></label>;
}
