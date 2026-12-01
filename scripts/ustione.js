import { MODULE_ID } from "./constants.js";
import { isMageActor } from "./mage-dice.js";
import { getMagickBalance, getParadoxFloor } from "./magick-balance.js";
import { paradoxAfterBurst, ustioneText } from "./paradox-burst.js";
import { ROLL_CARD_FLAG, rollActionsBox } from "./roll-card.js";

/**
 * L'Ustione (il Sistema, voce Contraccolpo): a Contraccolpo scattato
 * l'Ustione vale quanto la soglia dell'incantesimo, e la prende il
 * Narratore: riceve altrettanti punti di Paradosso nella sua riserva, da
 * spendere col suo menù, e la Ruota del mago si scarica di altrettanti
 * punti, fin dove ne ha; il permanente resta. Se il mago prende danni è un
 * effetto del menù del Paradosso. Succede da sé appena la carta del tiro
 * arriva in chat: lo fa il client del Narratore attivo. Se in quel momento
 * non c'è un Narratore collegato, sotto la carta gli resta un tasto solo,
 * «Prende l'Ustione». Fatto, resta la riga di quel che è successo.
 */

/** Quel che una carta può portare: oggi si applica solo «narratore»; «brucia» resta leggibile sulle carte già in chat. */
export const USTIONE_CHOICES = Object.freeze(["brucia", "narratore"]);

/** Cosa mostrare: i tasti finché il Narratore non ha scelto, poi la riga. */
export function ustioneState(ustione) {
  const threshold = Math.max(Math.trunc(Number(ustione?.threshold) || 0), 0);
  if (!ustione || threshold <= 0) return { show: false, chosen: "", threshold: 0, points: 0 };
  const chosen = USTIONE_CHOICES.includes(ustione.choice) ? ustione.choice : "";
  return { show: !chosen, chosen, threshold, points: givenPoints(ustione) };
}

/** I punti Paradosso al Narratore: la soglia del lancio (Blue, 25/9 sera: senza livelli di Sfera). */
export function givenPoints(ustione) {
  return Math.max(Math.trunc(Number(ustione?.threshold) || 0), 0);
}

/** Il tasto di riserva del Narratore, per una carta arrivata quando lui non era collegato. */
export function renderUstioneButton(state, localize, format) {
  const give = format("M6.Ustione.GiveHint", { points: state.points });
  return `<button type="button" class="m6-roll-action m6-ustione-button m6-ustione-narratore" data-ustione="narratore" title="${give}">${localize("M6.Ustione.Give")} <b>${state.points}</b></button>`;
}

/** La riga di quel che è successo, al posto del tasto. */
export function renderUstioneDone(ustione, format, localize) {
  const label = localize("M6.Ustione.Label");
  let text = "";
  if (ustione?.choice === "brucia") {
    text = ustione.applied
      ? ustioneText(ustione.applied, format)
      : format("M6.Ustione.BurnedShort", { burn: ustione.threshold });
  } else if (ustione?.choice === "narratore") {
    text = format("M6.Ustione.Given", { points: ustione.given ?? ustione.threshold, discharged: ustione.discharged ?? 0 });
  }
  if (!text) return "";
  return `<p class="m6-roll-note m6-roll-note-ustione m6-roll-note-ustione-${ustione.choice}"><b class="m6-ustione-label">${label}</b> <span>${text}</span></p>`;
}

function speakerActor(message) {
  const actor = ChatMessage.getSpeakerActor?.(message.speaker) ?? game.actors?.get(message.speaker?.actor);
  return actor ?? null;
}

