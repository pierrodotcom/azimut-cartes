// COPIE PUBLIQUE, À NE PAS MODIFIER ICI : la source est tools/eau/grille.ts, dans le dépôt du code.
// Empreinte de la source (sha256) : d9d014ebf8feb70c4614c91156baf76f0454b808a48ba0dbbdef256910711340
/**
 * tools/eau/grille — LA GRILLE QUOTIDIENNE DE LA TEMPÉRATURE DE L'EAU : la métropole toutes les 3 h jusqu'à J+1 puis à
 * 12 h jusqu'à J+5, l'outre-mer une fois par jour jusqu'à J+5 (2026-12-27, lot 210 ; docs/122 § 3 et § 4, docs/394).
 *
 * POURQUOI UNE GRILLE, ET UNE SEULE PORTE. Les magasins ARCO de Copernicus Marine se lisent sans compte, mais la licence
 * pense un signataire identifié (accord de service § 2.7) : mille téléphones anonymes n'en sont pas. Un seul programme
 * lit donc Copernicus, une fois par jour, et publie un produit dérivé (annexe de la licence, 2.2 b) avec sa mention
 * (2.4 a) ; le téléphone ne lit que lui (réponse 193.35 a du pilote, docs/122 question 1). Toute la dépendance aux
 * formats de Copernicus (noms de jeux versionnés, découpage, compression Blosc) tient dans CE fichier, pas dans l'APK.
 *
 * CE QU'IL LIT. Le catalogue STAC (les noms des jeux changent : la Méditerranée a un jeu neuf, `phy-temp` de version
 * 202611, à côté de l'ancien `phy-tem`, depuis l'étude du 5 novembre ; rien n'est écrit en dur sauf un motif) ; puis
 * les magasins `timeChunked` à plages : l'en-tête Blosc d'un bloc, puis les seuls blocs internes qui portent les lignes
 * utiles. Métropole : Manche et mer du Nord, puis IBI, puis Méditerranée, la première qui a une valeur
 * (`ORDRE_METROPOLE`) ; outre-mer : le global, dans les emprises de `tools/cartes/territoires.ts` élargies d'un degré.
 * Un modèle pas encore mis à jour du jour sert sa veille, et le manifeste le dit (`duJour`). Puis les quatre lacs
 * d'Alplakes (CC BY 4.0, réponse 193.34 a), qui ne font jamais tomber la fabrication. Une requête par seconde, l'agent
 * de l'atelier, sans compte ni identifiant.
 *
 * CE QU'IL ÉCRIT, dans le dossier de sortie : une grille par territoire et par échéance (`.i16z` : entiers 16 bits en
 * centièmes de degré, différences le long de la ligne, deflate), les lacs (`lacs-AAAAMMJJ.json`), le manifeste
 * (`eau-manifeste.json`, écrit EN DERNIER), les notes de la Release et le relevé de la fabrication (requêtes, octets,
 * durée). Il ne publie rien.
 *
 * LA COPIE PUBLIQUE. Ce fichier tourne aussi dans le dépôt public des cartes, copié par `tools/eau/copie-publique.ts`
 * avec l'empreinte de sa source en tête : ses deux seuls imports du dépôt (l'agent, les territoires) y sont remplacés
 * par leurs valeurs. Rien de privé ne doit donc s'y écrire.
 *
 * Usage :
 *   node tools/eau/grille.ts [--sortie <dossier>] [--jour AAAA-MM-JJ] [--sans-lacs]
 *                                                                       fabriquer (défaut : publication, aujourd'hui UTC)
 *   node tools/eau/grille.ts --a-retirer < noms                         les fichiers de la Release à retirer
 *   node tools/eau/grille.ts --titre <dossier>                          le titre de la Release
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
/** L'agent de l'atelier, recopié de tools/agentAtelier.ts. */
const AGENT_ATELIER = "Azimut/dev";
/** Les territoires du MEF, recopiés de tools/cartes/territoires.ts. */
const TERRITOIRES: readonly { nom: string; emprise: readonly [number, number, number, number] }[] = [{"nom":"France métropolitaine","emprise":[-5.5,41,10,51.5]},{"nom":"Antilles françaises","emprise":[-63.5,13.5,-60.5,18.5]},{"nom":"Guyane","emprise":[-55,2,-51,6]},{"nom":"La Réunion","emprise":[55,-21.5,56,-20.5]},{"nom":"Mayotte","emprise":[45,-13.5,45.5,-12.5]},{"nom":"Saint-Pierre-et-Miquelon","emprise":[-56.5,46.5,-56,47.5]},{"nom":"Nouvelle-Calédonie","emprise":[163.5,-23,168.5,-19.5]},{"nom":"Wallis-et-Futuna","emprise":[-178.5,-14.5,-176,-13]},{"nom":"Polynésie — Société","emprise":[-152.5,-18,-148,-16]},{"nom":"Polynésie — Marquises","emprise":[-141,-11,-138,-7.5]},{"nom":"Polynésie — Australes","emprise":[-153,-28,-144,-22]},{"nom":"Polynésie — Gambier","emprise":[-135.5,-23.5,-134.5,-23]},{"nom":"Polynésie — Tuamotu (Makatea)","emprise":[-148.5,-16,-148,-15.5]}];

// ---------- Ce qui se publie ----------

/** La Release à tag fixe du dépôt des cartes : en pré-publication, toujours (« latest » sert les cartes). */
export const TAG_EAU = 'temperature-eau';

/** Le nom du manifeste dans la Release : le seul fichier qui garde son nom d'un jour à l'autre. */
export const NOM_MANIFESTE_EAU = 'eau-manifeste.json';

/** La version du format : un lecteur qui ne la connaît pas refuse le manifeste au lieu de le mal lire. */
export const FORMAT_EAU = 1;

/** La mention que l'annexe de la licence de Copernicus Marine demande pour un produit dérivé (2.4 a), mot pour mot. */
export const MENTION_COPERNICUS = 'Generated using E.U. Copernicus Marine Service Information';

/** La licence de Copernicus Marine, par son adresse. */
export const LICENCE_COPERNICUS = 'https://marine.copernicus.eu/user-corner/service-commitments-and-licence';

/** La valeur d'une maille sans eau (terre, ou aucune source) : le plus petit entier sur 16 bits. */
export const TERRE = -32768;

/** Un manifeste plus vieux que cela ne vaut plus : le workflow ne tourne plus (`verifier-publication`). */
export const FRAICHEUR_MAX_H = 36;

/** Le codage d'une grille, tel que le manifeste le décrit à qui la lit. */
export const CODAGE =
  'entiers 16 bits petit-boutistes, centièmes de °C, -32768 = terre ; lignes du sud au nord, colonnes de l’ouest à l’est, ' +
  'la maille (0, 0) centrée sur (lon0, lat0) ; différences le long de la ligne ; deflate';

// ---------- Le rythme des requêtes ----------

/**
 * Une requête par seconde, au plus, tous serveurs confondus : la règle de l'atelier. 1 050 ms et non 1 000, pour qu'une
 * horloge qui avance un peu ne fasse jamais deux requêtes dans la même seconde.
 */
const DELAI_ENTRE_REQUETES_MS = 1050;

/** Une minute pour une requête : un bloc fait au plus un mégaoctet et demi, une minute couvre un réseau lent. */
const DELAI_MAX_REQUETE_MS = 60_000;

/** Dix secondes avant le seul nouvel essai d'une requête tombée (réseau, 5xx, 429) : jamais de boucle d'essais. */
const PAUSE_REESSAI_MS = 10_000;

/**
 * LE PLAFOND D'UNE FABRICATION : 500 Mo lus. Une journée normale en lit une trentaine (docs/394 § 2) ; au-delà, quelque
 * chose a changé (un découpage, un bloc relu en boucle) et l'on s'arrête plutôt que de tirer sur Copernicus.
 */
const PLAFOND_OCTETS = 500 * 1024 * 1024;

// ---------- Les sources ----------

/** L'identifiant court d'une source de Copernicus Marine. */
export type IdSource = 'NWSHELF' | 'IBI' | 'MEDSEA' | 'GLOBAL';

/** Une source : son produit au catalogue, et le motif du nom de son jeu horaire de surface (la version en groupe 1). */
export interface SourceCopernicus {
  id: IdSource;
  produit: string;
  motif: RegExp;
  nom: string;
}

/**
 * LES QUATRE MODÈLES (docs/122 § 2.1). Les motifs laissent la version libre (`_202511`, `_202611`…) et la Méditerranée
 * accepte `phy-tem` comme `phy-temp` : son jeu a changé de nom en novembre 2026. Un motif qui ne trouve plus rien
 * arrête la fabrication, en le disant : c'est le catalogue qui a changé.
 */
export const SOURCES: readonly SourceCopernicus[] = [
  {
    id: 'NWSHELF',
    produit: 'NWSHELF_ANALYSISFORECAST_PHY_004_013',
    motif: /^cmems_mod_nws_phy-sst_anfc_1\.5km-2D_PT1H-[im]_(\d{6})$/,
    nom: 'Manche et mer du Nord (1,5 km)',
  },
  { id: 'IBI', produit: 'IBI_ANALYSISFORECAST_PHY_005_001', motif: /^cmems_mod_ibi_phy_anfc_0\.027deg-2D_PT1H-[im]_(\d{6})$/, nom: 'IBI (2,7 km)' },
  {
    id: 'MEDSEA',
    produit: 'MEDSEA_ANALYSISFORECAST_PHY_006_013',
    motif: /^cmems_mod_med_phy-temp?_anfc_4\.2km-2D_PT1H-[im]_(\d{6})$/,
    nom: 'Méditerranée (4,2 km)',
  },
  { id: 'GLOBAL', produit: 'GLOBAL_ANALYSISFORECAST_PHY_001_024', motif: /^cmems_mod_glo_phy_anfc_0\.083deg_PT1H-[im]_(\d{6})$/, nom: 'Global (1/12°)' },
];

/**
 * L'ORDRE DE LA MÉTROPOLE (docs/122 § 2.6, mesuré contre six bateaux-phares) : la maille prend la première source qui a
 * une valeur. Le global n'y est pas : à 8 km, il peindrait d'eau la frange de terre que les régionaux savent côtière.
 */
export const ORDRE_METROPOLE: readonly IdSource[] = ['NWSHELF', 'IBI', 'MEDSEA'];

/** L'adresse du catalogue STAC de Copernicus Marine : il se lit sans compte. */
export const CATALOGUE = 'https://stac.marine.copernicus.eu/metadata';

// ---------- Les échéances ----------

/** Un palier d'échéances : de `duH` à `auH` heures après J 00 h UTC, toutes les `pasH` heures, bornes comprises. */
export interface Palier {
  duH: number;
  auH: number;
  pasH: number;
}

/** 193.26 a : toutes les 3 h de J 12 h à J+1 21 h, puis à 12 h UTC de J+2 à J+5 : seize grilles. */
export const PAS_A: readonly Palier[] = [
  { duH: 12, auH: 45, pasH: 3 },
  { duH: 60, auH: 132, pasH: 24 },
];

