/**
 * La scheda del nemico (Blue, 25/9, dal mock docs/mock_scheda_nemico_25-9.html):
 * i conti e i contesti delle pagine, tutti in funzioni pure, senza Foundry.
 * La scheda (sheets/nemico-sheet.js) li chiama e li stampa; le prove
 * (tests/nemico.test.js, tests/finta/nemico.mjs) li controllano da sole.
 *
 * Il nemico è un attore `spc` del sistema. Quello che il sistema ha già si
 * legge dal sistema (le tre riserve `standarddicepools`, i casi a dadi
 * `exceptionaldicepools`, la Salute con `health.max`, il concetto, lo
 * `spcType`, la biografia, gli oggetti); il resto sta nella bandiera
 * `flags.m6.nemico`:
 *
 *   natura     una delle NATURE (parte dallo spcType del sistema)
 *   fazione    testo libero
 *   soglie     { physical, social, mental }: i successi che servono a chi agisce contro di lui (il Sistema, 14/11);
 *              non scritta, vale la soglia fissa: metà della riserva del campo, per eccesso
 *   casi       { id: { nome, campo, soglia | dadi, skill, sort } }: una soglia o una riserva per una cosa precisa
 *   azioni     { id: { nome, testo, riserva, senzaTiro, danno, aggravato, portata, condizione, limite, difesa,
 *                      note, bonusSoglia, bonusA, sort } }; le azioni nate da un'arma hanno l'id «arma:<idOggetto>»
 *              e nella bandiera stanno solo i campi cambiati a mano. `difesa` è come si difende chi la subisce
 *              (il Sistema, voce Confronto): il Narratore tira la riserva e i successi sono la soglia della
 *              difesa, oppure prende la metà e non tira; la coppia la scrive l'azione
 *   attive     { idAzione: true }: le azioni senza tiro accese («Usa»)
 *   effetti    { id: { nome, testo, tipo, catalogo, sort } }: quello che ha di suo senza tirare
 *   magick     { on, arete, domini: { sfera: true }, tipo, effetti: { id: EFFETTO } }
 *   note       { vuole, molla }
 *
 * Un EFFETTO di Magick: { nome, breve, testo, resiste: { difesa, attribute, skill, testo },
 * dominio, come, da, formula, ambiti: { ambito: livello }, soglia, sort }.
 * La soglia è il conto dei suoi Ambiti con l'Areté del nemico (il Sistema:
 * l'Ambito più alto, Epicità compresa, più 1 per ogni altro sopra l'Areté;
 * quella scritta vale solo per un effetto senza Ambiti): il PG la resiste
 * col tiro scritto sull'effetto. Il Narratore non tira mai. Gli effetti
 * scritti prima del 2/10 possono portare «impossibile» e niente Epicità.
 *
 * Dal rifacimento dell'1/10 (mock docs/mock_scheda_nemico_1-10.html) la bandiera porta anche:
 *
 *   modo       «gioca» o «scrivi»: in Gioca cambia lo stato, in Scrivi cambia la scheda
 *   punteggio  { nome, valore }: il punteggio della Natura per chi non è un Risvegliato
 *              (la Gnosi di un licantropo…); il Risvegliato tiene l'Areté in magick.arete
 *
 * e la Natura decide il blocco sotto le Azioni (lo standard delle NATURE, qui sotto).
 */
import { CHIAVI_VIVE, RINOMINATE } from "./abilita-essenziali.js";
import { MODULE_ID } from "./constants.js";
import { CONDIZIONI, FAMIGLIE_CONDIZIONI } from "./data/condizioni.js";
import { condizioneTitle, dadiDelPeso, definizioneDi, findCondizioneByName, GRUPPI_ABILITA, nomeColGrado, pesoBreve } from "./condizioni.js";
import { ATTRIBUTE_KEYS } from "./tratti-icone.js";
import { findFormula, formulaThresholds, prepareGrimorioFormule } from "./grimorio.js";
import { POTERI, quattroParti } from "./poteri.js";
import { EPIC_MIN, EPIC_SCOPE, epicita, SCOPES, SCOPES_PER_CAST, SCOPE_ICONS, SCOPE_MAX_LEVEL, scopeMin, scopeModes } from "./scopes.js";
import { contaSuccessi, contoAmbiti, DIFESE, DIFESE_FISICHE, DIFESE_ORDINE, difeseDelNemico, MODI_DIFESA, sogliaFissa, SOGLIA_MIN } from "./sistema.js";
import { SPHERES } from "./spheres.js";

export const NEMICO_FLAG = "nemico";

/** I tre campi delle riserve e delle soglie, nell'ordine delle carte. */
export const CAMPI = Object.freeze(["physical", "social", "mental"]);

export const CAMPO_ICONE = Object.freeze({ physical: "fa-solid fa-hand-fist", social: "fa-solid fa-comments", mental: "fa-solid fa-brain" });

/** Il gruppo di ogni Abilità del sistema (i tre percorsi di wod5e): sta con le Condizioni, che ne leggono il tipo del tiro. */
export { GRUPPI_ABILITA };

/**
 * Le Nature: le cinque del sistema (lo `spcType`) con la parola di M6, più
 * Sonnambulo, Risvegliato e Fatato, che il sistema non ha. La chiave è quella
 * che si salva.
 *
 * Lo standard del blocco (Blue, 1/10: «un metro da far usare al master», che
 * porti dentro i PNG delle altre linee senza regole nuove da imparare). Ogni
 * Natura dice quale blocco accende sotto le Azioni e come si chiama il suo
 * punteggio; i poteri sono sempre quelli del manuale, presi dal catalogo:
 *
 *   blocco      «» nessuno (un PNG qualunque); «poteri» il punteggio e i poteri
 *               del manuale; «magick» anche le Sfere e gli effetti di Magick
 *   punteggio   la chiave del nome di partenza del punteggio («» = lo scrive il
 *               Narratore sulla scheda): l'Areté del Risvegliato, la Gnosi del
 *               licantropo. Il nome si può sempre riscrivere, tranne l'Areté.
 *
 * Per una Natura nuova basta una riga qui e la sua parola nei file di lingua.
 */
export const NATURE = Object.freeze([
  { id: "mortal", spcType: "mortal", label: "M6.Nemico.Nature.mortal", blocco: "", punteggio: "" },
  { id: "sonnambulo", spcType: "", label: "M6.Nemico.Nature.sonnambulo", blocco: "poteri", punteggio: "" },
  { id: "risvegliato", spcType: "", label: "M6.Nemico.Nature.risvegliato", blocco: "magick", punteggio: "arete" },
  { id: "vampire", spcType: "vampire", label: "M6.Nemico.Nature.vampire", blocco: "poteri", punteggio: "potenzaSangue" },
  { id: "werewolf", spcType: "werewolf", label: "M6.Nemico.Nature.werewolf", blocco: "poteri", punteggio: "gnosi" },
  { id: "hunter", spcType: "hunter", label: "M6.Nemico.Nature.hunter", blocco: "poteri", punteggio: "" },
  { id: "spirit", spcType: "spirit", label: "M6.Nemico.Nature.spirit", blocco: "poteri", punteggio: "potere" },
  { id: "fatato", spcType: "", label: "M6.Nemico.Nature.fatato", blocco: "poteri", punteggio: "" }
]);

/** Il punteggio di una Natura che non è l'Areté va da 0 a 10; l'Areté da 1 a 5. */
export const PUNTEGGIO_MAX = 10;

/** I due modi della scheda: in Gioca cambia lo stato, in Scrivi cambia la scheda. */
export const MODI = Object.freeze(["gioca", "scrivi"]);

/** La Natura del nemico: quella scritta nella bandiera, altrimenti quella dello spcType del sistema. */
export function naturaDi(flag = {}, spcType = "mortal") {
  const scritta = String(flag?.natura ?? "");
  if (NATURE.some((natura) => natura.id === scritta)) return scritta;
  return NATURE.find((natura) => natura.spcType && natura.spcType === String(spcType ?? ""))?.id ?? "mortal";
}

/** La riga dello standard di una Natura (quella del Dormiente se la chiave non c'è). */
export function profiloNatura(id) {
  return NATURE.find((natura) => natura.id === String(id ?? "")) ?? NATURE[0];
}

/** I tipi di Magick del nemico, come sulla scheda del mago. */
export const TIPI_MAGICK = Object.freeze(["magick", "tecnomagick", "ibrida"]);

/** I tipi di un effetto senza tiro. */
export const TIPI_EFFETTO = Object.freeze(["passivo", "attivo", "reazione"]);

/** Come si lancia: Accidentale o Volgare (per il nemico è solo un'etichetta). */
export const COME_MAGICK = Object.freeze(["accidentale", "volgare"]);

/**
 * La disposizione del token prototipo (CONST.TOKEN_DISPOSITIONS: segreto −2,
 * ostile −1, neutrale 0, amichevole 1): il filo in cima alla finestra e
 * l'etichetta in testa prendono il suo colore.
 */
export const DISPOSIZIONI = Object.freeze({
  "-2": { id: "segreto", value: -2, label: "M6.Nemico.Disposizioni.segreto", icona: "fa-solid fa-mask" },
  "-1": { id: "ostile", value: -1, label: "M6.Nemico.Disposizioni.ostile", icona: "fa-solid fa-skull" },
  0: { id: "neutrale", value: 0, label: "M6.Nemico.Disposizioni.neutrale", icona: "fa-solid fa-scale-balanced" },
  1: { id: "amichevole", value: 1, label: "M6.Nemico.Disposizioni.amichevole", icona: "fa-solid fa-handshake" }
});

/** L'ordine della tendina in Scrivi: dall'ostile al segreto. */
export const DISPOSIZIONI_ORDINE = Object.freeze(["-1", "0", "1", "-2"]);

export function disposizioneDi(value) {
  return DISPOSIZIONI[String(Math.trunc(Number(value) || 0))] ?? DISPOSIZIONI["-1"];
}

/** Il verso di un numero già ritoccato: «giu» se è sceso sotto quello scritto, «su» se è salito. */
export function versoDi(totale, base) {
  const t = Math.trunc(Number(totale) || 0);
  const b = Math.trunc(Number(base) || 0);
  return t < b ? "giu" : t > b ? "su" : "";
}

const intero = (value, min = 0) => Math.max(Math.trunc(Number(value) || 0), min);
const testo = (value) => String(value ?? "").trim();
const oggetto = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

/**
 * Il tiro (il Sistema, 14/11): si tira tutta la riserva, un dado riesce dal 6,
 * e servono successi pari alla soglia; a zero dadi il tiro fallisce senza
 * tirare. La soglia non toglie più dadi.
 */
