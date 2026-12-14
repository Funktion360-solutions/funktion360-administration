import type { Metadata } from "next";
import Link from "next/link";
import { readRepositoryExplorer } from "@/lib/development/read-development-center";
import type { RepositoryRow } from "@/lib/development/provider-read-service.mjs";

export const metadata: Metadata = { title:"Repository Explorer" };
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const panel="rounded-2xl border border-[#dedfd6] bg-white p-5 sm:p-6";
const mono="break-all font-mono text-xs";
const ci:Record<string,string>={observed_success:"Observeret push-CI bestået",observed_failure:"Observeret push-CI fejlet",pending:"Afventer workflow",inconclusive:"Ikke entydig",unknown:"Ingen observeret push-CI"};
const coverage=(v:string)=>v==="complete"?"Sidste side observeret":"Afgrænset historik";
const focus="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#202120]";
function RepositoryCard({repo}:{repo:RepositoryRow}){
 return <article className={panel+" space-y-4"}>
   <header className="flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0"><p className="text-xs uppercase tracking-wide text-[#60635c]">Syntetisk repository</p><h2 className="mt-1 break-all text-xl font-semibold">{repo.name}</h2><p className="mt-1 text-sm text-[#60635c]">{repo.visibility} · {repo.archived?"Arkiveret":"Aktivt"} · {repo.defaultBranch??"Ingen standardbranch"}</p></div>
    <span className="rounded-full border border-[#dedfd6] px-3 py-1 text-xs font-medium">{ci[repo.ci.state]??"Ukendt"}</span>
   </header>
   <div className="rounded-xl bg-[#202120] p-4 text-[#F8F8F4]"><p className="text-xs font-semibold uppercase tracking-wide text-[#CFFF69]">Observeret HEAD · Demo</p><p className={"mt-2 "+mono}>{repo.defaultHead??"Ingen commit"}</p><p className="mt-3 text-xs">Obligatoriske checks: ikke verificeret · Produktion: ikke verificeret</p></div>
   <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
    {[["Branches",repo.branches.length,repo.coverage.branches],["Commits",repo.commits.length,repo.coverage.commits],["Pull requests",repo.pulls.length,repo.coverage.pulls],["CI/CD runs",repo.runs.length,repo.coverage.runs]].map(([label,count,state])=><div key={label} className="rounded-xl border border-[#dedfd6] p-3"><p className="text-xs text-[#60635c]">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{count}</p><p className="mt-1 text-xs text-[#60635c]">{coverage(String(state))}</p></div>)}
   </div>
   <div className="divide-y divide-[#dedfd6]">
    <details className="py-3"><summary className={"cursor-pointer font-semibold "+focus}>Branches</summary>{repo.branches.length===0?<p className="mt-2 text-sm">Ingen observerede branches.</p>:<ul className="mt-3 space-y-3">{repo.branches.map(b=><li key={b.name}><p className="break-all text-sm font-medium">{b.name} · {b.protected?"Beskyttelsesflag aktivt":"Beskyttelsesflag inaktivt"}</p><p className={mono+" text-[#60635c]"}>{b.head}</p></li>)}</ul>}</details>
    <details className="py-3"><summary className={"cursor-pointer font-semibold "+focus}>Commit-historik</summary>{repo.commits.length===0?<p className="mt-2 text-sm">Ingen observerede commits.</p>:<ol className="mt-3 space-y-3">{repo.commits.map(c=><li key={c.sha}><p className={mono}>{c.sha}</p><time className="text-xs text-[#60635c]" dateTime={c.committedAt}>{c.committedAt}</time></li>)}</ol>}</details>
    <details className="py-3"><summary className={"cursor-pointer font-semibold "+focus}>Pull requests</summary>{repo.pulls.length===0?<p className="mt-2 text-sm">Ingen observerede pull requests.</p>:<ul className="mt-3 space-y-3">{repo.pulls.map(p=><li key={p.number}><p className="text-sm font-medium">PR #{p.number} · {p.state==="open"?"Åben":"Lukket"}{p.draft?" · Draft":""}</p><p className={mono+" text-[#60635c]"}>{p.head}</p><time className="text-xs text-[#60635c]" dateTime={p.updatedAt}>{p.updatedAt}</time></li>)}</ul>}</details>
    <details className="py-3"><summary className={"cursor-pointer font-semibold "+focus}>CI/CD og workflows</summary>{repo.runs.length===0?<p className="mt-2 text-sm">Ingen observerede workflows.</p>:<ul className="mt-3 space-y-3">{repo.runs.map(run=><li key={run.id}><p className="text-sm font-medium">Run #{run.id} · {run.event} · {run.conclusion??run.status}</p><p className={mono+" text-[#60635c]"}>{run.head}</p><time className="text-xs text-[#60635c]" dateTime={run.updatedAt}>{run.updatedAt}</time></li>)}</ul>}</details>
   </div>
 </article>
}
export default async function RepositoryExplorer(){
 const view=await readRepositoryExplorer();
 return <section aria-labelledby="repo-title" className="space-y-5 rounded-2xl bg-[#F8F8F4] text-[#202120]" style={{fontFamily:"var(--font-dm-sans), Arial, sans-serif"}}>
  <header className="flex flex-wrap items-start justify-between gap-3"><div><Link prefetch={false} href="/development/center" className={"text-sm font-medium underline "+focus}>Development Center</Link><h1 id="repo-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Repository Explorer</h1><p className="mt-2 text-sm leading-6 text-[#60635c]">Branches, commit-historik, pull requests og workflows i din adgangsafgrænsning.</p></div><span className="rounded-full bg-[#202120] px-3 py-2 text-xs font-semibold text-[#CFFF69]">v0.9 · Read-only</span></header>
  <p className="rounded-xl border border-[#dedfd6] bg-white px-4 py-3 text-sm font-medium">Syntetiske demonstrationsdata. Ingen live GitHub-forbindelse, ingen rigtige repositories eller skrivehandlinger.</p>
  {view.state!=="fresh"?<section className={panel} role="status"><h2 className="font-semibold">{view.state==="disabled"?"Pilot deaktiveret":view.state==="denied"?"Adgang afvist":"Kilde utilgængelig"}</h2><p className="mt-2 text-sm text-[#60635c]">Ingen repository-data vises.</p></section>:<>
   <section aria-label="Kilde og datadækning" className={panel}><h2 className="font-semibold">Kilde og datadækning</h2><p className="mt-2 text-sm">Lokal syntetisk fixture · {view.repositories.length} synlige repositories · {view.cache==="hit"?"Cachet observation":"Ny observation"}</p>{view.observedAt&&<p className="mt-1 text-xs text-[#60635c]">Observeret (UTC): <time dateTime={view.observedAt}>{view.observedAt}</time></p>}<p className="mt-2 text-xs text-[#60635c]">Sidste side observeret er ikke bevis for fuld historik, obligatoriske checks eller deployment.</p></section>
   {view.repositories.length===0?<p className={panel}>Ingen repositories i din adgangsafgrænsning.</p>:view.repositories.map(repo=><RepositoryCard key={repo.name} repo={repo}/>)}
  </>}
 </section>
}
