/**
 * Downloads PMD SpriteCollab sprites (https://sprites.pmdcollab.org) for the species we use,
 * and writes a compact manifest.json per species so the game never has to parse XML.
 *
 * Sprites are CC BY-NC 4.0: credits are collected into public/sprites/CREDITS.md.
 *
 * Usage: node scripts/fetch-sprites.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const REPO = 'https://raw.githubusercontent.com/PMDCollab/SpriteCollab/master';
const BASE = `${REPO}/sprite`;
const PORTRAITS = `${REPO}/portrait`;
const OUT = new URL('../public/sprites/', import.meta.url).pathname;

/** species id used in game -> national dex number (SpriteCollab folder). */
const SPECIES = {
  bulbasaur: '0001',
  charmander: '0004',
  squirtle: '0007',
  spearow: '0021',
  geodude: '0074',
  rattata: '0019',
  ekans: '0023',
  machop: '0066',
  pikachu: '0025',
  growlithe: '0058',
  poliwag: '0060',
  cubone: '0104',
  abra: '0063',
  kadabra: '0064',
  alakazam: '0065',
  eevee: '0133',
  machoke: '0067',
  machamp: '0068',
  charmeleon: '0005',
  charizard: '0006',
  arcanine: '0059',
  wartortle: '0008',
  blastoise: '0009',
  raichu: '0026',
  poliwhirl: '0061',
  poliwrath: '0062',
  marowak: '0105',
  ivysaur: '0002',
  venusaur: '0003',
  vaporeon: '0134',
  jolteon: '0135',
  flareon: '0136',
  oddish: '0043',
  paras: '0046',
  zubat: '0041',
  mankey: '0056',
  magnemite: '0081',
  voltorb: '0100',
  golem: '0076',
  gyarados: '0130',
  mewtwo: '0150',
  magikarp: '0129',
  jigglypuff: '0039',
  slowpoke: '0079',
  chansey: '0113',
  psyduck: '0054',
  sentret: '0161',
  furret: '0162',
  hoothoot: '0163',
  noctowl: '0164',
  ledyba: '0165',
  ledian: '0166',
  spinarak: '0167',
  ariados: '0168',
  mareep: '0179',
  flaaffy: '0180',
  ampharos: '0181',
  wooper: '0194',
  quagsire: '0195',
  pineco: '0204',
  forretress: '0205',
  teddiursa: '0216',
  ursaring: '0217',
  slugma: '0218',
  magcargo: '0219',
  houndour: '0228',
  houndoom: '0229',
  larvitar: '0246',
  pupitar: '0247',
  tyranitar: '0248',
  'ho-oh': '0250',
  raticate: '0020',
  fearow: '0022',
  arbok: '0024',
  graveler: '0075',
  gloom: '0044',
  parasect: '0047',
  golbat: '0042',
  primeape: '0057',
  magneton: '0082',
  electrode: '0101',
  dratini: '0147',
  dragonair: '0148',
  dragonite: '0149',
};

const WANTED_ANIMS = ['Idle', 'Walk', 'Attack', 'Hurt', 'Faint'];

async function fetchOk(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

function tag(xml, name) {
  return xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];
}

function parseAnimData(xml) {
  const anims = {};
  for (const [, body] of xml.matchAll(/<Anim>([\s\S]*?)<\/Anim>/g)) {
    const name = tag(body, 'Name');
    anims[name] = {
      copyOf: tag(body, 'CopyOf'),
      frameWidth: Number(tag(body, 'FrameWidth')),
      frameHeight: Number(tag(body, 'FrameHeight')),
      durations: [...body.matchAll(/<Duration>(\d+)<\/Duration>/g)].map((m) => Number(m[1])),
    };
  }
  return { shadowSize: Number(tag(xml, 'ShadowSize') ?? 1), anims };
}

/** Reads width/height from the PNG IHDR chunk. */
function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Minimal PNG decoder (8-bit RGBA or palette) returning a pixel alpha getter. */
function decodePngAlpha(buf) {
  const { width, height } = pngSize(buf);
  const colorType = buf[25];
  if (buf[24] !== 8 || (colorType !== 6 && colorType !== 3)) throw new Error('Unsupported PNG format');
  const chunks = [];
  let trns = null;
  for (let off = 8; off < buf.length; ) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IDAT') chunks.push(data);
    if (type === 'tRNS') trns = data;
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const bpp = colorType === 6 ? 4 : 1;
  const stride = width * bpp;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const cur = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      const paeth = () => {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      };
      const pred = [0, a, b, (a + b) >> 1, paeth()][filter];
      px[y * stride + x] = (cur + pred) & 0xff;
    }
  }
  return (x, y) =>
    colorType === 6 ? px[(y * width + x) * 4 + 3] : (trns?.[px[y * width + x]] ?? 255);
}

