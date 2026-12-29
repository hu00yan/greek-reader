// Static, original explanatory notes for the T6 meter labels.
const NOTES: Record<string, string> = {
  "dactylic hexameter":
    "Dactylic hexameter: six feet, each a long syllable followed by two shorts (dactyl) or one long (spondee). The metre of Greek epic.",
  "iambic trimeter":
    "Iambic trimeter: three pairs of short–long metra; the spoken dialogue metre of Attic tragedy and comedy, with resolutions allowed.",
  "lyric (parodos)":
    "Lyric entry-song of the chorus (parodos). Its rhythm changes with the ode, so automatic scansion is not attempted here.",
  "lyric (choral ode)":
    "Choral lyric ode: the chorus sings in a metre specific to this song. Automatic scansion is not attempted here.",
  "lyric (kommos)":
    "Lyric kommos: a sung lament shared by actors and chorus. Automatic scansion is not attempted here.",
  "lyric":
    "Lyric passage: sung metre, not scanned automatically here.",
};

/** One-line note for a meter label (falls back to a generic lyric note). */
export function meterNote(meter: string | null | undefined): string {
  if (!meter) return "";
  if (NOTES[meter]) return NOTES[meter];
  if (/lyric/i.test(meter)) {
    return `Lyric passage (${meter.replace(/^lyric\s*/i, "") || "sung metre"}): automatic scansion is not attempted here.`;
  }
  return `Metre: ${meter}.`;
}
