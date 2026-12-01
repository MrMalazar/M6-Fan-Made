/**
 * Le carte in chat del nemico (Blue, 25/9, dal mock): l'azione contro un
 * giocatore (il Sistema, 1/12: il nemico non tira, la carta dice la soglia e
 * il tasto «Difenditi» apre il Tiro di chi si difende), il tiro di una
 * riserva o di un agguato (ritratto e nome, «Spara · su Guendalina», il
 * conto, i dadi del modulo, l'esito, e il tasto che applica il danno o la
 * Condizione al bersaglio) e il lancio di Magick (la soglia in grande con gli Ambiti, cosa
 * fa, i danni, «Resiste con …», il tasto Resisti che apre il Tiro del PG con
 * la soglia già dentro). Il bersaglio è il token preso di mira dal Narratore.
 *
 * Il tiro passa da rollRamoCDirect (paradox-dice.js), come i tiri di Abilità
 * del mago: la carta è quella del modulo, i dadi hanno le sue facce, e i
 * tasti del mago (Volontà, Indulgere, Prezzo, Ustione) non compaiono perché
 * l'attore non è un Mago. Quello che serve al tasto «Applica» sta nella
 * bandiera della carta, sotto `nemico`.
 */
import { applicaCondizione, findCondizioneByName } from "./condizioni.js";
import { tiraDanni } from "./danni.js";
import { MODULE_ID } from "./constants.js";
import { isMageActor } from "./mage-dice.js";
import { armaturaDi, contoDellAzione, contoDelTiro, difesaDellaResistenza, pesiCondizioni, valoreVoce } from "./nemico.js";
import { renderRollCard, ROLL_CARD_FLAG, rollActionsBox } from "./roll-card.js";
import { addSaluteDamage } from "./salute.js";
import { dannoDelColpo, esito as esitoDelTiro, esitoDellaDifesa, sogliaFissa } from "./sistema.js";

export const NEMICO_MAGICK_FLAG = "nemicoMagick";
export const NEMICO_AZIONE_FLAG = "nemicoAzione";

/** Il bersaglio: il primo token preso di mira da chi tira (il Narratore), se ha un attore. */
export function bersaglioPreso(user = globalThis.game?.user) {
  const token = [...(user?.targets ?? [])][0];
  const actor = token?.actor;
  if (!actor) return null;
  return { uuid: String(actor.uuid ?? ""), name: String(token.name ?? actor.name ?? ""), actor };
}

/**
 * Il tiro del nemico (il Sistema): tutta la riserva, già scalata dalle
 * Condizioni (−2 al grado 1, la metà al grado 2), contro la soglia che gli
 * serve; un tiro senza soglia ne chiede uno, e conta i successi per il
 * confronto. Contro un giocatore il nemico di norma non tira (annunciaAzione):
 * qui tira una riserva secca, il confronto con un rivale, e l'agguato. A zero
 * dadi non si tira, e nemmeno con una Condizione che fa fallire (29/9: il
 * Narratore la toglie, se non c'entra). Torna il messaggio.
 */
export async function tiraNemico(actor, { nome = "", riserva, soglia = 0, danno = 0, aggravato = false, condizione = "", nota = "", messageMode = null } = {}) {
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const bersaglio = bersaglioPreso();
  const pesi = pesiCondizioni(actor.items?.contents ?? [...(actor.items ?? [])])[riserva?.campo] ?? { meta: [], fallisce: [] };
  if (pesi.fallisce.length) {
    ui.notifications.warn(format("M6.Nemico.Fallisce", { names: pesi.fallisce.join(", ") }));
    return null;
  }
  const conto = contoDelTiro({ nome, riserva, soglia, bersaglio, danno, aggravato, condizione, localize, format });
  if (conto.dadi <= 0) {
    ui.notifications.warn(localize("M6.Nemico.ZeroDadi"));
    return null;
  }
  const armatura = bersaglio?.actor ? armaturaDi(bersaglio.actor.items?.contents ?? [...(bersaglio.actor.items ?? [])]) : null;
  const notes = armatura?.totale ? [format("M6.Nemico.ArmaturaBersaglio", { bersaglio: bersaglio.name, punti: armatura.totale })] : [];
  if (nota) notes.unshift(nota);
  const flavor = renderRollCard({
    traits: [{ label: riserva.label ?? "", value: riserva.base }],
    bonusParts: (riserva.voci ?? []).map((voce) => `${valoreVoce(voce)} ${voce.nome}`),
    threshold: conto.soglia
  }, localize);
  const { rollRamoCDirect } = await import("./paradox-dice.js");
  return rollRamoCDirect({
    actor,
    data: actor.system,
    pool: conto.dadi,
    threshold: conto.soglia,
    paradoxRating: 0,
    skill: true,
    title: conto.titolo,
    flavor,
    card: {
      symbols: [],
      traits: [{ id: String(riserva.id ?? ""), type: "nemico", label: riserva.label ?? "", value: riserva.totale }],
      nemico: { ...conto, bersaglio: conto.bersaglio, armatura: armatura?.totale ?? 0, applicato: false }
    },
    activeModifiers: (riserva.voci ?? []).map((voce) => ({ label: voce.nome, value: valoreVoce(voce) })),
    messageMode,
    notes
  });
}

