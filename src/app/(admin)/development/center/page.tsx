import type { Metadata } from "next";
import Link from "next/link";
import { readDevelopmentCenter } from "@/lib/development/read-development-center";
import type { CenterProduct, CenterState } from "@/lib/development/command-center-view.mjs";

export const metadata: Metadata = { title: "Development Center" };
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const stageLabels: Record<CenterProduct["stage"], string> = {
  planned:"Planlagt",implemented:"Implementeret",tested:"Testet",deployed:"Produktionssat (demo)"
};
const ciLabels: Record<CenterProduct["ci"], string> = {
  unknown:"Ukendt",success:"Bestået (demo)",failure:"Fejlet (demo)"
};
const stateLabels: Record<CenterState,string> = {
  fresh:"Aktuel fixture",stale:"Forældet fixture",denied:"Adgang afvist",unavailable:"Utilgængelig",disabled:"Pilot deaktiveret"
};
const panel = "rounded-2xl border border-[#dedfd6] bg-white p-5 sm:p-6";
const anchor = "rounded-md px-3 py-2 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#202120]";

function ageLabel(minutes:number) {
  return minutes < 60 ? minutes + " min." : Math.floor(minutes/60) + " t. " + minutes%60 + " min.";
}

export default async function DevelopmentCenterPage() {
  const view = await readDevelopmentCenter();
  const historical = view.state === "stale";
  const accessible = view.state === "fresh" || historical;
  const recommendation = view.recommendation;
  return (
    <section aria-labelledby="dc-title" className="space-y-5 rounded-2xl bg-[#F8F8F4] text-[#202120]" style={{fontFamily:"var(--font-dm-sans), Arial, sans-serif"}}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#60635c]">Administration / Engineering operations</p>
          <h1 id="dc-title" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Development Center</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#60635c]">Din udviklingsportefølje, næste konkrete opgave og dokumenteret kildegrundlag.</p>
        </div>
        <span className="rounded-full bg-[#202120] px-3 py-2 text-xs font-semibold text-[#CFFF69]">v0.9 · Read-only pilot</span>
      </header>
      <p className="rounded-xl border border-[#dedfd6] bg-white px-4 py-3 text-sm font-medium">Syntetiske demonstrationsdata. Ingen aktuelle produkt- eller GitHub-resultater. Ingen skrivehandlinger.</p>
      {!accessible ? (
        <article className={panel} role="status">
          <h2 className="text-lg font-semibold">{stateLabels[view.state]}</h2>
          <p className="mt-2 text-sm text-[#60635c]">
            {view.state==="disabled" ? "Pilotfunktionen er ikke aktiveret i dette miljø." : view.state==="denied" ? "Du har ikke gyldig adgang til Development Center." : "Der findes ikke et brugbart kildegrundlag. Ingen anbefaling vises."}
          </p>
        </article>
      ) : (
        <>
          <nav aria-label="Development Center afsnit" className="flex flex-wrap gap-2 rounded-xl border border-[#dedfd6] bg-white p-2">
            <a className={anchor} href="#dc-work-plan">Arbejdsplan</a>
            <a className={anchor} href="#dc-portfolio">Portefølje</a>
            <a className={anchor} href="#dc-source">Datakilde</a>
            <Link className={anchor} prefetch={false} href="/development/center/repositories">Repository Explorer</Link>
          </nav>
          {historical && <p role="status" className="rounded-xl border border-[#a58b49] bg-[#fff9e7] px-4 py-3 text-sm">Forældet kilde: nedenstående oplysninger er historiske, ikke aktuelle anbefalinger.</p>}
          <article className="rounded-2xl bg-[#202120] p-6 text-[#F8F8F4] sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#CFFF69]">Dagens anbefaling · Demo</p>
            {recommendation ? (
              <>
                <p className="mt-4 text-sm text-[#CFFF69]">{recommendation.productName} · {recommendation.id} · {recommendation.priority}</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{recommendation.title}</h2>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[#e2e4dc]">{recommendation.reason}</p>
                <div className="mt-5 border-t border-white/20 pt-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#CFFF69]">Acceptkriterium</p><p className="mt-1 text-sm leading-6">{recommendation.accept}</p></div>
                <a className="mt-5 inline-block rounded-lg bg-[#CFFF69] px-4 py-2 text-sm font-semibold text-[#202120] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white" href={"#product-"+recommendation.productId}>Se produkt og opgave</a>
              </>
            ) : <><h2 className="mt-4 text-2xl font-semibold">Ingen aktuel anbefaling</h2><p className="mt-2 text-sm text-[#e2e4dc]">{historical?"Kilden skal genverificeres.":"Der er ingen tilgængelige, ublokerede opgaver inden for din adgang."}</p></>}
          </article>
          {view.summary && <section aria-label={historical?"Historiske nøgletal":"Nøgletal for tilladte demoprodukter"} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Synlige produkter",view.summary.products],["Ublokerede opgaver",view.summary.ready],
              ["Blokerede opgaver",view.summary.blocked],["Fejlede CI-resultater",view.summary.failedCi]
            ].map(([label,count])=><article key={label} className={panel}><h2 className="text-sm text-[#60635c]">{label}</h2><p className="mt-2 text-3xl font-semibold tabular-nums">{count}</p></article>)}
          </section>}
          <section id="dc-work-plan" aria-labelledby="dc-work-title" className={panel+" scroll-mt-4"}>
            <h2 id="dc-work-title" className="text-xl font-semibold">{historical?"Historisk arbejdsplan":"Prioriteret arbejdsplan"}</h2>
            <p className="mt-1 text-sm text-[#60635c]">Kun tilladte, ublokerede opgaver. Prioritet før score.</p>
            {view.queue.length===0 ? <p className="mt-5 text-sm">Ingen opgaver i din adgangsafgrænsning.</p> : (
              <ol className="mt-4 divide-y divide-[#dedfd6]">
                {view.queue.map((task,i)=><li key={task.id} className="flex items-start gap-4 py-4">
                  <span className="rounded-md bg-[#F8F8F4] px-3 py-2 text-sm font-semibold tabular-nums">{String(i+1).padStart(2,"0")}</span>
                  <div className="min-w-0 flex-1"><p className="text-xs text-[#60635c]">{task.productName} · {task.id} · {task.priority}</p><a className="mt-1 block font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2" href={"#product-"+task.productId}>{task.title}</a><p className="mt-1 text-sm text-[#60635c]">{task.reason}</p></div>
                  <span className="shrink-0 rounded-full border border-[#dedfd6] px-3 py-1 text-xs tabular-nums">{task.score} pt.</span>
                </li>)}
              </ol>
            )}
          </section>
          <section id="dc-portfolio" aria-labelledby="dc-portfolio-title" className="scroll-mt-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2"><h2 id="dc-portfolio-title" className="text-xl font-semibold">Produktportefølje</h2><p className="text-sm text-[#60635c]">Udviklingsfase og CI vises separat</p></div>
            {view.products.length===0 ? <p className={panel}>Ingen produkter i din adgangsafgrænsning.</p> : view.products.map(product=><article id={"product-"+product.id} key={product.id} className={panel+" scroll-mt-4"}>
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div><h3 className="font-semibold">{product.name}</h3><p className="mt-1 text-sm text-[#60635c]">{product.task.id} · {product.task.priority}</p></div>
                <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full border border-[#dedfd6] px-3 py-1">{stageLabels[product.stage]}</span><span className="rounded-full border border-[#dedfd6] px-3 py-1">CI: {ciLabels[product.ci]}</span><span className="rounded-full bg-[#202120] px-3 py-1 text-white">{product.task.blocked?"Blokeret":"Ublokeret"}</span></div>
              </header>
              <details className="mt-4 border-t border-[#dedfd6] pt-3">
                <summary className="cursor-pointer text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">Opgavedetaljer og afhængigheder</summary>
                <p className="mt-3 font-medium">{product.task.title}</p><p className="mt-1 text-sm text-[#60635c]">{product.task.reason}</p>
                <p className="mt-2 text-sm"><strong>Accept:</strong> {product.task.accept}</p>
                <p className="mt-2 text-sm"><strong>Synlige afhængigheder:</strong> {product.dependencies.length===0?"Ingen registreret inden for din adgang":product.dependencies.map(id=>view.products.find(p=>p.id===id)?.name??id).join(", ")}</p>
              </details>
            </article>)}
          </section>
          {view.source && <section id="dc-source" aria-labelledby="dc-source-title" className={panel+" scroll-mt-4"}>
            <h2 id="dc-source-title" className="text-xl font-semibold">Datakilde</h2>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-[#60635c]">Kilde</dt><dd className="font-medium">Lokal syntetisk fixture</dd></div>
              <div><dt className="text-[#60635c]">Tilstand og dataalder ved læsning</dt><dd className="font-medium">{stateLabels[view.state]} · {ageLabel(view.source.ageMinutes)}</dd></div>
              <div><dt className="text-[#60635c]">Genereret (UTC)</dt><dd><time dateTime={view.source.observedAt}>{view.source.observedAt}</time></dd></div>
              <div className="min-w-0"><dt className="text-[#60635c]">Fixture-id (SHA-1, ikke Git-commit)</dt><dd className="break-all text-xs" style={{fontFamily:"var(--font-space-mono), monospace"}}>{view.source.fixtureId}</dd></div>
            </dl>
            <a className="mt-4 inline-block text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2" href="https://github.com/Funktion360-solutions/funktion360-administration/pull/1">Se udviklingskilden i GitHub (ikke live produktdata)</a>
          </section>}
        </>
      )}
    </section>
  );
}
