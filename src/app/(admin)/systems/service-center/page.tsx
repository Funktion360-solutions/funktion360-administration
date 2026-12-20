import type { ReactNode } from "react";
import Link from "next/link";
import { readServiceCenter } from "@/lib/service-center/read";
import { budgetState, effectiveIntegration, effectiveOperation, type Money } from "@/lib/service-center/model";

export const dynamic = "force-dynamic";
const unknown = "Ukendt";
const labels: Record<string, string> = {
  unknown, planned: "Planlagt", created: "Oprettet", not_connected: "Ikke tilsluttet",
  verified: "Verificeret i demo", operational: "Operationel i demo", degraded: "Forringet i demo",
  outage: "Nedbrud i demo", expired: "Udløbet", due: "Inden 30 dage", later: "Senere",
  warning: "Ved grænse", exceeded: "Overskredet", within: "Inden for budget",
  low: "Lav", medium: "Middel", high: "Høj",
};
function label(value: string) { return labels[value] ?? unknown; }
function formatMoney(value: Money | null) {
  return value === null ? unknown : new Intl.NumberFormat("da-DK", { style: "currency", currency: value.currency }).format(value.minor / 100);
}
function yesNo(value: boolean | null) { return value === null ? unknown : value ? "Ja" : "Nej"; }
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section id={id} className="scroll-mt-6 space-y-3">
    <h2 className="text-xl font-semibold text-[#202120]">{title}</h2>
    <div className="overflow-x-auto rounded-2xl border border-black/10 bg-white">{children}</div>
  </section>;
}
function Table({ headers, rows }: { headers: string[]; rows: (string | number)[][] }) {
  return <table className="w-full border-collapse text-left text-sm">
    <thead className="bg-[#f8f8f4] text-[#202120]"><tr>{headers.map(h => <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
    <tbody>{rows.length ? rows.map((row, i) => <tr key={i} className="border-t border-black/10">{row.map((cell, j) => <td key={j} className="px-4 py-3 align-top text-[#202120]">{cell}</td>)}</tr>) :
      <tr><td colSpan={headers.length} className="px-4 py-6 text-black/60">Ingen poster i demoen.</td></tr>}</tbody>
  </table>;
}
function Stat({ title, value, detail }: { title: string; value: number; detail: string }) {
  return <div className="rounded-2xl border border-black/10 bg-white p-5">
    <p className="text-sm font-medium text-black/65">{title}</p>
    <p className="mt-2 text-3xl font-semibold tabular-nums text-[#202120]">{value}</p>
    <p className="mt-1 text-xs text-black/60">{detail}</p>
  </div>;
}
const sections = [
  ["vendors", "Leverandører"], ["subscriptions", "Abonnementer"], ["budgets", "Budget & kredit"],
  ["domains", "Domæner"], ["renewals", "Fornyelser"], ["integrations", "Integrationer"],
  ["responsibility", "Ansvar & vilkår"], ["risks", "Risici"], ["audit", "Revisionsspor"],
];

export default async function ServiceCenterPage() {
  const { snapshot: s, summary: d } = await readServiceCenter();
  const vendor = (id: string) => s.vendors.find(v => v.id === id)?.name ?? unknown;
  const service = (id: string) => s.services.find(v => v.id === id)?.name ?? unknown;
  return <div className="mx-auto max-w-[1500px] space-y-8">
    <header className="border-b border-black/10 pb-6">
      <Link href="/systems/integrations" prefetch={false} className="text-sm underline focus-visible:outline-2">Systemer & integrationer</Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#202120]">Service &amp; Subscription Center</h1>
      <p className="mt-2 text-sm text-black/65">Interne leverandører, aftaler og driftsafhængigheder.</p>
      <div role="status" className="mt-4 rounded-xl bg-[#cfff69] px-4 py-3 text-sm text-[#202120]">
        <strong>Syntetisk demo · kun læsning.</strong> Reference: {s.asOf}. Ingen faktiske konti, priser, integrationer, målinger eller revisionshændelser.
      </div>
    </header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Stat title="Leverandører" value={d.vendorCount} detail={d.serviceCount + " abonnementer i demoen"} />
      <Stat title="Udløb / næste 30 dage" value={d.urgentCount} detail={d.unknownRenewalCount + " ukendte datoer"} />
      <Stat title="Budgetadvarsler" value={d.budgetAlerts} detail={d.unknownBudgets + " ukendte budgetter"} />
      <Stat title="Høj risiko" value={d.highRiskCount} detail={d.unknownOwnerCount + " abonnementer uden ejer"} />
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl bg-[#202120] p-5 text-white">
        <h2 className="text-sm text-white/75">Kendt månedligt prisestimat (demo)</h2>
        {Object.entries(d.monthly).map(([currency, minor]) => <p key={currency} className="mt-2 text-2xl font-semibold text-[#cfff69]">{formatMoney({ minor, currency: currency as Money["currency"] })}</p>)}
        {!Object.keys(d.monthly).length && <p className="mt-2">Ukendt</p>}
        <p className="mt-2 text-sm text-white/75">{d.unknownPriceCount} ukendte priser er ikke medregnet. Årspris / 12; valutaer vises separat. Forbrug og kredit er ikke modregnet.</p>
      </section>
      <section className="rounded-2xl border border-black/10 bg-white p-5">
        <h2 className="font-semibold">Uafhængige statustrin</h2>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
          {[["Konti oprettet", d.accountCreatedCount], ["Integrationer verificeret i demo", d.integratedCount], ["Operationelle i demo", d.operationalCount]].map(([name, count]) =>
            <div key={name}><dt className="text-black/65">{name}</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{count}</dd></div>)}
        </dl>
        <p className="mt-3 text-xs text-black/65">En oprettet konto er ikke bevis på integration eller drift.</p>
      </section>
    </div>
    <nav aria-label="Service Center moduler" className="flex flex-wrap gap-2">
      {sections.map(([id, name]) => <a key={id} href={"#" + id} className="rounded-lg border border-black/15 bg-white px-3 py-2 text-sm hover:bg-[#cfff69] focus-visible:outline-2">{name}</a>)}
    </nav>
    <Section id="vendors" title="Leverandørregister"><Table headers={["Leverandør", "Kategori", "Ansvar"]} rows={s.vendors.map(v => [v.name, v.category, v.owner ?? unknown])} /></Section>
    <Section id="subscriptions" title="Abonnementer"><Table headers={["Abonnement", "Leverandør", "Pris", "Periode", "Fornyelse"]} rows={s.services.map(v => [v.name, vendor(v.vendorId), formatMoney(v.price), v.billingPeriod === "month" ? "Måned" : v.billingPeriod === "year" ? "År" : unknown, v.renewalOn ?? unknown])} /></Section>
    <Section id="budgets" title="Kredit & forbrugsbudget"><Table headers={["Abonnement", "Periode", "Budget", "Brugt", "Kredit", "Rest", "Status"]} rows={s.budgets.map(b => { const state = budgetState(b); return [service(b.serviceId), b.period ?? unknown, formatMoney(b.limit), formatMoney(b.consumed), formatMoney(b.credit), state.remaining === null || !b.limit ? unknown : formatMoney({ ...b.limit, minor: state.remaining }), label(state.state)]; })} /></Section>
    <Section id="domains" title="Domæner"><Table headers={["Domæne", "Abonnement", "Udløb", "Automatisk fornyelse"]} rows={s.domains.map(v => [v.name, service(v.serviceId), v.expiresOn ?? unknown, yesNo(v.autoRenew)])} /></Section>
    <Section id="renewals" title="Udløb & fornyelser"><Table headers={["Aftale", "Type", "Dato", "Dage", "Status", "Auto"]} rows={d.renewals.map(v => [v.name, v.kind, v.date ?? unknown, v.days ?? unknown, label(v.state), yesNo(v.autoRenew)])} /></Section>
    <Section id="integrations" title="Konti, integrationer & drift"><Table headers={["Abonnement", "Konto", "Integration", "Integrationskontrol", "Drift", "Driftskontrol"]} rows={s.services.map(v => [v.name, label(v.account), label(effectiveIntegration(v)), v.integrationCheckedOn ?? unknown, label(effectiveOperation(v)), v.operationCheckedOn ?? unknown])} /></Section>
    <Section id="responsibility" title="Ansvar & licensvilkår"><Table headers={["Abonnement", "Ansvarlig", "Licensvilkår"]} rows={s.services.map(v => [v.name, v.owner ?? unknown, v.licenseTerms ?? unknown])} /></Section>
    <Section id="risks" title="Risici"><Table headers={["Abonnement", "Risiko", "Niveau", "Afhjælpning"]} rows={s.risks.map(v => [service(v.serviceId), v.description, label(v.severity), v.mitigation])} /></Section>
    <Section id="audit" title="Revisionsspor · simuleret"><Table headers={["Dato", "Abonnement", "Aktør", "Hændelse"]} rows={s.audit.map(v => [v.date, service(v.serviceId), v.actor, v.action])} /></Section>
  </div>;
}
