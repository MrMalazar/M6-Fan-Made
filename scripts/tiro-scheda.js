/**
 * Il tiro composto sulla scheda (16/9): la parte che parla con Foundry.
 * Lo stato vive nella scheda (`sheet._tiro`), puro (tiro.js); qui stanno
 * i clic dei nove riquadri, il contesto per il riquadro del Tiro e il
 * lancio, che passa dal motore del ramo C senza finestra di conferma.
 */
import { MODULE_ID } from "./constants.js";
import { applicaVerdetto, chiediVerdetto, dalNarratore, notaVerdetto, scriviDalNarratore, tiroInAttesa, VERDETTO_SECONDI } from "./verdetto-narratore.js";
import {
  calculateAretePrize,
  getArete,
  normalizeMagickRollOptions,
  prepareAreteTraits,
  recordEffect,
  THRESHOLD_CAP
} from "./arete.js";
import { addParadoxToBalance, getMagickBalance } from "./magick-balance.js";
import { testoCosto } from "./ramo-c.js";
import { INCANTESIMI_FLAG, prepareIncantesimi } from "./incantesimi.js";
import { FORMULE_M6 } from "./data/formule.js";
import { dadiDeiDanni } from "./danni.js";
import { effettoBussola, menuBussolaModi, menuBussolaVoci, registraBussola, sceltaDalMenu, statoBussola, statoDelMenu, testoBussola } from "./bussola.js";
import { AVANZAMENTI_FLAG, avanzamentiDi, mancanoAlProssimo } from "./formule-avanzamenti.js";
import { scopesInParole } from "./ongoing-magick.js";
import { findMageRollTrait, selectorsForMageRollTrait, skillRollCard } from "./mage-roll-selection.js";
import {
  attivaEffetti,
  contoPoteri,
  findPotere,
  idVarianteAttiva,
  POTERI_USI_FLAG,
  potereLabel,
  poteriDelPersonaggio,
  poteriOfSphere,
  pagamentoDelPotere,
  puoUsare,
  registraUso,
  spezzaIdPotere,
  tiroDelPotere,
  VARIANTE_ATTIVA,
  variantiDelPotere
} from "./poteri.js";
import { getSalute } from "./salute.js";
import { condizioniDelTiro, testoCondizioniDelTiro, tipoDelTiro } from "./condizioni.js";
import { traitIcon } from "./tratti-icone.js";

export { poteriOfSphere };
import { renderRollCard, rollSymbols } from "./roll-card.js";
import { ambitiDelLancio, canRaiseScope, EPIC_SCOPE, epicita, nextScopeMode, ordinaAmbiti, SCOPE_ICONS, SCOPES, scopeMin, scopeModeOf, scopeModes, SCOPES_PER_CAST } from "./scopes.js";
import { prepareSpheres } from "./spheres.js";
import {
  bumpContro,
  bumpSoglia,
  clearTiro,
  contoTiro,
  DADI_ADJUST_CAP,
  emptyTiro,
  EXTRA_DICE_CAP,
  isMagick,
  loadSpell,
  pickAttribute,
  pickDifesa,
  pickPower,
  pickSkill,
  pickSpecialty,
  pillsOf,
  quintessenceDice,
  removePill,
  setDadi,
  setExtra,
  setKind,
  setBussola,
  setDissonanza,
  setQuintessence,
  setScope,
  setSoglia,
  SOGLIA_MANO_CAP,
  sogliaAMano,
  TIRO_KINDS,
  tiroSize,
  toggleArete,
  toggleCondizioneTiro,
  togglePrize,
  setIndulgi,
  toggleSphere,
  toggleTrait
} from "./tiro.js";
import { DIFESE, DIFESE_FISICHE, DIFESE_ORDINE, paradossoDelLancio, SOGLIA_ABILITA_MAX, SOGLIA_MAGICK_MAX, SOGLIA_MIN } from "./sistema.js";

/** La bandiera con la lettura scelta di ogni Ambito (16/9 sera). */
export const SCOPE_MODES_FLAG = "scopeModes";

/** Il tipo di tiro per i tre tasti: la casella del vecchio dialogo che accende. */
const KIND_OPTIONS = Object.freeze({
  accidentale: { coincidental: true },
  volgare: { vulgar: true },
  testimoni: { witnesses: true }
});

function count(value) {
  return Math.max(Math.trunc(Number(value) || 0), 0);
}

/** Lo stato del tiro della scheda, creato al primo uso. */
export function tiroOf(sheet) {
  sheet._tiro ??= emptyTiro();
  return sheet._tiro;
}

/**
 * L'incantesimo in catena: quello scritto nel Grimorio, o quello che viaggia
 * nello stato del tiro (una Formula caricata dalla pagina Formule, 26/9).
 */
export function spellOf(actor, tiro) {
  if (!tiro?.spell) return null;
  const stored = actor.getFlag(MODULE_ID, INCANTESIMI_FLAG) ?? {};
  return stored[tiro.spell] ?? tiro.spellData ?? null;
}

/**
 * Un effetto entra nel Tiro della prima pagina (Blue, 26/9: «lanciabile come
 * lancio attivo fatto dalla scheda prendendo i valori preparati
 * nell'effetto»): Areté, Sfere, Ambiti, Attributo e Abilità com'erano
 * scritti, il premio e il tipo; la scheda va alla prima pagina, e lì si tira
 * coi tre tasti. Entra sempre da capo: il compositore si svuota prima.
 */
export async function caricaNelTiro(sheet, id, spell) {
  const owned = prepareSpheres(sheet.actor).selected.map((sphere) => sphere.id);
  sheet._tiro = loadSpell(emptyTiro(), id, spell, { owned });
  sheet.changeTab("stats", "primary");
  await sheet.render({ parts: ["stats"] });
}

/**
 * La difesa da un nemico (27/9; 1/12): il Tiro della prima pagina con la
 * soglia già scritta e la difesa già messa. `difesa` è una delle tre difese
 * (Animo, Lucidità, Guardia: due Attributi, senza Abilità), oppure «schivare»
 * o «parare» (Destrezza più Atletica, Destrezza più Mischia); senza, valgono
 * l'Attributo e l'Abilità scritti sull'effetto.
 * Non tocca il comportamento del Tiro di oggi: è solo un tiro preparato.
 */
export async function caricaResistenza(sheet, { soglia = 0, attribute = "", skill = "", difesa = "", attacco = null } = {}) {
  let tiro = emptyTiro();
  // L'azione da cui ci si difende viaggia col tiro: a tiro fatto la carta dice se il colpo passa e con che danno.
  const successi = attacco?.successi === null || attacco?.successi === undefined ? null : Math.max(Math.trunc(Number(attacco.successi) || 0), 0);
  if (attacco) tiro.attacco = { nome: String(attacco.nome ?? ""), nemico: String(attacco.nemico ?? ""), danno: Math.max(Math.trunc(Number(attacco.danno) || 0), 0), aggravato: Boolean(attacco.aggravato), condizione: String(attacco.condizione ?? ""), modo: String(attacco.modo ?? ""), successi, sorpresa: Boolean(attacco.sorpresa) };
  const modo = String(difesa ?? "");
  const fisica = DIFESE_FISICHE[modo];
  const secondo = fisica ? fisica.skill : String(skill ?? "");
  if (DIFESE_ORDINE.includes(modo)) tiro = pickDifesa(tiro, modo);
  else if (fisica) tiro = pickAttribute(tiro, fisica.attribute);
  else if (attribute) tiro = pickAttribute(tiro, String(attribute).replace(/^attribute:/, ""));
  else if (secondo.startsWith("attribute:")) tiro = pickAttribute(tiro, secondo.slice("attribute:".length));
  // Il Tiro tiene un Attributo e un'Abilità: due Attributi insieme li porta solo una difesa.
  if (!tiro.difesa && secondo && !secondo.startsWith("attribute:")) tiro = pickSkill(tiro, secondo.includes(":") ? secondo : `skill:${secondo}`);
  // La soglia del nemico è tutta a mano (30/9): in un tiro di Abilità non c'è conto sotto.
  tiro = setSoglia(tiro, Math.max(Math.trunc(Number(soglia) || 0), 0));
  // Chi è sorpreso tira con 2 dadi in meno, difesa compresa (il Sistema, voce Sorpresa).
  if (tiro.attacco?.sorpresa) tiro = setDadi(tiro, -DADI_SORPRESA);
  sheet._tiro = tiro;
  sheet.changeTab?.("stats", "primary");
  await sheet.render({ parts: ["stats"] });
  return tiro;
}

/** I dadi che la Sorpresa toglie a tutti i tiri di chi è sorpreso, difesa compresa (il Sistema, voce Sorpresa). */
export const DADI_SORPRESA = 2;

/** Quanto vale una difesa sulla scheda di un Mago: i suoi due tratti sommati (le tre difese, schivare, parare). */
export function valoreDellaDifesa(actor, modo) {
  const known = prepareAreteTraits(actor, { localize: game.i18n.localize.bind(game.i18n), lang: game.i18n.lang });
  const fisica = DIFESE_FISICHE[modo];
  const chiavi = DIFESE[modo]
    ? DIFESE[modo].map((id) => `attribute:${id}`)
    : (fisica ? [`attribute:${fisica.attribute}`, `skill:${fisica.skill}`] : []);
  return chiavi.reduce((somma, chiave) => somma + count(findMageRollTrait(known, chiave)?.value), 0);
}

/** I dadi dei Tratti scelti: la somma dei bonus scritti sugli oggetti. */
export function traitDiceOf(actor, ids = []) {
  let total = 0;
  for (const id of ids) {
    const item = actor.items?.get?.(id);
    for (const bonus of item?.system?.bonuses ?? []) total += Math.trunc(Number(bonus?.value) || 0);
  }
  return total;
}

/** Sotto metà Salute (Adrenalina): le caselle libere sono meno della metà. */
export function saluteSottoMeta(actor) {
  const salute = getSalute(actor);
  return salute.max > 0 && (salute.max - salute.total) < salute.max / 2;
}

/**
 * I numeri della scheda che il conto vuole: Areté, Attributo, Abilità,
 * Tratti, Quintessenza sulla Ruota, Tipo del Credo, potere scelto (con
 * la variante «attivo» e quello che i suoi effetti chiedono: le Sfere
 * conosciute, i poteri per Sfera, la Salute). Con un potere attivo la
 * Quintessenza spendibile in dadi è quella che resta dopo il suo costo.
 */