/**
 * The Shadow sheet marks where the Pokémon touches the ground. Returns the vertical
 * offset (px) of that point from the frame center, measured on the first frame.
 */
function groundOffset(shadowPng, frameWidth, frameHeight) {
  const alpha = decodePngAlpha(shadowPng);
  let minY = Infinity, maxY = -Infinity;
  for (let y = 0; y < frameHeight; y++) {
    for (let x = 0; x < frameWidth; x++) {
      if (alpha(x, y) > 0) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    }
  }
  if (minY === Infinity) return 0;
  return Math.round((minY + maxY) / 2 - frameHeight / 2);
}

/**
 * Highest opaque pixel over every frame of the sheet, returned relative to the ground point
 * (negative = above the feet). Used to place UI such as health bars above the head.
 */
function headOffset(animPng, frameHeight, groundY) {
  const alpha = decodePngAlpha(animPng);
  const { width, height } = pngSize(animPng);
  let top = frameHeight;
  for (let y = 0; y < height; y++) {
    const rowInFrame = y % frameHeight;
    if (rowInFrame >= top) continue;
    for (let x = 0; x < width; x++) {
      if (alpha(x, y) > 0) {
        top = rowInFrame;
        break;
      }
    }
  }
  return top - (frameHeight / 2 + groundY);
}

/** Authors of the files currently in use (status CUR), optionally only those covering `part`. */
function currentAuthors(creditsTxt, part) {
  const lines = creditsTxt.trim().split('\n').map((l) => l.split('\t'));
  const current = lines.filter((c) => c[2] === 'CUR' && (!part || (c[4] ?? '').split(',').includes(part)));
  return [...new Set(current.map((c) => c[1]).filter(Boolean))];
}

const credits = [];

for (const [species, dex] of Object.entries(SPECIES)) {
  const dir = join(OUT, species);
  await mkdir(dir, { recursive: true });
  const xml = await (await fetchOk(`${BASE}/${dex}/AnimData.xml`)).text();
  const data = parseAnimData(xml);
  const manifest = { dex, shadowSize: data.shadowSize, anims: {} };

  for (const wanted of WANTED_ANIMS) {
    let source = wanted;
    while (data.anims[source]?.copyOf) source = data.anims[source].copyOf;
    const anim = data.anims[source];
    if (!anim) {
      console.warn(`  ${species}: no ${wanted} animation, skipped`);
      continue;
    }
    const png = Buffer.from(await (await fetchOk(`${BASE}/${dex}/${source}-Anim.png`)).arrayBuffer());
    await writeFile(join(dir, `${source}-Anim.png`), png);
    const { width, height } = pngSize(png);
    const shadow = Buffer.from(await (await fetchOk(`${BASE}/${dex}/${source}-Shadow.png`)).arrayBuffer());
    manifest.anims[wanted] = {
      file: `${source}-Anim.png`,
      frameWidth: anim.frameWidth,
      frameHeight: anim.frameHeight,
      groundY: groundOffset(shadow, anim.frameWidth, anim.frameHeight),
      headY: 0,
      columns: width / anim.frameWidth,
      rows: height / anim.frameHeight,
      durations: anim.durations,
    };
    manifest.anims[wanted].headY = headOffset(png, anim.frameHeight, manifest.anims[wanted].groundY);
  }

  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // 40x40 face portrait for the HUD.
  const portrait = Buffer.from(await (await fetchOk(`${PORTRAITS}/${dex}/Normal.png`)).arrayBuffer());
  await writeFile(join(dir, 'portrait.png'), portrait);

  const spriteAuthors = currentAuthors(await (await fetchOk(`${BASE}/${dex}/credits.txt`)).text());
  const portraitAuthors = currentAuthors(await (await fetchOk(`${PORTRAITS}/${dex}/credits.txt`)).text(), 'Normal');
  credits.push(`- **${species}** (#${dex}): sprites ${spriteAuthors.join(', ')} · portrait ${portraitAuthors.join(', ')}`);
  console.log(`${species}: ${Object.keys(manifest.anims).join(', ')}`);
}

await writeFile(
  join(OUT, 'CREDITS.md'),
  [
    '# Sprite credits',
    '',
    'Pokémon sprites from [PMD SpriteCollab](https://sprites.pmdcollab.org),',
    'licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).',
    '"CHUNSOFT" marks official sprites from the Pokémon Mystery Dungeon games.',
    '',
    ...credits,
    '',
  ].join('\n'),
);