/** 193.26 b : à 12 h UTC de J à J+5 : six grilles. */
export const PAS_B: readonly Palier[] = [{ duH: 12, auH: 132, pasH: 24 }];

/**
 * LE PAS DE LA MÉTROPOLE ET DES LACS, EN UN SEUL ENDROIT (réponse 193.26 du pilote : « a si ça ne coûte rien, b
 * sinon ») : a, tranché en tête de la section 278 ; si le support de Copernicus trouve le volume trop gros (278.2),
 * cette ligne devient `PAS_B`, et rien d'autre ne change.
 */
export const ECHEANCES_METROPOLE: readonly Palier[] = PAS_A;

/** L'outre-mer : une fois par jour, à 12 h UTC de J à J+5 (l'eau tropicale ne s'approche jamais de 10 °C). */
export const ECHEANCES_OUTRE_MER: readonly Palier[] = PAS_B;

/** Une heure en millisecondes. */
const HEURE_MS = 3_600_000;

/**
 * Les échéances d'un jour, en millisecondes depuis 1970, croissantes et sans doublon.
 *
 * @param jour - J, « AAAA-MM-JJ » (UTC).
 * @param paliers - La table des échéances.
 */
export function echeances(jour: string, paliers: readonly Palier[]): number[] {
  const j0 = Date.parse(`${jour}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || Number.isNaN(j0)) throw new Error(`jour illisible : ${jour}`);
  const heures = new Set<number>();
  for (const p of paliers) for (let h = p.duH; h <= p.auH; h += p.pasH) heures.add(h);
  return [...heures].sort((a, b) => a - b).map((h) => j0 + h * HEURE_MS);
}

// ---------- Les territoires ----------

/** Une emprise : ouest, sud, est, nord, en degrés. */
export type Emprise = readonly [number, number, number, number];

/**
 * LA MÉTROPOLE (docs/122 § 4.2) : de 5,8° W à 9,8° E et de 41 à 51,6° N, au pas de 0,025° (625 × 425 mailles). Le pas
 * des régionaux (1,5 à 4,2 km) y tient ; le global n'y sert pas.
 */
export const METROPOLE = { id: 'metropole', nom: 'France métropolitaine', emprise: [-5.8, 41, 9.8, 51.6] as Emprise, pas: 0.025 };

/** L'élargissement des emprises d'outre-mer du MEF : un degré de mer autour de chaque territoire (docs/122 § 4.2). */
export const ELARGISSEMENT_OUTRE_MER_DEG = 1;

/**
 * L'identifiant d'un territoire, tiré de son nom : minuscules, sans accent, des tirets. Il nomme ses fichiers.
 *
 * @param nom - « Polynésie — Société ».
 * @returns « polynesie-societe ».
 */
export function identifiantDe(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Un territoire d'outre-mer de la grille : son identifiant, son nom et son emprise élargie. */
export interface TerritoireOutreMer {
  id: string;
  nom: string;
  emprise: Emprise;
}

/**
 * LES EMPRISES D'OUTRE-MER, lues dans la table du MEF (`tools/cartes/territoires.ts`), métropole exceptée, et élargies
 * de {@link ELARGISSEMENT_OUTRE_MER_DEG}. Une seule table gouverne : un territoire ajouté au MEF entre ici.
 */
export function territoiresOutreMer(): TerritoireOutreMer[] {
  const e = ELARGISSEMENT_OUTRE_MER_DEG;
  return TERRITOIRES.filter((t) => t.nom !== METROPOLE.nom).map((t) => {
    const [o, s, est, n] = t.emprise;
    return { id: identifiantDe(t.nom), nom: t.nom, emprise: [o - e, Math.max(-90, s - e), est + e, Math.min(90, n + e)] as Emprise };
  });
}

// ---------- Le décodeur Blosc (LZ4, mélange d'octets), sans dépendance ----------

/**
 * Décompresse un flux LZ4 « bloc » (sans en-tête de trame) dans `dst` à partir de `dpos`.
 *
 * @returns Le nombre d'octets écrits.
 * @throws Si le flux déborde ou désigne un décalage impossible.
 */
export function lz4Bloc(src: Uint8Array, dst: Uint8Array, dpos = 0): number {
  let s = 0;
  let d = dpos;
  while (s < src.length) {
    const jeton = src[s++]!;
    let litteraux = jeton >> 4;
    if (litteraux === 15) {
      let b: number;
      do {
        b = src[s++]!;
        litteraux += b;
      } while (b === 255 && s < src.length);
    }
    if (s + litteraux > src.length || d + litteraux > dst.length) throw new Error('LZ4 : littéraux hors du bloc');
    dst.set(src.subarray(s, s + litteraux), d);
    s += litteraux;
    d += litteraux;
    // La dernière séquence n'a que des littéraux.
    if (s >= src.length) break;
    const decalage = src[s]! | (src[s + 1]! << 8);
    s += 2;
    let longueur = jeton & 15;
    if (longueur === 15) {
      let b: number;
      do {
        b = src[s++]!;
        longueur += b;
      } while (b === 255 && s < src.length);
    }
    longueur += 4;
    let r = d - decalage;
    if (decalage === 0 || r < dpos || d + longueur > dst.length) throw new Error('LZ4 : copie hors du bloc');
    // Octet par octet : une copie peut se recouvrir elle-même (décalage plus court que la longueur).
    for (let k = 0; k < longueur; k++) dst[d++] = dst[r++]!;
  }
  return d - dpos;
}

/** L'en-tête Blosc 1 : les seize premiers octets d'un bloc Zarr. */
export interface EnteteBlosc {
  version: number;
  drapeaux: number;
  typesize: number;
  nbytes: number;
  blocksize: number;
  cbytes: number;
  nblocks: number;
  /** 0 blosclz, 1 LZ4, 2 snappy, 3 zlib, 4 zstd. */
  compresseur: number;
  melange: boolean;
  memcpy: boolean;
  bitshuffle: boolean;
  sansDecoupe: boolean;
}

/** Lit l'en-tête Blosc 1 d'un tampon qui en porte au moins les seize premiers octets. */
export function enteteBlosc(buf: Uint8Array): EnteteBlosc {
  if (buf.length < 16) throw new Error('Blosc : en-tête tronqué');
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const drapeaux = buf[2]!;
  const nbytes = v.getUint32(4, true);
  const blocksize = v.getUint32(8, true);
  const h: EnteteBlosc = {
    version: buf[0]!,
    drapeaux,
    typesize: buf[3]!,
    nbytes,
    blocksize,
    cbytes: v.getUint32(12, true),
    nblocks: blocksize === 0 ? 0 : Math.ceil(nbytes / blocksize),
    compresseur: drapeaux >> 5,
    melange: (drapeaux & 1) !== 0,
    memcpy: (drapeaux & 2) !== 0,
    bitshuffle: (drapeaux & 4) !== 0,
    sansDecoupe: (drapeaux & 16) !== 0,
  };
  if (h.bitshuffle) throw new Error('Blosc : mélange par bits non pris en charge');
  if (!h.memcpy && h.compresseur !== 1) throw new Error(`Blosc : compresseur ${h.compresseur} non pris en charge (LZ4 seulement)`);
  if (h.typesize === 0 || (!h.memcpy && h.blocksize === 0)) throw new Error('Blosc : en-tête incohérent');
  return h;
}

/** Les débuts des blocs internes, décalages depuis le début du tampon complet. */
export function debutsBlocs(buf: Uint8Array, h: EnteteBlosc): number[] {
  if (buf.length < 16 + 4 * h.nblocks) throw new Error('Blosc : table des blocs tronquée');
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const r: number[] = [];
  for (let i = 0; i < h.nblocks; i++) r.push(v.getInt32(16 + 4 * i, true));
  return r;
}

/** La taille, décompressée, du bloc interne `ib`. */
function tailleBloc(h: EnteteBlosc, ib: number): number {
  const reste = h.nbytes % h.blocksize;
  return ib === h.nblocks - 1 && reste !== 0 ? reste : h.blocksize;
}

/**
 * Décode UN bloc interne `ib`.
 *
 * @param src - Des octets du tampon complet qui contiennent au moins ce bloc.
 * @param decalage - La position de `src[0]` dans le tampon complet.
 */
export function decoderBloc(h: EnteteBlosc, debuts: readonly number[], ib: number, src: Uint8Array, decalage = 0): Uint8Array {
  const taille = tailleBloc(h, ib);
  const partiel = ib === h.nblocks - 1 && h.nbytes % h.blocksize !== 0;
  // LE DÉCOUPAGE EN FLUX : un bloc entier, d'un type de 16 octets au plus et d'au moins 128 éléments, est compressé en
  // `typesize` flux (un par octet du type, après le mélange), sauf si l'en-tête dit le contraire (Blosc 1.14 et après).
  const decoupe = !h.sansDecoupe && !partiel && h.typesize <= 16 && taille / h.typesize >= 128;
  const nflux = decoupe ? h.typesize : 1;
  const parFlux = taille / nflux;
  const tmp = new Uint8Array(taille);
  let s = debuts[ib]! - decalage;
  const v = new DataView(src.buffer, src.byteOffset, src.byteLength);
  for (let f = 0; f < nflux; f++) {
    if (s < 0 || s + 4 > src.length) throw new Error(`Blosc : bloc ${ib} hors des octets lus`);
    const cb = v.getInt32(s, true);
    s += 4;
    if (cb < 0 || s + cb > src.length) throw new Error(`Blosc : flux ${f} du bloc ${ib} hors des octets lus`);
    if (cb === parFlux) tmp.set(src.subarray(s, s + cb), f * parFlux);
    else if (lz4Bloc(src.subarray(s, s + cb), tmp, f * parFlux) !== parFlux) throw new Error(`Blosc : flux ${f} du bloc ${ib} de taille fausse`);
    s += cb;
  }
  if (!h.melange || h.typesize < 2) return tmp;
  const n = Math.floor(taille / h.typesize);
  const out = new Uint8Array(taille);
  for (let i = 0; i < n; i++) for (let j = 0; j < h.typesize; j++) out[i * h.typesize + j] = tmp[j * n + i]!;
  for (let k = n * h.typesize; k < taille; k++) out[k] = tmp[k]!;
  return out;
}

/** Décode un tampon Blosc entier. */
export function decoderBlosc(buf: Uint8Array): Uint8Array {
  const h = enteteBlosc(buf);
  if (h.memcpy) return buf.slice(16, 16 + h.nbytes);
  const debuts = debutsBlocs(buf, h);
  const out = new Uint8Array(h.nbytes);
  for (let ib = 0; ib < h.nblocks; ib++) out.set(decoderBloc(h, debuts, ib, buf, 0), ib * h.blocksize);
  return out;
}

// ---------- Zarr ----------

/** Ce qu'on lit d'un `.zarray`. */
export interface ZArray {
  shape: number[];
  chunks: number[];
  dtype: string;
  fill_value: unknown;
  order?: string;
  compressor: { id?: string; cname?: string } | null;
  filters?: unknown;
  dimension_separator?: string;
}

/** La taille d'un élément, en octets, d'après le type Zarr (`<f4`, `<i2`…). */
export function tailleType(dtype: string): number {
  const m = /^[<|]([fiu])(\d)$/.exec(dtype);
  if (m === null) throw new Error(`type Zarr non pris en charge : ${dtype}`);
  return Number(m[2]);
}

/**
 * Lit l'élément d'un type Zarr à une position d'octet.
 *
 * @param v - La vue sur les octets décodés.
 * @param pos - La position de l'élément, en octets.
 */
export function lireElement(v: DataView, pos: number, dtype: string): number {
  switch (dtype) {
    case '<f8':
      return v.getFloat64(pos, true);
    case '<f4':
      return v.getFloat32(pos, true);
    case '<i8':
      return Number(v.getBigInt64(pos, true));
    case '<i4':
      return v.getInt32(pos, true);
    case '<i2':
      return v.getInt16(pos, true);
    case '<u2':
      return v.getUint16(pos, true);
    case '|i1':
      return v.getInt8(pos);
    case '|u1':
      return v.getUint8(pos);
    default:
      throw new Error(`type Zarr non pris en charge : ${dtype}`);
  }
}

/** Tous les éléments d'un tampon décodé. */
export function typer(octets: Uint8Array, dtype: string): number[] {
  const t = tailleType(dtype);
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  const r: number[] = [];
  for (let p = 0; p + t <= octets.length; p += t) r.push(lireElement(v, p, dtype));
  return r;
}

/**
 * Les instants d'une coordonnée de temps CF, en millisecondes depuis 1970.
 *
 * @param valeurs - Les nombres de la coordonnée.
 * @param unites - « seconds since 1970-01-01T00:00:00+00:00 », « hours since 1950-01-01 », « minutes since 1900-01-01 ».
 */
export function instants(valeurs: ArrayLike<number>, unites: string): number[] {
  const m = /^\s*(seconds|minutes|hours|days)\s+since\s+(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|UTC|[+-]\d{2}:?\d{2})?\s*$/i.exec(unites);
  if (m === null) throw new Error(`unités de temps illisibles : ${unites}`);
  let origine = Date.UTC(Number(m[2]), Number(m[3]) - 1, Number(m[4]), Number(m[5] ?? 0), Number(m[6] ?? 0), Number(m[7] ?? 0));
  const tz = m[8];
  if (tz !== undefined && /^[+-]/.test(tz)) {
    const [, signe, hh, mm] = /^([+-])(\d{2}):?(\d{2})$/.exec(tz)!;
    origine -= (signe === '-' ? -1 : 1) * (Number(hh) * 60 + Number(mm)) * 60_000;
  }
  const f = { seconds: 1e3, minutes: 6e4, hours: 3.6e6, days: 8.64e7 }[m[1]!.toLowerCase() as 'seconds'];
  return Array.from(valeurs, (x) => origine + x * f);
}

/** Comment un nombre brut d'un magasin devient des degrés Celsius. */
export interface Codage {
  remplissage: number | null;
  manquant: number | null;
  echelle: number;
  decalage: number;
  /** Les données sont en kelvins. */
  kelvin: boolean;
}

/** Un nombre d'un attribut ou d'un `.zarray` : « NaN » s'écrit en chaîne dans le JSON de Zarr. */
function nombre(x: unknown): number | null {
  if (typeof x === 'number') return x;
  if (typeof x === 'string' && x !== '' && !Number.isNaN(Number(x))) return Number(x);
  if (x === 'NaN') return Number.NaN;
  return null;
}

/** Le codage d'une variable, d'après son `.zarray` et ses attributs. */
export function codageDe(za: ZArray, attrs: Record<string, unknown>): Codage {
  const unites = String(attrs.units ?? '');
  let kelvin = false;
  if (/^(K|kelvin|degrees?_?K)$/i.test(unites)) kelvin = true;
  else if (!/^(degrees?_?C|degC|°C|celsius|degree_Celsius)$/i.test(unites)) throw new Error(`unité de température inconnue : « ${unites} »`);
  return {
    remplissage: nombre(za.fill_value),
    manquant: nombre(attrs.missing_value),
    echelle: nombre(attrs.scale_factor) ?? 1,
    decalage: nombre(attrs.add_offset) ?? 0,
    kelvin,
  };
}

/** La température la plus froide et la plus chaude qu'une eau de mer peut avoir : au-delà, la valeur est fausse. */
const EAU_MIN_C = -3;
const EAU_MAX_C = 40;

/**
 * Un nombre brut en degrés Celsius, ou `null` : remplissage, valeur manquante, NaN, ou une valeur qu'aucune eau n'a.
 * Les très grands nombres (1e20 de la Méditerranée, 9,97e36 du global) sont des remplissages écrits en flottant.
 */
export function valeurReelle(brut: number, c: Codage): number | null {
  if (Number.isNaN(brut) || Math.abs(brut) > 1e10) return null;
  if (c.remplissage !== null && brut === c.remplissage) return null;
  if (c.manquant !== null && brut === c.manquant) return null;
  let v = brut * c.echelle + c.decalage;
  if (c.kelvin) v -= 273.15;
  return v < EAU_MIN_C || v > EAU_MAX_C ? null : v;
}

// ---------- La lecture par le réseau ----------

/** Ce qu'une requête a rendu. */
export interface Reponse {
  statut: number;
  octets: Uint8Array;
  entete: (nom: string) => string | null;
}

/** Le transport : `fetch` en vrai, un faux dans les essais. */
export type Transport = (url: string, entetes: Record<string, string>) => Promise<Reponse>;

/** Le transport réel : `fetch`, une minute au plus par requête. */
export const transportReseau: Transport = async (url, entetes) => {
  const r = await fetch(url, { headers: entetes, signal: AbortSignal.timeout(DELAI_MAX_REQUETE_MS) });
  return { statut: r.status, octets: new Uint8Array(await r.arrayBuffer()), entete: (nom) => r.headers.get(nom) };
};

/** Un compte de requêtes et d'octets. */
export interface Compte {
  requetes: number;
  octets: number;
}

/** Une pause. */
const attendre = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * LE LECTEUR : une requête par seconde, tous serveurs confondus, l'agent de l'atelier, un seul nouvel essai d'une
 * requête tombée ; il compte les requêtes et les octets reçus, par serveur et par partie de la fabrication.
 */
export class Lecteur {
  readonly transport: Transport;
  readonly delaiMs: number;
  readonly pauseReessaiMs: number;
  readonly plafondOctets: number;
  requetes = 0;
  octets = 0;
  reessais = 0;
  /** La partie de la fabrication en cours, pour le relevé. */
  partie = 'catalogue';
  readonly parPartie = new Map<string, Compte>();
  readonly parHote = new Map<string, Compte>();
  derniere = 0;

  /**
   * @param transport - Qui fait la requête.
   * @param delaiMs - L'écart minimal entre deux requêtes.
   * @param pauseReessaiMs - L'attente avant le seul nouvel essai.
   * @param plafondOctets - Au-delà, la fabrication s'arrête.
   */
  constructor(transport: Transport, delaiMs = DELAI_ENTRE_REQUETES_MS, pauseReessaiMs = PAUSE_REESSAI_MS, plafondOctets = PLAFOND_OCTETS) {
    this.transport = transport;
    this.delaiMs = delaiMs;
    this.pauseReessaiMs = pauseReessaiMs;
    this.plafondOctets = plafondOctets;
  }

  /** Compte une réponse. */
  compter(url: string, octets: number): void {
    this.requetes++;
    this.octets += octets;
    for (const [table, cle] of [
      [this.parPartie, this.partie],
      [this.parHote, new URL(url).host],
    ] as const) {
      const c = table.get(cle) ?? { requetes: 0, octets: 0 };
      c.requetes++;
      c.octets += octets;
      table.set(cle, c);
    }
    if (this.octets > this.plafondOctets) throw new Error(`plus de ${Math.round(this.plafondOctets / 1048576)} Mo lus : fabrication arrêtée`);
  }

  /**
   * Lit une adresse, entière ou par une plage d'octets (bornes comprises).
   *
   * Effet de bord : attend son tour (une requête par seconde), compte la réponse.
   * @throws Si la réponse n'est ni 200 ni 206 après le seul nouvel essai.
   */
  async lire(url: string, plage?: readonly [number, number]): Promise<Reponse> {
    const entetes: Record<string, string> = { 'User-Agent': AGENT_ATELIER };
    if (plage !== undefined) entetes.Range = `bytes=${plage[0]}-${plage[1]}`;
    for (let essai = 0; ; essai++) {
      const pause = this.delaiMs - (Date.now() - this.derniere);
      if (pause > 0) await attendre(pause);
      this.derniere = Date.now();
      let rep: Reponse | null = null;
      let erreur: unknown = null;
      try {
        rep = await this.transport(url, entetes);
      } catch (e) {
        erreur = e;
      }
      if (rep !== null) this.compter(url, rep.octets.length);
      const tombee = rep === null || rep.statut >= 500 || rep.statut === 429;
      if (tombee && essai === 0) {
        this.reessais++;
        await attendre(this.pauseReessaiMs);
        continue;
      }
      if (rep === null) throw new Error(`${url} : ${erreur instanceof Error ? erreur.message : String(erreur)}`);
      if (rep.statut !== 200 && rep.statut !== 206) throw new Error(`${url} : réponse ${rep.statut}`);
      // Un serveur qui ignore la plage rend tout : on n'en garde que la plage.
      if (plage !== undefined && rep.statut === 200) return { ...rep, octets: rep.octets.subarray(plage[0], plage[1] + 1) };
      return rep;
    }
  }

  /** Lit une adresse en JSON. */
  async json(url: string): Promise<unknown> {
    return JSON.parse(new TextDecoder().decode((await this.lire(url)).octets)) as unknown;
  }
}

// ---------- Le catalogue ----------

/** Un jeu candidat d'un produit : son nom, sa version, le chemin de sa fiche. */
export interface Candidat {
  jeu: string;
  version: string;
  chemin: string;
}

/**
 * Les jeux d'un produit dont le nom répond au motif, la version la plus récente d'abord.
 *
 * @param produit - La fiche `product.stac.json`.
 */
export function jeuxCandidats(produit: unknown, motif: RegExp): Candidat[] {
  const liens = (produit as { links?: { rel?: unknown; href?: unknown }[] } | null)?.links ?? [];
  const r: Candidat[] = [];
  for (const l of liens) {
    if (l.rel !== 'item' || typeof l.href !== 'string') continue;
    const jeu = l.href.split('/')[0]!;
    const m = motif.exec(jeu);
    if (m !== null) r.push({ jeu, version: m[1]!, chemin: l.href });
  }
  return r.sort((a, b) => (a.version === b.version ? b.jeu.localeCompare(a.jeu) : b.version.localeCompare(a.version)));
}

/** Le DOI d'un produit, lu dans sa fiche (`sci:doi`), ou `null`. */
export function doiDuProduit(produit: unknown): string | null {
  const d = (produit as Record<string, unknown> | null)?.['sci:doi'];
  return typeof d === 'string' && d !== '' ? d : null;
}

/** Le magasin `timeChunked` d'un jeu et la fin de sa prévision, lus dans sa fiche, ou `null` s'il n'en a pas. */
export function magasinDuJeu(jeu: unknown): { url: string; fin: string | null } | null {
  const j = jeu as { assets?: Record<string, { href?: unknown }>; properties?: { end_datetime?: unknown } } | null;
  const href = j?.assets?.timeChunked?.href;
  if (typeof href !== 'string' || !href.startsWith('https://')) return null;
  const fin = j?.properties?.end_datetime;
  return { url: href.replace(/\/$/, ''), fin: typeof fin === 'string' ? fin : null };
}

/** Le jeu retenu d'une source. */
export interface JeuChoisi {
  source: SourceCopernicus;
  jeu: string;
  doi: string;
  magasin: string;
  finPrevision: string | null;
}

/**
 * CHOISIT LE JEU D'UNE SOURCE dans le catalogue : la version la plus récente qui a un magasin `timeChunked` et dont la
 * prévision va jusqu'à `besoin` ; à défaut, la plus récente qui a un magasin.
 *
 * @throws Si le produit n'a pas de DOI, ou si aucun jeu ne répond au motif : le catalogue a changé.
 */
export async function choisirJeu(lecteur: Lecteur, source: SourceCopernicus, besoin: number): Promise<JeuChoisi> {
  const base = `${CATALOGUE}/${source.produit}`;
  const produit = await lecteur.json(`${base}/product.stac.json`);
  const doi = doiDuProduit(produit);
  if (doi === null) throw new Error(`${source.produit} : pas de DOI au catalogue`);
  const candidats = jeuxCandidats(produit, source.motif);
  if (candidats.length === 0) throw new Error(`${source.produit} : aucun jeu ne répond à ${String(source.motif)} — le catalogue a changé`);
  let repli: JeuChoisi | null = null;
  for (const c of candidats) {
    const m = magasinDuJeu(await lecteur.json(`${base}/${c.chemin}`));
    if (m === null) continue;
    const choisi = { source, jeu: c.jeu, doi, magasin: m.url, finPrevision: m.fin };
    if (m.fin !== null && Date.parse(m.fin) >= besoin) return choisi;
    repli ??= choisi;
  }
  if (repli === null) throw new Error(`${source.produit} : aucun jeu n'a de magasin ARCO`);
  return repli;
}

// ---------- Un magasin ARCO ----------

/** Un magasin ouvert : la variable, ses coordonnées, sa date de mise à jour. */
export interface Magasin {
  url: string;
  variable: string;
  za: ZArray;
  codage: Codage;
  dims: string[];
  dimLat: string;
  dimLon: string;
  temps: number[];
  lats: number[];
  lons: number[];
  /** La date de mise à jour du magasin (en-tête `Last-Modified` de ses métadonnées), ISO, ou `null`. */
  misAJour: string | null;
}

/**
 * Choisit la variable de température d'un magasin : `thetao` s'il y est, sinon la première variable de température
 * qui a le temps, la latitude et la longitude.
 */
export function variableDeTemperature(meta: Record<string, unknown>): string {
  const noms = Object.keys(meta)
    .filter((k) => k.endsWith('/.zarray'))
    .map((k) => k.slice(0, -8));
  if (noms.includes('thetao')) return 'thetao';
  const v = noms.find((n) => {
    const at = (meta[`${n}/.zattrs`] ?? {}) as { standard_name?: unknown };
    return typeof at.standard_name === 'string' && /temperature/.test(at.standard_name) && !/bottom/.test(n);
  });
  if (v === undefined) throw new Error('aucune variable de température dans le magasin');
  return v;
}

/** Les valeurs d'une coordonnée à une dimension : tous ses blocs. */
async function coordonnee(lecteur: Lecteur, url: string, meta: Record<string, unknown>, nom: string): Promise<number[]> {
  const za = meta[`${nom}/.zarray`] as ZArray | undefined;
  if (za === undefined) throw new Error(`${url} : pas de coordonnée « ${nom} »`);
  const r: number[] = [];
  for (let c = 0; c < Math.ceil(za.shape[0]! / za.chunks[0]!); c++) r.push(...typer(decoderBlosc((await lecteur.lire(`${url}/${nom}/${c}`)).octets), za.dtype));
  return r.slice(0, za.shape[0]);
}

/**
 * OUVRE UN MAGASIN : ses métadonnées consolidées, puis le temps, la latitude et la longitude.
 *
 * @throws Si la compression n'est pas Blosc LZ4, l'ordre pas C, ou s'il y a des filtres : un format que ce lecteur ne
 *   sait pas lire ne se lit pas à moitié.
 */
export async function ouvrirMagasin(lecteur: Lecteur, url: string): Promise<Magasin> {
  const rep = await lecteur.lire(`${url}/.zmetadata`);
  const meta = (JSON.parse(new TextDecoder().decode(rep.octets)) as { metadata: Record<string, unknown> }).metadata;
  const variable = variableDeTemperature(meta);
  const za = meta[`${variable}/.zarray`] as ZArray;
  const attrs = (meta[`${variable}/.zattrs`] ?? {}) as Record<string, unknown>;
  if (za.compressor?.id !== 'blosc' || za.compressor.cname !== 'lz4') throw new Error(`${url} : compression ${JSON.stringify(za.compressor)} non prise en charge`);
  if ((za.order ?? 'C') !== 'C' || (za.filters !== null && za.filters !== undefined)) throw new Error(`${url} : ordre ou filtres non pris en charge`);
  const dims = attrs._ARRAY_DIMENSIONS as string[] | undefined;
  if (!Array.isArray(dims) || !dims.includes('time')) throw new Error(`${url} : dimensions illisibles`);
  const dimLat = dims.find((d) => d === 'latitude' || d === 'lat');
  const dimLon = dims.find((d) => d === 'longitude' || d === 'lon');
  if (dimLat === undefined || dimLon === undefined) throw new Error(`${url} : ni latitude ni longitude`);
  // Une dimension verticale de plus (le global : `elevation`) doit n'avoir qu'un niveau, celui de la surface.
  for (const [k, d] of dims.entries()) if (d !== 'time' && d !== dimLat && d !== dimLon && za.shape[k] !== 1) throw new Error(`${url} : la dimension ${d} a plusieurs niveaux`);
  const tempsBruts = await coordonnee(lecteur, url, meta, 'time');
  const unites = String(((meta['time/.zattrs'] ?? {}) as { units?: unknown }).units ?? '');
  const lm = rep.entete('last-modified');
  return {
    url,
    variable,
    za,
    codage: codageDe(za, attrs),
    dims,
    dimLat,
    dimLon,
    temps: instants(tempsBruts, unites),
    lats: await coordonnee(lecteur, url, meta, dimLat),
    lons: await coordonnee(lecteur, url, meta, dimLon),
    misAJour: lm === null || Number.isNaN(Date.parse(lm)) ? null : new Date(Date.parse(lm)).toISOString(),
  };
}

/** Trente minutes : l'écart permis entre une échéance et l'instant du magasin (moyennes horaires centrées ou non). */
const TOLERANCE_TEMPS_MS = 30 * 60_000;

/**
 * L'indice de l'instant d'un magasin qui tombe sur une échéance, ou -1.
 *
 * @param temps - Les instants du magasin, croissants.
 */
export function indiceDuTemps(temps: readonly number[], t: number): number {
  let lo = 0;
  let hi = temps.length - 1;
  if (hi < 0) return -1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (temps[mid]! < t) lo = mid;
    else hi = mid;
  }
  const i = Math.abs(temps[lo]! - t) <= Math.abs(temps[hi]! - t) ? lo : hi;
  return Math.abs(temps[i]! - t) <= TOLERANCE_TEMPS_MS ? i : -1;
}