export const RIESCE_DAL = 6;

/** I dadi che si tirano: la riserva com'è, dimezzata per difetto se una Condizione di grado 2 pesa sul tiro. */
export function dadiDelTiro(riserva, { meta = false } = {}) {
  const dadi = intero(riserva);
  return meta ? Math.floor(dadi / 2) : dadi;
}

const binomiale = (n, k) => {
  let out = 1;
  for (let i = 1; i <= k; i += 1) out = (out * (n - k + i)) / i;
  return out;
};

/**
 * Con N dadi, la probabilità di fare almeno i successi della soglia: la
 * scintilla (dal 6 al 9) vale un successo, le stelline (il 10) quattro a
 * coppia e uno la spaiata. Si conta per esteso: nessuna stima.
 */
export function probabilitaSuccesso(dadi, soglia = SOGLIA_MIN) {
  const n = intero(dadi);
  const servono = Math.max(intero(soglia), SOGLIA_MIN);
  if (n <= 0) return 0;
  let totale = 0;
  for (let scintille = 0; scintille <= n; scintille += 1) {
    for (let stelline = 0; stelline <= n - scintille; stelline += 1) {
      const successi = contaSuccessi([...Array(scintille).fill(6), ...Array(stelline).fill(10)]).successi;
      if (successi < servono) continue;
      totale += binomiale(n, scintille) * binomiale(n - scintille, stelline) * Math.pow(0.4, scintille) * Math.pow(0.1, stelline) * Math.pow(0.5, n - scintille - stelline);
    }
  }
  return Math.min(totale, 1);
}

/**
 * La lettura di una soglia (il sorvolo sul numero chiaro): con una riserva da
 * 6 dadi, chi agisce contro di lui riesce X volte su 100.
 */
export function letturaSoglia(soglia, riserva = 6) {
  const servono = Math.max(intero(soglia), SOGLIA_MIN);
  return { soglia: servono, riserva: intero(riserva), percento: Math.round(probabilitaSuccesso(riserva, servono) * 100) };
}

/**
 * La soglia di un campo: quella scritta sulla scheda; se non è scritta, la
 * soglia fissa del Sistema, metà della riserva con cui si difende, per eccesso.
 */
export function sogliaDelCampo(scritta, riserva) {
  const numero = intero(scritta);
  return numero > 0 ? { value: numero, fissa: false } : { value: sogliaFissa(riserva), fissa: true };
}

/**
 * Una riserva scalata dai malus delle Condizioni: il numero che si stampa (già
 * scalato, in viola se è cambiato) e le voci che lo spiegano («5, −2 Atterrato»).
 * `voci` sono { nome, value } col value negativo, e { nome, meta: true } per le
 * Condizioni di grado 2, che dimezzano la riserva: la metà si fa una volta
 * sola e per ultima, per difetto, dopo i dadi tolti e la mano. `mano` è la mano
 * del Narratore, { nome, value } con segno (Blue, 27/9): l'unico ritocco in più o
 * in meno oltre alle Condizioni, che entra nel conto e si legge fra le voci.
 */
export function riservaScalata(base, voci = [], mano = null) {
  const partenza = intero(base);
  const negative = (voci ?? []).filter((voce) => !voce?.meta && Math.trunc(Number(voce?.value) || 0) < 0).map((voce) => ({ nome: String(voce.nome ?? ""), value: Math.trunc(Number(voce.value) || 0) }));
  const mezze = (voci ?? []).filter((voce) => voce?.meta).map((voce) => ({ nome: String(voce.nome ?? ""), value: 0, meta: true }));
  const malus = negative.reduce((sum, voce) => sum + voce.value, 0);
  const ritocco = Math.trunc(Number(mano?.value) || 0);
  const tutte = [...negative, ...(ritocco ? [{ nome: String(mano?.nome ?? ""), value: ritocco }] : []), ...mezze];
  const totale = dadiDelTiro(Math.max(partenza + malus + ritocco, 0), { meta: mezze.length > 0 });
  const cambiata = malus !== 0 || ritocco !== 0 || mezze.length > 0;
  return {
    base: partenza,
    malus,
    mano: ritocco,
    dimezzata: mezze.length > 0,
    totale,
    cambiata,
    voci: tutte,
    // «7 -2 Atterrato +2 Mano del Narratore ½ Offuscato»: il conto come si legge sulla carta.
    testo: cambiata ? `${partenza} ${vociTesto(tutte)}`.trim() : String(partenza)
  };
}

/**
 * La soglia di un effetto di Magick dai suoi Ambiti (il Sistema, 14/11): fa
 * da base l'Ambito più alto, Epicità compresa (almeno 1), e ogni altro Ambito
 * aggiunge 1 se sta sopra l'Areté di chi lancia; il conto si ferma a 10. Si
 * alzano al massimo SCOPES_PER_CAST Ambiti: gli altri non contano e si
 * segnalano. L'Epicità non conta in quel tetto. `base` è l'Ambito che fa da
 * base, `aggiunte` quelli che aggiungono 1.
 */
export function sogliaDagliAmbiti(livelli = {}, arete = 1) {
  const epic = { id: EPIC_SCOPE, level: epicita(oggetto(livelli)) };
  const alzati = SCOPES
    .filter((id) => id !== EPIC_SCOPE)
    .map((id) => ({ id, level: Math.min(intero(livelli?.[id]), SCOPE_MAX_LEVEL) }))
    .filter((entry) => entry.level > 0);
  const contati = alzati.slice(0, SCOPES_PER_CAST);
  const conto = contoAmbiti([epic, ...contati], Math.max(intero(arete), 1));
  return {
    soglia: conto.soglia,
    epicita: epic.level,
    ambiti: [epic, ...contati],
    base: conto.baseId,
    aggiunte: conto.aggiunte,
    fuoriTetto: alzati.slice(SCOPES_PER_CAST).map((entry) => entry.id)
  };
}

/**
 * I danni di un effetto di Magick con la lente Danni (il Sistema): un dado dei
 * danni per livello di Intensità, dove la scintilla fa 2 danni e la stellina 4.
 * Torna i dadi da tirare. Fino alla 1.40.0 era un numero fisso, l'Areté più
 * l'Intensità.
 */
export function danniMagick(potenza) {
  return Math.min(intero(potenza), SCOPE_MAX_LEVEL);
}

/** Un id nuovo che non c'è ancora fra le chiavi (senza foundry.utils.randomID, per le prove). */
export function idNuovo(usati = {}, genera = () => Math.random().toString(36).slice(2, 10)) {
  let id = genera();
  while (usati && Object.hasOwn(usati, id)) id = genera();
  return id;
}

/** Le righe di una tavola a chiavi (casi, azioni, effetti) in ordine di `sort` e poi di nome. */
export function righeOrdinate(tavola = {}, lang = "it") {
  return Object.entries(tavola ?? {})
    .filter(([, row]) => row && typeof row === "object")
    .map(([id, row]) => ({ id, ...row }))
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.nome ?? "").localeCompare(String(b.nome ?? ""), lang));
}

/* ------------------------------------------------------------------ i dati */

/** La bandiera letta con i suoi valori di partenza: mai un campo che manca. */
export function datiNemico(flag = {}) {
  const f = oggetto(flag);
  const magick = oggetto(f.magick);
  const soglie = oggetto(f.soglie);
  return {
    natura: testo(f.natura),
    fazione: testo(f.fazione),
    soglie: Object.fromEntries(CAMPI.map((campo) => [campo, intero(soglie[campo])])),
    casi: oggetto(f.casi),
    azioni: oggetto(f.azioni),
    attive: oggetto(f.attive),
    effetti: oggetto(f.effetti),
    magick: {
      on: Boolean(magick.on),
      arete: Math.min(Math.max(intero(magick.arete), 0), 5) || 1,
      domini: Object.fromEntries(SPHERES.filter((id) => oggetto(magick.domini)[id]).map((id) => [id, true])),
      tipo: TIPI_MAGICK.includes(magick.tipo) ? magick.tipo : "magick",
      effetti: oggetto(magick.effetti)
    },
    note: { vuole: testo(oggetto(f.note).vuole), molla: testo(oggetto(f.note).molla) },
    // La mano del Narratore (Blue, 27/9: «solo la mano del master che modifica il tiro»):
    // i dadi in più o in meno su ogni tiro di questo nemico, fra −10 e +10.
    manoNarratore: Math.max(Math.min(Math.trunc(Number(f.manoNarratore) || 0), 10), -10),
    // Il modo scritto sulla scheda (1/10): vuoto finché nessuno lo sceglie, e allora decide modoDelNemico.
    modo: MODI.includes(f.modo) ? f.modo : "",
    // Il punteggio della Natura per chi non è un Risvegliato (1/10): il nome scritto a mano vince su quello di partenza.
    punteggio: { nome: testo(oggetto(f.punteggio).nome), valore: Math.min(intero(oggetto(f.punteggio).valore), PUNTEGGIO_MAX) }
  };
}

/** Un nemico su cui non è ancora scritto niente: nessuna soglia, nessun caso, azione, effetto, effetto di Magick. */
export function nemicoVuoto(dati = datiNemico()) {
  return !CAMPI.some((campo) => dati.soglie[campo] > 0)
    && !Object.keys(dati.casi).length
    && !Object.keys(dati.azioni).length
    && !Object.keys(dati.effetti).length
    && !Object.keys(dati.magick.effetti).length;
}

/**
 * Il modo in cui la scheda si mostra: quello scelto col tasto in testata; se
 * nessuno l'ha ancora scelto, quello con cui la finestra si è aperta
 * (`aperto`, la memoria della scheda), e alla prima apertura Scrivi su un
 * nemico vuoto e Gioca su uno già scritto. Chi non può scrivere sulla scheda
 * la vede sempre in Gioca.
 *
 * `aperto` c'è dalla 1.33.2: senza, un nemico appena creato passava a Gioca da
 * solo alla prima soglia scritta (non era più vuoto), coi campi che sparivano
 * sotto le mani di chi stava scrivendo.
 */
export function modoDelNemico(dati = datiNemico(), { puoScrivere = true, aperto = "" } = {}) {
  if (!puoScrivere) return "gioca";
  if (dati.modo) return dati.modo;
  if (MODI.includes(aperto)) return aperto;
  return nemicoVuoto(dati) ? "scrivi" : "gioca";
}

/**
 * Il blocco della Natura, sotto le Azioni: niente per un PNG qualunque;
 * «Poteri» col punteggio della Natura e i poteri del manuale; «Magick» per il
 * Risvegliato, con l'Areté, le Sfere, gli effetti di Magick e i poteri. Un
 * nemico che aveva la Magick accesa col vecchio tasto la tiene anche con
 * un'altra Natura (`eredita`), finché il Narratore non la toglie.
 */