export function contoInputs(actor, tiro, { traits = null } = {}) {
  const known = traits ?? prepareAreteTraits(actor, { localize: game.i18n.localize.bind(game.i18n), lang: game.i18n.lang });
  const attribute = tiro.attribute ? findMageRollTrait(known, `attribute:${tiro.attribute}`) : null;
  const skill = tiro.skill ? findMageRollTrait(known, tiro.skill) : null;
  // La difesa (1/12): i suoi due Attributi, sommati; prende il posto di Attributo e Abilità.
  const coppia = tiro.difesa ? (DIFESE[tiro.difesa] ?? []).map((id) => findMageRollTrait(known, `attribute:${id}`)).filter(Boolean) : [];
  const difesa = coppia.length === 2
    ? { id: tiro.difesa, label: game.i18n.localize(`M6.Difese.${tiro.difesa}`), value: coppia.reduce((somma, trait) => somma + count(trait.value), 0), traits: coppia }
    : null;
  // Il potere scelto, fra quelli che il personaggio ha inserito (21/9); l'id porta la variante (tappa 3).
  const rows = poteriDelPersonaggio(actor);
  const { id: powerId, variant } = spezzaIdPotere(tiro.power);
  const power = tiro.power ? findPotere(powerId, rows) : null;
  const powerCost = power && attivaEffetti(power, variant) ? count(power.costValue) : 0;
  // Le Condizioni (29/9): quelle che pesano sul tipo del tiro, meno quelle tolte a mano.
  const tipo = tipoDelTiro({ attribute: difesa ? difesa.traits[0] : attribute, skill: difesa ? null : skill });
  // La Formula (il Sistema): un incantesimo che porta una Formula conta i suoi avanzamenti, e il premio non si applica.
  const formulaId = String(spellOf(actor, tiro)?.formula ?? "");
  const avanzamenti = avanzamentiDi(actor.getFlag?.(MODULE_ID, AVANZAMENTI_FLAG) ?? {}, formulaId);
  // La Bussola (la scala del 16/11): le voci, la scena già servita e la scala del personaggio.
  const bussola = statoBussola(actor);
  // Il Primordio (1/12): solo chi ha questa Sfera può pagare un potere in Paradosso.
  const primordio = prepareSpheres(actor).selected.some((sphere) => sphere.id === "prime");
  return {
    known,
    attribute,
    skill,
    difesa,
    tipo,
    bussola,
    primordio,
    inputs: {
      condizioni: condizioniDelTiro(actor.items ?? [], tipo, tiro.condizioni),
      arete: getArete(actor).value,
      attributeValue: attribute?.value ?? 0,
      skillValue: skill?.value ?? 0,
      difesaValue: difesa?.value ?? 0,
      traitDice: traitDiceOf(actor, tiro.traits),
      // La Bussola: l'effetto della scelta sul tiro (i dadi, la difficoltà, la Quintessenza, la volta).
      bussola: effettoBussola(tiro.bussola, bussola),
      formula: { attiva: Boolean(formulaId), id: formulaId, avanzamenti: avanzamenti.punti, dadi: avanzamenti.dadi },
      // Il potere attivo impegna la sua Quintessenza; se non basta, chi ha il Primordio lo paga in Paradosso (il Sistema), e resta tutta per i dadi.
      quintessenceAvailable: getMagickBalance(actor).quintessence - pagamentoDelPotere(powerCost, getMagickBalance(actor).quintessence, { primordio }).quintessenza,
      power,
      powerCost,
      powerCtx: power ? {
        spheresOwned: prepareSpheres(actor).selected.map((sphere) => sphere.id),
        poteriConti: contoPoteri(rows),
        saluteMeta: saluteSottoMeta(actor)
      } : {}
    }
  };
}

/** Il testo di una nota del potere per la scheda e la carta: il numero e la frase del libretto. */
export function testoNotaPotere(note, name, localize, format) {
  const scope = note.scope ? localize(`M6.Scopes.${note.scope}`) : "";
  const value = note.value > 0 && ["dice", "threshold"].includes(note.on) ? `+${note.value}` : String(note.value ?? "");
  const testa = note.on === "nota" ? name : format(`M6.Tiro.PotereNote.${note.on}`, { name, value, scope });
  return note.nota ? `${testa} · ${note.nota}` : testa;
}

/** Il perché un effetto resta fuori: il tipo di tiro, una Sfera che manca, una condizione, la scelta da fare. */
export function testoEsclusoPotere(entry, name, localize, format) {
  const motivo = String(entry?.motivo ?? "");
  let perche;
  if (motivo.startsWith("sfera:")) perche = format("M6.Tiro.PotereEscluso.sfera", { sphere: localize(`M6.Spheres.${motivo.slice("sfera:".length)}`) });
  else if (motivo.startsWith("tiro:")) perche = localize(`M6.Tiro.PotereEscluso.tiro.${motivo.slice("tiro:".length)}`);
  else perche = localize(`M6.Tiro.PotereEscluso.${motivo}`);
  return `${name}: ${perche}`;
}

/** Le righe del potere per il riquadro e la carta: le note che valgono, e gli effetti rimasti fuori col perché. */
export function notePotere(conto, power, localize, format) {
  if (!power) return { note: [], esclusi: [] };
  const name = potereLabel(power, localize);
  return {
    note: (conto.powerNotes ?? []).map((note) => testoNotaPotere(note, name, localize, format)),
    esclusi: (conto.powerSkipped ?? []).map((entry) => testoEsclusoPotere(entry, name, localize, format))
  };
}

/**
 * I nomi dei pezzi in catena, per le pillole: Areté col valore, Sfere,
 * Ambiti, Attributi e Abilità col valore, il potere, i Tratti coi dadi,
 * l'incantesimo col nome.
 */
function pillNames(actor, tiro, { known, inputs, difesa = null }) {
  const localize = game.i18n.localize.bind(game.i18n);
  const arete = getArete(actor);
  const spell = spellOf(actor, tiro);
  return {
    arete: { label: localize("M6.Arete.Label"), value: arete.value },
    spheres: Object.fromEntries(prepareSpheres(actor).all.map((sphere) => [sphere.id, localize(sphere.label)])),
    scopes: Object.fromEntries(SCOPES.map((id) => [id, localize(`M6.Scopes.${id}`)])),
    attributes: Object.fromEntries((known?.attributes ?? []).map((trait) => [trait.id, { label: trait.label, value: trait.value }])),
    skills: Object.fromEntries((known?.skills ?? []).map((trait) => [trait.key, { label: trait.label, value: trait.value }])),
    difese: difesa ? { [difesa.id]: { label: difesa.label, value: difesa.value } } : {},
    // Il potere, con «· attivo» se è la variante attiva (tappa 3).
    power: tiro.power && inputs?.power ? { [tiro.power]: spezzaIdPotere(tiro.power).variant ? `${potereLabel(inputs.power, localize)} · ${localize("M6.Poteri.Tipo.attivo")}` : potereLabel(inputs.power, localize) } : {},
    traits: Object.fromEntries((tiro.traits ?? []).map((id) => {
      const item = actor.items?.get?.(id);
      const dice = traitDiceOf(actor, [id]);
      return [id, { label: item?.name ?? id, value: dice || null }];
    })),
    spells: tiro.spell ? { [tiro.spell]: String(spell?.name ?? "").trim() || localize("M6.Tabs.Grimorio") } : {}
  };
}

/** I pezzi della catena che fanno la soglia: l'incantesimo, le Sfere, gli Ambiti (Blue, 27/9). */
export const KINDS_SOGLIA = Object.freeze(["spell", "sphere", "scope"]);

/** Un numero com'è: «3», «−2», «0». */
function numero(value) {
  const n = Math.trunc(Number(value) || 0);
  return n < 0 ? `−${-n}` : String(n);
}

/** Un numero col segno davanti: «+1», «−2», «0». */
function conSegno(value) {
  const n = Math.trunc(Number(value) || 0);
  if (n > 0) return `+${n}`;
  return n < 0 ? `−${-n}` : "0";
}

/** La chiave di un'Abilità senza il tipo davanti («skill:athletics» → «athletics»); le Specifiche non hanno sigillo. */
function skillIconOf(key) {
  const [type, id] = String(key ?? "").split(":", 2);
  return type === "skill" ? traitIcon(id) : "";
}

/**
 * Le righe degli Ambiti nella Soglia della Magick (Blue, 1/10: «nella
 * soglia deve comparire solo il simbolo dell'ambito e la descrizione del
 * livello dell'ambito nella quale è stato scelto»). In cima l'Epicità
 * (2/10), staccata, che vale almeno 1; sotto i sei Ambiti in ordine
 * alfabetico. Ognuna col simbolo, la lettura del livello dichiarato nella
 * lente che vale (quella scelta sulla scheda, o la prima della tavola) e il
 * livello; a zero la riga è spenta e legge la base. Il nome dell'Ambito, la
 * lente (se ce n'è più d'una) e la spiegazione lunga stanno nel sorvolo; la
 * × solo sugli alzati (sull'Epicità, sopra l'1: la riporta a 1).
 */
export function righeAmbiti(tiro, localize = (key) => key, { tavola = null, modi = {}, arete = null } = {}) {
  const table = tavola ?? scopeModes(localize, { arete });
  return SCOPES.map((id) => {
    const label = String(localize(`M6.Scopes.${id}`));
    const base = id === EPIC_SCOPE;
    const level = base ? epicita(tiro?.scopes) : count(tiro?.scopes?.[id]);
    const mode = scopeModeOf(table, id, modi?.[id]);
    const reading = String(mode?.readings?.[level] ?? "");
    const spiegazione = String(mode?.hints?.[level] ?? "");
    const lente = (table[id]?.length ?? 0) > 1 ? (mode?.short || mode?.label || "") : "";
    const titolo = lente ? `${label} · ${lente} ${level}` : `${label} ${level}`;
    return {
      kind: "scope",
      id,
      base,
      fa: SCOPE_ICONS[id] ?? "",
      label,
      name: reading || String(level),
      value: numero(level),
      spenta: level === 0,
      hint: spiegazione ? `${titolo}: ${spiegazione}` : titolo,
      via: level > scopeMin(id)
    };
  }).sort((a, b) => ordinaAmbiti(a, b, globalThis.game?.i18n?.lang ?? "it"));
}