/**
 * L'azione di un nemico contro un giocatore (il Sistema, 1/12): il nemico non
 * tira. La carta dice la soglia (metà della riserva con cui agisce, per
 * eccesso), con che cosa ci si difende e cosa succede se la difesa fallisce;
 * il tasto «Difenditi» apre il Tiro di chi si difende con la soglia e la
 * difesa già dentro. Una Condizione che fa fallire ferma l'azione, come
 * fermava il tiro. Torna il messaggio.
 */
export async function annunciaAzione(actor, azione) {
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const bersaglio = bersaglioPreso();
  const riserva = azione?.riserva ?? null;
  const pesi = pesiCondizioni(actor.items?.contents ?? [...(actor.items ?? [])])[riserva?.campo] ?? { meta: [], fallisce: [] };
  if (pesi.fallisce.length) {
    ui.notifications.warn(format("M6.Nemico.Fallisce", { names: pesi.fallisce.join(", ") }));
    return null;
  }
  const conto = contoDellAzione({ nome: azione.nome, riserva, bersaglio, danno: azione.danno, aggravato: azione.aggravato, condizione: azione.condizione, modi: azione.difesa?.modi ?? [], localize, format });
  const coppie = conto.modi.map((modo) => modo.coppia || modo.label);
  const content = await foundry.applications.handlebars.renderTemplate(`systems/${MODULE_ID}/templates/chat/nemico-azione.hbs`, {
    nemico: { name: actor.name, img: actor.img },
    titolo: conto.titolo,
    soglia: conto.soglia,
    conto: conto.conto,
    esito: conto.esito ? format("M6.Nemico.SeFallisce", { esito: conto.esito }) : "",
    difesaLabel: format("M6.Nemico.DifesaCon", { difese: coppie.join(localize("M6.Nemico.DifesaOppure")) })
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    flags: { [MODULE_ID]: { [NEMICO_AZIONE_FLAG]: { nome: String(azione.nome ?? ""), nemico: String(actor.name ?? ""), soglia: conto.soglia, modi: conto.modi, danno: conto.danno, aggravato: conto.aggravato, condizione: conto.condizione, bersaglio: conto.bersaglio } } }
  });
}

/**
 * L'agguato (il Sistema, 1/12): quando il giocatore non deve sapere di essere
 * preso di mira tira il Narratore, la riserva del nemico contro metà della
 * difesa del personaggio. La difesa si legge dalla scheda del bersaglio preso
 * di mira: fra i modi che l'azione ammette vale il più alto. Senza un Mago
 * nel mirino il tiro conta i successi, e la soglia la dice il Narratore.
 */
