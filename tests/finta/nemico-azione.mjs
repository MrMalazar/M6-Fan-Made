// Le azioni di un nemico contro un giocatore, con la finta Foundry (il
// Sistema, 1/12): il nemico non tira, in chat va la carta con la soglia e le
// difese; nell'agguato tira il Narratore contro metà della difesa del
// bersaglio. Si usa con `node --import ./tests/finta/register.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Handlebars from "handlebars";

globalThis.__sim = { rolls: [], messages: [], faces: [], situational: [] };
const it = JSON.parse(readFileSync(new URL("../../lang/it.json", import.meta.url), "utf8"));
const parola = (chiave) => chiave.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), it);
const localize = (chiave) => (typeof parola(chiave) === "string" ? parola(chiave) : chiave);
const format = (chiave, dati = {}) => Object.entries(dati).reduce((testo, [k, v]) => testo.replaceAll(`{${k}}`, String(v)), localize(chiave));
const avvisi = [];
const mago = {
  type: "mago", name: "Guendalina", uuid: "Actor.g", isOwner: true, items: new Map(),
  system: {
    sortedAttributes: { physical: [{ id: "dexterity", displayName: "Destrezza", value: 4 }], social: [], mental: [{ id: "wits", displayName: "Prontezza", value: 3 }] },
    sortedSkills: { physical: [{ id: "athletics", displayName: "Atletica", value: 3 }, { id: "brawl", displayName: "Mischia", value: 1 }], social: [], mental: [] },
    skills: { athletics: { value: 3, bonuses: [] }, brawl: { value: 1, bonuses: [] } },
    attributes: { dexterity: { value: 4 }, wits: { value: 3 } }
  },
  getFlag: () => undefined
};
globalThis.game = {
  i18n: { lang: "it", localize, format },
  settings: { get: () => "public" },
  user: { isGM: true, targets: new Set([{ name: "Guendalina", actor: mago }]) }
};
globalThis.CONFIG = { Dice: { terms: {} }, ChatMessage: { modes: { public: {}, gm: {}, blind: {}, self: {}, ic: {} } } };
globalThis.Hooks = { once() {}, on() {} };
globalThis.ChatMessage = { getSpeaker: ({ actor }) => ({ alias: actor.name }), applyMode: (d) => d, create: async (d) => { const m = { ...d, getFlag: (s, k) => d.flags?.[s]?.[k] }; globalThis.__sim.messages.push(m); return m; } };
globalThis.foundry = {
  applications: { api: { DialogV2: {} }, handlebars: { renderTemplate: async (percorso, dati) => Handlebars.compile(readFileSync(new URL(`../../${percorso.replace("systems/m6/", "")}`, import.meta.url), "utf8"))(dati) } },
  utils: { randomID: () => "id", escapeHTML: (t) => String(t) }
};
globalThis.ui = { notifications: { info: (m) => avvisi.push(m), warn: (m) => avvisi.push(`WARN ${m}`) } };

const N = await import("../../scripts/nemico.js");
const C = await import("../../scripts/nemico-chat.js");

const nemico = { type: "spc", name: "Buttafuori", img: "b.png", items: { contents: [] }, system: { standarddicepools: { physical: { value: 4 }, social: { value: 3 }, mental: { value: 2 } } } };
const armi = [{ id: "w1", type: "weapon", name: "Manganello", system: { weaponType: "melee", weaponvalue: 2 } }];
const attributi = { dexterity: "Destrezza", wits: "Prontezza", composure: "Autocontrollo", resolve: "Fermezza" };
const abilita = { athletics: "Atletica", brawl: "Mischia" };
const [colpisce] = N.azioniDelNemico(N.datiNemico({}), armi, { system: nemico.system, attributi, abilita, localize, format });

// L'esempio del Sistema: un buttafuori con riserva Fisica 4 colpisce col manganello. Il nemico non tira:
// la carta dice soglia 2 (metà di 4), il danno del manganello più il margine, e le due difese del colpo.
const carta = await C.annunciaAzione(nemico, colpisce);
assert.equal(globalThis.__sim.rolls.length, 0, "il nemico non tira");
assert.match(carta.content, /<b>Buttafuori<\/b><small>Colpisce · su Guendalina<\/small>/);
assert.match(carta.content, /<div class="m6-nemico-carta-soglia"><b>2<\/b><span>Fisico 4 dadi · la metà è la soglia<\/span><\/div>/);
assert.match(carta.content, /Se la difesa fallisce: danno 2 Superficiali più il margine/);
assert.match(carta.content, /Ci si difende con Schivare \(Destrezza \+ Atletica\) o Parare \(Destrezza \+ Mischia\)/);
const dati = carta.getFlag("m6", C.NEMICO_AZIONE_FLAG);
assert.deepEqual([dati.nome, dati.nemico, dati.soglia, dati.danno, dati.aggravato, dati.condizione, dati.modi.map((m) => m.id), dati.bersaglio], ["Colpisce", "Buttafuori", 2, 2, false, "", ["schivare", "parare"], { uuid: "Actor.g", name: "Guendalina" }]);

// Marco schiva e fa 1 successo su 2: il colpo passa con margine 1, e fa il danno del manganello più 1.
const esito = C.esitoDellaCartaDifesa({ total: 1, difficulty: dati.soglia, difesaDa: { danno: dati.danno } });
assert.deepEqual([esito.difeso, esito.margineNemico, esito.danno], [false, 1, 3]);

// L'agguato: tira il Narratore, la riserva del nemico contro metà della difesa del bersaglio. Guendalina schiva
// con 7 (Destrezza 4 più Atletica 3) e para con 5: vale la più alta, e la metà per eccesso è 4. Lo vede solo lui.
const tiro = await C.agguatoNemico(nemico, colpisce);
assert.ok(tiro, "l'agguato è un tiro");
const tirata = tiro.getFlag("m6", "rollCard");
assert.deepEqual([tirata.difficulty, tirata.nemico.danno, tirata.nemico.bersaglio.name], [4, 2, "Guendalina"]);

console.log("nemico, azioni e agguato: ok,", globalThis.__sim.messages.length, "messaggi");