/**
 * Il contesto del riquadro del Tiro, rifatto sul mock del 30/9 (Blue: «troppo
 * bombardamento informativo», «voglio anche i simboli correlati a quello che
 * viene messo», solo «Soglia», il ritocco resta anche al giocatore) e sulla
 * quarta passata dell'1/10 («meno parole ci sono, meglio è»).
 *
 * In testa il tipo di tiro a parole e, nella Magick, la Sfera col sigillo e
 * l'incantesimo (l'Areté resta fra le pillole, ma non si stampa: il tipo lo
 * dice già). Sotto, due colonne: la Riserva (chi dà dadi: Attributo,
 * Abilità, Specializzazione, bonus, Quintessenza, potere, Tratti, Condizioni
 * in meno) e la Soglia (i successi che servono, col premio dell'Areté che la
 * abbassa). Nella Magick la Soglia mostra
 * sempre i sei Ambiti, in ordine alfabetico: il simbolo, la lettura del
 * livello scelto nella lente che vale (quella scelta, o la prima) e il
 * livello; a zero la riga è spenta. Il nome dell'Ambito, la lente e la
 * spiegazione lunga stanno nel sorvolo. Ogni riga porta il simbolo del
 * pezzo com'è nella scheda, il nome, il valore e la × per toglierlo. In
 * fondo a ogni colonna un numero solo, il totale, col meno e il più: nella
 * Riserva il ritocco (dentro il totale, la matita dice di quanto), nella
 * Soglia quanto si alza o si abbassa sopra il conto degli Ambiti, e
 * nell'Abilità la soglia intera. Poi, in una riga, l'esito (i dadi che si
 * tirano, tutti, e i successi che servono), la coppia Quintessenza | Paradosso, Indulgi (il lato) e
 * realtà e Dal Narratore; infine i tasti col solo nome, che spenti dicono
 * cosa manca.
 */