/** Sotto la carta di un tiro con l'occhio sui rossi: la riga, o il tasto di riserva del Narratore. */
export function decorateUstione(message, html) {
  if (!html?.querySelector) return false;
  const card = message.getFlag?.(MODULE_ID, ROLL_CARD_FLAG) ?? {};
  const state = ustioneState(card.ustione);
  if (!state.show && !state.chosen) return false;
  const target = html.querySelector(".dice-result") ?? html.querySelector(".message-content");
  if (!target || target.querySelector(".m6-ustione-button, .m6-roll-note-ustione")) return false;

  const localize = game.i18n.localize.bind(game.i18n);
  const format = game.i18n.format.bind(game.i18n);
  if (state.chosen) {
    const note = renderUstioneDone(card.ustione, format, localize);
    if (note) target.insertAdjacentHTML("beforeend", note);
    return Boolean(note);
  }

  // L'Ustione la prende il Narratore (il Sistema): il tasto di riserva lo vede lui solo.
  const actor = speakerActor(message);
  if (!isMageActor(actor) || !game.user?.isGM) return false;

  const box = rollActionsBox(target);
  box.insertAdjacentHTML("beforeend", renderUstioneButton(state, localize, format));
  box.querySelector("[data-ustione=\"narratore\"]")?.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await chooseGive(message, actor);
  });
  return true;
}

/** La Ruota si scarica di un punto per punto dell'Ustione, mai sotto il pavimento. */
async function dischargeWheel(actor, amount) {
  const balance = getMagickBalance(actor);
  const paradox = paradoxAfterBurst(balance.paradox, amount, getParadoxFloor(actor));
  if (paradox !== balance.paradox) {
    await actor.setFlag(MODULE_ID, "magickBalance", { quintessence: balance.quintessence, paradox });
  }
  return balance.paradox - paradox;
}

/** Le carte che si stanno prendendo adesso, per id del messaggio. */
const inCorso = new Set();

/** L'Ustione al Narratore: punti di Paradosso pari all'Ustione nella sua riserva; la Ruota del mago si scarica di altrettanto. */
export async function chooseGive(message, actor) {
  const card = message.getFlag(MODULE_ID, ROLL_CARD_FLAG) ?? {};
  const state = ustioneState(card.ustione);
  if (!state.show) return null;
  // Una carta si prende una volta sola: mentre la Ruota si scarica, un altro aggiornamento della carta non la riprende.
  if (inCorso.has(message.id)) return null;
  inCorso.add(message.id);
  try {
    const discharged = await dischargeWheel(actor, state.points);
    const ustione = {
      ...card.ustione,
      choice: "narratore",
      given: state.points,
      discharged,
      collected: false,
      actorId: actor.id,
      actorName: actor.name
    };
    await message.update({ flags: { [MODULE_ID]: { [ROLL_CARD_FLAG]: { symbols: [], ...card, ustione } } } });
    ui.notifications.info(game.i18n.format("M6.Ustione.GiveDone", { points: state.points }));
    // I punti li raccoglie il client del Narratore attivo dal gancio
    // updateChatMessage (che scatta anche qui, se il Narratore è questo client).
    return ustione;
  } finally {
    inCorso.delete(message.id);
  }
}

/**
 * L'Ustione al Narratore da sé: quando in chat c'è la carta di un tiro con
 * l'occhio sui rossi (appena tirata, o dopo un ritiro con la Volontà), il
 * client del Narratore attivo scarica la Ruota del mago e segna i punti, che
 * il gancio della raccolta mette nella sua riserva. Una carta già presa non
 * si prende due volte.
 */
export async function prendiUstione(message) {
  if (!game.users?.activeGM || game.users.activeGM !== game.user) return null;
  const card = message?.getFlag?.(MODULE_ID, ROLL_CARD_FLAG) ?? {};
  if (!ustioneState(card.ustione).show) return null;
  const actor = speakerActor(message);
  if (!isMageActor(actor)) return null;
  return chooseGive(message, actor);
}

export function registerUstione() {
  Hooks.on("renderChatMessageHTML", decorateUstione);
  const prendi = (message) => { prendiUstione(message).catch((error) => console.warn("m6 | Ustione non presa.", error)); };
  Hooks.on("createChatMessage", prendi);
  Hooks.on("updateChatMessage", prendi);
}