export async function agguatoNemico(actor, azione) {
  const format = game.i18n.format.bind(game.i18n);
  const bersaglio = bersaglioPreso();
  let soglia = 0;
  let nota = "";
  if (bersaglio?.actor && isMageActor(bersaglio.actor)) {
    const { valoreDellaDifesa } = await import("./tiro-scheda.js");
    const valori = (azione?.difesa?.modi ?? []).map((modo) => ({ ...modo, valore: valoreDellaDifesa(bersaglio.actor, modo.id) })).sort((a, b) => b.valore - a.valore);
    if (valori.length) {
      soglia = sogliaFissa(valori[0].valore);
      nota = format("M6.Nemico.AgguatoNota", { difesa: valori[0].label, valore: valori[0].valore, soglia, bersaglio: bersaglio.name });
    }
  }
  // Il giocatore non deve sapere: il tiro lo vede solo il Narratore.
  const messageMode = CONFIG.ChatMessage?.modes?.gm ? "gm" : null;
  return tiraNemico(actor, { nome: azione.nome, riserva: azione.riserva, soglia, danno: azione.danno, aggravato: azione.aggravato, condizione: azione.condizione, nota, messageMode });
}

/** Il lancio di Magick del nemico: la carta con la soglia, cosa fa, i danni e il tiro di resistenza. */
export async function lanciaNemico(actor, effetto) {
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const bersaglio = bersaglioPreso();
  const titolo = bersaglio ? format("M6.Nemico.LanciaSu", { effetto: effetto.nome, bersaglio: bersaglio.name }) : format("M6.Nemico.LanciaSolo", { effetto: effetto.nome });
  const content = await foundry.applications.handlebars.renderTemplate(`systems/${MODULE_ID}/templates/chat/nemico-magick.hbs`, {
    nemico: { name: actor.name, img: actor.img },
    effetto,
    titolo,
    sogliaTesto: format("M6.Nemico.SogliaCarta", { ambiti: effetto.ambitiTesto || localize("M6.Nemico.TuttiZero") }),
    danniTesto: effetto.danni ? format("M6.Nemico.DadiDanniCarta", { dadi: effetto.danni }) : "",
    resisteLabel: effetto.resisteTesto ? format("M6.Nemico.ResistiCon", { tiro: effetto.resisteTesto }) : localize("M6.Nemico.ResistenzaDaScrivere")
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    flags: { [MODULE_ID]: { [NEMICO_MAGICK_FLAG]: { nome: effetto.nome, soglia: effetto.soglia, resiste: { ...(effetto.resiste ?? {}) }, resisteTesto: effetto.resisteTesto ?? "", danni: Math.max(Math.trunc(Number(effetto.danni) || 0), 0), bersaglio: bersaglio ? { uuid: bersaglio.uuid, name: bersaglio.name } : null } } }
  });
}

/** Chi può premere un tasto sul bersaglio: il Narratore, o chi possiede l'attore. */
function puoToccare(actor) {
  return Boolean(game.user?.isGM || actor?.isOwner);
}

/** La carta del tiro: il conto e l'esito in chiaro, e il tasto «Applica a <bersaglio>» se riesce. */
async function decoraCartaTiro(message, html) {
  const card = message?.getFlag?.(MODULE_ID, ROLL_CARD_FLAG);
  const nemico = card?.nemico;
  if (!nemico || !html?.querySelector) return false;
  const result = html.querySelector(".dice-result");
  if (!result || result.querySelector(".m6-nemico-conto")) return false;
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const riga = document.createElement("div");
  riga.className = "m6-nemico-conto";
  riga.textContent = nemico.conto ?? "";
  const icons = result.querySelector(".dice-icons");
  if (icons) icons.before(riga); else result.prepend(riga);
  // Riesce coi successi pari alla soglia; il danno di un colpo è quello dell'arma più il margine.
  const fatto = esitoDelTiro({ successi: card.total, soglia: card.difficulty });
  const riuscito = fatto.riuscito;
  const colpo = dannoDelNemico(nemico, fatto.margine);
  if (riuscito && nemico.esito) {
    const esito = document.createElement("div");
    esito.className = "m6-nemico-esito";
    esito.textContent = `${localize("M6.Nemico.Riesce")} · ${testoEsito(nemico, fatto.margine, { localize, format })}`;
    result.querySelector(".m6-roll-actions")?.before(esito) ?? result.append(esito);
  }
  const bersaglio = nemico.bersaglio;
  if (!riuscito || !bersaglio?.uuid || (!nemico.danno && !nemico.condizione) || nemico.applicato) return true;
  const target = await fromUuid(bersaglio.uuid).catch(() => null);
  if (!target || !puoToccare(target)) return true;
  const box = rollActionsBox(result);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "m6-nemico-applica";
  button.dataset.nemicoApplica = "1";
  button.textContent = nemico.danno
    ? format("M6.Nemico.Applica", { bersaglio: bersaglio.name })
    : format("M6.Nemico.ApplicaCondizione", { condizione: nemico.condizione, bersaglio: bersaglio.name });
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    button.disabled = true;
    await applicaAlBersaglio(target, { ...nemico, danno: colpo }, { localize, format });
    if (message.isOwner || game.user.isGM) await message.update({ [`flags.${MODULE_ID}.${ROLL_CARD_FLAG}.nemico.applicato`]: true }).catch(() => null);
    button.remove();
  });
  box.append(button);
  return true;
}