export function prepareTiroContext(actor, tiro, { traits = null } = {}) {
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const { known, attribute, skill, difesa, inputs, tipo, bussola } = contoInputs(actor, tiro, { traits });
  const conto = contoTiro(tiro, inputs);
  const parolaBussola = testoBussola(inputs.bussola, localize, format);
  const arete = getArete(actor);
  const magick = isMagick(tiro);
  const potere = notePotere(conto, inputs.power, localize, format);
  const nomi = pillNames(actor, tiro, { known, inputs, difesa });
  const pills = pillsOf(tiro, nomi);
  const sfere = Object.fromEntries(prepareSpheres(actor).all.map((sphere) => [sphere.id, { label: localize(sphere.label), icon: sphere.icon }]));
  // La lente di ogni Ambito: quella scelta sulla scheda, o la prima della tavola.
  const modiAmbiti = actor.getFlag?.(MODULE_ID, SCOPE_MODES_FLAG) ?? {};
  const tavolaAmbiti = scopeModes(localize, { arete: arete.value });

  const testa = { tipo: magick ? "magick" : (tiro.attribute || tiro.skill || tiro.difesa ? "abilita" : ""), label: "", hint: "", arete: null, spheres: [], spell: null };
  testa.label = localize(magick ? "M6.Tiro.KindMagick" : (tiro.difesa ? "M6.Tiro.KindDifesa" : "M6.Tiro.KindSkill"));
  if (!magick && tipo) testa.hint = localize(`M6.Condizioni.Tipi.${tipo}`);
  const riserva = [];
  // La Soglia della Magick (1/10): i sei Ambiti, sempre, in ordine alfabetico. La riga legge il livello
  // dichiarato con la lente che vale; la × c'è solo su quelli alzati (riporta a zero).
  const soglia = magick ? righeAmbiti(tiro, localize, { tavola: tavolaAmbiti, modi: modiAmbiti }) : [];
  for (const pill of pills) {
    switch (pill.kind) {
      case "spell":
        testa.spell = { id: pill.id, name: pill.label, hint: localize("M6.Tiro.IncantesimoHint") };
        break;
      case "arete":
        testa.arete = { value: pill.value, label: `${pill.label} ${pill.value}`, hint: localize("M6.Tiro.AreteHint") };
        break;
      case "sphere":
        testa.spheres.push({ id: pill.id, label: sfere[pill.id]?.label ?? pill.label, icon: sfere[pill.id]?.icon ?? "", hint: localize("M6.Tiro.SphereHint") });
        break;
      case "scope":
        // Gli Ambiti stanno già nella Soglia, tutti e sei.
        break;
      case "attribute":
        riserva.push({ kind: "attribute", id: pill.id, img: traitIcon(pill.id), name: pill.label, value: numero(pill.value), hint: localize("M6.Tiro.AttributeHint"), via: true });
        break;
      case "difesa":
        // La difesa (1/12): una riga sola, col valore dei suoi due Attributi.
        riserva.push({ kind: "difesa", id: pill.id, fa: "fa-solid fa-shield-halved", name: pill.label, value: numero(pill.value), hint: localize(`M6.Difese.Hint.${pill.id}`), via: true });
        break;
      case "skill":
        riserva.push({ kind: "skill", id: pill.id, img: skillIconOf(pill.id), name: pill.label, value: numero(pill.value), hint: localize("M6.Tiro.SkillHint"), via: true });
        break;
      case "specialty":
        riserva.push({ kind: "specialty", id: pill.id, skill: pill.skill, img: skillIconOf(pill.skill), name: pill.label, value: numero(pill.value), hint: localize("M6.Tiro.SpecialtyHint"), indent: true, via: true });
        break;
      case "trait": {
        const item = actor.items?.get?.(pill.id);
        riserva.push({ kind: "trait", id: pill.id, img: String(item?.img ?? ""), name: pill.label, value: pill.value ? numero(pill.value) : "", hint: pill.value ? format("M6.Tiro.TraitHintDice", { dice: conSegno(pill.value) }) : localize("M6.Tiro.TraitHint"), via: true });
        break;
      }
      case "power": {
        // Il potere (tappa 3): una riga dove pesa, coi dadi nella Riserva (anche la soglia che spostava,
        // girata in dadi finché il catalogo non passa al Sistema) e, nella Soglia, il conto degli Ambiti
        // che cambia; se non tocca i numeri sta nella Riserva col solo nome. Le sue note nel sorvolo.
        const power = inputs.power;
        const icon = power?.sphere ? sfere[power.sphere]?.icon ?? "" : "";
        const hint = [...potere.note, ...potere.esclusi].join("\n");
        const sogliaPotere = conto.computed - conto.scopeThreshold;
        const righe = [];
        if (conto.powerDice !== 0) righe.push(riserva);
        if (sogliaPotere !== 0) righe.push(soglia);
        if (!righe.length) righe.push(riserva);
        for (const colonna of righe) {
          const dadiPotere = conto.powerDice > 0 ? numero(conto.powerDice) : (conto.powerDice < 0 ? conSegno(conto.powerDice) : "");
          const value = colonna === soglia ? conSegno(sogliaPotere) : dadiPotere;
          colonna.push({ kind: "power", id: pill.id, img: icon, disc: Boolean(icon), name: pill.label, value, hint, via: true });
        }
        break;
      }
      default:
        break;
    }
  }
  // Il premio dell'Areté (il Sistema): abbassa la soglia, con la spunta; spento mostra quanto toglierebbe.
  // Nelle Formule non si applica: al suo posto, nella Riserva, i dadi dei suoi avanzamenti.
  if (magick && conto.formula) {
    const f = inputs.formula;
    soglia.push({ kind: "prize", id: "prize", img: `systems/${MODULE_ID}/assets/icons/ui/arete.svg`, name: localize("M6.Arete.Prize"), value: "", off: true, hint: localize("M6.Formule.SenzaPremio") });
    riserva.push({ kind: "formula", id: "formula", fa: "fa-solid fa-scroll", name: localize("M6.Formule.Avanzamenti"), value: conto.formulaDice ? numero(conto.formulaDice) : "", off: !conto.formulaDice, hint: format(mancanoAlProssimo(f.avanzamenti) ? "M6.Formule.AvanzamentiHint" : "M6.Formule.AvanzamentiPieno", { punti: f.avanzamenti, dadi: f.dadi, mancano: mancanoAlProssimo(f.avanzamenti) }) });
  } else if (magick) {
    const on = Boolean(tiro.prize);
    const vale = on ? (conto.prize || conto.prizeDice) : calculateAretePrize(arete.value);
    // Contro chi si difende (1/12) il premio non abbassa la soglia: sta nella Riserva, e dà dadi.
    if (conto.contro > 0) riserva.push({ kind: "prize", id: "prize", img: `systems/${MODULE_ID}/assets/icons/ui/arete.svg`, name: localize("M6.Arete.Prize"), value: numero(vale), check: { action: "tiroPrize", on }, off: !on, hint: format("M6.Arete.PrizeDadiHint", { arete: arete.value }) });
    else soglia.push({ kind: "prize", id: "prize", img: `systems/${MODULE_ID}/assets/icons/ui/arete.svg`, name: localize("M6.Arete.Prize"), value: conSegno(-vale), check: { action: "tiroPrize", on }, off: !on, hint: format("M6.Arete.PrizeHint", { arete: arete.value }) });
  }
  // Contro chi si difende (1/12): la difesa del bersaglio di un incantesimo, col meno e il più. A zero non c'è
  // nessuno; scritta, la soglia è la più alta fra gli Ambiti e lei. Nelle Formule il conto è lo stesso.
  if (magick) soglia.push({ kind: "contro", id: "contro", fa: "fa-solid fa-shield-halved", name: localize("M6.Tiro.Contro"), stepper: { action: "tiroContro", value: numero(conto.contro), min: !conto.contro, max: conto.contro >= SOGLIA_MAGICK_MAX }, off: !conto.contro, hint: localize("M6.Tiro.ControHint") });
  // Le Condizioni sul tiro (29/9): la spunta le tiene; tolte, restano spente sulla riga.
  const cond = inputs.condizioni;
  for (const riga of cond.righe) {
    riserva.push({ kind: "condizione", id: riga.id, mask: riga.icon, numeral: riga.numeral, name: riga.name, value: riga.peso, meno: true, check: { action: "tiroCondizione", on: riga.on }, off: !riga.on, hint: format(riga.on ? "M6.Condizioni.TiroTogli" : "M6.Condizioni.TiroRimetti", { name: riga.name }) });
  }
  // La Bussola (la scala del 16/11): la riga dove pesa, nella Riserva i dadi (+2 a favore, −2 contro),
  // nella Soglia la difficoltà (−1 col gesto diverso, +1 contro dalla seconda volta). La × la toglie.
  const bussolaDadi = conto.bussolaDice || conto.bussolaMalus;
  if (bussolaDadi) riserva.push({ kind: "bussola", id: "bussola", fa: "fa-solid fa-compass", name: parolaBussola.riga, value: conSegno(bussolaDadi), meno: bussolaDadi < 0, hint: parolaBussola.nota, via: true });
  if (conto.bussolaDifficolta) soglia.push({ kind: "bussola", id: "bussola", fa: "fa-solid fa-compass", name: parolaBussola.riga, value: conSegno(conto.bussolaDifficolta), hint: parolaBussola.nota, via: true });
  // I bonus dentro il tetto (il Sistema, voci Bonus e Supporto): le circostanze che concede il Narratore,
  // un oggetto adatto, l'aiuto dei compagni (nella Magick l'Armonia). Con la Quintessenza e gli
  // avanzamenti delle Formule si fermano a +3; il ritocco del totale resta fuori.
  riserva.push({ kind: "extra", id: "extra", fa: "fa-solid fa-handshake-angle", name: localize("M6.Tiro.Bonus"), stepper: { action: "tiroExtra", value: numero(conto.extra), min: !conto.extra, max: conto.extra >= EXTRA_DICE_CAP, extra: `/ ${EXTRA_DICE_CAP}` }, hint: localize(magick ? "M6.Tiro.BonusHintMagick" : "M6.Tiro.BonusHint") });
  // La Quintessenza in dadi (il Sistema): nei lanci di Magick un dado per punto, dentro il tetto dei +3
  // coi bonus; nei tiri di Abilità solo col potere che lo dice (Anche a mani nude).
  if (conto.quintessenceAllowed) {
    const tetto = quintessenceDice(Infinity, { available: inputs.quintessenceAvailable, extra: conto.extra });
    riserva.push({ kind: "quintessence", id: "quintessence", fa: "fa-solid fa-droplet", name: localize("M6.MagickBalance.Quintessence"), stepper: { action: "tiroQuintessence", value: numero(conto.quintessence), min: !conto.quintessence, max: conto.quintessence >= tetto, extra: `/ ${tetto}` }, hint: localize("M6.Tiro.QuintessenceHint") });
  }

  const haTratto = Boolean(attribute || skill || difesa);
  const sogliaSet = conto.difficultySet;
  const size = tiroSize(tiro);
  // Il tasto spento dice cosa manca (Blue, 16/9 sera: senza tratto o senza soglia il tiro non parte).
  const blocco = !haTratto ? localize("M6.Tiro.MancaTratto") : (!sogliaSet ? localize("M6.Tiro.MancaSoglia") : "");
  const senzaTirare = Boolean(inputs.power) && conto.autoSuccess;
  return {
    magick,
    size,
    empty: size === 0,
    kindLabel: localize(magick ? "M6.Tiro.KindMagick" : (tiro.difesa ? "M6.Tiro.KindDifesa" : (tiro.attribute || tiro.skill ? "M6.Tiro.KindSkill" : "M6.Tiro.KindNone"))),
    testa,
    pills,
    riserva: {
      righe: riserva,
      vuote: { attributo: !tiro.attribute && !tiro.difesa, abilita: !tiro.skill && !tiro.difesa },
      // Il totale (1/10): la riserva col ritocco dentro (riserva − Condizioni + ritocco, mai sotto zero). Il meno
      // e il più sono il ritocco, libero anche in meno; la matita dice di quanto. Senza tratti il numero è spento.
      totale: {
        value: conto.pool,
        label: numero(conto.pool),
        vuoto: !haTratto,
        ritocco: conto.adjust ? conSegno(conto.adjust) : "",
        meno: conto.pool <= 0 || conto.adjust <= -DADI_ADJUST_CAP,
        piu: conto.adjust >= DADI_ADJUST_CAP,
        hint: localize("M6.Tiro.RitoccoHint")
      },
      hint: localize("M6.Tiro.RiservaHint")
    },
    soglia: {
      righe: soglia,
      // A riquadro vuoto il posto degli Ambiti resta segnato; nella Magick le sei righe ci sono sempre.
      vuota: size === 0 && !soglia.length,
      // Il totale (1/10): la soglia, «?» finché manca del tutto. Il meno e il più la alzano o abbassano sopra il
      // conto degli Ambiti (nell'Abilità la fanno); la matita dice di quanto, nella Magick.
      totale: {
        value: sogliaSet ? conto.difficulty : null,
        label: sogliaSet ? numero(conto.difficulty) : "?",
        vuoto: !sogliaSet,
        ritocco: magick && conto.sogliaMano ? conSegno(conto.sogliaMano) : "",
        // Oltre +3 o −3 la mano del Narratore si segna in rosso (Blue, 15/11): può, ma è fuori dal metro.
        oltre: conto.sogliaManoOltre,
        oltreHint: conto.sogliaManoOltre ? localize("M6.Tiro.SogliaOltre") : "",
        // Nell'Abilità il meno e il più guardano la soglia del Narratore, senza la difficoltà della Bussola.
        meno: sogliaSet && (magick ? (conto.difficulty <= SOGLIA_MIN || conto.sogliaMano <= -SOGLIA_MANO_CAP) : conto.sogliaMano <= SOGLIA_MIN),
        piu: magick ? (conto.sogliaMano >= SOGLIA_MANO_CAP || conto.difficulty >= SOGLIA_MAGICK_MAX) : conto.sogliaMano >= SOGLIA_ABILITA_MAX,
        hint: localize(magick ? "M6.Tiro.SogliaManoHint" : "M6.Tiro.SogliaManoAbilitaHint")
      },
      hint: localize("M6.Tiro.SogliaHint")
    },
    // L'esito, nella riga delle opzioni: i dadi che si tirano (tutta la riserva) e i successi che
    // servono; senza soglia i successi non si sanno; la riuscita senza tirare e il tiro che fallisce
    // prendono il suo posto.
    esito: {
      dadi: haTratto ? conto.dice : 0,
      parola: localize(conto.dice === 1 ? "M6.Tiro.DadoParola" : "M6.Tiro.DadiParola"),
      servono: sogliaSet ? format(conto.difficulty === 1 ? "M6.Tiro.ServeUno" : "M6.Tiro.Servono", { n: conto.difficulty }) : "",
      dal: conto.successFrom,
      spento: !haTratto || !sogliaSet,
      impossibile: conto.impossible && size > 0 && !senzaTirare,
      fallisce: conto.fallisce,
      fallisceTesto: conto.fallisce ? format("M6.Condizioni.TiroFallisce", { names: cond.perche.join(", ") }) : "",
      riesce: senzaTirare ? format("M6.Tiro.RiesceSenzaTirare", { name: potereLabel(inputs.power, localize) }) : ""
    },
    riservaTotale: conto.riservaTotale,
    pool: conto.pool,
    computed: conto.computed,
    difficulty: conto.difficulty,
    manual: conto.manual,
    dice: conto.dice,
    dadi: { value: conto.adjust, label: conSegno(conto.adjust) },
    impossible: conto.impossible && size > 0,
    successFrom: conto.successFrom,
    prize: { on: Boolean(tiro.prize) && magick, value: conto.prize, dadi: conto.prizeDice, arete: arete.value },
    // Le difese (1/12): quella che si tira, e la difesa del bersaglio di un incantesimo.
    difesa: difesa ? { id: difesa.id, label: difesa.label, value: difesa.value } : null,
    contro: conto.contro,
    quintessence: { value: tiro.quintessence, dice: conto.quintessence, available: inputs.quintessenceAvailable, allowed: conto.quintessenceAllowed },
    // Il potere scelto (tappa 3): le sue note, gli effetti fuori, la riuscita senza tirare, il costo.
    potere: inputs.power ? {
      name: potereLabel(inputs.power, localize),
      note: potere.note,
      esclusi: potere.esclusi,
      autoSuccess: conto.autoSuccess,
      autoSuccessMotivo: conto.autoSuccessMotivo ? localize(`M6.Tiro.PotereEscluso.${conto.autoSuccessMotivo}`) : "",
      active: conto.powerActive,
      cost: inputs.powerCost
    } : null,
    extra: { value: tiro.extra, dice: conto.extra, cap: EXTRA_DICE_CAP },
    // L'Indulgere (3/10): il lato dichiarato, con la sua parola sul tasto.
    indulgi: tiro.indulgi ? { lato: tiro.indulgi, label: localize(`M6.Indulgere.Nel.${tiro.indulgi}`) } : null,
    // «Dal Narratore» (Blue, 27/9): il tiro passa dai Narratori collegati (cinque secondi per
    // ritoccarlo) o parte subito; è una scelta di chi tira, e il Narratore non la vede.
    narratore: game.user?.isGM ? null : {
      on: dalNarratore(),
      hint: dalNarratore() ? format("M6.Verdetto.DalNarratoreHint", { seconds: VERDETTO_SECONDI }) : localize("M6.Verdetto.SenzaNarratoreHint")
    },
    // La dissonanza (il Sistema): lanciare un incantesimo non costa; un Volgare dà 1 punto di
    // Paradosso, più 1 coi testimoni e più 1 con la dissonanza, che si accende qui.
    dissonanza: magick ? { on: Boolean(tiro.dissonanza) } : null,
    // La Bussola (la scala del 16/11): il tasto apre il menù delle voci; acceso dice cosa si è scelto.
    // A favore ogni voce vale una volta per scena; contro una Convinzione si dichiara sempre. Senza niente da
    // scegliere il tasto è spento.
    bussola: vistaBussola(inputs.bussola, bussola, parolaBussola, localize),
    // Sul tasto solo il nome (1/10); il Paradosso che il tipo dà sta nel sorvolo e nella carta.
    kinds: TIRO_KINDS.map((kind) => {
      const paradosso = paradossoDelLancio({ volgare: kind !== "accidentale", testimoni: kind === "testimoni", dissonanza: Boolean(tiro.dissonanza) });
      return {
        kind,
        label: localize(`M6.Tiro.Kinds.${kind}`),
        hint: `${localize(`M6.Tiro.KindHints.${kind}`)} ${paradosso > 0 ? format("M6.Costo.Tasto", { prezzo: testoCosto({ paradosso }, localize, format) }) : localize("M6.Costo.TastoNiente")}`,
        paradosso
      };
    }),
    // Il tiro parte con almeno un tratto (Attributo o Abilità) e con la
    // soglia inserita (Blue, 16/9 sera); spento, il tasto dice cosa manca.
    ready: !blocco,
    blocco,
    needsDifficulty: haTratto && !sogliaSet,
    attributeLabel: attribute?.label ?? (difesa?.label ?? ""),
    skillLabel: skill?.label ?? ""
  };
}