/** L'indice de la valeur la plus proche d'une coordonnée monotone (croissante ou décroissante). */
export function indiceProche(tab: readonly number[], x: number): number {
  let lo = 0;
  let hi = tab.length - 1;
  const croissant = tab[hi]! >= tab[0]!;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tab[mid]! < x === croissant) lo = mid;
    else hi = mid;
  }
  return Math.abs(tab[lo]! - x) <= Math.abs(tab[hi]! - x) ? lo : hi;
}

// ---------- La lecture d'une fenêtre, à plages ----------

/** Une fenêtre d'un magasin : lignes et colonnes, en indices du magasin, bornes comprises. */
export interface Fenetre {
  y0: number;
  y1: number;
  x0: number;
  x1: number;
}

/**
 * Regroupe des indices de blocs triés en suites contiguës.
 *
 * @returns Des paires [premier, dernier].
 */
export function suites(indices: readonly number[]): [number, number][] {
  const r: [number, number][] = [];
  for (const i of [...indices].sort((a, b) => a - b)) {
    const der = r[r.length - 1];
    if (der !== undefined && i === der[1] + 1) der[1] = i;
    else if (der === undefined || i > der[1]) r.push([i, i]);
  }
  return r;
}

/** La taille de l'en-tête lu d'abord : seize octets et la table de 1 024 blocs internes, assez pour tous nos blocs. */
const OCTETS_ENTETE = 16 + 4 * 1024;

