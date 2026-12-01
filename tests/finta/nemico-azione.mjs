// Le azioni di un nemico contro un giocatore, con la finta Foundry (il
// Sistema, voce Confronto): di norma il Narratore tira, e i successi sono la
// soglia della difesa; con la metà il nemico non tira, e in chat va la carta
// con la soglia e le difese. Si usa con `node --import ./tests/finta/register.mjs`.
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

// L'esempio del Sistema: un buttafuori con riserva Fisica 4 colpisce col manganello. È una comparsa, e il
// Narratore prende la metà: la carta dice soglia 2, il danno del manganello più il margine, e le due difese del colpo.
const carta = await C.annunciaAzione(nemico, colpisce);
assert.equal(globalThis.__sim.rolls.length, 0, "con la metà il nemico non tira");
assert.match(carta.content, /<b>Buttafuori<\/b><small>Colpisce · su Guendalina<\/small>/);
assert.match(carta.content, /<div class="m6-nemico-carta-soglia"><b>2<\/b><span>Fisico 4 dadi · la metà è la soglia<\/span><\/div>/);
assert.match(carta.content, /Se la difesa fallisce: danno 2 Superficiali più il margine/);
assert.match(carta.content, /Ci si difende con Schivare \(Destrezza \+ Atletica\) o Parare \(Destrezza \+ Mischia\)/);
const dati = carta.getFlag("m6", C.NEMICO_AZIONE_FLAG);
assert.deepEqual([dati.nome, dati.nemico, dati.soglia, dati.danno, dati.aggravato, dati.condizione, dati.modi.map((m) => m.id), dati.bersaglio], ["Colpisce", "Buttafuori", 2, 2, false, "", ["schivare", "parare"], { uuid: "Actor.g", name: "Guendalina" }]);
assert.equal(dati.sorpresa, false, "la sorpresa la accende il Narratore sulla carta");

// Marco schiva e fa 1 successo su 2: il colpo passa con margine 1, e fa il danno del manganello più 1.
const esito = C.esitoDellaCartaDifesa({ total: 1, difficulty: dati.soglia, difesaDa: { danno: dati.danno } });
assert.deepEqual([esito.difeso, esito.margineNemico, esito.danno], [false, 1, 3]);

// La norma: il Narratore tira la riserva del nemico, e i successi sono la soglia della difesa.
globalThis.__sim.faces = [7, 8, 2, 3];
const tiro = await C.tiraNemico(nemico, { nome: colpisce.nome, riserva: colpisce.riserva, danno: colpisce.danno, aggravato: colpisce.aggravato, condizione: colpisce.condizione, difesa: colpisce.difesa });
assert.ok(tiro, "l'azione contro chi si difende è un tiro del Narratore");
const tirata = tiro.getFlag("m6", "rollCard");
assert.deepEqual([tirata.nemico.contro, tirata.nemico.azione, tirata.nemico.nemicoNome, tirata.nemico.danno, tirata.nemico.sorpresa, tirata.nemico.modi.map((m) => m.id), tirata.nemico.bersaglio.name], [true, "Colpisce", "Buttafuori", 2, false, ["schivare", "parare"], "Guendalina"]);
assert.match(tirata.nemico.conto, /^Fisico 4 dadi · i successi sono la soglia della difesa$/);
assert.equal(tirata.difficulty, 1, "contro chi si difende il tiro conta i successi: senza nemmeno uno l'azione fallisce");
// Un'azione scritta a mano senza difesa: la carta della metà dice che la difesa si decide col Narratore.
const [minaccia] = N.azioniDelNemico(N.datiNemico({ azioni: { m: { nome: "Minaccia", riserva: "social", sort: 1 } } }), [], { system: nemico.system, attributi, abilita, localize, format });
const libera = await C.annunciaAzione(nemico, minaccia);
assert.match(libera.content, /<div class="m6-nemico-carta-res">La difesa si decide col Narratore<\/div>/);
assert.deepEqual([libera.getFlag("m6", C.NEMICO_AZIONE_FLAG).modi, libera.getFlag("m6", C.NEMICO_AZIONE_FLAG).soglia, libera.getFlag("m6", C.NEMICO_AZIONE_FLAG).sorpresa], [[], 2, false]);

console.log("nemico, azioni contro chi si difende: ok,", globalThis.__sim.messages.length, "messaggi");