/**
 * Le righe degli Ambiti per il riquadro della Magick: sette pallini, i
 * livelli da 1 a 7, quello dichiarato acceso (Blue, 2/10: via il pallino
 * dello 0, la base non si mostra). In cima l'Epicità, staccata dagli altri,
 * col primo pallino sempre acceso: ogni lancio vale almeno 1. Ogni Ambito
 * ha una, due o tre lenti (la tavola del 23/9, rifatta il 29/9 e il 2/10):
 * la riga legge con quella scelta dalla tendina, o con la prima.
 */
export function prepareScopeRows(tiro, localize = (key) => key, { arete = null, modes = {} } = {}) {
  const table = scopeModes(localize, { arete });
  return SCOPES.map((id) => {
    const base = id === EPIC_SCOPE;
    const level = base ? epicita(tiro?.scopes) : count(tiro?.scopes?.[id]);
    // La lettura («lente») dell'Ambito (16/9 sera): quella scelta col
    // tastino, o la prima; la riga e la tendina parlano solo con lei.
    const options = table[id] ?? [];
    const mode = scopeModeOf(table, id, modes?.[id]);
    const next = nextScopeMode(table, id, mode?.id);
    // La riga (20/9, seconda passata; 21/9): chi ha più letture le sceglie
    // dalla tendina (il clic sul nome), ma i sette pallini ci sono sempre
    // (Blue, 21/9: «lasciamo solo i pallini: se vuole l'utente può
    // specificare il sottotipo, ma può anche solo cliccare i pallini
    // necessari e via»). La lettura si stampa solo se è scelta: chi ne ha
    // una sola ce l'ha sempre.
    const multi = options.length > 1;
    const modeChosen = !multi || options.some((option) => option.id === modes?.[id]);
    const readingOf = (step) => (modeChosen ? mode?.readings?.[step] ?? "" : "");
    const hintOf = (step) => (modeChosen ? mode?.hints?.[step] ?? "" : "");
    // Sul pallino solo la voce del livello (Blue, 27/9: «la scritta è eccessiva,
    // massimo tre parole»): la lettura della lente scelta, o il numero.
    const tipOf = (step) => readingOf(step) || String(step);
    return {
      id,
      base,
      label: localize(`M6.Scopes.${id}`),
      faIcon: SCOPE_ICONS[id] ?? "",
      level,
      // Dichiarato: alzato a mano. L'Epicità a 1 da sola è il minimo, non una scelta.
      declared: count(tiro?.scopes?.[id]) > 0,
      // La lettura del livello dichiarato; a riposo quella dello 0, la base.
      reading: readingOf(level),
      hint: hintOf(level),
      mode: mode?.id ?? "",
      modeLabel: mode?.label ?? "",
      modeShort: mode?.short || mode?.label || "",
      modeCount: options.length,
      nextModeLabel: next?.label ?? "",
      multi,
      modeChosen,
      modeShown: multi && modeChosen && !level,
      modes: options.map((option) => ({ id: option.id, label: option.label, selected: modeChosen && option.id === mode?.id })),
      steps: Array.from({ length: THRESHOLD_CAP }, (_, index) => ({
        value: index + 1,
        active: index + 1 === level,
        lit: index + 1 <= level,
        reading: readingOf(index + 1),
        hint: hintOf(index + 1),
        tip: tipOf(index + 1)
      }))
    };
  }).sort((a, b) => ordinaAmbiti(a, b, globalThis.game?.i18n?.lang ?? "it"));
}

/** Le letture scelte per Ambito: la bandiera del personaggio, e sopra quel che la scheda ricorda se non può scrivere. */
export function scopeModesOf(sheet) {
  return { ...(sheet.actor?.getFlag?.(MODULE_ID, SCOPE_MODES_FLAG) ?? {}), ...(sheet._scopeModes ?? {}) };
}

/**
 * La lettura dell'Ambito (Peso, Influenza, Danni…). Dalla tendina delle
 * letture (20/9, seconda passata) arriva quella scelta, `data-mode`; senza,
 * gira alla successiva (il tastino del 16/9 sera). Si scrive sul
 * personaggio, così resta; chi non può scriverlo la tiene nella scheda
 * finché è aperta.
 */
export async function onScopeMode(event, target) {
  event.preventDefault();
  const scope = String(target.dataset.scope ?? "");
  const localize = game.i18n.localize.bind(game.i18n);
  const table = scopeModes(localize);
  const current = scopeModesOf(this)[scope];
  const wanted = String(target.dataset.mode ?? "");
  const next = wanted ? (table[scope] ?? []).find((option) => option.id === wanted) : nextScopeMode(table, scope, current);
  if (!scope || !next) return;
  if (this.actor.isOwner) {
    await this.actor.setFlag(MODULE_ID, SCOPE_MODES_FLAG, { ...(this.actor.getFlag(MODULE_ID, SCOPE_MODES_FLAG) ?? {}), [scope]: next.id });
    return;
  }
  this._scopeModes = { ...(this._scopeModes ?? {}), [scope]: next.id };
  await this.render({ parts: ["stats"] });
}

/**
 * I poteri del personaggio per il riquadro: quelli che ha inserito nella
 * pagina Magick (Blue, 21/9: il conto è dei poteri inseriti, non degli
 * slot), nell'ordine delle Sfere della scheda, col nome e lo stato «scelto».
 * Dalla tappa 3 ogni riga dice in che tiri entra (`any`: anche fuori dalla
 * Magick), e un potere con effetti passivi e attivi sul tiro ha una
 * seconda riga, «· attivo», che costa la Quintessenza del potere e conta
 * un uso: la riga sa se si può (usi e Quintessenza).
 */
export function preparePoteriRows(actor, tiro, localize = (key) => key) {
  const order = prepareSpheres(actor).selected.map((sphere) => sphere.id);
  const usi = actor.getFlag?.(MODULE_ID, POTERI_USI_FLAG) ?? {};
  const quintessence = getMagickBalance(actor).quintessence;
  // Il Primordio (1/12): solo chi lo ha paga un potere in Paradosso.
  const primordio = order.includes("prime");
  const rows = [];
  for (const power of poteriDelPersonaggio(actor, { order })) {
    const label = potereLabel(power, localize);
    const varianti = variantiDelPotere(power);
    const riga = (id, variant) => {
      const attivo = attivaEffetti(power, variant);
      const verdetto = attivo ? puoUsare(power, { usi, quintessence, primordio }) : { ok: true, motivo: "", usi: null };
      const parti = [];
      if (attivo && verdetto.usi) parti.push(`${verdetto.usi.restanti}/${verdetto.usi.max} ${localize(`M6.Poteri.Usi.${verdetto.usi.per}`)}`);
      if (attivo && count(power.costValue)) parti.push(`${count(power.costValue)} ${localize("M6.Poteri.QuintessenzaBreve")}`);
      const tiro3 = tiroDelPotere(power, variant);
      return {
        id,
        sphere: power.sphere,
        sphereLabel: localize(`M6.Spheres.${power.sphere}`),
        dot: power.dot,
        type: power.type,
        label: variant ? `${label} · ${localize("M6.Poteri.Tipo.attivo")}` : label,
        // Nella pastiglia della Sfera il nome della Sfera è già sulla riga: resta il nome del potere.
        short: variant ? `${label} · ${localize("M6.Poteri.Tipo.attivo")}` : label,
        text: power.text,
        selected: tiro?.power === id,
        variant,
        attivo,
        // In che tiri entra: «abilita» e «any» non accendono l'Areté.
        roll: tiro3,
        any: tiro3 === "abilita" || tiro3 === "any",
        ok: verdetto.ok,
        // In piccolo sulla riga: gli usi e il costo; nel sorvolo anche il perché non si può.
        nota: parti.join(" · "),
        hint: [parti.join(" · "), verdetto.ok ? (attivo && verdetto.paga === "paradosso" ? localize("M6.Poteri.PagaInParadosso") : "") : localize(verdetto.motivo === "quintessenza" ? "M6.Poteri.SenzaQuintessenza" : "M6.Poteri.UsiFiniti")].filter(Boolean).join("\n")
      };
    };
    rows.push(riga(power.id, ""));
    if (varianti.passivo && varianti.attivo) rows.push(riga(idVarianteAttiva(power.id), VARIANTE_ATTIVA));
  }
  return rows;
}

/**
 * Gli incantesimi del Grimorio per il riquadro (Blue, 16/9 sera): nome,
 * sigillo della Sfera più alta, la coda con le Sfere e i livelli, la nota
 * con l'Obiettivo e gli Ambiti, e lo stato «scelto» (caricato nel tiro).
 */
export function prepareIncantesimiRows(actor, tiro, localize = (key) => key) {
  const lang = globalThis.game?.i18n?.lang ?? "it";
  // In ordine di nome come le altre schede del riquadro (Blue, 26/9), non nell'ordine in cui sono scritti.
  return [...prepareIncantesimi(actor, localize)].sort((a, b) => a.name.localeCompare(b.name, lang)).map((row) => {
    const top = [...row.spheres].sort((a, b) => b.level - a.level)[0];
    // Le Sfere senza numero (25/9 sera: niente livelli).
    const spheresText = row.spheres.map((sphere) => sphere.label).join(", ");
    const scopesText = row.scopes.map((scope) => `${scope.label} ${scope.level}`).join(", ");
    return {
      id: row.id,
      name: row.name,
      icon: top?.icon ?? "",
      coda: spheresText,
      hint: [row.goal, scopesText, localize("M6.Tiro.IncantesimoHint")].filter(Boolean).join("\n"),
      chosen: tiro?.spell === row.id
    };
  });
}

/* ---------------------------------------------------------------- */
/* I clic della scheda: cambiano lo stato e ridisegnano la pagina.   */
/* ---------------------------------------------------------------- */

async function repaint(sheet, next) {
  sheet._tiro = next;
  await sheet.render({ parts: ["stats"] });
}

export async function onTiroArete(event) {
  event.preventDefault();
  return repaint(this, toggleArete(tiroOf(this)));
}

export async function onTiroPrize(event) {
  event.preventDefault();
  return repaint(this, togglePrize(tiroOf(this)));
}

export async function onTiroSphere(event, target) {
  event.preventDefault();
  return repaint(this, toggleSphere(tiroOf(this), target.dataset.sphere));
}