export function bloccoDellaNatura(natura, dati = datiNemico(), { localize = (k) => k } = {}) {
  const profilo = profiloNatura(natura);
  const eredita = profilo.blocco !== "magick" && dati.magick.on;
  const tipo = eredita ? "magick" : profilo.blocco;
  if (!tipo) return { tipo: "", titolo: "", magick: false, eredita: false, punteggio: { on: false, arete: false, nome: "", nomeScritto: "", nomeBase: "", valore: 0, campo: "", min: 0, max: 0 } };
  const magick = tipo === "magick";
  const nomeBase = magick ? localize("M6.Nemico.Punteggi.arete") : (profilo.punteggio ? localize(`M6.Nemico.Punteggi.${profilo.punteggio}`) : "");
  const nome = magick ? nomeBase : dati.punteggio.nome || nomeBase;
  return {
    tipo,
    titolo: localize(magick ? "M6.Nemico.Blocco.magick" : "M6.Nemico.Blocco.poteri"),
    magick,
    eredita,
    punteggio: {
      // Senza un nome il punteggio non si mostra: il Narratore lo scrive in Scrivi.
      on: Boolean(nome),
      arete: magick,
      nome,
      nomeScritto: magick ? "" : dati.punteggio.nome,
      nomeBase,
      valore: magick ? dati.magick.arete : dati.punteggio.valore,
      campo: magick ? "magick.arete" : "punteggio.valore",
      min: magick ? 1 : 0,
      max: magick ? 5 : PUNTEGGIO_MAX
    }
  };
}

/** Il segno davanti a un numero, come si legge sulla carta: «+2», «-2», «0». */
export function segnoDi(value) {
  const n = Math.trunc(Number(value) || 0);
  return n > 0 ? `+${n}` : String(n);
}

/** Il valore di una voce come si legge: «-2», «+2», o «½» per la Condizione che dimezza la riserva. */
export function valoreVoce(voce) {
  return voce?.meta ? "½" : segnoDi(voce?.value);
}

/** Le voci di una riserva scalata in una riga: «-2 Atterrato +2 Mano del Narratore ½ Offuscato». */
export function vociTesto(voci = []) {
  return (voci ?? []).map((voce) => `${valoreVoce(voce)} ${voce.nome}`).join(" ");
}

/** La mano del Narratore come voce della riserva: il nome e il ritocco (0 se non c'è). */
export function manoDelNarratore(dati = datiNemico(), localize = (k) => k) {
  return { nome: localize("M6.Nemico.ManoNarratore"), value: Math.trunc(Number(dati?.manoNarratore) || 0) };
}

/** Il nome M6 di un'Abilità dalla chiave del sistema: le rinominate dal modulo, le altre dal sistema. */
export function nomeAbilita(key, { nomi = {}, localize = (k) => k } = {}) {
  if (RINOMINATE[key]) return String(localize(RINOMINATE[key]));
  const voce = nomi?.[key];
  const nome = typeof voce === "string" ? voce : voce?.displayName ?? voce?.label ?? "";
  return String(nome || key);
}

/**
 * I malus delle Condizioni addosso, per campo, mai quelli spenti
 * (`suppressed`). Le Condizioni di lista (la regola di base del 29/9, coi
 * gradi del Sistema) leggono il peso dai dati del modulo: −2 al grado 1, la
 * riserva dimezzata al grado 2, −1 ai lievi, sui loro tipi di tiro; le altre
 * dai `bonuses` scritti sull'oggetto (paths physical, social, mental o all),
 * solo i negativi. Torna { physical, social, mental } con le voci
 * { nome, value }, e { nome, value: 0, meta: true } per quelle che dimezzano.
 */
export function malusCondizioni(items = []) {
  const per = Object.fromEntries(CAMPI.map((campo) => [campo, []]));
  for (const item of items ?? []) {
    if (item?.type !== "condition" || item.system?.suppressed) continue;
    const entry = definizioneDi(item);
    if (entry) {
      const value = dadiDelPeso(entry.weight);
      const nome = String(item.name || entry.name);
      if (value) for (const campo of CAMPI.filter((c) => entry.tipi.includes(c))) per[campo].push({ nome, value });
      else if (entry.weight === "meta") for (const campo of CAMPI.filter((c) => entry.tipi.includes(c))) per[campo].push({ nome, value: 0, meta: true });
      continue;
    }
    for (const bonus of item.system?.bonuses ?? []) {
      const value = Math.trunc(Number(bonus?.value) || 0);
      if (value >= 0) continue;
      const paths = Array.isArray(bonus?.paths) ? bonus.paths.map(String) : [];
      const campi = paths.includes("all") ? CAMPI : CAMPI.filter((campo) => paths.includes(campo));
      for (const campo of campi) per[campo].push({ nome: String(bonus?.source || item.name || ""), value });
    }
  }
  return per;
}

/**
 * La metà e il fallimento delle Condizioni addosso, per campo: chi porta il
 * grado 2 tira con la riserva dimezzata, chi porta un grado 3 fallisce.
 * Torna { physical, social, mental } con { meta: [nomi], fallisce: [nomi] }.
 */
export function pesiCondizioni(items = []) {
  const per = Object.fromEntries(CAMPI.map((campo) => [campo, { meta: [], fallisce: [] }]));
  for (const item of items ?? []) {
    if (item?.type !== "condition" || item.system?.suppressed) continue;
    const entry = definizioneDi(item);
    if (!entry || (entry.weight !== "meta" && entry.weight !== "fallisce")) continue;
    for (const campo of CAMPI.filter((c) => entry.tipi.includes(c))) per[campo][entry.weight].push(String(item.name || entry.name));
  }
  return per;
}

/**
 * Le Condizioni in testa: l'icona della famiglia col grado, il nome, il peso
 * in viola («−2 fisico», «½ a tutto», «fallisce sociale»), la × che le
 * toglie, la spiegazione nel sorvolo.
 */