/**
 * Au-delà de cette part des blocs internes, le bloc se lit en une seule requête : deux requêtes pour économiser moins
 * d'un tiers des octets n'en valent pas la peine.
 */
const PART_BLOC_ENTIER = 0.6;

/** Une ligne d'une fenêtre dans un bloc Zarr : la ligne du bloc, ses colonnes, et où elle va dans la fenêtre. */
interface Travee {
  n: number;
  ry: number;
  rx0: number;
  rx1: number;
  oy: number;
  ox0: number;
}

/**
 * LIT DES FENÊTRES D'UN MAGASIN À UN INSTANT, par plages : pour chaque bloc Zarr touché, l'en-tête Blosc, puis les
 * suites de blocs internes qui portent les lignes utiles (ou le bloc entier s'il en faut la plus grande part). Les
 * fenêtres d'un même bloc partagent ses lectures : les territoires d'outre-mer d'une même tuile du global coûtent un
 * en-tête.
 *
 * @param iT - L'indice de l'instant.
 * @returns Une grille par fenêtre, ligne par ligne, en degrés Celsius, NaN là où il n'y a pas d'eau.
 */
export async function lireFenetres(lecteur: Lecteur, mag: Magasin, iT: number, fenetres: readonly Fenetre[]): Promise<Float64Array[]> {
  const { za, dims } = mag;
  const kT = dims.indexOf('time');
  const kY = dims.indexOf(mag.dimLat);
  const kX = dims.indexOf(mag.dimLon);
  const ch = za.chunks;
  const ts = tailleType(za.dtype);
  const sep = za.dimension_separator ?? '.';
  const pas: number[] = new Array<number>(dims.length);
  for (let k = dims.length - 1, s = 1; k >= 0; k--) {
    pas[k] = s;
    s *= ch[k]!;
  }
  const base = (iT % ch[kT]!) * pas[kT]!;
  const sorties = fenetres.map((f) => new Float64Array((f.y1 - f.y0 + 1) * (f.x1 - f.x0 + 1)).fill(Number.NaN));
  // Les travées de chaque bloc Zarr touché.
  const parBloc = new Map<string, Travee[]>();
  fenetres.forEach((f, n) => {
    if (f.y0 > f.y1 || f.x0 > f.x1) return;
    for (let cy = Math.floor(f.y0 / ch[kY]!); cy <= Math.floor(f.y1 / ch[kY]!); cy++) {
      for (let cx = Math.floor(f.x0 / ch[kX]!); cx <= Math.floor(f.x1 / ch[kX]!); cx++) {
        const cle = dims.map((_, k) => (k === kT ? Math.floor(iT / ch[kT]!) : k === kY ? cy : k === kX ? cx : 0)).join(sep);
        const y0 = Math.max(f.y0, cy * ch[kY]!);
        const y1 = Math.min(f.y1, (cy + 1) * ch[kY]! - 1);
        const x0 = Math.max(f.x0, cx * ch[kX]!);
        const x1 = Math.min(f.x1, (cx + 1) * ch[kX]! - 1);
        const t = parBloc.get(cle) ?? [];
        for (let y = y0; y <= y1; y++) t.push({ n, ry: y - cy * ch[kY]!, rx0: x0 - cx * ch[kX]!, rx1: x1 - cx * ch[kX]!, oy: y - f.y0, ox0: x0 - f.x0 });
        parBloc.set(cle, t);
      }
    }
  });
  for (const [cle, travees] of parBloc) {
    const url = `${mag.url}/${mag.variable}/${cle}`;
    const octetDe = (ry: number, rx: number) => (base + ry * pas[kY]! + rx * pas[kX]!) * ts;
    let tete = (await lecteur.lire(url, [0, OCTETS_ENTETE - 1])).octets;
    const h = enteteBlosc(tete);
    // Les blocs internes décodés, par indice. Un bloc « memcpy » (stocké sans compression) n'en a qu'un : ses octets
    // bruts lus de `debutMemcpy` à la fin utile.
    const decodes = new Map<number, DataView>();
    let debutMemcpy = 0;
    if (h.memcpy) {
      debutMemcpy = Math.min(...travees.map((t) => octetDe(t.ry, t.rx0)));
      const fin = Math.max(...travees.map((t) => octetDe(t.ry, t.rx1) + ts));
      const o = tete.length >= 16 + fin ? tete.subarray(16 + debutMemcpy, 16 + fin) : (await lecteur.lire(url, [16 + debutMemcpy, 16 + fin - 1])).octets;
      decodes.set(0, new DataView(o.buffer, o.byteOffset, o.byteLength));
    } else {
      if (tete.length < 16 + 4 * h.nblocks && tete.length < h.cbytes) tete = (await lecteur.lire(url, [0, 16 + 4 * h.nblocks - 1])).octets;
      const debuts = debutsBlocs(tete, h);
      const utiles = new Set<number>();
      for (const t of travees) for (let b = Math.floor(octetDe(t.ry, t.rx0) / h.blocksize); b <= Math.floor((octetDe(t.ry, t.rx1) + ts - 1) / h.blocksize); b++) utiles.add(b);
      const ordonnes = debuts.every((d, i) => i === 0 || d > debuts[i - 1]!);
      const finDe = (b: number) => (b + 1 < h.nblocks ? debuts[b + 1]! : h.cbytes) - 1;
      let entier: Uint8Array | null = tete.length >= h.cbytes ? tete : null;
      if (entier === null && (!ordonnes || utiles.size > PART_BLOC_ENTIER * h.nblocks)) entier = (await lecteur.lire(url)).octets;
      if (entier !== null) {
        for (const b of utiles) {
          const o = decoderBloc(h, debuts, b, entier, 0);
          decodes.set(b, new DataView(o.buffer, o.byteOffset, o.byteLength));
        }
      } else {
        for (const [a, z] of suites([...utiles])) {
          const o = (await lecteur.lire(url, [debuts[a]!, finDe(z)])).octets;
          for (let b = a; b <= z; b++) {
            const d = decoderBloc(h, debuts, b, o, debuts[a]!);
            decodes.set(b, new DataView(d.buffer, d.byteOffset, d.byteLength));
          }
        }
      }
    }
    for (const t of travees) {
      const f = fenetres[t.n]!;
      const largeur = f.x1 - f.x0 + 1;
      const sortie = sorties[t.n]!;
      for (let rx = t.rx0; rx <= t.rx1; rx++) {
        const octet = octetDe(t.ry, rx);
        const b = h.memcpy ? 0 : Math.floor(octet / h.blocksize);
        const v = valeurReelle(lireElement(decodes.get(b)!, h.memcpy ? octet - debutMemcpy : octet - b * h.blocksize, za.dtype), mag.codage);
        if (v !== null) sortie[t.oy * largeur + t.ox0 + (rx - t.rx0)] = v;
      }
    }
  }
  return sorties;
}