/**
 * Il clic su un pallino dichiara il livello dell'Ambito. In un lancio si
 * alzano sopra lo 0 al massimo tre Ambiti (la tavola del 23/9): il quarto
 * non si accende, e la scheda lo dice.
 */
export async function onTiroScope(event, target) {
  event.preventDefault();
  const tiro = tiroOf(this);
  const scope = String(target.dataset.scope ?? "");
  const level = count(target.dataset.level);
  if (level > 0 && !canRaiseScope(tiro.scopes, scope, SCOPES_PER_CAST)) {
    ui.notifications?.warn?.(game.i18n.format("M6.Tiro.ScopeCapWarning", { n: SCOPES_PER_CAST }));
    return;
  }
  return repaint(this, setScope(tiro, scope, level));
}

export async function onTiroAttribute(event, target) {
  event.preventDefault();
  return repaint(this, pickAttribute(tiroOf(this), target.dataset.attribute));
}

export async function onTiroSkill(event, target) {
  event.preventDefault();
  return repaint(this, pickSkill(tiroOf(this), target.dataset.key));
}

/** Una difesa (1/12): il clic la mette nel Tiro al posto di Attributo e Abilità; un altro la toglie. */
export async function onTiroDifesa(event, target) {
  event.preventDefault();
  return repaint(this, pickDifesa(tiroOf(this), target.dataset.difesa));
}

/** Contro chi si difende (1/12): il meno e il più sulla difesa del bersaglio di un incantesimo. */
export async function onTiroContro(event, target) {
  event.preventDefault();
  return repaint(this, bumpContro(tiroOf(this), Number(target.dataset.delta) || 0));
}

export async function onTiroSpecialty(event, target) {
  event.preventDefault();
  return repaint(this, pickSpecialty(tiroOf(this), target.dataset.key, target.dataset.specialty));
}

export async function onTiroTrait(event, target) {
  event.preventDefault();
  return repaint(this, toggleTrait(tiroOf(this), target.dataset.itemId));
}

export async function onTiroPower(event, target) {
  event.preventDefault();
  // La casella porta la sua Sfera (21/9: gli id dei poteri non la dicono più)
  // e dice se il potere vale anche fuori dalla Magick (tappa 3).
  return repaint(this, pickPower(tiroOf(this), target.dataset.power, target.dataset.sphere, { any: target.dataset.any === "true" }));
}

/**
 * Un incantesimo del Grimorio cliccato entra nel compositore com'era
 * scritto (Sfere solo fra quelle che il personaggio ha); lo stesso
 * incantesimo cliccato di nuovo si toglie.
 */
export async function onTiroIncantesimo(event, target) {
  event.preventDefault();
  const id = String(target.dataset.row ?? "");
  const stored = this.actor.getFlag(MODULE_ID, INCANTESIMI_FLAG) ?? {};
  const spell = Object.hasOwn(stored, id) ? stored[id] : null;
  if (!spell) return repaint(this, clearTiro());
  const owned = prepareSpheres(this.actor).selected.map((sphere) => sphere.id);
  return repaint(this, loadSpell(tiroOf(this), id, spell, { owned }));
}

export async function onTiroPill(event, target) {
  event.preventDefault();
  return repaint(this, removePill(tiroOf(this), { kind: target.dataset.kind, id: target.dataset.id, skill: target.dataset.skill }));
}

export async function onTiroClear(event) {
  event.preventDefault();
  return repaint(this, clearTiro());
}

/** La dissonanza (il Sistema): il lancio stride con la realtà intorno; si accende e si spegne, e vale sui Volgari. */
export async function onTiroDissonanza(event) {
  event.preventDefault();
  return repaint(this, setDissonanza(tiroOf(this)));
}

/**
 * Il tasto della Bussola nel riquadro: acceso o spento, il nome (cosa si è
 * scelto), il sorvolo e se c'è qualcosa da scegliere. `stato` è quello di
 * statoBussola, `parole` quelle di testoBussola.
 */
export function vistaBussola(effetto, stato, parole, localize = (key) => key) {
  const on = Boolean(effetto?.attiva);
  const voci = menuBussolaVoci(stato, localize, (key) => key);
  let hint = parole?.nota || localize("M6.Tiro.BussolaHint");
  if (!on && !voci.length) hint = localize(stato?.voci?.some((voce) => !voce.spenta) ? "M6.Tiro.BussolaUsata" : "M6.Bussola.None");
  else if (!on && Object.values(stato?.usate ?? {}).some(Boolean)) hint = localize("M6.Tiro.BussolaUsataParte");
  return { on, contro: on && effetto.verso === "contro", label: parole?.tasto ?? localize("M6.Tiro.Bussola"), hint, spento: !on && !voci.length };
}

/**
 * Il tasto della Bussola: un menù dove si è cliccato, per cosa vale il tiro
 * (una voce a favore, o una Convinzione contro, o Nessuna); a favore un
 * secondo menù chiede 2 dadi o 1 Quintessenza, e dalla seconda volta nella
 * sessione anche il gesto diverso. Esc o un clic fuori lasciano com'era.
 */
export async function onTiroBussola(event) {
  event.preventDefault();
  const { askSegno } = await import("./salute.js");
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const tiro = tiroOf(this);
  const stato = statoBussola(this.actor);
  const voci = menuBussolaVoci(stato, localize, format);
  if (!voci.length) return null;
  const voce = await askSegno(event, statoDelMenu(tiro.bussola), voci, { classe: "bussola" });
  if (voce === null) return null;
  if (!voce) return repaint(this, setBussola(tiro, null));
  if (voce.startsWith("contro|")) return repaint(this, setBussola(tiro, sceltaDalMenu(voce)));
  const corrente = tiro.bussola?.voce === voce.slice("favore|".length) ? `${tiro.bussola.modo}${tiro.bussola.gesto ? "|gesto" : ""}` : "";
  const modo = await askSegno(event, corrente, menuBussolaModi(voce.slice("favore|".length), stato, localize), { classe: "bussola" });
  if (modo === null) return null;
  return repaint(this, setBussola(tiro, sceltaDalMenu(voce, modo)));
}

/** La soglia a mano (30/9): il meno e il più la alzano o abbassano sopra il conto degli Ambiti; `data-reset` la toglie. */
export async function onTiroSoglia(event, target) {
  event.preventDefault();
  const tiro = tiroOf(this);
  if (target.dataset.reset !== undefined) return repaint(this, setSoglia(tiro, null));
  return repaint(this, bumpSoglia(tiro, Number(target.dataset.delta) || 0));
}

export async function onTiroQuintessence(event, target) {
  event.preventDefault();
  const tiro = tiroOf(this);
  // Si parte dalla Quintessenza che conta davvero (il tetto dei +3 la ferma) e si resta dentro il tetto.
  const { inputs } = contoInputs(this.actor, tiro);
  const conto = contoTiro(tiro, inputs);
  const tetto = quintessenceDice(Infinity, { available: inputs.quintessenceAvailable, extra: conto.extra });
  const next = Math.min(Math.max(conto.quintessence + (Number(target.dataset.delta) || 0), 0), tetto);
  return repaint(this, setQuintessence(tiro, next));
}

/** I bonus dentro il tetto (il Sistema): più o meno, da 0 a 3. */
export async function onTiroExtra(event, target) {
  event.preventDefault();
  const tiro = tiroOf(this);
  return repaint(this, setExtra(tiro, (Number(tiro.extra) || 0) + (Number(target.dataset.delta) || 0)));
}

/** Il ritocco dei Dadi (23/9): più o meno sul totale, fuori dal tetto. */
export async function onTiroDadi(event, target) {
  event.preventDefault();
  const tiro = tiroOf(this);
  if (target.dataset.reset !== undefined) return repaint(this, setDadi(tiro, 0));
  return repaint(this, setDadi(tiro, (Number(tiro.dadi) || 0) + (Number(target.dataset.delta) || 0)));
}

/**
 * L'Indulgere (3/10): il clic apre un menù con i due lati, come dice il
 * Narratore (nell'Hubris, nel Silenzio), e la voce per non indulgere.
 */
export async function onTiroIndulgi(event) {
  event.preventDefault();
  const { askSegno } = await import("./salute.js");
  const { indulgereOptions } = await import("./indulgere.js");
  const tiro = tiroOf(this);
  const picked = await askSegno(event, tiro.indulgi ?? "", indulgereOptions(game.i18n.localize.bind(game.i18n)));
  if (picked === null) return;
  return repaint(this, setIndulgi(tiro, picked));
}

/** Una Condizione sul tiro (29/9): un clic la toglie perché non c'entra, un altro la rimette. */
export async function onTiroCondizione(event, target) {
  event.preventDefault();
  return repaint(this, toggleCondizioneTiro(tiroOf(this), target.dataset.condizione));
}

/** «Dal Narratore» (27/9): acceso, il tiro passa dai Narratori; spento, parte subito. Vale per questo client. */
export async function onTiroNarratore(event) {
  event.preventDefault();
  await scriviDalNarratore(!dalNarratore());
  return repaint(this, tiroOf(this));
}

/** Apri il Grimorio: la pagina del Grimorio del personaggio. */
export async function onTiroGrimorio(event) {
  event.preventDefault();
  this.changeTab("grimorio", "primary");
}

/** La × del Grimorio: si torna alla prima pagina. */
export async function onGrimorioClose(event) {
  event.preventDefault();
  this.changeTab("stats", "primary");
}

/**
 * Il tiro: TIRA per l'Abilità, i tre tasti per la Magick (ognuno col suo
 * tipo). Il conto è quello del riquadro; niente finestra.
 */
export async function onTiroRoll(event, target) {
  event.preventDefault();
  const tiro = setKind(tiroOf(this), target.dataset.kind);
  const outcome = await launchTiro(this.actor, tiro);
  if (outcome) await repaint(this, clearTiro());
}

/* ---------------------------------------------------------------- */
/* Il lancio.                                                        */
/* ---------------------------------------------------------------- */

/**
 * Il potere a tiro fatto (tappa 3): l'uso dell'attivo si conta nella
 * bandiera; la Quintessenza (i dadi, e il costo dell'attivo) scende, salvo
 * che la Ruota abbia già pagato (`pagato`: il lancio di Magick paga prima).
 * Il costo dell'attivo che la Quintessenza non copre sale in Paradosso (il
 * Sistema): `piano` è il conto fatto prima del tiro, quando la Ruota era
 * ancora quella.
 */