/** Il danno di un colpo riuscito: quello dell'arma più il margine (il Sistema); senza danno scritto, niente. */
export function dannoDelNemico(nemico = {}, margine = 0) {
  const arma = Math.max(Math.trunc(Number(nemico?.danno) || 0), 0);
  return arma > 0 ? dannoDelColpo(arma, margine) : 0;
}

/** L'esito in parole: «6 danni superficiali (4 più 2 di margine) · Atterrato». */
export function testoEsito(nemico = {}, margine = 0, { localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  const parti = [];
  const arma = Math.max(Math.trunc(Number(nemico?.danno) || 0), 0);
  const colpo = dannoDelNemico(nemico, margine);
  const tipo = localize(nemico?.aggravato ? "M6.Nemico.Aggravati" : "M6.Nemico.Superficiali");
  if (colpo > arma) parti.push(format("M6.Nemico.DannoMargine", { danno: colpo, tipo, arma, margine: colpo - arma }));
  else if (colpo) parti.push(format("M6.Nemico.DannoEsito", { danno: colpo, tipo }));
  const condizione = String(nemico?.condizione ?? "").trim();
  if (condizione) parti.push(condizione);
  return parti.join(" · ");
}

/**
 * Il danno sulla Salute del bersaglio coi conti di salute.js, o la
 * Condizione: fuori dalle scale si accende se manca; su una scala sale di
 * un gradino se il bersaglio ce l'ha già (29/9: «un altro colpo dello stesso
 * tipo fa salire la Condizione di un gradino»), e l'avviso dice dove arriva.
 */
export async function applicaAlBersaglio(target, nemico, { localize = (k) => k, format = (k, d) => `${k} ${JSON.stringify(d)}` } = {}) {
  const danno = Math.max(Math.trunc(Number(nemico?.danno) || 0), 0);
  if (danno) {
    await addSaluteDamage(target, nemico.aggravato ? { pa: danno } : { ps: danno });
    ui.notifications.info(format("M6.Nemico.Applicato", { bersaglio: target.name, danno, tipo: localize(nemico.aggravato ? "M6.Nemico.Aggravati" : "M6.Nemico.Superficiali") }));
  }
  const nome = String(nemico?.condizione ?? "").trim();
  if (nome) {
    const entry = findCondizioneByName(nome);
    const dopo = entry ? await applicaCondizione(target, entry) : null;
    ui.notifications.info(format("M6.Nemico.CondizioneMessa", { bersaglio: target.name, condizione: dopo?.name ?? nome }));
  }
}

/**
 * La carta del lancio: il tasto «Resisti · <bersaglio>» per chi possiede il
 * bersaglio, e per il Narratore «Tira i danni» quando l'effetto ne porta
 * (un dado dei danni per livello di Intensità).
 */
async function decoraCartaMagick(message, html) {
  const dati = message?.getFlag?.(MODULE_ID, NEMICO_MAGICK_FLAG);
  if (!dati || !html?.querySelector) return false;
  const carta = html.querySelector(".m6-nemico-carta");
  if (!carta || carta.querySelector("[data-nemico-resisti], [data-nemico-danni]")) return false;
  const bersaglio = dati.bersaglio;
  const dadi = Math.max(Math.trunc(Number(dati.danni) || 0), 0);
  if (dadi && game.user?.isGM) {
    const tira = document.createElement("button");
    tira.type = "button";
    tira.className = "m6-nemico-applica";
    tira.dataset.nemicoDanni = "1";
    tira.textContent = game.i18n.format("M6.Nemico.TiraDanni", { dadi });
    tira.addEventListener("click", async (event) => {
      event.preventDefault();
      await tiraDanni({ dadi, actor: ChatMessage.getSpeakerActor?.(message.speaker) ?? null, titolo: String(dati.nome ?? ""), bersaglio });
    });
    carta.append(tira);
  }
  if (!bersaglio?.uuid) return true;
  const target = await fromUuid(bersaglio.uuid).catch(() => null);
  if (!target || !puoToccare(target)) return true;
  const format = game.i18n.format.bind(game.i18n);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "m6-nemico-resisti";
  button.dataset.nemicoResisti = "1";
  button.innerHTML = `<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> ${format("M6.Nemico.ResistiSu", { bersaglio: bersaglio.name })}`;
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    await apriResistenza(target, dati);
  });
  carta.append(button);
  return true;
}

