'use client';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '../../../components/ui/badge';
import { PageActions } from '../../../components/PageActions';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Textarea } from '../../../components/ui/textarea';
import { recipeRequest } from './client';
type Recipe={id:string;title:string;categoryId:string|null;category:string|null;tags:string[];minutes:number|null;difficulty:string|null;servings:string|null;markdown:string};
type Category={id:string;name:string};
export default function RecipesConsole({tab: _tab}:{tab:'daily'|'library'}) {
  const { t } = useLanguage();

  const [recipes,setRecipes]=useState<Recipe[]>([]), [categories,setCategories]=useState<Category[]>([]);
  const [editing,setEditing]=useState<Recipe|null>(null), [status,setStatus]=useState(''), [busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function load() { const [r,c]=await Promise.all([recipeRequest<{recipes:Recipe[]}>(''),recipeRequest<{categories:Category[]}>('/categories')]);setRecipes(r.recipes);setCategories(c.categories); }
  useEffect(()=>{load().catch(e=>setStatus(e.message));},[]);
  async function save(recipe:Recipe) { if(lock.current)return;lock.current=true;setBusy(true);setStatus('');
    try{await recipeRequest(recipe.id ? `/${recipe.id}` : '',recipe.id?'PATCH':'POST',recipe);setEditing(null);await load();setStatus(t("食谱已保存。"));}
    catch(e){setStatus((e as Error).message);}finally{lock.current=false;setBusy(false);}
  }
  async function addCategory() { const name=window.prompt(t("新分类名称"));if(!name?.trim()||lock.current)return;
    lock.current=true;setBusy(true);setStatus('');try{const category=await recipeRequest<Category>('/categories','POST',{name});await load();return category;}
    catch(e){setStatus((e as Error).message);}finally{lock.current=false;setBusy(false);}
  }
  return <fieldset disabled={busy} className="min-w-0 border-0 p-0" aria-busy={busy}>
    <Library recipes={recipes} categories={categories} editing={editing} setEditing={setEditing} save={save} addCategory={addCategory} status={status} busy={busy}/>
  </fieldset>;
}
function Library({recipes,categories,editing,setEditing,save,addCategory,status,busy}:{recipes:Recipe[];categories:Category[];editing:Recipe|null;setEditing:(x:Recipe|null)=>void;save:(x:Recipe)=>void;addCategory:()=>Promise<Category|undefined>;status:string;busy:boolean}){
  const { t } = useLanguage();
const [query,setQuery]=useState('');const shown=useMemo(()=>recipes.filter(x=>x.title.includes(query)||x.tags.join(' ').includes(query)),[recipes,query]);const blank=():Recipe=>({id:'',title:'',categoryId:null,category:null,tags:[],minutes:30,difficulty:t("简单"),servings:t("2 人"),markdown:t("## 材料\n\n- \n\n## 做法\n\n1. \n\n## 下次改进\n\n-")});return <div className="pb-16"><h1 className="sr-only">{t("我的食谱")}</h1>
  {!editing&&<PageActions><Button disabled={busy} onClick={()=>setEditing(blank())} className="max-sm:!w-10 max-sm:!px-0" aria-label={t("新建食谱")} title={t("新建食谱")}><Plus size={16}/><span className="hidden sm:inline">{t("新建食谱")}</span></Button></PageActions>}
  {status&&<p role="status" className="border-b px-4 py-2.5 text-sm text-muted-foreground">{t(status)}</p>}
  {editing?<RecipeEditor recipe={editing} categories={categories} onChange={setEditing} save={save} addCategory={addCategory} cancel={()=>setEditing(null)}/>:<>
    <div className="flex items-center gap-2 border-b px-4 text-muted-foreground"><Search size={16} className="shrink-0" aria-hidden="true"/><input className="h-11 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground md:h-10" aria-label={t("搜索食谱、食材或标签…")} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("搜索食谱、食材或标签…")}/><span className="text-[13px] tabular-nums">{shown.length}</span></div>
    {!!shown.length&&<ul className="divide-y border-b">{shown.map(item=><li key={item.id}><button type="button" className="flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-11 md:flex-nowrap" onClick={()=>setEditing(item)}><span className="min-w-0 truncate font-medium max-md:w-full md:flex-1">{item.title}</span><span className="flex min-w-0 gap-1.5 max-md:order-last">{item.tags.slice(0,4).map(tag=><Badge variant="outline" key={tag}>{tag}</Badge>)}</span><span className="text-muted-foreground md:w-28 md:shrink-0 md:truncate">{item.category||t("未分类")}</span><span className="tabular-nums text-muted-foreground md:w-20 md:shrink-0 md:text-right">{item.minutes||'—'} {t('分钟')}</span></button></li>)}</ul>}
    {!shown.length&&<p className="py-16 text-center text-sm text-muted-foreground">{t("还没有食谱。新建第一道吧。")}</p>}</>}</div>}
function RecipeEditor({recipe,categories,onChange,save,addCategory,cancel}:{recipe:Recipe;categories:Category[];onChange:(x:Recipe)=>void;save:(x:Recipe)=>void;addCategory:()=>Promise<Category|undefined>;cancel:()=>void}){
  const { t } = useLanguage();
return <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-8 sm:py-9"><p className="text-sm text-muted-foreground">{recipe.id?t("编辑食谱"):t("新建食谱")}</p><Input className="!h-auto !rounded-none !border-x-0 !border-t-0 !px-0 !pb-3 !text-2xl font-semibold focus-visible:!ring-0" aria-label={t("标题")} value={recipe.title} onChange={e=>onChange({...recipe,title:e.target.value})} placeholder={t("标题，例如：麻婆豆腐")}/><div className="grid gap-3 sm:grid-cols-2"><div className="flex gap-2"><select className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm md:h-8" aria-label={t("分类")} value={recipe.categoryId||''} onChange={e=>onChange({...recipe,categoryId:e.target.value||null,category:categories.find(x=>x.id===e.target.value)?.name||null})}><option value="">{t("未分类")}</option>{categories.map(x=><option value={x.id} key={x.id}>{x.name}</option>)}</select><Button type="button" variant="outline" onClick={async()=>{const category=await addCategory();if(category)onChange({...recipe,categoryId:category.id,category:category.name});}}>{t("新分类")}</Button></div><Input value={recipe.tags.join('、')} onChange={e=>onChange({...recipe,tags:e.target.value.split(/[、,]/).map(x=>x.trim()).filter(Boolean)})} placeholder={t("Tags，用顿号分隔")}/></div><div className="grid gap-3 sm:grid-cols-3"><Input type="number" value={recipe.minutes||''} onChange={e=>onChange({...recipe,minutes:Number(e.target.value)||null})} placeholder={t("分钟")}/><Input value={recipe.difficulty||''} onChange={e=>onChange({...recipe,difficulty:e.target.value})} placeholder={t("难度")}/><Input value={recipe.servings||''} onChange={e=>onChange({...recipe,servings:e.target.value})} placeholder={t("份量")}/></div><Textarea className="min-h-[28rem] font-mono leading-7" value={recipe.markdown} onChange={e=>onChange({...recipe,markdown:e.target.value})} aria-label={t("食谱 Markdown 正文")}/><div className="flex gap-2"><Button onClick={()=>save(recipe)}>{t("保存食谱")}</Button><Button variant="outline" onClick={cancel}>{t("取消")}</Button></div></div>}