export async function pagaPotere(actor, conto, inputs, { pagato = false, piano = null } = {}) {
  if (!actor.isOwner) return;
  const update = {};
  const power = inputs?.power;
  if (power && conto.powerActive) {
    update[`flags.${MODULE_ID}.${POTERI_USI_FLAG}`] = registraUso(actor.getFlag(MODULE_ID, POTERI_USI_FLAG) ?? {}, power);
  }
  const balance = getMagickBalance(actor);
  const potere = piano ?? pagamentoDelPotere(power && conto.powerActive ? inputs.powerCost : 0, balance.quintessence, { primordio: prepareSpheres(actor).selected.some((sphere) => sphere.id === "prime") });
  const spesa = pagato ? 0 : count(conto.quintessence) + potere.quintessenza;
  const paradosso = pagato ? 0 : potere.paradosso;
  if (spesa > 0 || paradosso > 0) {
    update[`flags.${MODULE_ID}.magickBalance`] = addParadoxToBalance({ quintessence: Math.max(balance.quintessence - spesa, 0), paradox: balance.paradox }, paradosso);
    ui.notifications.info(game.i18n.format("M6.Costo.Pagato", { prezzo: testoCosto({ quintessenza: spesa, paradosso }, game.i18n.localize.bind(game.i18n), game.i18n.format.bind(game.i18n)) }));
  }
  if (Object.keys(update).length) await actor.update(update);
}