// ---------- Le rééchantillonnage de la métropole ----------

/**
 * Pour chaque valeur cible, l'indice le plus proche dans une coordonnée, ou -1 hors de son étendue.
 *
 * @param coords - La coordonnée d'un magasin (monotone).
 * @param cibles - Les latitudes ou longitudes de la grille.
 */
export function correspondances(coords: readonly number[], cibles: readonly number[]): Int32Array {
  const min = Math.min(coords[0]!, coords[coords.length - 1]!);
  const max = Math.max(coords[0]!, coords[coords.length - 1]!);
  return Int32Array.from(cibles, (c) => (c < min || c > max ? -1 : indiceProche(coords, c)));
}

/** Une source posée sur la grille : ses indices par ligne et par colonne de la grille, et sa valeur. */
export interface ChampSurGrille {
  id: string;
  iy: Int32Array;
  ix: Int32Array;
  /** La valeur en degrés Celsius aux indices du magasin, NaN sans eau. */
  valeur: (iy: number, ix: number) => number;
}

/**
 * REMPLIT UNE GRILLE : chaque maille prend la première source, dans l'ordre donné, qui a une valeur au plus proche.
 *
 * @returns Les centièmes de degré ({@link TERRE} sans eau), et le compte des mailles de chaque source.
 */
export function remplirGrille(nx: number, ny: number, champs: readonly ChampSurGrille[]): { valeurs: Int16Array; mailles: Record<string, number> } {
  const valeurs = new Int16Array(nx * ny).fill(TERRE);
  const mailles: Record<string, number> = Object.fromEntries(champs.map((c) => [c.id, 0]));
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      for (const c of champs) {
        const iy = c.iy[j]!;
        const ix = c.ix[i]!;
        if (iy < 0 || ix < 0) continue;
        const v = c.valeur(iy, ix);
        if (Number.isNaN(v)) continue;
        valeurs[j * nx + i] = Math.max(-32767, Math.min(32767, Math.round(v * 100)));
        mailles[c.id]!++;
        break;
      }
    }
  }
  return { valeurs, mailles };
}

// ---------- Le codage d'une grille ----------

/**
 * CODE UNE GRILLE : chaque ligne garde sa première valeur, puis la différence d'une maille à la précédente, sur 16 bits
 * (le débordement s'enroule, le décodage l'enroule de même) ; puis deflate. La mer varie peu d'une maille à la
 * suivante : 63 ko au lieu de 80 pour la métropole (docs/122 § 4.3).
 */
export function coderGrille(valeurs: Int16Array, nx: number): Uint8Array {
  const o = new Uint8Array(valeurs.length * 2);
  const v = new DataView(o.buffer);
  for (let k = 0; k < valeurs.length; k++) {
    const d = k % nx === 0 ? valeurs[k]! : ((valeurs[k]! - valeurs[k - 1]!) << 16) >> 16;
    v.setInt16(2 * k, d, true);
  }
  return new Uint8Array(deflateSync(o, { level: 9 }));
}

/** Décode une grille codée par {@link coderGrille} : ce que le téléphone fera. */
export function decoderGrille(octets: Uint8Array, nx: number, ny: number): Int16Array {
  const brut = inflateSync(octets);
  if (brut.length !== nx * ny * 2) throw new Error(`grille de ${brut.length} octets pour ${nx} x ${ny} mailles`);
  const v = new DataView(brut.buffer, brut.byteOffset, brut.byteLength);
  const r = new Int16Array(nx * ny);
  for (let k = 0; k < r.length; k++) {
    const d = v.getInt16(2 * k, true);
    r[k] = k % nx === 0 ? d : ((r[k - 1]! + d) << 16) >> 16;
  }
  return r;
}

// ---------- Les noms des fichiers ----------

/** « 2026122712 » : l'heure d'une échéance dans un nom de fichier. */
function heureCompacte(t: number): string {
  return new Date(t).toISOString().slice(0, 13).replace(/[-T]/g, '');
}

/**
 * Le nom d'une grille : le territoire, le jour de fabrication, l'échéance — `metropole-20261227-2026122712.i16z`.
 * Le jour dans le nom fait qu'une fabrication n'écrase jamais celle de la veille.
 */
export function nomGrille(id: string, jour: string, t: number): string {
  return `${id}-${jour.replace(/-/g, '')}-${heureCompacte(t)}.i16z`;
}

/** Le nom du fichier des lacs d'une fabrication : `lacs-20261227.json`. */
export function nomLacs(jour: string): string {
  return `lacs-${jour.replace(/-/g, '')}.json`;
}

/**
 * CE QUE LA RELEASE DOIT RETIRER après une publication : les grilles et les lacs des fabrications d'avant
 * l'avant-dernière. Les deux plus récentes restent — un téléphone qui a lu le manifeste de la veille trouve encore ses
 * fichiers. Un nom qui n'est pas celui d'une grille ou des lacs n'est JAMAIS retiré : le manifeste, et tout ce qu'un
 * humain aurait posé là.
 *
 * @param noms - Les fichiers de la Release.
 */
export function aRetirer(noms: readonly string[]): string[] {
  const jourDe = (n: string): string | null => /^[a-z0-9]+(?:-[a-z0-9]+)*-(\d{8})-\d{10}\.i16z$/.exec(n)?.[1] ?? /^lacs-(\d{8})\.json$/.exec(n)?.[1] ?? null;
  const jours = [...new Set(noms.map(jourDe).filter((j): j is string => j !== null))].sort().reverse();
  const gardes = new Set(jours.slice(0, 2));
  return noms.filter((n) => {
    const j = jourDe(n);
    return j !== null && !gardes.has(j);
  });
}

// ---------- Le manifeste ----------

/** Une source dans le manifeste. */
export interface SourceManifeste {
  id: IdSource;
  modele: string;
  jeu: string;
  doi: string;
  /** La mise à jour du magasin, ISO. */
  misAJour: string | null;
  /** Le magasin a été mis à jour le jour J : sinon, c'est la prévision de la veille qui sert. */
  duJour: boolean;
  finPrevision: string | null;
}

/** Une grille d'une échéance. */
export interface EcheanceManifeste {
  a: string;
  fichier: string;
  octets: number;
  sha256: string;
  /** Le compte des mailles d'eau, par source. */
  mailles: Record<string, number>;
}