/**
 * La carta di un'azione: un tasto «Difenditi» per ogni difesa che l'azione
 * ammette (Schivare e Parare contro un colpo da vicino), per chi possiede chi
 * si difende: il bersaglio preso di mira, o senza bersaglio il personaggio di
 * chi guarda.
 */
async function decoraCartaAzione(message, html) {
  const dati = message?.getFlag?.(MODULE_ID, NEMICO_AZIONE_FLAG);
  if (!dati || !html?.querySelector) return false;
  const carta = html.querySelector(".m6-nemico-carta");
  if (!carta || carta.querySelector("[data-nemico-difenditi]")) return false;
  const target = dati.bersaglio?.uuid
    ? await fromUuid(dati.bersaglio.uuid).catch(() => null)
    : (game.user?.isGM ? null : game.user?.character ?? null);
  if (!target || !puoToccare(target)) return true;
  const format = game.i18n.format.bind(game.i18n);
  for (const modo of dati.modi ?? []) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "m6-nemico-resisti";
    button.dataset.nemicoDifenditi = String(modo.id ?? "");
    button.title = format("M6.Nemico.DifenditiHint", { bersaglio: target.name, difesa: modo.coppia || modo.label, soglia: dati.soglia });
    button.innerHTML = `<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> ${format("M6.Nemico.Difenditi", { difesa: foundry.utils.escapeHTML(String(modo.label ?? "")) })}`;
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      await apriDifesa(target, dati, modo);
    });
    carta.append(button);
  }
  return true;
}

/** Il Tiro di chi si difende con la soglia e la difesa già dentro; l'azione viaggia col tiro, per l'esito. */
export async function apriDifesa(target, dati, modo) {
  const format = game.i18n.format.bind(game.i18n);
  if (!isMageActor(target)) {
    ui.notifications.warn(format("M6.Nemico.ResistiSenzaScheda", { bersaglio: target.name }));
    return false;
  }
  const sheet = target.sheet;
  await sheet.render(true);
  const { caricaResistenza } = await import("./tiro-scheda.js");
  await caricaResistenza(sheet, { soglia: dati.soglia, difesa: String(modo?.id ?? ""), attacco: { nome: dati.nome, nemico: dati.nemico, danno: dati.danno, aggravato: dati.aggravato, condizione: dati.condizione } });
  ui.notifications.info(format("M6.Nemico.DifenditiAperto", { bersaglio: target.name, difesa: String(modo?.label ?? ""), soglia: dati.soglia }));
  return true;
}

/** L'esito di una difesa letto dalla carta del tiro: riuscita anche se forzata, comprata o vinta a un prezzo. */
export function esitoDellaCartaDifesa(card = {}) {
  const da = card?.difesaDa ?? {};
  const fatto = esitoDellaDifesa({ successi: card?.total, soglia: card?.difficulty, danno: da.danno });
  if (card?.forced || card?.priced || card?.bought) return { ...fatto, difeso: true, margineNemico: 0, danno: 0 };
  return fatto;
}