export async function launchTiro(actor, tiro) {
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const { attribute, skill, difesa, primordio, inputs } = contoInputs(actor, tiro);
  // Una difesa (1/12) porta i suoi due Attributi al posto di Attributo e Abilità.
  const selectedTraits = difesa ? difesa.traits : [attribute, skill].filter(Boolean);
  if (!selectedTraits.length) {
    ui.notifications.warn(localize("M6.Arete.SelectTraitWarning"));
    return null;
  }
  const magick = isMagick(tiro);
  if (magick && !TIRO_KINDS.includes(tiro.kind)) {
    ui.notifications.warn(localize("M6.Tiro.KindWarning"));
    return null;
  }
  let conto = contoTiro(tiro, inputs);
  if (!conto.difficultySet) {
    ui.notifications.warn(localize("M6.Tiro.DifficultyWarning"));
    return null;
  }
  // Il potere entrato «attivo» (tappa 3): serve un uso nel periodo. Il costo si paga in
  // Quintessenza, o in Paradosso se sulla Ruota non ce n'è abbastanza (il Sistema).
  const power = inputs.power;
  if (power && conto.powerActive) {
    const verdetto = puoUsare(power, { usi: actor.getFlag(MODULE_ID, POTERI_USI_FLAG) ?? {}, quintessence: getMagickBalance(actor).quintessence, primordio });
    if (!verdetto.ok) {
      ui.notifications.warn(localize(verdetto.motivo === "quintessenza" ? "M6.Poteri.SenzaQuintessenza" : "M6.Poteri.UsiFiniti"));
      return null;
    }
  }
  // Come si paga il potere attivo: lo dice la Ruota di adesso, prima che il tiro la muova.
  const pianoPotere = pagamentoDelPotere(power && conto.powerActive ? inputs.powerCost : 0, getMagickBalance(actor).quintessence, { primordio });
  const arete = getArete(actor);
  // L'incantesimo caricato dal Grimorio (o la Formula di passaggio) dà il nome e l'Obiettivo al lancio.
  const spell = spellOf(actor, tiro);
  const spellName = String(spell?.name ?? "").trim();
  const traitLabel = difesa
    ? `${difesa.label} (${selectedTraits.map((trait) => trait.label).join(" + ")})`
    : selectedTraits.map((trait) => trait.label).join(" + ") + (tiro.specialty ? ` · ${tiro.specialty}` : "");
  const rollLabel = spellName ? `${spellName} · ${traitLabel}` : traitLabel;

  // Il verdetto del Narratore (Blue, 16/9 sera): il tiro compare com'è a
  // tutti i Narratori collegati, il primo ha cinque secondi per ritoccare
  // Difficoltà e dadi o dire OK; poi si tira coi suoi numeri. Con «Dal
  // Narratore» spento parte subito. Un tiro già mandato non si rimanda.
  if (tiroInAttesa(actor.id)) {
    ui.notifications.warn(localize("M6.Verdetto.Pending"));
    return null;
  }
  const condizioniTesto = testoCondizioniDelTiro(inputs.condizioni);
  const verdetto = await chiediVerdetto({ actor, title: rollLabel, magick, kind: tiro.kind ?? "", conto, condizioni: { testo: condizioniTesto, fuori: inputs.condizioni.fuori, fallisce: conto.fallisce, dadi: conto.condizioni.dadi, dadiSenza: conto.condizioni.dadiSenza } });
  conto = applicaVerdetto(conto, verdetto);
  const selectors = [...new Set(selectedTraits.flatMap((trait) => selectorsForMageRollTrait(trait)))];
  const traitRows = selectedTraits.map((trait) => ({ id: trait.id, type: trait.type, label: trait.label, value: trait.value }));
  const chosenTraits = (tiro.traits ?? []).map((id) => actor.items?.get?.(id)).filter(Boolean);
  const { rollRamoCDirect } = await import("./paradox-dice.js");

  const bonusParts = [];
  if (conto.specialtyDice > 0) bonusParts.push(format("M6.Arete.SkillSpecialtyFlavor", { dice: conto.specialtyDice }));
  for (const item of chosenTraits) {
    const dice = traitDiceOf(actor, [item.id]);
    bonusParts.push(dice ? `${item.name} ${dice > 0 ? "+" : ""}${dice}` : item.name);
  }
  const notes = [];
  if (tiro.indulgi) notes.push(format("M6.Indulgere.Nota", { lato: localize(`M6.Wisdom.Lati.${tiro.indulgi}`) }));
  // Le Condizioni (29/9): in carta quelle che hanno pesato, quelle tolte a mano, e il tiro che fallisce;
  // se il Narratore ha detto che non contano, lo dice la sua nota.
  if (!conto.condizioniVia) {
    if (condizioniTesto) notes.push(format("M6.Condizioni.CartaPesano", { list: condizioniTesto }));
    if (conto.fallisce) notes.push(format("M6.Condizioni.TiroFallisce", { names: conto.condizioni.perche.join(", ") }));
  }
  if (inputs.condizioni.fuori.length) notes.push(format("M6.Condizioni.CartaFuori", { list: inputs.condizioni.fuori.join(", ") }));
  const notaNarratore = notaVerdetto(conto, format);
  if (notaNarratore) notes.push(notaNarratore);
  // Il potere scelto: il nome, le sue note, gli effetti rimasti fuori col perché (tappa 3).
  if (power) {
    notes.push(format("M6.Tiro.PowerNote", { name: potereLabel(power, localize) }));
    const potereNote = notePotere(conto, power, localize, format);
    notes.push(...potereNote.note, ...potereNote.esclusi);
    if (conto.powerActive && inputs.powerCost > 0) notes.push(format(pianoPotere.inParadosso ? "M6.Tiro.PotereCostoParadosso" : "M6.Tiro.PotereCosto", { points: inputs.powerCost }));
  }
  // La riuscita senza tirare: la fascia della carta lo dice col nome del potere.
  const senzaTirare = Boolean(power) && conto.autoSuccess;
  const banner = senzaTirare ? format("M6.Tiro.RiesceSenzaTirare", { name: potereLabel(power, localize) }) : "";

  if (conto.extra > 0) bonusParts.push(format("M6.Tiro.ExtraFlavor", { dice: conto.extra }));
  // La Bussola (la scala del 16/11): sulla carta la voce, cosa si è preso o quanto costa, e quale volta è.
  if (inputs.bussola.attiva) notes.push(testoBussola(inputs.bussola, localize, format).nota);
  // La Formula: i dadi dei suoi avanzamenti, dentro il tetto.
  if (conto.formulaDice > 0) bonusParts.push(format("M6.Formule.AvanzamentiFlavor", { dadi: conto.formulaDice, punti: inputs.formula.avanzamenti }));
  // Il ritocco dei Dadi (23/9): in carta, perché si sappia.
  if (conto.adjust) notes.push(format("M6.Tiro.DadiNote", { dice: `${conto.adjust > 0 ? "+" : ""}${conto.adjust}` }));
  // La difesa da un'azione di un nemico (1/12): la carta dice da che cosa ci si difende.
  if (tiro.attacco && !magick) notes.push(format("M6.Tiro.DifesaDaNota", { azione: tiro.attacco.nome, nemico: tiro.attacco.nemico }));
  if (tiro.attacco?.sorpresa && !magick) notes.push(localize("M6.Tiro.SorpresaNota"));

  // Il tiro di Abilità: niente rossi, la soglia la dice il Narratore (da 1 a 7).
  if (!magick) {
    if (conto.quintessence > 0) bonusParts.push(format("M6.Arete.QuintessenceFlavor", { points: conto.quintessence }));
    // I dadi del potere stanno nel numero in carta, con gli altri bonus.
    const card = skillRollCard({ traits: traitRows, flatMod: conto.bonus + conto.powerDice }, localize);
    let esito = null;
    try {
      esito = await rollRamoCDirect({
        actor,
        data: actor.system,
        // Una Condizione che fa fallire (29/9): niente dadi, la carta dice il perché.
        pool: conto.fallisce ? 0 : conto.pool,
        threshold: conto.difficulty,
        paradoxRating: 0,
        skill: true,
        bought: senzaTirare,
        banner,
        title: rollLabel,
        flavor: card,
        // Il potere pagato in Paradosso (il Sistema): la carta porta i punti presi, e il Narratore li copia.
        card: { symbols: [], traits: traitRows, ...(pianoPotere.paradosso > 0 ? { paradossoPreso: pianoPotere.paradosso } : {}), ...(tiro.attacco ? { difesaDa: { ...tiro.attacco, applicato: false } } : {}), tiro: { power: tiro.power ?? "", traits: chosenTraits.map((item) => item.id), specialty: tiro.specialty ?? "" } },
        activeModifiers: chosenTraits.map((item) => ({ label: item.name, value: `${traitDiceOf(actor, [item.id]) >= 0 ? "+" : ""}${traitDiceOf(actor, [item.id])}` })),
        notes
      });
    } catch (error) {
      console.warn("m6 | Tiro di Abilità interrotto.", error);
      return null;
    }
    // A tiro fatto: la Quintessenza spesa (in dadi, o per il potere attivo) scende, l'uso si conta.
    if (esito) await pagaPotere(actor, conto, inputs, { piano: pianoPotere });
    // La Bussola a tiro fatto: la scala si aggiorna, e la Quintessenza se è stata scelta.
    if (esito) await registraBussola(actor, inputs.bussola);
    return esito;
  }

  // La Magick: il tipo dai tre tasti, le Sfere senza livello, gli Ambiti a soglia.
  const options = normalizeMagickRollOptions(KIND_OPTIONS[tiro.kind] ?? {});
  const owned = prepareSpheres(actor).selected;
  const sphereEntries = (tiro.spheres ?? [])
    .map((id) => owned.find((sphere) => sphere.id === id))
    .filter(Boolean)
    .map((sphere) => ({ id: sphere.id, level: sphere.value }));
  // Gli Ambiti del lancio: l'Epicità per prima, almeno 1 (2/10), poi quelli alzati.
  const scopeLevels = ambitiDelLancio(tiro.scopes);
  const magickType = localize(`M6.Tiro.Kinds.${tiro.kind}`);
  if (options.coincidental) selectors.push("magick.coincidental");
  if (options.vulgar) selectors.push("magick.vulgar");
  if (options.witnesses) selectors.push("magick.vulgar-with-witnesses");
  if (conto.quintessence > 0) bonusParts.push(format("M6.Arete.QuintessenceFlavor", { points: conto.quintessence }));
  // Contro chi si difende (1/12): la carta dice la difesa del bersaglio, e il premio che è entrato in dadi.
  if (conto.contro > 0) notes.push(format("M6.Tiro.ControNota", { difesa: conto.contro }));
  if (conto.prizeDice > 0) bonusParts.push(format("M6.Arete.PrizeDadiFlavor", { dice: conto.prizeDice }));
  // I dadi del potere (tappa 3) fra i bonus della carta.
  if (conto.powerDice > 0) bonusParts.push(format("M6.Tiro.PotereDadiFlavor", { name: potereLabel(power, localize), dice: conto.powerDice }));
  // L'avviso della soglia ritoccata a mano, come lo vuole Blue: «Soglia Manuale: X, Soglia Originale: Y».
  if (conto.manual && conto.sogliaMano) notes.push(format("M6.Tiro.ManualDifficultyNote", { computed: conto.sogliaSenzaMano, difficulty: conto.difficulty, mano: `${conto.sogliaMano > 0 ? "+" : "−"}${Math.abs(conto.sogliaMano)}` }));

  const card = renderRollCard({
    traits: traitRows,
    bonusParts,
    threshold: conto.difficulty,
    prize: conto.prize,
    magickType,
    goal: String(spell?.goal ?? ""),
    effectKind: spell?.effectKind ? `M6.Arete.EffectKinds.${spell.effectKind}` : "",
    spheres: sphereEntries.map((entry) => ({ id: entry.id, label: `M6.Spheres.${entry.id}`, level: entry.level })),
    scopes: scopeLevels.map((entry) => ({ id: entry.id, label: `M6.Scopes.${entry.id}`, level: entry.level }))
  }, localize);
  const symbols = rollSymbols({ spheres: sphereEntries, scopes: scopeLevels, prize: conto.prize });
  // La riga fra le Magick in atto (25/9 sera): chi lancia, com'è composta (le Sfere, la matrice,
  // il potere), gli Ambiti della soglia in parole con la lettura scelta, i bonus e i malus.
  const modiAmbiti = actor.getFlag(MODULE_ID, SCOPE_MODES_FLAG) ?? {};
  const tavolaAmbiti = scopeModes(localize, { arete: arete.value });
  const letture = Object.fromEntries(scopeLevels.map((entry) => [entry.id, scopeModeOf(tavolaAmbiti, entry.id, modiAmbiti[entry.id])?.readings?.[entry.level] ?? ""]).filter(([, reading]) => reading));
  const composizione = [
    sphereEntries.map((entry) => localize(`M6.Spheres.${entry.id}`)).join(" + "),
    spell?.formula ? `${localize("M6.Incantesimi.Formula")}: ${FORMULE_M6.find((formula) => formula.id === spell.formula)?.name ?? spell.formula}` : "",
    power ? `${localize("M6.Poteri.Uno")}: ${potereLabel(power, localize)}${conto.powerActive ? ` (${localize("M6.Poteri.Tipo.attivo")})` : ""}` : ""
  ].filter(Boolean).join(" · ");
  const effect = {
    vulgar: options.vulgar || options.witnesses,
    duration: count(tiro.scopes?.duration),
    threshold: conto.difficulty,
    goal: String(spell?.goal ?? ""),
    fallbackName: spellName || sphereEntries.map((entry) => localize(`M6.Spheres.${entry.id}`)).join(", ") || rollLabel,
    caster: String(actor.name ?? ""),
    spheres: sphereEntries.map((entry) => entry.id),
    scopes: Object.fromEntries(scopeLevels.map((entry) => [entry.id, entry.level])),
    composition: composizione,
    scopesText: scopesInParole(Object.fromEntries(scopeLevels.map((entry) => [entry.id, entry.level])), localize, letture),
    modifiers: [...bonusParts, ...notes].join(" · ")
  };
  const sphereMax = Math.max(0, ...sphereEntries.map((entry) => entry.level));
  if (actor.isOwner) await actor.update({ [`flags.${MODULE_ID}.lastThreshold`]: conto.difficulty });

  // Il Paradosso del lancio (il Sistema): lanciare un incantesimo non costa. L'Accidentale non
  // dà Paradosso; il Volgare 1 punto, più 1 coi testimoni e più 1 con la dissonanza. Il potere
  // attivo costa la sua Quintessenza, o altrettanto Paradosso se sulla Ruota non ce n'è.
  const balanceBefore = getMagickBalance(actor);
  const paradossoTipo = paradossoDelLancio({ volgare: Boolean(options.vulgar || options.witnesses), testimoni: Boolean(options.witnesses), dissonanza: Boolean(tiro.dissonanza) });
  const paradoxGain = paradossoTipo + pianoPotere.paradosso;
  const costo = { quintessenza: 0, paradosso: paradossoTipo };
  if (paradossoTipo > 0) notes.unshift(format("M6.Costo.Nota", { prezzo: testoCosto(costo, localize, format) }));
  // La Ruota paga subito: la Quintessenza spesa in dadi e quella del potere attivo
  // scendono; il Paradosso del tipo sale, con quello del potere pagato in Paradosso.
  const spesa = count(conto.quintessence) + pianoPotere.quintessenza;
  let balanceMoved = false;
  if ((spesa > 0 || paradoxGain > 0) && actor.isOwner) {
    const spent = { quintessence: Math.max(balanceBefore.quintessence - spesa, 0), paradox: balanceBefore.paradox };
    const balanceAfter = addParadoxToBalance(spent, paradoxGain);
    if (balanceAfter.paradox !== balanceBefore.paradox || balanceAfter.quintessence !== balanceBefore.quintessence) {
      await actor.setFlag(MODULE_ID, "magickBalance", balanceAfter);
      balanceMoved = true;
      ui.notifications.info(format("M6.Costo.Pagato", { prezzo: testoCosto({ quintessenza: spesa, paradosso: paradoxGain }, localize, format) }));
    }
  }
  // I rossi a parte: solo nei Volgari, uno per cella di Paradosso sulla Ruota, contate dopo il Paradosso che il lancio ha dato.
  const paradoxRating = options.coincidental ? 0 : getMagickBalance(actor).paradox;

  let outcome = null;
  try {
    outcome = await rollRamoCDirect({
      actor,
      data: actor.system,
      pool: conto.fallisce ? 0 : conto.pool,
      threshold: conto.difficulty,
      // Il tiro che fallisce per una Condizione non tira nemmeno i rossi: non può riuscire.
      paradoxRating: conto.fallisce ? 0 : paradoxRating,
      bought: senzaTirare,
      banner,
      burn: conto.difficulty,
      sphereLevel: sphereMax,
      arete: arete.value,
      title: rollLabel,
      flavor: card,
      card: {
        symbols,
        traits: traitRows,
        vulgar: effect.vulgar,
        // I dadi dei danni (il Sistema): uno per livello di Intensità, quando l'Intensità si legge con la lente Danni.
        danni: dadiDeiDanni(tiro.scopes?.potency, scopeModeOf(tavolaAmbiti, "potency", modiAmbiti.potency)?.id),
        // La Formula (il Sistema): sotto la carta di un lancio fallito compare il tasto dell'avanzamento.
        ...(inputs.formula.attiva ? { formula: inputs.formula.id, formulaNome: spellName || inputs.formula.id } : {}),
        // Il Paradosso preso col lancio (il tipo, la dissonanza, il potere pagato in Paradosso): il Narratore lo copia.
        kind: tiro.kind,
        dissonanza: Boolean(tiro.dissonanza),
        costo,
        paradossoPreso: paradoxGain,
        tiro: { power: tiro.power ?? "", traits: chosenTraits.map((item) => item.id), specialty: tiro.specialty ?? "", indulgi: tiro.indulgi ?? "" },
        // L'Indulgere (3/10): l'incantesimo riesce (la fascia dice Successo indulgendo) e sotto
        // la carta compare il tasto Tira Saggezza, con la soglia del lancio e il lato dichiarato.
        indulgi: tiro.indulgi ?? "",
        forced: Boolean(tiro.indulgi)
      },
      activeModifiers: chosenTraits.map((item) => ({ label: item.name, value: `${traitDiceOf(actor, [item.id]) >= 0 ? "+" : ""}${traitDiceOf(actor, [item.id])}` })),
      notes
    });
  } catch (error) {
    console.warn("m6 | Tiro composto interrotto.", error);
  }
  if (!outcome) {
    if (balanceMoved) {
      await actor.setFlag(MODULE_ID, "magickBalance", balanceBefore);
      ui.notifications.info(localize("M6.MagickBalance.ParadoxReverted"));
    }
    return null;
  }
  // A tiro fatto: l'uso del potere attivo si conta (la Ruota ha già pagato).
  await pagaPotere(actor, conto, inputs, { pagato: true });
  // La Bussola a tiro fatto: la scala si aggiorna, e la Quintessenza se è stata scelta.
  await registraBussola(actor, inputs.bussola);
  // Il Volgare fallito non rende più Quintessenza (rifondazione del 14/9, ribadito il 29/9).
  // La Durata dichiarata scrive il lancio fra le Magick in atto.
  await recordEffect(actor, { maintained: false, maintainedName: "" }, effect);
  return outcome;
}