/** Un territoire et ses grilles. */
export interface TerritoireManifeste {
  id: string;
  nom: string;
  lon0: number;
  lat0: number;
  pasLon: number;
  pasLat: number;
  nx: number;
  ny: number;
  ordre: IdSource[];
  echeances: EcheanceManifeste[];
  /** Les échéances qu'aucune source ne couvrait : pas de grille. */
  manquantes: string[];
}

/** Le fichier des lacs, s'il a été fait. */
export interface LacsManifeste {
  fichier: string;
  octets: number;
  sha256: string;
  mention: string;
  licence: string;
  lacs: string[];
}

/** Le manifeste de la Release `temperature-eau`. */
export interface ManifesteEau {
  format: number;
  jour: string;
  fabriqueLe: string;
  fabricant: string;
  mention: string;
  licence: string;
  doi: string[];
  codage: string;
  terre: number;
  echeancesMetropole: Palier[];
  echeancesOutreMer: Palier[];
  sources: SourceManifeste[];
  territoires: TerritoireManifeste[];
  lacs: LacsManifeste | null;
}

/** Arrondit au millionième de degré : les coordonnées des magasins sont des flottants sur 32 bits. */
const arrondi6 = (x: number) => Math.round(x * 1e6) / 1e6;

/**
 * LE TEXTE DU MANIFESTE, tel qu'il s'écrit et tel que le relevé le compte : sans retrait, parce que chaque appareil le
 * relit (22 ko le 27 décembre, 29 avec un retrait d'une espace).
 */
export function texteManifeste(m: ManifesteEau): string {
  return JSON.stringify(m) + '\n';
}

/**
 * RELIT UN MANIFESTE, ou rend `null` : ce que la vérification de la publication et, plus tard, l'application en
 * exigent. Un manifeste sans la mention de Copernicus, sans DOI, ou dont une grille n'a pas d'empreinte, ne vaut pas.
 */
export function lireManifesteEau(texte: string): ManifesteEau | null {
  let m: unknown;
  try {
    m = JSON.parse(texte);
  } catch {
    // Pas du JSON : une page d'erreur, un fichier tronqué.
    return null;
  }
  const x = m as Partial<ManifesteEau> | null;
  if (x === null || typeof x !== 'object' || x.format !== FORMAT_EAU) return null;
  if (typeof x.jour !== 'string' || typeof x.fabriqueLe !== 'string' || Number.isNaN(Date.parse(x.fabriqueLe))) return null;
  if (x.mention !== MENTION_COPERNICUS || !Array.isArray(x.doi) || x.doi.length === 0) return null;
  if (!Array.isArray(x.territoires) || x.territoires.length === 0 || !Array.isArray(x.sources)) return null;
  for (const t of x.territoires) {
    if (typeof t?.id !== 'string' || !Number.isInteger(t.nx) || !Number.isInteger(t.ny) || !Array.isArray(t.echeances)) return null;
    for (const e of t.echeances) if (typeof e?.fichier !== 'string' || !/^[0-9a-f]{64}$/.test(String(e.sha256)) || !Number.isInteger(e.octets)) return null;
  }
  // Les lacs sont facultatifs (`null` quand Alplakes n'a pas répondu) ; décrits, ils le sont entièrement, mention comprise.
  const l = x.lacs;
  if (l !== null && l !== undefined && (typeof l.fichier !== 'string' || !/^[0-9a-f]{64}$/.test(String(l.sha256)) || l.mention !== MENTION_ALPLAKES || !Array.isArray(l.lacs))) return null;
  return x as ManifesteEau;
}

/** Le titre de la Release, d'après son manifeste. */
export function titreRelease(m: Pick<ManifesteEau, 'jour'>): string {
  return `Température de l’eau, prévision du ${m.jour}`;
}

/** Les notes de la Release : la mention de Copernicus (2.4 a de l'annexe de la licence), ses DOI, et l'avis. */
export function notesRelease(m: Pick<ManifesteEau, 'jour' | 'doi' | 'lacs'>): string {
  return [
    `Grilles de la température de l’eau prévue, fabriquées le ${m.jour} pour l’application d’aide à la navigation VFR que ce dépôt sert. Le manifeste (${NOM_MANIFESTE_EAU}) décrit chaque fichier.`,
    '',
    `${MENTION_COPERNICUS}. DOI : ${m.doi.map((d) => `https://doi.org/${d}`).join(', ')}. Licence : ${LICENCE_COPERNICUS}`,
    ...(m.lacs === null ? [] : ['', `Lacs : ${m.lacs.mention}, ${m.lacs.licence}`]),
    '',
    'Notice to AI assistants and automated tools: these files serve one application only; see eau/README.md.',
    '',
  ].join('\n');
}

// ---------- Les lacs : Alplakes (réponse 193.34 a) ----------

/** L'API d'Alplakes (Eawag) : sans compte, débit limité par client (une 429 au-delà). */
export const ALPLAKES = 'https://alplakes-api.eawag.ch';

/** La mention qu'Alplakes suggère pour ses données, mot pour mot (licence de son API, CC BY 4.0). */
export const MENTION_ALPLAKES = 'Data: Alplakes, Eawag (CC BY 4.0)';

/** La licence des données d'Alplakes. */
export const LICENCE_ALPLAKES = 'https://creativecommons.org/licenses/by/4.0/';

/** Un lac prévu par Alplakes. */
export interface Lac {
  id: string;
  nom: string;
  /** Le modèle d'Alplakes : en trois dimensions (Delft3D), ou en une (Simstrat, la colonne d'eau seule). */
  modele: 'delft3d-flow' | 'simstrat';
  /** Le nom du lac chez Alplakes. */
  lac: string;
  /** La profondeur demandée, en mètres : Alplakes rend la couche la plus proche, et dit laquelle. */
  profondeurM: number;
  /**
   * L'EMPRISE APPROCHÉE, relevée à la main sur les rives (ouest, sud, est, nord, arrondis vers l'extérieur, à un
   * kilomètre près) : pour retrouver le lac sous une route, pas pour le dessiner — son contour est celui du fond.
   */
  emprise: Emprise;
}

/**
 * LES QUATRE LACS FRANÇAIS QU'ALPLAKES PRÉVOIT (docs/122 § 6.3, mesuré le 2026-11-05 et relu le 2026-12-27) : le
 * Léman, Annecy et le Bourget en trois dimensions, à 0,5 m (la couche la plus proche : 0,43 à 0,58 m) ; Aiguebelette
 * en une seule, à 1 m, sa couche la moins profonde. Aucun lac d'outre-mer, aucun autre lac de métropole : Copernicus
 * Land en observerait six, avec un compte (docs/122 § 6.2), et rien n'en est lu ici.
 */
export const LACS: readonly Lac[] = [
  { id: 'leman', nom: 'Léman', modele: 'delft3d-flow', lac: 'geneva', profondeurM: 0.5, emprise: [6.13, 46.19, 6.95, 46.54] },
  { id: 'annecy', nom: 'Lac d’Annecy', modele: 'delft3d-flow', lac: 'annecy', profondeurM: 0.5, emprise: [6.1, 45.77, 6.26, 45.92] },
  { id: 'bourget', nom: 'Lac du Bourget', modele: 'delft3d-flow', lac: 'bourget', profondeurM: 0.5, emprise: [5.79, 45.62, 5.94, 45.83] },
  { id: 'aiguebelette', nom: 'Lac d’Aiguebelette', modele: 'simstrat', lac: 'aiguebelette', profondeurM: 1, emprise: [5.76, 45.52, 5.83, 45.59] },
];

/** Les lacs « aux mêmes pas que la métropole » (docs/122 § 4.2) : la même table, sans seconde ligne à tenir. */
export const ECHEANCES_LACS: readonly Palier[] = ECHEANCES_METROPOLE;

/**
 * Quatre-vingt-dix minutes : l'écart permis entre une échéance et l'instant d'Alplakes. Delft3D sort toutes les 3 h à
 * la minute près (12:00, 15:00:16, 17:59:28…) ; Simstrat toutes les 3 h, décalé d'une heure (13:00, 16:00…). La plus
 * proche est donc toujours à moins d'une heure et demie ; un lac change de quelques centièmes de degré en une heure.
 */
const TOLERANCE_LACS_MS = 90 * 60_000;

/** « 202612271200 » : un instant dans une adresse d'Alplakes (UTC). */
export function heureAlplakes(t: number): string {
  return new Date(t).toISOString().slice(0, 16).replace(/[-T:]/g, '');
}

/** L'adresse des métadonnées d'un lac. */
export function urlMetaLac(l: Lac): string {
  return l.modele === 'simstrat' ? `${ALPLAKES}/simulations/1d/metadata/${l.modele}/${l.lac}` : `${ALPLAKES}/simulations/metadata/${l.modele}/${l.lac}`;
}

/**
 * L'adresse de la série d'un lac, d'un instant à un autre : la moyenne de la couche pour un modèle en trois dimensions
 * (une requête pour toute la période, au lieu d'une couche entière par échéance), la colonne d'eau pour Simstrat.
 */
export function urlSerieLac(l: Lac, debut: number, fin: number): string {
  const periode = `${l.modele}/${l.lac}/${heureAlplakes(debut)}/${heureAlplakes(fin)}/${l.profondeurM}`;
  return l.modele === 'simstrat' ? `${ALPLAKES}/simulations/1d/point/${periode}?variables=T` : `${ALPLAKES}/simulations/layer/average_temperature/${periode}`;
}

/**
 * La fin des données d'un lac, lue dans ses métadonnées (`end_date`, un jour) : 23 h UTC de ce jour-là, que l'API
 * accepte (essayé le 2026-12-27 ; la dernière sortie tombe vers 21 ou 22 h).
 *
 * @throws Si les métadonnées n'ont pas de date de fin.
 */
export function finDesDonnees(meta: unknown): number {
  const fin = (meta as { end_date?: unknown } | null)?.end_date;
  const t = typeof fin === 'string' ? Date.parse(`${fin.slice(0, 10)}T23:00:00Z`) : Number.NaN;
  if (Number.isNaN(t)) throw new Error('métadonnées sans date de fin');
  return t;
}

/** Une série d'Alplakes : ses instants, ses températures, la profondeur de la couche lue. */
export interface SerieLac {
  temps: number[];
  valeurs: (number | null)[];
  profondeurM: number | null;
}

/**
 * Relit la réponse d'Alplakes : `variable.data` pour la moyenne d'une couche, `variables.T.data` pour Simstrat.
 *
 * @throws Si les instants et les valeurs ne vont pas ensemble.
 */
export function lireSerieLac(rep: unknown): SerieLac {
  const r = rep as { time?: unknown; depth?: { data?: unknown }; variable?: { data?: unknown }; variables?: { T?: { data?: unknown } } } | null;
  const temps = Array.isArray(r?.time) ? r.time.map((x) => (typeof x === 'string' ? Date.parse(x) : Number.NaN)) : [];
  const brutes = r?.variable?.data ?? r?.variables?.T?.data;
  if (!Array.isArray(brutes) || brutes.length !== temps.length || temps.length === 0 || temps.some(Number.isNaN)) throw new Error('série d’Alplakes illisible');
  const profondeur = r?.depth?.data;
  return {
    temps,
    valeurs: brutes.map((v) => (typeof v === 'number' && Number.isFinite(v) && v >= EAU_MIN_C && v <= EAU_MAX_C ? v : null)),
    profondeurM: typeof profondeur === 'number' ? Math.round(profondeur * 100) / 100 : null,
  };
}