/**
 * La carta del tiro di una difesa (il Sistema, 1/12): se la difesa tiene lo
 * dice; se fallisce, il margine del nemico sono i successi che mancavano, il
 * colpo fa il danno dell'arma più quel margine, e il tasto lo applica a chi
 * si è difeso (per il Narratore o per chi possiede la scheda).
 */
async function decoraCartaDifesa(message, html) {
  const card = message?.getFlag?.(MODULE_ID, ROLL_CARD_FLAG);
  const da = card?.difesaDa;
  if (!da || !html?.querySelector) return false;
  const result = html.querySelector(".dice-result");
  if (!result || result.querySelector(".m6-nemico-esito")) return false;
  if (!Number.isFinite(Number(card.total))) return false;
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  const fatto = esitoDellaCartaDifesa(card);
  const colpo = { danno: da.danno, aggravato: da.aggravato, condizione: da.condizione };
  const riga = document.createElement("div");
  riga.className = `m6-nemico-esito${fatto.difeso ? " difeso" : ""}`;
  riga.textContent = fatto.difeso
    ? format("M6.Nemico.Difeso", { azione: da.nome, nemico: da.nemico })
    : [format("M6.Nemico.NonDifeso", { azione: da.nome, nemico: da.nemico }), testoEsito(colpo, fatto.margineNemico, { localize, format })].filter(Boolean).join(" · ");
  result.querySelector(".m6-roll-actions")?.before(riga) ?? result.append(riga);
  if (fatto.difeso || (!da.danno && !da.condizione) || da.applicato) return true;
  const target = ChatMessage.getSpeakerActor?.(message.speaker) ?? null;
  if (!target || !puoToccare(target)) return true;
  const box = rollActionsBox(result);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "m6-nemico-applica";
  button.dataset.nemicoApplica = "1";
  button.textContent = da.danno
    ? format("M6.Nemico.Applica", { bersaglio: target.name })
    : format("M6.Nemico.ApplicaCondizione", { condizione: da.condizione, bersaglio: target.name });
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    button.disabled = true;
    await applicaAlBersaglio(target, { ...colpo, danno: fatto.danno }, { localize, format });
    if (message.isOwner || game.user.isGM) await message.update({ [`flags.${MODULE_ID}.${ROLL_CARD_FLAG}.difesaDa.applicato`]: true }).catch(() => null);
    button.remove();
  });
  box.append(button);
  return true;
}

/** Il Tiro del PG con la soglia già scritta e la difesa scelta, o Attributo + Abilità già messi. */
export async function apriResistenza(target, dati) {
  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  if (!isMageActor(target)) {
    ui.notifications.warn(format("M6.Nemico.ResistiSenzaScheda", { bersaglio: target.name }));
    return false;
  }
  const sheet = target.sheet;
  await sheet.render(true);
  const { caricaResistenza } = await import("./tiro-scheda.js");
  await caricaResistenza(sheet, { soglia: dati.soglia, attribute: dati.resiste?.attribute ?? "", skill: dati.resiste?.skill ?? "", difesa: difesaDellaResistenza(dati.resiste) });
  ui.notifications.info(format("M6.Nemico.ResistiAperto", { bersaglio: target.name, soglia: dati.soglia }));
  return true;
}

/**
 * Le azioni senza tiro accese si spengono al turno dopo del nemico, se c'è un
 * combattimento aperto: lo scrive il Narratore attivo, una volta sola.
 */
function spegniAttiveAlTurno(combat, change) {
  if (!("turn" in (change ?? {})) && !("round" in (change ?? {}))) return;
  if (game.users?.activeGM && game.users.activeGM !== game.user) return;
  const actor = combat?.combatant?.actor;
  const attive = actor?.getFlag?.(MODULE_ID, "nemico")?.attive;
  if (!attive || !Object.keys(attive).length) return;
  actor.update({ [`flags.${MODULE_ID}.nemico.-=attive`]: null }).catch(() => null);
}

export function registraNemicoChat() {
  Hooks.on("renderChatMessageHTML", (message, html) => { decoraCartaTiro(message, html); decoraCartaMagick(message, html); decoraCartaAzione(message, html); decoraCartaDifesa(message, html); });
  Hooks.on("updateCombat", spegniAttiveAlTurno);
}