export function condizioniTestata(items = [], { localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  const righe = [];
  for (const item of items ?? []) {
    if (item?.type !== "condition") continue;
    const entry = definizioneDi(item);
    if (entry) {
      const campi = CAMPI.filter((c) => entry.tipi.includes(c));
      const campo = campi.length === CAMPI.length ? localize("M6.Nemico.MalusTutto") : campi.map((c) => String(localize(`M6.Nemico.Campi.${c}`)).toLowerCase()).join(", ");
      const peso = pesoBreve(entry);
      righe.push({
        id: String(item.id ?? item._id ?? ""),
        nome: String(item.name ?? entry.name),
        img: entry.familyIcon,
        numeral: entry.numeral,
        list: true,
        condizione: entry.id,
        malus: peso && campi.length ? format("M6.Nemico.Malus", { value: peso, campo }) : "",
        title: condizioneTitle({ ...entry, name: String(item.name ?? entry.name) }),
        suppressed: Boolean(item.system?.suppressed)
      });
      continue;
    }
    const malus = [];
    for (const bonus of item.system?.bonuses ?? []) {
      const value = Math.trunc(Number(bonus?.value) || 0);
      if (value >= 0) continue;
      const paths = Array.isArray(bonus?.paths) ? bonus.paths.map(String) : [];
      const campo = paths.includes("all") ? localize("M6.Nemico.MalusTutto") : CAMPI.filter((c) => paths.includes(c)).map((c) => String(localize(`M6.Nemico.Campi.${c}`)).toLowerCase()).join(", ");
      malus.push(format("M6.Nemico.Malus", { value: `−${Math.abs(value)}`, campo }));
    }
    const descrizione = String(item.system?.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    righe.push({
      id: String(item.id ?? item._id ?? ""),
      nome: String(item.name ?? ""),
      img: String(item.img ?? ""),
      numeral: "",
      list: false,
      condizione: String(item.flags?.[MODULE_ID]?.condizione ?? ""),
      malus: malus.join(" · "),
      title: descrizione,
      suppressed: Boolean(item.system?.suppressed)
    });
  }
  return righe;
}

/** Le Condizioni per la tendina delle azioni: le famiglie, poi i lievi e lo scontro; ogni voce col grado nel nome. */
export function gruppiDelleCondizioni() {
  const voce = (entry) => ({ name: entry.name, label: nomeColGrado(entry) });
  return [
    ...FAMIGLIE_CONDIZIONI.map((famiglia) => ({ label: famiglia.label, voci: CONDIZIONI.filter((entry) => entry.family === famiglia.id && (entry.section === "scala" || entry.section === "sola" || entry.section === "da-riscrivere")).map(voce) })),
    { label: "Lievi", voci: CONDIZIONI.filter((entry) => entry.section === "lievi").map(voce) },
    { label: "Scontro", voci: CONDIZIONI.filter((entry) => entry.section === "scontro").map(voce) }
  ].filter((gruppo) => gruppo.voci.length);
}

/**
 * I casi: quelli a dadi del sistema (le riserve eccezionali accese, col nome
 * M6 dell'Abilità e la carta decisa dal gruppo dell'Abilità) e quelli scritti
 * nella bandiera (una soglia o una riserva, con l'Abilità facoltativa).
 */
export function casiDelNemico(system = {}, dati = datiNemico(), { nomi = {}, localize = (k) => k, lang = "it" } = {}) {
  const casi = [];
  for (const [key, pool] of Object.entries(oggetto(system?.exceptionaldicepools))) {
    if (!pool?.active) continue;
    casi.push({ id: `skill:${key}`, nome: nomeAbilita(key, { nomi, localize }), campo: GRUPPI_ABILITA[key] ?? "physical", soglia: null, dadi: intero(pool.value), skill: key, dalSistema: true });
  }
  for (const row of righeOrdinate(dati.casi, lang)) {
    const campo = CAMPI.includes(row.campo) ? row.campo : GRUPPI_ABILITA[row.skill] ?? "physical";
    const aSoglia = row.soglia !== null && row.soglia !== undefined && row.soglia !== "";
    casi.push({ id: row.id, nome: testo(row.nome) || localize("M6.Nemico.Caso"), campo, soglia: aSoglia ? intero(row.soglia) : null, dadi: aSoglia ? null : intero(row.dadi), skill: testo(row.skill), dalSistema: false });
  }
  return casi;
}

/** I bonus delle azioni senza tiro accese: a chi vanno («physical» o «caso:<id>») e quanto. */
export function bonusAttivi(dati = datiNemico()) {
  const bonus = {};
  for (const [id, on] of Object.entries(dati.attive)) {
    if (!on) continue;
    const azione = dati.azioni[id];
    const quanto = Math.trunc(Number(azione?.bonusSoglia) || 0);
    const a = testo(azione?.bonusA);
    if (!azione || !quanto || !a) continue;
    bonus[a] = (bonus[a] ?? 0) + quanto;
  }
  return bonus;
}

/**
 * Le tre carte: soglia (col sorvolo di quante volte riesce chi lo affronta),
 * riserva scalata dai malus, e sotto i casi (una soglia con l'eventuale bonus,
 * o i dadi già scalati). La soglia non scritta è quella fissa del Sistema:
 * metà della riserva del campo, per eccesso.
 */
export function carteCampi(system = {}, dati = datiNemico(), { casi = [], malus = malusCondizioni([]), localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  const bonus = bonusAttivi(dati);
  const pools = oggetto(system?.standarddicepools);
  const mano = manoDelNarratore(dati, localize);
  return CAMPI.map((campo) => {
    const sogliaBase = dati.soglie[campo];
    const alza = bonus[campo] ?? 0;
    const riserva = riservaScalata(pools[campo]?.value, malus[campo], mano);
    // La soglia fissa segue la riserva scritta, non quella scalata dalle Condizioni del momento.
    const partenza = sogliaDelCampo(sogliaBase, riserva.base);
    const soglia = Math.max(partenza.value + alza, SOGLIA_MIN);
    const lettura = letturaSoglia(soglia);
    return {
      id: campo,
      label: localize(`M6.Nemico.Campi.${campo}`),
      icona: CAMPO_ICONE[campo],
      soglia: {
        value: soglia,
        base: sogliaBase,
        fissa: partenza.fissa,
        bonus: alza,
        mod: alza !== 0,
        hint: [format("M6.Nemico.SogliaHint", { riserva: lettura.riserva, percento: lettura.percento }), partenza.fissa ? localize("M6.Nemico.SogliaFissa") : ""].filter(Boolean).join(" ")
      },
      riserva: {
        ...riserva,
        verso: versoDi(riserva.totale, riserva.base),
        hint: riserva.cambiata
          ? format("M6.Nemico.TiraScalataHint", { nome: localize(`M6.Nemico.Campi.${campo}`), base: riserva.base, voci: vociTesto(riserva.voci), dadi: riserva.totale })
          : format("M6.Nemico.TiraHint", { nome: localize(`M6.Nemico.Campi.${campo}`), conto: riserva.totale })
      },
      casi: casi.filter((caso) => caso.campo === campo).map((caso) => {
        if (caso.soglia !== null) {
          const alzaCaso = bonus[`caso:${caso.id}`] ?? 0;
          const value = Math.max(caso.soglia + alzaCaso, SOGLIA_MIN);
          const letturaCaso = letturaSoglia(value);
          return { ...caso, aSoglia: true, value, mod: alzaCaso !== 0, hint: format("M6.Nemico.SogliaHint", { riserva: letturaCaso.riserva, percento: letturaCaso.percento }) };
        }
        const scalata = riservaScalata(caso.dadi, malus[campo], mano);
        return { ...caso, aSoglia: false, value: scalata.totale, mod: scalata.cambiata, verso: versoDi(scalata.totale, scalata.base), riserva: scalata, hint: scalata.cambiata ? format("M6.Nemico.TiraScalataHint", { nome: caso.nome, base: scalata.base, voci: vociTesto(scalata.voci), dadi: scalata.totale }) : format("M6.Nemico.TiraHint", { nome: caso.nome, conto: scalata.totale }) };
      })
    };
  });
}

/**
 * Come si difende chi subisce un'azione (il Sistema, 1/12). «colpo» è il colpo
 * da vicino: il giocatore sceglie se schivare (Destrezza più Atletica) o
 * parare (Destrezza più Mischia); «schivare» è il colpo da lontano, che non
 * si para; poi le tre difese della scheda.
 */
export const DIFESE_AZIONE = Object.freeze(["colpo", "schivare", ...DIFESE_ORDINE]);

/**
 * La difesa che un'azione chiede (il Sistema, voce Confronto): quella scritta
 * nell'azione; per il colpo di un'arma, schivare o parare da vicino e solo
 * schivare da lontano. Un'azione scritta a mano senza difesa resta da
 * completare: la coppia la scrive l'azione, non la riserva con cui il nemico
 * agisce. `modi` sono i modi fra cui il giocatore sceglie.
 */
export function difesaDellAzione(azione = {}) {
  const scritta = DIFESE_AZIONE.includes(testo(azione?.difesa)) ? testo(azione.difesa) : "";
  const dallArma = testo(azione?.arma) ? (azione?.aDistanza ? "schivare" : "colpo") : "";
  const id = scritta || dallArma;
  return { id, scritta, modi: id === "colpo" ? ["schivare", "parare"] : (id ? [id] : []) };
}

/** Il nome di un modo di difendersi con la sua coppia: «Animo (Autocontrollo + Fermezza)», «Schivare (Destrezza + Atletica)». */
export function nomeDifesa(modo, { attributi = {}, abilita = {}, localize = (k) => k, coppia = true } = {}) {
  const id = testo(modo);
  if (!MODI_DIFESA.includes(id)) return "";
  const nome = String(localize(`M6.Difese.${id}`));
  if (!coppia) return nome;
  const fisica = DIFESE_FISICHE[id];
  const parti = fisica
    ? [attributi[fisica.attribute] ?? fisica.attribute, abilita[fisica.skill] ?? nomeAbilita(fisica.skill, { localize })]
    : DIFESE[id].map((chiave) => attributi[chiave] ?? chiave);
  return `${nome} (${parti.join(" + ")})`;
}

/**
 * Le tre difese del nemico per la scheda (il Sistema, 1/12): Animo e Lucidità
 * dalla più grande fra Sociale e Mentale, Guardia dalla più grande fra Fisico
 * e Mentale. `soglia` è la metà, per chi agisce contro di lui nel Confronto;
 * `intera` vale contro gli incantesimi. Seguono le riserve scritte.
 */
export function difeseScheda(system = {}, { localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  const pools = oggetto(system?.standarddicepools);
  const intere = difeseDelNemico(Object.fromEntries(CAMPI.map((campo) => [campo, intero(pools[campo]?.value)])));
  return DIFESE_ORDINE.map((id) => ({
    id,
    label: String(localize(`M6.Difese.${id}`)),
    intera: intere[id],
    soglia: sogliaFissa(intere[id]),
    hint: format("M6.Nemico.DifesaHint", { nome: String(localize(`M6.Difese.${id}`)), soglia: sogliaFissa(intere[id]), intera: intere[id] })
  }));
}

/** Le portate delle armi (le parole dell'Ambito Portata, lente Scontro): come stanno nei dettagli dell'arma. */
export const PORTATE_ARMA = Object.freeze(["A contatto", "Due passi", "La stanza", "Un tiro di pistola", "La strada", "Un tiro di fucile", "Un tiro lungo", "Un cecchino"]);

/**
 * L'azione che nasce da un'arma addosso: «Spara» a distanza, «Colpisce» in
 * mischia (e si cambia); la riserva è il caso col nome dell'arma se c'è,
 * altrimenti il Fisico; danno, Aggravato e portata vengono dall'arma.
 */
export function azioneDaArma(item, { casi = [], localize = (k) => k } = {}) {
  const nome = testo(item?.name);
  const tipo = String(item?.system?.weaponType ?? "");
  const caso = casi.find((c) => c.dadi !== null && c.nome.toLowerCase() === nome.toLowerCase());
  return {
    id: `arma:${item?.id ?? item?._id ?? ""}`,
    nome: localize(tipo === "ranged" ? "M6.Nemico.Spara" : "M6.Nemico.Colpisce"),
    testo: "",
    riserva: caso ? `caso:${caso.id}` : "physical",
    senzaTiro: false,
    danno: intero(item?.system?.weaponvalue),
    aggravato: Boolean(item?.flags?.[MODULE_ID]?.aggravato),
    portata: testo(item?.flags?.[MODULE_ID]?.dettagli),
    condizione: "",
    limite: "",
    // Come si difende chi la subisce: vuota, la dice il campo della riserva (un colpo a distanza si schiva soltanto).
    difesa: "",
    aDistanza: tipo === "ranged",
    note: "",
    bonusSoglia: 0,
    bonusA: "",
    arma: String(item?.id ?? item?._id ?? ""),
    armaNome: nome,
    sort: 0
  };
}

/** La riserva di un'azione letta per nome e numero: un campo, o un caso (anche del sistema). */
export function riservaDellAzione(riservaId, { casi = [], system = {}, localize = (k) => k } = {}) {
  const id = testo(riservaId) || "physical";
  if (id.startsWith("caso:") || id.startsWith("skill:")) {
    const caso = casi.find((c) => (id.startsWith("caso:") ? c.id === id.slice(5) : c.id === id) && c.dadi !== null);
    if (caso) return { id, label: caso.nome, base: caso.dadi, campo: caso.campo };
  }
  const campo = CAMPI.includes(id) ? id : "physical";
  return { id: campo, label: localize(`M6.Nemico.Campi.${campo}`), base: intero(oggetto(system?.standarddicepools)[campo]?.value), campo };
}

/** Le scelte della tendina «Riserva» di un'azione: i tre campi e i casi a dadi. */
export function sceltaRiserve(casi = [], localize = (k) => k) {
  return [
    ...CAMPI.map((campo) => ({ id: campo, label: localize(`M6.Nemico.Campi.${campo}`) })),
    ...casi.filter((caso) => caso.dadi !== null).map((caso) => ({ id: caso.id.startsWith("skill:") ? caso.id : `caso:${caso.id}`, label: caso.nome }))
  ];
}

/**
 * Le azioni: quelle scritte a mano e quelle nate dalle armi (coi campi
 * cambiati a mano sopra), ognuna col testo in breve, la riserva col numero
 * già scalato, e se è senza tiro il tasto Usa e il suo stato.
 */
export function azioniDelNemico(dati = datiNemico(), items = [], { system = {}, casi = [], malus = malusCondizioni([]), aperte = new Set(), attributi = {}, abilita = {}, localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}`, lang = "it" } = {}) {
  const righe = [];
  const armi = (items ?? []).filter((item) => item?.type === "weapon");
  for (const item of armi) {
    const base = azioneDaArma(item, { casi, localize });
    const scritti = oggetto(dati.azioni[base.id]);
    // Danno, Aggravato e portata restano dell'arma: a mano si cambia il resto.
    const { danno: _d, aggravato: _a, portata: _p, arma: _arma, aDistanza: _distanza, ...cambiati } = scritti;
    righe.push({ ...base, ...cambiati, nome: testo(cambiati.nome) || base.nome });
  }
  for (const [index, row] of righeOrdinate(dati.azioni, lang).entries()) {
    if (row.id.startsWith("arma:")) continue;
    righe.push({ ...azioneDaArma(null, { localize }), id: row.id, arma: "", armaNome: "", nome: testo(row.nome) || localize("M6.Nemico.AzioneNuova"), ...row, sort: 1 + index });
  }
  // Prima le azioni delle armi (il mock: Spara in testa), poi quelle scritte a mano nel loro ordine.
  righe.sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.nome).localeCompare(String(b.nome), lang));
  const mano = manoDelNarratore(dati, localize);
  return righe.map((azione) => {
    const senzaTiro = Boolean(azione.senzaTiro);
    const riserva = riservaDellAzione(azione.riserva, { casi, system, localize });
    const scalata = riservaScalata(riserva.base, malus[riserva.campo], mano);
    const danno = intero(azione.danno);
    const aggravato = Boolean(azione.aggravato);
    const pezzi = [];
    if (danno) pezzi.push(format(aggravato ? "M6.Nemico.DannoAggravatoBreve" : "M6.Nemico.DannoBreve", { danno }));
    const condizione = testo(azione.condizione);
    const portata = testo(azione.portata);
    return {
      ...azione,
      // Una Condizione scritta che non è più in lista (Bloccato, Rallentato…): la tendina la mostra lo stesso.
      condizioneFuori: Boolean(condizione) && !findCondizioneByName(condizione),
      senzaTiro,
      danno,
      aggravato,
      condizione,
      portata,
      limite: testo(azione.limite),
      // Chi subisce l'azione tira la difesa (il Sistema, voce Confronto): contro i successi del nemico, quando
      // il Narratore tira; contro metà della riserva, per eccesso, quando prende la metà. La riserva è già scalata.
      difesa: (() => {
        const difesa = difesaDellAzione(azione);
        const modi = difesa.modi.map((modo) => ({ id: modo, label: String(localize(`M6.Difese.${modo}`)), coppia: nomeDifesa(modo, { attributi, abilita, localize }) }));
        return { ...difesa, modi, manca: !modi.length, label: modi.length ? modi.map((modo) => modo.label).join(localize("M6.Nemico.DifesaOppure")) : String(localize("M6.Nemico.DifesaDaScegliere")) };
      })(),
      sogliaDifesa: sogliaFissa(scalata.totale),
      note: testo(azione.note),
      bonusSoglia: Math.trunc(Number(azione.bonusSoglia) || 0),
      bonusA: testo(azione.bonusA),
      attiva: Boolean(dati.attive[azione.id]),
      aperta: aperte.has(azione.id),
      daArma: Boolean(azione.arma),
      testo: testo(azione.testo),
      // Il testo in breve, quando non è scritto a mano: danno · Condizione · portata.
      breve: { pezzi, condizione, portata },
      // I dadi sono la riserva scalata, tutta: il Narratore la tira, e i successi sono la soglia della difesa.
      riserva: { ...riserva, ...scalata, dadi: scalata.totale, verso: versoDi(scalata.totale, scalata.base), hint: scalata.cambiata ? format("M6.Nemico.TiraScalataHint", { nome: riserva.label, base: scalata.base, voci: vociTesto(scalata.voci), dadi: scalata.totale }) : format("M6.Nemico.TiraHint", { nome: riserva.label, conto: scalata.totale }) },
      // Il sorvolo del tasto piccolo: la metà, cioè la soglia senza tirare, e da dove viene.
      metaHint: format("M6.Nemico.AzioneHint", { soglia: sogliaFissa(scalata.totale), riserva: riserva.label, dadi: scalata.totale })
    };
  });
}

/** Il segno di un effetto che si accende o che risponde: il passivo è il nome solo. */
export const TIPO_ICONE = Object.freeze({ attivo: "fa-solid fa-bolt", reazione: "fa-solid fa-reply" });

/**
 * Le parti di un potere del manuale, dal catalogo: il grado, le Sfere che lo
 * aprono, l'effetto attivo col suo costo e il passivo con la sua cadenza. `mod`
 * è la modifica del Narratore che vale per tutti (poteri-mod.js), se c'è.
 * Torna null se il potere non è nel catalogo (tolto, o scritto prima).
 */
export function partiDelPotere(id, { mod = null, localize = (k) => k, catalog = POTERI } = {}) {
  const entry = catalog.find((power) => power.id === String(id ?? ""));
  if (!entry) return null;
  const parti = quattroParti({}, { entry, mod, localize, catalog });
  const sfere = (entry.spheres ?? []).filter((sfera) => SPHERES.includes(sfera)).map((sfera) => String(localize(`M6.Spheres.${sfera}`)));
  // Le righe di una parte come sulla scheda del mago: la chiave («Accesso con Forze») a parte, coi sigilli delle Sfere.
  const parte = (p) => ({ misura: p.misura, testo: p.testo, vuota: p.vuota, voci: p.voci.map((voce) => ({ chiave: voce.chiave, testo: voce.testo, accesso: voce.accesso, con: voce.con, sfere: voce.sfere })) });
  return {
    nome: String(entry.name ?? ""),
    grado: parti.grado,
    sfereTesto: sfere.join(", "),
    attivo: parte(parti.attivo),
    passivo: parte(parti.passivo)
  };
}

/** Il tipo di un effetto preso dal catalogo: «attivo» se il potere ha un effetto attivo, altrimenti «passivo». */
export function tipoDelPotere(entry) {
  return /attiv/i.test(String(entry?.kind ?? entry?.type ?? "")) ? "attivo" : "passivo";
}

/**
 * La riga che un potere del manuale lascia fra gli effetti del nemico: il
 * nome, il tipo, la chiave del catalogo (il testo lo legge la scheda dal
 * catalogo di adesso) e il primo blocco del testo, che resta se un giorno il
 * potere esce dal catalogo.
 */
export function effettoDaPotere(entry, { sort = 0 } = {}) {
  if (!entry) return null;
  const pulito = String(entry.text ?? "").replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").trim();
  const primo = pulito.split(/\n\s*\n/).map((blocco) => blocco.replace(/\s+/g, " ").trim()).filter(Boolean)[0] ?? "";
  return { nome: String(entry.name ?? ""), testo: primo, tipo: tipoDelPotere(entry), catalogo: String(entry.id ?? ""), sort };
}

/**
 * Le voci del PNG di M6 nella finestra «Crea attore» (Blue, 1/10): una per
 * Natura. Ognuna crea un attore `spc` che nasce con la scheda del nemico e con
 * la sua Natura, senza passare dalla scelta della scheda.
 *
 * La Natura sta nella bandiera del modulo e basta (1.33.2): lo spcType del
 * sistema resta quello di ogni PNG. Scritto alla nascita, vestiva la finestra
 * e i dialoghi coi colori della linea del sistema, e restava indietro quando
 * la Natura si cambiava dalla scheda, che scrive solo la bandiera.
 */
export function vociCreazione({ localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  return NATURE.map((natura) => ({
    natura: natura.id,
    label: format("M6.Creation.Nemico.Voce", { natura: localize(natura.label) })
  }));
}

/**
 * Gli effetti senza tiro: nome, testo, tipo, se la pastiglia è aperta. Una riga
 * presa dal catalogo è un potere del manuale: porta le sue parti (`potere`),
 * lette dal catalogo di adesso; se il potere non c'è più resta il testo copiato.
 */
export function effettiDelNemico(dati = datiNemico(), { aperte = new Set(), potere = (id) => partiDelPotere(id), localize = (k) => k, lang = "it" } = {}) {
  return righeOrdinate(dati.effetti, lang).map((row) => {
    const tipo = TIPI_EFFETTO.includes(row.tipo) ? row.tipo : "passivo";
    const catalogo = testo(row.catalogo);
    return {
      id: row.id,
      nome: testo(row.nome) || localize("M6.Nemico.EffettoNuovo"),
      testo: testo(row.testo),
      tipo,
      tipoLabel: localize(`M6.Nemico.Tipi.${tipo}`),
      icona: TIPO_ICONE[tipo] ?? "",
      catalogo,
      potere: catalogo ? potere(catalogo) : null,
      aperta: aperte.has(`effetto:${row.id}`)
    };
  });
}

/**
 * La difesa che due tratti scritti a mano fanno insieme: due Attributi che sono
 * una delle tre difese, o Destrezza con Atletica o Mischia. Altrimenti niente.
 */
export function difesaDellaCoppia(attribute, skill) {
  const primo = testo(attribute).replace(/^attribute:/, "");
  const secondo = testo(skill);
  if (!primo || !secondo) return "";
  if (secondo.startsWith("attribute:")) {
    const coppia = [primo, secondo.slice("attribute:".length)].sort().join("+");
    return DIFESE_ORDINE.find((id) => [...DIFESE[id]].sort().join("+") === coppia) ?? "";
  }
  const abilita = secondo.replace(/^skill:/, "");
  return Object.keys(DIFESE_FISICHE).find((id) => DIFESE_FISICHE[id].attribute === primo && DIFESE_FISICHE[id].skill === abilita) ?? "";
}

/** La difesa con cui si resiste a un effetto: quella scelta, o quella che i due tratti scritti fanno insieme. */
export function difesaDellaResistenza(resiste = {}) {
  const r = oggetto(resiste);
  const scelta = testo(r.difesa);
  return MODI_DIFESA.includes(scelta) ? scelta : difesaDellaCoppia(r.attribute, r.skill);
}

/** Il testo del tiro di resistenza: quello scritto, la difesa scelta, o Attributo + Abilità coi loro nomi. */
export function resistenzaTesto(resiste = {}, { attributi = {}, abilita = {}, localize = (k) => k } = {}) {
  const r = oggetto(resiste);
  if (testo(r.testo)) return testo(r.testo);
  if (MODI_DIFESA.includes(testo(r.difesa))) return nomeDifesa(r.difesa, { attributi, abilita, localize });
  const nomeTratto = (chiave) => {
    const id = String(chiave ?? "").replace(/^(attribute|skill):/, "");
    if (!id) return "";
    if (String(chiave).startsWith("skill:")) return String(abilita[id] ?? nomeAbilita(id, { localize }));
    if (attributi[id]) return String(attributi[id]);
    return String(abilita[id] ?? nomeAbilita(id, { localize }));
  };
  return [nomeTratto(r.attribute), nomeTratto(r.skill)].filter(Boolean).join(" + ");
}

/** L'effetto di Magick che nasce da una Formula del Grimorio: i suoi Ambiti, la soglia contata con l'Areté del nemico, il tiro di resistenza da scrivere. */
export function effettoDaFormula(formula, { indice = 0, arete = 1 } = {}) {
  if (!formula) return null;
  const soglia = formula.thresholds?.[Math.min(Math.max(intero(indice), 0), (formula.thresholds?.length ?? 1) - 1)] ?? { base: 0, scopes: {} };
  // Le Formule non hanno ancora un'Epicità loro (2/10): partono dall'1 di ogni lancio, come quelle dei maghi.
  const ambiti = { [EPIC_SCOPE]: EPIC_MIN, ...Object.fromEntries(Object.entries(soglia.scopes ?? {}).map(([id, level]) => [id, intero(level)])) };
  return {
    nome: String(formula.name ?? ""),
    breve: String(formula.use ?? ""),
    testo: String(formula.intro ?? ""),
    resiste: { difesa: "", attribute: "", skill: "", testo: "" },
    dominio: "",
    come: "accidentale",
    da: "grimorio",
    formula: String(formula.id ?? ""),
    ambiti,
    soglia: sogliaDagliAmbiti(ambiti, arete).soglia,
    conto: sogliaDagliAmbiti(ambiti, arete).soglia
  };
}

/**
 * Le Formule che i Domini del nemico aprono, per il cassetto «dal Grimorio»:
 * nome, Sfere d'Accesso, gli Ambiti della soglia base, la soglia, e se è già
 * nella scheda.
 */
export function formuleDeiDomini(domini = {}, { effetti = {}, arete = 1, localize = (k) => k, cerca = "" } = {}) {
  const livelli = Object.fromEntries(Object.keys(oggetto(domini)).map((id) => [id, 1]));
  if (!Object.keys(livelli).length) return [];
  const prese = new Set(Object.values(oggetto(effetti)).map((effetto) => String(effetto?.formula ?? "")).filter(Boolean));
  const needle = testo(cerca).toLowerCase();
  return prepareGrimorioFormule(livelli, localize)
    .filter((formula) => formula.open)
    .filter((formula) => !needle || `${formula.name} ${formula.use} ${formula.intro}`.toLowerCase().includes(needle))
    .map((formula) => ({
      id: formula.id,
      name: formula.name,
      use: formula.use,
      access: formula.access,
      // La soglia del bottone è quella che l'effetto prende: il conto degli Ambiti della Formula, con l'Epicità 1 e l'Areté del nemico.
      soglie: formula.thresholds.map((t, index) => ({ index, base: t.base, soglia: sogliaDagliAmbiti({ [EPIC_SCOPE]: EPIC_MIN, ...Object.fromEntries(t.scopes.map((s) => [s.id, s.level])) }, arete).soglia, text: t.text, ambiti: t.scopes.map((s) => `${s.label} ${s.level}`).join(" · ") })),
      presa: prese.has(formula.id)
    }));
}

/**
 * Le righe degli Ambiti per il cassetto a mano, con la lente scelta per
 * Ambito (0 la prima, 1 la seconda, 2 la terza). Sette numeri per riga, da
 * 1 a 7 (Blue, 2/10: via lo 0; lo stesso numero di nuovo lo toglie). In
 * cima l'Epicità, staccata, che vale almeno 1.
 */
export function ambitiAMano(mano = {}, { arete = 1, localize = (k) => k } = {}) {
  const tavola = scopeModes(localize, { arete });
  const livelli = oggetto(mano.livelli);
  const lenti = oggetto(mano.lenti);
  const conto = sogliaDagliAmbiti(livelli, arete);
  const nomeAmbito = (id) => localize(`M6.Scopes.${id}`);
  const base = conto.ambiti.find((entry) => entry.id === conto.base);
  const righe = SCOPES.map((id) => {
    const opzioni = tavola[id] ?? [];
    const indice = Math.min(intero(lenti[id]), Math.max(opzioni.length - 1, 0));
    const lente = opzioni[indice] ?? { readings: [], hints: [], short: "", label: "" };
    const base = id === EPIC_SCOPE;
    const level = base ? epicita(livelli) : Math.min(intero(livelli[id]), SCOPE_MAX_LEVEL);
    return {
      id,
      base,
      label: localize(`M6.Scopes.${id}`),
      faIcon: SCOPE_ICONS[id] ?? "",
      // Un Ambito a lente sola (l'Epicità) non la scrive.
      lente: { indice, id: lente.id ?? "", label: opzioni.length > 1 ? (lente.short || lente.label || "") : "", altra: opzioni.length > 1 },
      level,
      alto: level > scopeMin(id),
      lettura: lente.readings?.[level] ?? "",
      pallini: Array.from({ length: SCOPE_MAX_LEVEL }, (_, index) => ({ value: index + 1, on: index + 1 <= level, title: lente.readings?.[index + 1] ?? "" }))
    };
  });
  const potenza = righe.find((riga) => riga.id === "potency");
  const danni = potenza?.lente?.indice === 0 && potenza.level > 0 ? danniMagick(potenza.level) : null;
  return {
    righe,
    potenza: potenza?.level ?? 0,
    soglia: conto.soglia,
    ambiti: conto.ambiti,
    // «Intensità 4 +1 Epicità»: l'Ambito che fa da base, e un +1 per ogni altro sopra l'Areté.
    conto: [base ? `${nomeAmbito(base.id)} ${base.level}` : "", ...conto.aggiunte.map((id) => `+1 ${nomeAmbito(id)}`)].filter(Boolean).join(" "),
    danni,
    fuoriTetto: conto.fuoriTetto
  };
}

/** Un livello che sale sopra lo 0 su un Ambito nuovo: solo se gli alzati sono meno di tre. L'Epicità sale sempre. */
export function puoAlzare(livelli = {}, id, level) {
  if (id === EPIC_SCOPE) return true;
  const attuale = intero(oggetto(livelli)[id]);
  if (intero(level) === 0 || attuale > 0) return true;
  const alzati = SCOPES.filter((scope) => scope !== id && scope !== EPIC_SCOPE && intero(oggetto(livelli)[scope]) > 0).length;
  return alzati < SCOPES_PER_CAST;
}

/** La Magick del nemico: la fascia (Areté, Domini, Tipo) e gli effetti come soglie. */
export function magickDelNemico(dati = datiNemico(), { aperte = new Set(), attributi = {}, abilita = {}, localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}`, lang = "it" } = {}) {
  const magick = dati.magick;
  const domini = SPHERES.map((id) => ({ id, label: localize(`M6.Spheres.${id}`), icon: `systems/${MODULE_ID}/assets/icons/sheet/${id}.png`, on: Boolean(magick.domini[id]) }))
    .sort((a, b) => a.label.localeCompare(b.label, lang));
  const effetti = righeOrdinate(magick.effetti, lang).map((row) => {
    // La soglia si conta sugli Ambiti dell'effetto con l'Areté del nemico (il
    // Sistema): quella scritta resta solo per un effetto senza Ambiti. Un
    // effetto scritto prima del 29/9 può portare l'Impatto: è uscito, e non
    // conta. Se era un'impresa impossibile (il +5 di prima), l'Epicità è 6.
    const scritti = oggetto(row.ambiti);
    const conImpatto = intero(scritti.impact) > 0;
    const letti = { ...scritti, ...(row.impossibile && !intero(scritti[EPIC_SCOPE]) ? { [EPIC_SCOPE]: 6 } : {}) };
    const haAmbiti = SCOPES.some((id) => intero(letti[id]) > 0);
    const rifatta = haAmbiti || conImpatto ? sogliaDagliAmbiti(letti, magick.arete) : null;
    const livelli = conImpatto ? Object.fromEntries(rifatta.ambiti.map((entry) => [entry.id, entry.level])) : letti;
    // Gli Ambiti dell'effetto nell'ordine della tavola, l'Epicità per prima (2/10).
    const ambiti = SCOPES.filter((id) => intero(livelli[id]) > 0).map((id) => ({ id, level: intero(livelli[id]), label: localize(`M6.Scopes.${id}`), faIcon: SCOPE_ICONS[id] ?? "" }));
    const resiste = resistenzaTesto(row.resiste, { attributi, abilita, localize });
    const come = COME_MAGICK.includes(row.come) ? row.come : "accidentale";
    const da = row.da === "grimorio" ? "grimorio" : "mano";
    const dominio = testo(row.dominio);
    const contoOra = rifatta ? rifatta.soglia : 0;
    const scritta = intero(row.soglia);
    // La soglia a mano del Narratore: vale quando la scheda l'ha salvata diversa dal conto di allora
    // (`conto`, che la scheda scrive accanto). Gli effetti di prima del Sistema non lo portano, e si ricontano.
    const aMano = contoOra > 0 && Object.hasOwn(row, "conto") && scritta > 0 && scritta !== intero(row.conto);
    const soglia = contoOra > 0 && !aMano ? contoOra : Math.max(scritta, SOGLIA_MIN);
    // Il sigillo della riga (1/10): il Dominio scritto; per una Formula, la prima Sfera d'Accesso che il nemico ha, o la prima che la apre.
    const accessi = row.formula ? (findFormula(testo(row.formula))?.access ?? []).filter((id) => SPHERES.includes(id)) : [];
    const sferaId = SPHERES.includes(dominio) ? dominio : accessi.find((id) => magick.domini[id]) ?? accessi[0] ?? "";
    return {
      id: row.id,
      sfera: sferaId ? { id: sferaId, label: localize(`M6.Spheres.${sferaId}`), icon: `systems/${MODULE_ID}/assets/icons/sheet/${sferaId}.png` } : null,
      nome: testo(row.nome) || localize("M6.Nemico.EffettoNuovo"),
      breve: testo(row.breve),
      testo: testo(row.testo),
      soglia,
      conto: contoOra,
      aMano,
      sogliaHint: contoOra > 0 ? format(aMano ? "M6.Nemico.SogliaEffettoMano" : "M6.Nemico.SogliaEffettoConto", { conto: contoOra, arete: magick.arete }) : "",
      ambiti,
      ambitiTesto: ambiti.map((a) => `${a.label} ${a.level}`).join(", "),
      resiste: oggetto(row.resiste),
      resisteTesto: resiste,
      resisteLabel: resiste ? format("M6.Nemico.ResisteCon", { tiro: resiste }) : localize("M6.Nemico.ResistenzaDaScrivere"),
      come,
      comeLabel: localize(come === "volgare" ? "M6.Nemico.Volgare" : "M6.Nemico.Accidentale"),
      da,
      daLabel: localize(da === "grimorio" ? "M6.Nemico.DaGrimorio" : "M6.Nemico.DaMano"),
      dominio,
      dominioLabel: dominio ? (SPHERES.includes(dominio) ? localize(`M6.Spheres.${dominio}`) : dominio) : "",
      formula: testo(row.formula),
      // I dadi dei danni solo con la lente Danni: il Peso e l'Influenza (29/9) non feriscono.
      danni: Object.hasOwn(oggetto(row.ambiti), "potency") && intero(oggetto(row.ambiti).potency) > 0 && !["peso", "influenza"].includes(row.lentePotenza) ? danniMagick(oggetto(row.ambiti).potency) : null,
      aperta: aperte.has(row.id)
    };
  });
  return {
    on: magick.on,
    arete: magick.arete,
    areteDots: Array.from({ length: 5 }, (_, index) => ({ value: index + 1, on: index + 1 <= magick.arete })),
    domini,
    dominiScelti: domini.filter((d) => d.on),
    dominiTesto: domini.filter((d) => d.on).map((d) => d.label).join(", "),
    tipo: magick.tipo,
    tipoLabel: localize(`M6.Nemico.TipiMagick.${magick.tipo}`),
    tipi: TIPI_MAGICK.map((id) => ({ id, label: localize(`M6.Nemico.TipiMagick.${id}`), on: id === magick.tipo })),
    effetti
  };
}

/** Gli oggetti addosso in tre gruppi: armi, protezioni, oggetti, ognuno con cosa fa e una nota breve. */
export function oggettiDelNemico(items = [], { azioni = [], localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}`, lang = "it" } = {}) {
  const pulisci = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const righe = { weapon: [], armor: [], gear: [] };
  for (const item of items ?? []) {
    if (!Object.hasOwn(righe, item?.type)) continue;
    const id = String(item.id ?? item._id ?? "");
    const uuid = String(item.uuid ?? "");
    const flags = oggetto(item.flags?.[MODULE_ID]);
    if (item.type === "weapon") {
      const danno = intero(item.system?.weaponvalue);
      const azione = azioni.find((a) => a.arma === id);
      righe.weapon.push({ id, uuid, name: String(item.name ?? ""), testo: [danno ? format(flags.aggravato ? "M6.Nemico.DannoAggravatoBreve" : "M6.Nemico.DannoBreve", { danno }) : "", testo(flags.dettagli), pulisci(item.system?.description)].filter(Boolean).join(" · "), nota: azione ? format("M6.Nemico.CreaAzione", { azione: azione.nome }) : "" });
    } else if (item.type === "armor") {
      const punti = intero(item.system?.armorvalue);
      const pieno = Math.max(intero(flags.armaturaPiena), punti);
      righe.armor.push({ id, uuid, name: String(item.name ?? ""), punti, pieno, mentale: flags.armatura === "mentale", testo: [format("M6.Nemico.PuntiArmatura", { punti: pieno }), localize(flags.armatura === "mentale" ? "M6.Nemico.Mentale" : "M6.Nemico.Fisica"), pulisci(item.system?.description)].filter(Boolean).join(" · "), nota: format("M6.Nemico.ArmaturaNota", { restano: punti, pieno }) });
    } else {
      righe.gear.push({ id, uuid, name: String(item.name ?? ""), testo: pulisci(item.system?.description) || testo(flags.dettagli), nota: "" });
    }
  }
  for (const lista of Object.values(righe)) lista.sort((a, b) => a.name.localeCompare(b.name, lang));
  return righe;
}

/**
 * Un numero scritto in un campo: vuoto vale il minimo del campo (o 0), e resta
 * fra il minimo e il massimo. Il form del sistema legge i numeri con parseInt:
 * un campo svuotato scriverebbe NaN nei dati, e la soglia di un caso tornata
 * vuota lo farebbe passare fra i casi a dadi.
 */
export function numeroDelCampo(raw, { min = "", max = "" } = {}) {
  const basso = String(min ?? "") === "" ? -Infinity : Number(min);
  const alto = String(max ?? "") === "" ? Infinity : Number(max);
  const scritto = Number.parseInt(String(raw ?? "").trim(), 10);
  const valore = Number.isFinite(scritto) ? scritto : (Number.isFinite(basso) ? Math.max(basso, 0) : 0);
  return Math.min(Math.max(valore, Number.isFinite(basso) ? basso : valore), Number.isFinite(alto) ? alto : valore);
}

/** Il clic su un punto dell'armatura: il conto va lì; sull'ultimo punto pieno scende di uno (così si arriva a zero). */
export function puntiAlClic(restano, n) {
  const attuali = intero(restano);
  const punto = intero(n);
  return punto === attuali ? Math.max(attuali - 1, 0) : punto;
}

/** Le protezioni in testa: i punti pieni e vuoti (ognuno si clicca), il nome, il conto. */
export function armatureTestata(items = [], { format = (k, d) => `${k} ${JSON.stringify(d)}`, localize = (k) => k } = {}) {
  return (items ?? []).filter((item) => item?.type === "armor").map((item) => {
    const flags = oggetto(item.flags?.[MODULE_ID]);
    const restano = intero(item.system?.armorvalue);
    const pieno = Math.max(intero(flags.armaturaPiena), restano, 1);
    return {
      id: String(item.id ?? item._id ?? ""),
      name: String(item.name ?? ""),
      restano,
      pieno,
      mentale: flags.armatura === "mentale",
      kindLabel: localize(flags.armatura === "mentale" ? "M6.Nemico.Mentale" : "M6.Nemico.Fisica"),
      conto: format("M6.Nemico.ArmaturaConto", { restano, pieno }),
      // I punti si cliccano uno per uno (1/10): il clic su un punto porta lì il conto, e sull'ultimo pieno lo toglie.
      pips: Array.from({ length: pieno }, (_, index) => ({ n: index + 1, pieno: index < restano, punti: puntiAlClic(restano, index + 1) }))
    };
  });
}

/** I punti armatura che un bersaglio porta addosso (fisici e mentali), per la carta. */
export function armaturaDi(items = []) {
  let fisica = 0;
  let mentale = 0;
  for (const item of items ?? []) {
    if (item?.type !== "armor") continue;
    const punti = intero(item.system?.armorvalue);
    if (item.flags?.[MODULE_ID]?.armatura === "mentale") mentale += punti; else fisica += punti;
  }
  return { fisica, mentale, totale: fisica + mentale };
}

/**
 * Il contesto di tutta la scheda: la testata (chi è, Salute, Armatura,
 * Condizioni, disposizione), le linguette, e le quattro pagine. `salute` e
 * `items` arrivano da fuori (la Salute la legge salute.js, gli oggetti sono
 * gli Item dell'attore); `stato` è la memoria della scheda (le righe aperte,
 * il cassetto, il modulo a mano).
 */
export function prepareNemicoContext({ actor = {}, items = [], salute = null, stato = {}, nomi = {}, attributi = null, abilita = null, condizioniScelta = [], puoScrivere = true, disposizione = null, potere = null, localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}`, lang = "it" } = {}) {
  const system = oggetto(actor.system);
  // I nomi degli Attributi e delle Abilità, per il tiro di resistenza e i casi.
  const nomiAttributi = attributi ?? Object.fromEntries(ATTRIBUTE_KEYS.map((id) => [id, String(localize(`M6.Nemico.Attributi.${id}`))]));
  const nomiAbilita = abilita ?? Object.fromEntries(CHIAVI_VIVE.map((key) => [key, nomeAbilita(key, { nomi, localize })]));
  const attributiScelta = ATTRIBUTE_KEYS.map((id) => ({ id, label: nomiAttributi[id] ?? id }));
  const abilitaScelta = CHIAVI_VIVE.map((key) => ({ id: key, label: nomiAbilita[key] ?? key })).sort((a, b) => a.label.localeCompare(b.label, lang));
  // Il secondo tratto della resistenza: un Attributo (Fermezza + Autocontrollo) o un'Abilità, con la chiave prefissata.
  const secondoTratto = [
    ...attributiScelta.map((a) => ({ id: `attribute:${a.id}`, label: a.label, gruppo: "attributi" })),
    ...abilitaScelta.map((s) => ({ id: `skill:${s.id}`, label: s.label, gruppo: "abilita" }))
  ];
  const flag = actor.getFlag?.(MODULE_ID, NEMICO_FLAG) ?? actor.flags?.[MODULE_ID]?.[NEMICO_FLAG] ?? {};
  const dati = datiNemico(flag);
  const aperte = stato.aperte instanceof Set ? stato.aperte : new Set(stato.aperte ?? []);
  const casi = casiDelNemico(system, dati, { nomi, localize, lang });
  const malus = malusCondizioni(items);
  const azioni = azioniDelNemico(dati, items, { system, casi, malus, aperte, attributi: nomiAttributi, abilita: nomiAbilita, localize, format, lang });
  const magick = magickDelNemico(dati, { aperte, attributi: nomiAttributi, abilita: nomiAbilita, localize, format, lang });
  const natura = naturaDi(dati, system.spcType);
  // La disposizione: quella del token se la scheda è di un token, altrimenti quella del prototipo.
  const disp = disposizioneDi(disposizione ?? actor.prototypeToken?.disposition);
  const effettiMagick = magick.effetti.length;
  // Il modo (1/10): Gioca o Scrivi; chi non può scrivere vede sempre Gioca.
  const modo = modoDelNemico(dati, { puoScrivere, aperto: testo(stato.modo) });
  const scrivi = modo === "scrivi";
  // Il blocco della Natura e i poteri del manuale: le righe prese dal catalogo stanno nel blocco, le altre negli Effetti.
  const blocco = bloccoDellaNatura(natura, dati, { localize });
  const tuttiGliEffetti = effettiDelNemico(dati, { aperte, potere: potere ?? ((id) => partiDelPotere(id, { localize })), localize, lang });
  const poteri = blocco.tipo ? tuttiGliEffetti.filter((effetto) => effetto.catalogo) : [];
  const effetti = blocco.tipo ? tuttiGliEffetti.filter((effetto) => !effetto.catalogo) : tuttiGliEffetti;
  return {
    modo,
    scrivi,
    // Su un nemico ancora vuoto i posti vuoti dicono cosa ci va (gli esempi dei casi, l'arma che crea la sua azione).
    vuoto: nemicoVuoto(dati),
    puoScrivere: Boolean(puoScrivere),
    modi: MODI.map((id) => ({ id, label: localize(`M6.Nemico.Modi.${id}`), hint: localize(`M6.Nemico.Modi.${id}Hint`), on: id === modo })),
    blocco,
    poteri,
    // I poteri sotto la Magick si mostrano se ce ne sono, o in Scrivi per aggiungerne; nel blocco dei Poteri sempre.
    mostraPoteri: Boolean(blocco.tipo) && (!blocco.magick || scrivi || poteri.length > 0),
    nome: String(actor.name ?? ""),
    img: String(actor.img ?? ""),
    concetto: testo(oggetto(system.headers).concept),
    natura,
    nature: NATURE.map((n) => ({ id: n.id, label: localize(n.label), on: n.id === natura })),
    naturaLabel: localize(NATURE.find((n) => n.id === natura)?.label ?? NATURE[0].label),
    fazione: dati.fazione,
    appartenenza: [localize(NATURE.find((n) => n.id === natura)?.label ?? NATURE[0].label), dati.fazione].filter(Boolean).join(" · "),
    disposizione: { ...disp, label: localize(disp.label) },
    disposizioni: DISPOSIZIONI_ORDINE.map((key) => ({ ...DISPOSIZIONI[key], label: localize(DISPOSIZIONI[key].label), on: DISPOSIZIONI[key].id === disp.id })),
    salute,
    saluteMax: intero(oggetto(system.health).max, 1) || 1,
    armature: armatureTestata(items, { format, localize }),
    condizioni: condizioniTestata(items, { localize, format }),
    // La mano del Narratore (27/9): il ritocco ± che entra in ogni tiro, in testa sotto le Condizioni.
    manoNarratore: {
      value: dati.manoNarratore,
      segno: segnoDi(dati.manoNarratore),
      on: dati.manoNarratore !== 0,
      meno: dati.manoNarratore < 0,
      dadiTesto: format("M6.Nemico.ManoNarratoreDadi", { dadi: segnoDi(dati.manoNarratore) })
    },
    soglie: dati.soglie,
    carte: carteCampi(system, dati, { casi, malus, localize, format }),
    // Le tre difese (1/12), sotto le riserve: la soglia nel Confronto e il valore intero contro gli incantesimi.
    difese: difeseScheda(system, { localize, format }),
    casi,
    riserve: sceltaRiserve(casi, localize),
    azioni,
    effetti,
    magick,
    magickEffetti: effettiMagick,
    // Le pagine (1/10): la Magick non ha più una linguetta sua, sta nel blocco della Natura dentro In gioco.
    pagine: [
      { id: "gioco", label: localize("M6.Nemico.Pagine.gioco") },
      { id: "oggetti", label: localize("M6.Nemico.Pagine.oggetti") },
      { id: "note", label: localize("M6.Nemico.Pagine.note") }
    ],
    cassetto: testo(stato.cassetto),
    grimorio: stato.cassetto === "grimorio" ? { cerca: testo(stato.cerca), formule: formuleDeiDomini(dati.magick.domini, { effetti: dati.magick.effetti, arete: dati.magick.arete, localize, cerca: stato.cerca }), dominiTesto: magick.dominiTesto, senzaDomini: !magick.dominiScelti.length } : null,
    mano: stato.cassetto === "mano" ? { ...oggetto(stato.mano), ambiti: ambitiAMano(stato.mano, { arete: dati.magick.arete, localize }), domini: magick.dominiScelti.map((d) => ({ ...d, on: d.id === testo(oggetto(stato.mano).dominio) })), come: COME_MAGICK.map((id) => ({ id, label: localize(id === "volgare" ? "M6.Nemico.Volgare" : "M6.Nemico.Accidentale"), on: id === (testo(oggetto(stato.mano).come) || "accidentale") })) } : null,
    oggetti: oggettiDelNemico(items, { azioni, localize, format, lang }),
    oggettiGruppi: gruppiOggetti(oggettiDelNemico(items, { azioni, localize, format, lang }), localize),
    note: dati.note,
    biografia: String(system.biography ?? ""),
    // Le liste dei template: le portate, i tipi, gli Attributi e le Abilità, le Condizioni, a chi va un bonus.
    portate: PORTATE_ARMA,
    tipiEffetto: TIPI_EFFETTO.map((id) => ({ id, label: localize(`M6.Nemico.Tipi.${id}`) })),
    attributiScelta,
    abilitaScelta,
    secondoTratto,
    // Le tendine delle difese: per un'azione, la coppia con cui si difende chi la subisce; per un effetto di Magick, con cosa si resiste.
    difeseAzione: DIFESE_AZIONE.map((id) => ({ id, label: String(localize(`M6.Nemico.DifeseAzione.${id}`)) })),
    difeseResistenza: MODI_DIFESA.map((id) => ({ id, label: nomeDifesa(id, { attributi: nomiAttributi, abilita: nomiAbilita, localize }) })),
    condizioniNomi: CONDIZIONI.map((entry) => entry.name),
    // La tendina della Condizione di un'azione (29/9): per famiglia, poi i lievi e lo scontro, col grado.
    condizioniGruppi: gruppiDelleCondizioni(),
    condizioniScelta,
    bersagliBonus: [
      ...CAMPI.map((campo) => ({ id: campo, label: localize(`M6.Nemico.Campi.${campo}`) })),
      ...casi.filter((caso) => caso.soglia !== null).map((caso) => ({ id: `caso:${caso.id}`, label: caso.nome }))
    ],
    dati
  };
}

/**
 * Il contesto della carta di un'azione contro un giocatore quando il Narratore
 * prende la metà (il Sistema, voce Confronto): il nemico non tira, e metà
 * della riserva con cui agisce, già scalata dalle Condizioni, per eccesso, è
 * la soglia della difesa. `modi` sono le difese fra cui il giocatore sceglie;
 * se la difesa fallisce il colpo fa il danno dell'arma più il margine.
 */
export function contoDellAzione({ nome = "", riserva = null, bersaglio = null, danno = 0, aggravato = false, condizione = "", modi = [], localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  const scalata = riserva ?? riservaScalata(0, []);
  const dadi = intero(scalata.totale);
  const soglia = sogliaFissa(dadi);
  const titolo = bersaglio?.name ? format("M6.Nemico.TiroSu", { azione: nome, bersaglio: bersaglio.name }) : format("M6.Nemico.TiroTitolo", { azione: nome });
  const parti = [`${scalata.label ?? ""} ${scalata.base}`.trim(), ...(scalata.voci ?? []).map((v) => `${valoreVoce(v)} ${v.nome}`)];
  const conto = scalata.cambiata
    ? format("M6.Nemico.MetaConto", { conto: parti.join(" "), dadi, soglia })
    : format("M6.Nemico.MetaContoSemplice", { nome: scalata.label ?? "", dadi, soglia });
  const esito = [];
  if (intero(danno)) esito.push(format("M6.Nemico.DannoPiuMargine", { danno: intero(danno), tipo: localize(aggravato ? "M6.Nemico.Aggravati" : "M6.Nemico.Superficiali") }));
  if (testo(condizione)) esito.push(testo(condizione));
  return {
    titolo,
    conto,
    dadi,
    soglia,
    esito: esito.join(" · "),
    danno: intero(danno),
    aggravato: Boolean(aggravato),
    condizione: testo(condizione),
    modi: (modi ?? []).map((modo) => ({ id: testo(modo?.id), label: testo(modo?.label), coppia: testo(modo?.coppia) })).filter((modo) => MODI_DIFESA.includes(modo.id)),
    bersaglio: bersaglio ? { uuid: String(bersaglio.uuid ?? ""), name: String(bersaglio.name ?? "") } : null
  };
}

/** Gli oggetti in tre gruppi coi loro nomi, per la pagina Oggetti. */
export function gruppiOggetti(oggetti, localize = (k) => k) {
  return [
    { id: "weapon", label: localize("M6.Nemico.Armi"), righe: oggetti?.weapon ?? [] },
    { id: "armor", label: localize("M6.Nemico.Protezioni"), righe: oggetti?.armor ?? [] },
    { id: "gear", label: localize("M6.Nemico.OggettiLabel"), righe: oggetti?.gear ?? [] }
  ];
}

/**
 * Il contesto della carta del tiro di un'azione o di una riserva: il titolo
 * («Spara · su Guendalina»), il conto («Pistola 7 −2 Atterrato = 5 dadi ·
 * soglia 3»), e cosa applicare se riesce. Si tira tutta la riserva scalata e
 * servono successi pari alla soglia (almeno uno). Con `modi`, cioè quando il
 * tiro è l'azione contro qualcuno che si difende (il Sistema, voce
 * Confronto), soglia non ce n'è: i successi del nemico sono la soglia della
 * difesa, e il danno è quello dell'arma più il margine, contato a difesa fatta.
 */
export function contoDelTiro({ nome = "", riserva = null, soglia = 0, bersaglio = null, danno = 0, aggravato = false, condizione = "", modi = null, localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  const scalata = riserva ?? riservaScalata(0, []);
  const dadi = intero(scalata.totale);
  if (modi) {
    const base = contoDellAzione({ nome, riserva, bersaglio, danno, aggravato, condizione, modi, localize, format });
    const voci = [`${scalata.label ?? ""} ${scalata.base}`.trim(), ...(scalata.voci ?? []).map((v) => `${valoreVoce(v)} ${v.nome}`)];
    return {
      ...base,
      soglia: 0,
      contro: true,
      conto: scalata.cambiata
        ? format("M6.Nemico.ContoContro", { conto: voci.join(" "), dadi })
        : format("M6.Nemico.ContoControSemplice", { nome: scalata.label ?? "", dadi })
    };
  }
  const servono = Math.max(intero(soglia), SOGLIA_MIN);
  const titolo = bersaglio?.name ? format("M6.Nemico.TiroSu", { azione: nome, bersaglio: bersaglio.name }) : format("M6.Nemico.TiroTitolo", { azione: nome });
  const parti = [`${scalata.label ?? ""} ${scalata.base}`.trim(), ...scalata.voci.map((v) => `${valoreVoce(v)} ${v.nome}`)];
  const conto = scalata.cambiata
    ? format("M6.Nemico.Conto", { conto: parti.join(" "), dadi, soglia: servono })
    : format("M6.Nemico.ContoSemplice", { nome: scalata.label ?? "", dadi, soglia: servono });
  const esito = [];
  if (intero(danno)) esito.push(format("M6.Nemico.DannoEsito", { danno: intero(danno), tipo: localize(aggravato ? "M6.Nemico.Aggravati" : "M6.Nemico.Superficiali") }));
  if (testo(condizione)) esito.push(testo(condizione));
  return { titolo, conto, dadi, soglia: servono, esito: esito.join(" · "), danno: intero(danno), aggravato: Boolean(aggravato), condizione: testo(condizione), bersaglio: bersaglio ? { uuid: String(bersaglio.uuid ?? ""), name: String(bersaglio.name ?? "") } : null };
}