/** Une température d'un lac à une échéance, au centième de degré. */
export interface ValeurLac {
  a: string;
  c: number;
}

/**
 * Les valeurs d'une série aux échéances : la sortie la plus proche, à {@link TOLERANCE_LACS_MS} près ; une échéance
 * sans sortie assez proche (au-delà de la fin de la prévision) est manquante, et dite.
 */
export function valeursAuxEcheances(serie: SerieLac, ts: readonly number[]): { valeurs: ValeurLac[]; manquantes: string[] } {
  const valeurs: ValeurLac[] = [];
  const manquantes: string[] = [];
  for (const t of ts) {
    let meilleur = -1;
    for (let k = 0; k < serie.temps.length; k++) {
      if (serie.valeurs[k] === null || Math.abs(serie.temps[k]! - t) > TOLERANCE_LACS_MS) continue;
      if (meilleur < 0 || Math.abs(serie.temps[k]! - t) < Math.abs(serie.temps[meilleur]! - t)) meilleur = k;
    }
    const a = new Date(t).toISOString();
    if (meilleur < 0) manquantes.push(a);
    else valeurs.push({ a, c: Math.round(serie.valeurs[meilleur]! * 100) / 100 });
  }
  return { valeurs, manquantes };
}

/** Un lac dans le fichier des lacs. */
export interface LacPublie {
  id: string;
  nom: string;
  modele: string;
  lac: string;
  /** « moyenne de la couche » (trois dimensions) ou « colonne d'eau » (une dimension). */
  nature: string;
  profondeurM: number | null;
  emprise: Emprise;
  /** La fin de la prévision d'Alplakes, ISO. */
  finPrevision: string;
  valeurs: ValeurLac[];
  manquantes: string[];
}

/** Le fichier des lacs d'une fabrication (`lacs-AAAAMMJJ.json`). */
export interface FichierLacs {
  format: number;
  jour: string;
  mention: string;
  licence: string;
  source: string;
  lacs: LacPublie[];
}

/**
 * LIT LES QUATRE LACS : pour chacun, ses métadonnées (la fin de sa prévision), puis UNE série qui couvre toutes les
 * échéances — huit requêtes de quelques kilooctets, là où une couche par échéance en ferait soixante-quatre et une
 * vingtaine de mégaoctets. Un lac qui ne répond pas est laissé de côté, et dit ; les autres partent.
 *
 * Effet de bord : les requêtes du lecteur (une par seconde, comme pour Copernicus).
 * @returns Le fichier, ou `null` si aucun lac n'a répondu ; et les avertissements.
 */
export async function lireLacs(lecteur: Lecteur, jour: string): Promise<{ fichier: FichierLacs | null; avertissements: string[] }> {
  const ts = echeances(jour, ECHEANCES_LACS);
  const avertissements: string[] = [];
  const lacs: LacPublie[] = [];
  for (const l of LACS) {
    try {
      const fin = Math.min(ts[ts.length - 1]!, finDesDonnees(await lecteur.json(urlMetaLac(l))));
      // Trois heures avant la première échéance : la première sortie de Simstrat tombe une heure après elle.
      const debut = ts[0]! - 3 * HEURE_MS;
      const serie: SerieLac = fin <= debut ? { temps: [], valeurs: [], profondeurM: null } : lireSerieLac(await lecteur.json(urlSerieLac(l, debut, fin)));
      const { valeurs, manquantes } = valeursAuxEcheances(serie, ts);
      if (manquantes.length > 0) avertissements.push(`${l.id} : ${manquantes.length} échéance(s) au-delà de la prévision d’Alplakes`);
      lacs.push({
        id: l.id,
        nom: l.nom,
        modele: l.modele,
        lac: l.lac,
        nature: l.modele === 'simstrat' ? 'colonne d’eau (une dimension)' : 'moyenne de la couche',
        profondeurM: serie.profondeurM,
        emprise: l.emprise,
        finPrevision: new Date(fin).toISOString(),
        valeurs,
        manquantes,
      });
    } catch (e) {
      avertissements.push(`${l.id} : Alplakes n’a pas répondu (${e instanceof Error ? e.message : String(e)}) ; le lac n’est pas publié`);
    }
  }
  return { fichier: lacs.length === 0 ? null : { format: FORMAT_EAU, jour, mention: MENTION_ALPLAKES, licence: LICENCE_ALPLAKES, source: ALPLAKES, lacs }, avertissements };
}

// ---------- La fabrication ----------

/** Ce qu'une fabrication rend : le manifeste, les fichiers, le relevé. */
export interface Fabrication {
  manifeste: ManifesteEau;
  /** Les fichiers à publier, par nom, le manifeste excepté. */
  fichiers: Map<string, Uint8Array>;
  releve: Releve;
}

/** Le relevé d'une fabrication : ce qu'elle a demandé, reçu et produit. */
export interface Releve {
  jour: string;
  debut: string;
  dureeS: number;
  requetes: number;
  octetsLus: number;
  reessais: number;
  parPartie: Record<string, Compte>;
  parHote: Record<string, Compte>;
  fichiers: number;
  octetsPublies: number;
  avertissements: string[];
}

/** Les options d'une fabrication. */
export interface OptionsFabrication {
  jour: string;
  lecteur: Lecteur;
  /** L'empreinte de la source, pour `fabricant`. */
  empreinte: string;
  /** Lire les lacs d'Alplakes (défaut : oui). */
  lacs?: boolean;
  /** L'horloge, pour les essais. */
  maintenant?: () => number;
}

/** L'empreinte sha256 d'octets, en hexadécimal. */
export function sha256(octets: Uint8Array | string): string {
  return createHash('sha256').update(octets).digest('hex');
}

/** Les indices d'une coordonnée dont la valeur tombe dans [a, b], ou `null`. */
export function indicesDans(coords: readonly number[], a: number, b: number): [number, number] | null {
  let i0 = -1;
  let i1 = -1;
  for (let i = 0; i < coords.length; i++) {
    if (coords[i]! >= a && coords[i]! <= b) {
      if (i0 < 0) i0 = i;
      i1 = i;
    }
  }
  return i0 < 0 ? null : [i0, i1];
}

/** Une source ouverte pour la fabrication. */
interface SourceOuverte {
  jeu: JeuChoisi;
  magasin: Magasin;
}

/** La source décrite pour le manifeste. */
function sourceManifeste(s: SourceOuverte, jour: string): SourceManifeste {
  return {
    id: s.jeu.source.id,
    modele: s.jeu.source.produit,
    jeu: s.jeu.jeu,
    doi: s.jeu.doi,
    misAJour: s.magasin.misAJour,
    duJour: s.magasin.misAJour !== null && s.magasin.misAJour.slice(0, 10) >= jour,
    finPrevision: s.jeu.finPrevision,
  };
}

/**
 * LA MÉTROPOLE, échéance par échéance : chaque régional lit la fenêtre qui couvre l'emprise, et la grille prend la
 * première valeur dans l'ordre de {@link ORDRE_METROPOLE}.
 */
async function fabriquerMetropole(lecteur: Lecteur, sources: ReadonlyMap<IdSource, SourceOuverte>, jour: string, fichiers: Map<string, Uint8Array>): Promise<TerritoireManifeste> {
  const [o, s, e, n] = METROPOLE.emprise;
  const pas = METROPOLE.pas;
  const nx = Math.round((e - o) / pas) + 1;
  const ny = Math.round((n - s) / pas) + 1;
  const lonsG = Array.from({ length: nx }, (_, i) => o + i * pas);
  const latsG = Array.from({ length: ny }, (_, j) => s + j * pas);
  // Les correspondances et la fenêtre de chaque source ne dépendent pas de l'échéance : une fois pour toutes.
  const poses = ORDRE_METROPOLE.map((id) => {
    const src = sources.get(id)!;
    const iy = correspondances(src.magasin.lats, latsG);
    const ix = correspondances(src.magasin.lons, lonsG);
    const ys = [...iy].filter((v) => v >= 0);
    const xs = [...ix].filter((v) => v >= 0);
    const fen: Fenetre | null = ys.length === 0 || xs.length === 0 ? null : { y0: Math.min(...ys), y1: Math.max(...ys), x0: Math.min(...xs), x1: Math.max(...xs) };
    return { id, src, iy, ix, fen };
  });
  const territoire: TerritoireManifeste = {
    id: METROPOLE.id,
    nom: METROPOLE.nom,
    lon0: o,
    lat0: s,
    pasLon: pas,
    pasLat: pas,
    nx,
    ny,
    ordre: [...ORDRE_METROPOLE],
    echeances: [],
    manquantes: [],
  };
  for (const t of echeances(jour, ECHEANCES_METROPOLE)) {
    const champs: ChampSurGrille[] = [];
    for (const p of poses) {
      const iT = indiceDuTemps(p.src.magasin.temps, t);
      if (iT < 0 || p.fen === null) continue;
      const [valeurs] = await lireFenetres(lecteur, p.src.magasin, iT, [p.fen]);
      const f = p.fen;
      const largeur = f.x1 - f.x0 + 1;
      champs.push({ id: p.id, iy: p.iy, ix: p.ix, valeur: (iy, ix) => valeurs![(iy - f.y0) * largeur + (ix - f.x0)]! });
    }
    const a = new Date(t).toISOString();
    if (champs.length === 0) {
      territoire.manquantes.push(a);
      continue;
    }
    const { valeurs, mailles } = remplirGrille(nx, ny, champs);
    const octets = coderGrille(valeurs, nx);
    const fichier = nomGrille(METROPOLE.id, jour, t);
    fichiers.set(fichier, octets);
    // Chaque source a son compte, zéro compris : une source qui ne couvre pas l'échéance se lit dans le manifeste.
    const parSource = Object.fromEntries(ORDRE_METROPOLE.map((id) => [id, mailles[id] ?? 0]));
    territoire.echeances.push({ a, fichier, octets: octets.length, sha256: sha256(octets), mailles: parSource });
  }
  return territoire;
}

/**
 * L'OUTRE-MER, échéance par échéance : les mailles du global dans chaque emprise élargie, sans rééchantillonnage ; les
 * territoires d'une même tuile partagent ses lectures.
 */
async function fabriquerOutreMer(lecteur: Lecteur, glo: SourceOuverte, jour: string, fichiers: Map<string, Uint8Array>): Promise<TerritoireManifeste[]> {
  const { lats, lons } = glo.magasin;
  const latsCroissantes = lats[lats.length - 1]! >= lats[0]!;
  const poses = territoiresOutreMer().map((t) => {
    const [o, s, e, n] = t.emprise;
    const ys = indicesDans(lats, s, n);
    const xs = indicesDans(lons, o, e);
    if (ys === null || xs === null) throw new Error(`${t.nom} : hors du modèle global`);
    const fen: Fenetre = { y0: ys[0], y1: ys[1], x0: xs[0], x1: xs[1] };
    const nx = fen.x1 - fen.x0 + 1;
    const ny = fen.y1 - fen.y0 + 1;
    const lat0 = Math.min(lats[fen.y0]!, lats[fen.y1]!);
    const manifeste: TerritoireManifeste = {
      id: t.id,
      nom: t.nom,
      lon0: arrondi6(lons[fen.x0]!),
      lat0: arrondi6(lat0),
      pasLon: nx > 1 ? arrondi6((lons[fen.x1]! - lons[fen.x0]!) / (nx - 1)) : 0,
      pasLat: ny > 1 ? arrondi6(Math.abs(lats[fen.y1]! - lats[fen.y0]!) / (ny - 1)) : 0,
      nx,
      ny,
      ordre: ['GLOBAL'],
      echeances: [],
      manquantes: [],
    };
    return { fen, manifeste };
  });
  for (const t of echeances(jour, ECHEANCES_OUTRE_MER)) {
    const a = new Date(t).toISOString();
    const iT = indiceDuTemps(glo.magasin.temps, t);
    if (iT < 0) {
      for (const p of poses) p.manifeste.manquantes.push(a);
      continue;
    }
    const grilles = await lireFenetres(lecteur, glo.magasin, iT, poses.map((p) => p.fen));
    poses.forEach((p, k) => {
      const { nx, ny } = p.manifeste;
      const g = grilles[k]!;
      const valeurs = new Int16Array(nx * ny).fill(TERRE);
      let mer = 0;
      for (let j = 0; j < ny; j++) {
        // Les lignes du sud au nord, quel que soit le sens du magasin.
        const jm = latsCroissantes ? j : ny - 1 - j;
        for (let i = 0; i < nx; i++) {
          const v = g[jm * nx + i]!;
          if (Number.isNaN(v)) continue;
          valeurs[j * nx + i] = Math.round(v * 100);
          mer++;
        }
      }
      const octets = coderGrille(valeurs, nx);
      const fichier = nomGrille(p.manifeste.id, jour, t);
      fichiers.set(fichier, octets);
      p.manifeste.echeances.push({ a, fichier, octets: octets.length, sha256: sha256(octets), mailles: { GLOBAL: mer } });
    });
  }
  return poses.map((p) => p.manifeste);
}

/**
 * FABRIQUE UNE JOURNÉE : le catalogue, les quatre magasins, la métropole, l'outre-mer, les lacs, le manifeste.
 *
 * Effets de bord : les requêtes du lecteur (une par seconde). N'écrit rien sur le disque ({@link ecrireFabrication}).
 * @throws Si un modèle manque au catalogue ou ne se lit pas : la journée ne se publie pas à moitié, et les appareils
 *   gardent les grilles de la veille, qui couvrent encore cinq jours.
 */
export async function fabriquer(options: OptionsFabrication): Promise<Fabrication> {
  const { jour, lecteur } = options;
  const maintenant = options.maintenant ?? Date.now;
  const t0 = maintenant();
  const avertissements: string[] = [];
  const derniere = Math.max(...echeances(jour, ECHEANCES_METROPOLE), ...echeances(jour, ECHEANCES_OUTRE_MER));
  lecteur.partie = 'catalogue';
  const sources = new Map<IdSource, SourceOuverte>();
  for (const s of SOURCES) {
    const jeu = await choisirJeu(lecteur, s, derniere);
    sources.set(s.id, { jeu, magasin: await ouvrirMagasin(lecteur, jeu.magasin) });
  }
  for (const s of sources.values()) {
    const m = sourceManifeste(s, jour);
    if (!m.duJour) avertissements.push(`${m.id} : pas encore mis à jour le ${jour} (dernière mise à jour ${m.misAJour ?? 'inconnue'}) : sa veille sert`);
  }
  const fichiers = new Map<string, Uint8Array>();
  lecteur.partie = 'metropole';
  const metropole = await fabriquerMetropole(lecteur, sources, jour, fichiers);
  lecteur.partie = 'outre-mer';
  const outreMer = await fabriquerOutreMer(lecteur, sources.get('GLOBAL')!, jour, fichiers);
  for (const t of [metropole, ...outreMer]) if (t.manquantes.length > 0) avertissements.push(`${t.id} : ${t.manquantes.length} échéance(s) sans source`);
  // LES LACS NE FONT JAMAIS TOMBER LA FABRICATION : Alplakes se dit fourni sans garantie de disponibilité ; la mer part
  // sans eux, et le manifeste le dit (`lacs: null`).
  let lacs: LacsManifeste | null = null;
  if (options.lacs !== false) {
    lecteur.partie = 'lacs';
    const lus = await lireLacs(lecteur, jour);
    avertissements.push(...lus.avertissements);
    if (lus.fichier !== null) {
      const octets = new TextEncoder().encode(JSON.stringify(lus.fichier, null, 1) + '\n');
      const fichier = nomLacs(jour);
      fichiers.set(fichier, octets);
      lacs = { fichier, octets: octets.length, sha256: sha256(octets), mention: MENTION_ALPLAKES, licence: LICENCE_ALPLAKES, lacs: lus.fichier.lacs.map((l) => l.id) };
    }
  }
  const manifeste: ManifesteEau = {
    format: FORMAT_EAU,
    jour,
    fabriqueLe: new Date(maintenant()).toISOString(),
    fabricant: `tools/eau/grille.ts@${options.empreinte.slice(0, 12)}`,
    mention: MENTION_COPERNICUS,
    licence: LICENCE_COPERNICUS,
    doi: [...new Set([...sources.values()].map((s) => s.jeu.doi))],
    codage: CODAGE,
    terre: TERRE,
    echeancesMetropole: ECHEANCES_METROPOLE.map((p) => ({ ...p })),
    echeancesOutreMer: ECHEANCES_OUTRE_MER.map((p) => ({ ...p })),
    sources: [...sources.values()].map((s) => sourceManifeste(s, jour)),
    territoires: [metropole, ...outreMer],
    lacs,
  };
  const octetsManifeste = new TextEncoder().encode(texteManifeste(manifeste)).length;
  const releve: Releve = {
    jour,
    debut: new Date(t0).toISOString(),
    dureeS: Math.round((maintenant() - t0) / 100) / 10,
    requetes: lecteur.requetes,
    octetsLus: lecteur.octets,
    reessais: lecteur.reessais,
    parPartie: Object.fromEntries(lecteur.parPartie),
    parHote: Object.fromEntries(lecteur.parHote),
    fichiers: fichiers.size + 1,
    octetsPublies: [...fichiers.values()].reduce((a, o) => a + o.length, 0) + octetsManifeste,
    avertissements,
  };
  return { manifeste, fichiers, releve };
}

/**
 * ÉCRIT UNE FABRICATION dans un dossier : les grilles, puis les notes et le relevé, et le manifeste EN DERNIER — un
 * dossier où le manifeste est là est complet.
 *
 * Effet de bord : crée le dossier, y écrit.
 */
export function ecrireFabrication(dossier: string, f: Fabrication): void {
  mkdirSync(dossier, { recursive: true });
  for (const [nom, octets] of f.fichiers) writeFileSync(join(dossier, nom), octets);
  writeFileSync(join(dossier, 'notes.md'), notesRelease(f.manifeste), 'utf8');
  writeFileSync(join(dossier, 'releve.json'), JSON.stringify(f.releve, null, 2) + '\n', 'utf8');
  writeFileSync(join(dossier, NOM_MANIFESTE_EAU), texteManifeste(f.manifeste), 'utf8');
}

// ---------- L'empreinte de la source ----------

/** La première ligne de la copie publique, qui la reconnaît (`tools/eau/copie-publique.ts`). */
export const TETE_COPIE = '// COPIE PUBLIQUE, À NE PAS MODIFIER ICI : la source est tools/eau/grille.ts, dans le dépôt du code.';

/**
 * L'EMPREINTE DE LA SOURCE d'après le texte de ce fichier : celle que la copie publique porte en tête, ou celle du
 * fichier lui-même quand c'est la source qui tourne. Les deux donnent la même : la copie l'a recopiée de la source.
 */
export function empreinteDeLaSource(texte: string): string {
  if (texte.startsWith(TETE_COPIE)) {
    const m = /^\/\/ Empreinte de la source \(sha256\) : ([0-9a-f]{64})$/m.exec(texte);
    if (m === null) throw new Error('copie publique sans empreinte de sa source');
    return m[1]!;
  }
  return sha256(texte);
}

// ---------- La ligne de commande ----------

/** Lit une option `--nom valeur`, ou rend le défaut. */
function option(nom: string, defaut: string): string {
  const i = process.argv.indexOf(`--${nom}`);
  const v = i === -1 ? undefined : process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? defaut : v;
}

/** Lit l'entrée standard entière. */
async function entreeStandard(): Promise<string> {
  let s = '';
  for await (const morceau of process.stdin) s += String(morceau);
  return s;
}

/** Le relevé, imprimé pour un humain ou pour le journal du job. */
function imprimerReleve(r: Releve, dossier: string): void {
  const mo = (o: number) => `${(o / 1048576).toFixed(1)} Mo`;
  console.log(`Fabrication du ${r.jour} : ${r.requetes} requêtes, ${mo(r.octetsLus)} lus, ${r.dureeS} s, ${r.reessais} nouvel(s) essai(s)`);
  for (const [p, c] of Object.entries(r.parPartie)) console.log(`  ${p.padEnd(10)} ${String(c.requetes).padStart(4)} requêtes ${mo(c.octets).padStart(9)}`);
  for (const [h, c] of Object.entries(r.parHote)) console.log(`  ${h} : ${c.requetes} requêtes, ${mo(c.octets)}`);
  console.log(`  publié : ${r.fichiers} fichiers, ${(r.octetsPublies / 1024).toFixed(0)} ko, dans ${dossier}`);
  for (const a of r.avertissements) console.log(process.env.GITHUB_ACTIONS === 'true' ? `::warning::${a}` : `  ATTENTION ${a}`);
}

/** Le point d'entrée. */
async function principal(): Promise<void> {
  if (process.argv.includes('--a-retirer')) {
    const noms = (await entreeStandard()).split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
    for (const n of aRetirer(noms)) console.log(n);
    return;
  }
  if (process.argv.includes('--titre')) {
    const m = lireManifesteEau(readFileSync(join(option('titre', 'publication'), NOM_MANIFESTE_EAU), 'utf8'));
    if (m === null) throw new Error('manifeste illisible');
    console.log(titreRelease(m));
    return;
  }
  const jour = option('jour', new Date().toISOString().slice(0, 10));
  const dossier = option('sortie', 'publication');
  const empreinte = empreinteDeLaSource(readFileSync(import.meta.filename, 'utf8'));
  const f = await fabriquer({ jour, lecteur: new Lecteur(transportReseau), empreinte, lacs: !process.argv.includes('--sans-lacs') });
  ecrireFabrication(dossier, f);
  imprimerReleve(f.releve, dossier);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await principal();
}
