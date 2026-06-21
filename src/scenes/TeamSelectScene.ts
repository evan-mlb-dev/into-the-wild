import Phaser from 'phaser';
import {
  ARCHETYPES,
  createDemoState,
  DEFAULT_PC,
  generateMission,
  levelOf,
  missionOptions,
  type RunNode,
  matchup,
  trustLabel,
  memberMaxHp,
  SQUAD_SIZE,
  speciesOf,
  type BoxEntry,
  type GameState,
  type MatchupRating,
  type Unit,
} from '../engine';
import { portraitKey } from '../render/pmdSprites';
import { Button } from '../ui/Button';
import { displayName, drawTypeBadge } from '../ui/format';
import { drawPanel } from '../ui/panel';
import { textStyle } from '../ui/text';
import { UnitInfo } from '../ui/UnitInfo';
import { fitCameraToWindow, GAME_HEIGHT, GAME_WIDTH } from './camera';
import { getLastTeam, getRun, NODE_LABEL, setLastTeam } from './runStore';

/**
 * Data passed between the team screen and the battle. With a run `node`, the mission comes from
 * that node (difficulty, elite, boss) and the PC from the run; otherwise `seed` picks a quick
 * battle (`null` is the handmade demo mission).
 */
export interface BattleSetup {
  readonly seed: number | null;
  readonly squad: readonly BoxEntry[];
  readonly node?: RunNode;
}

const BOX = { x: 8, y: 28, cols: 4, cardW: 54, cardH: 46, gap: 4, header: 10 };
const TEAM = { x: 246, y: 214, slotW: 54, slotH: 76, gap: 4 };
const ENEMY = { x: 426, y: 30, w: 206, h: 278 };
const DETAIL_X = 246;

/** Mission for a setup: from the run node if any, else a quick battle. */
export function missionFor(scene: Phaser.Scene, setup: Partial<BattleSetup>, squad?: readonly BoxEntry[]): GameState {
  const run = getRun(scene);
  if (setup.node && run) return generateMission(setup.node.seed, squad, missionOptions(run, setup.node));
  const seed = setup.seed ?? null;
  return seed === null ? createDemoState(squad) : generateMission(seed, squad);
}

const RATING_STYLE: Record<MatchupRating, { color: number; mark: string; label: string }> = {
  strong: { color: 0x5fd34a, mark: '▲', label: 'strong' },
  neutral: { color: 0x6c7484, mark: '•', label: 'neutral' },
  weak: { color: 0xe0a030, mark: '▼', label: 'weak' },
  none: { color: 0xe0574a, mark: '✕', label: 'no effect' },
};

const asUnit = (entry: BoxEntry, id: string): Unit => {
  const def = speciesOf(entry.species);
  const hp = memberMaxHp(entry);
  return { id, species: entry.species, side: 'player', pos: { x: 0, y: 0 }, hp, maxHp: hp, movement: def.movement, xp: entry.xp };
};

/**
 * Pre-battle screen: pick 3 Pokémon from the PC box while previewing the wild Pokémon of
 * the area (on the field and arriving later), with type matchups against the chosen team.
 */
export class TeamSelectScene extends Phaser.Scene {
  private seed: number | null = null;
  private node: RunNode | undefined;
  private pc: readonly BoxEntry[] = DEFAULT_PC;
  private mission!: GameState;
  private team: BoxEntry[] = [];
  private hovered: BoxEntry | null = null;
  private boxLayer!: Phaser.GameObjects.Container;
  private teamLayer!: Phaser.GameObjects.Container;
  private enemyLayer!: Phaser.GameObjects.Container;
  private detail!: UnitInfo;
  private startButton!: Button;
  private coverage!: Phaser.GameObjects.Text;

  constructor() {
    super('team');
  }

  create(data?: Partial<BattleSetup>): void {
    this.seed = data?.seed ?? null;
    this.node = data?.node;
    const run = getRun(this);
    this.pc = this.node && run ? run.pc : DEFAULT_PC;
    // Same seed => same map and enemies whatever the squad: preview with the default squad.
    this.mission = missionFor(this, data ?? {});
    const preselect = data?.squad ?? getLastTeam(this) ?? this.pc.slice(0, SQUAD_SIZE);
    this.team = preselect
      .map((m) => this.pc.find((e) => e.species === m.species))
      .filter((e): e is BoxEntry => e !== undefined)
      .slice(0, SQUAD_SIZE);
    this.hovered = null;
    fitCameraToWindow(this);

    this.add.text(8, 8, 'PC BOX', textStyle(12, '#e6ebf2', { fontStyle: 'bold' }));
    this.add.text(62, 11, `Choose ${SQUAD_SIZE} Pokémon for this battle`, textStyle(8, '#8a95a8'));
    this.add.text(TEAM.x, TEAM.y - 14, 'YOUR TEAM', textStyle(8, '#c8cdd8', { fontStyle: 'bold' }));
    this.coverage = this.add.text(TEAM.x, TEAM.y + TEAM.slotH + 4, '', textStyle(6.5, '#8a95a8', { wordWrap: { width: 172 } }));

    this.boxLayer = this.add.container();
    this.teamLayer = this.add.container();
    this.enemyLayer = this.add.container();
    this.detail = new UnitInfo(this, DETAIL_X + 170, 300);

    this.drawMissionBar();
    this.redraw();
  }

  // ---------------------------------------------------------------- state

  private inTeam(entry: BoxEntry): boolean {
    return this.team.some((t) => t.species === entry.species);
  }

  private toggle(entry: BoxEntry): void {
    if (this.inTeam(entry)) this.team = this.team.filter((t) => t.species !== entry.species);
    else if (this.team.length < SQUAD_SIZE) this.team = [...this.team, entry];
    this.redraw();
  }

  private hover(entry: BoxEntry | null): void {
    this.hovered = entry;
    this.drawDetail();
    this.drawEnemies();
  }

  private redraw(): void {
    this.drawBox();
    this.drawTeam();
    this.drawDetail();
    this.drawEnemies();
    this.startButton.setEnabled(this.team.length === SQUAD_SIZE);
    const roles = this.team.map((t) => ARCHETYPES[speciesOf(t.species).archetype].name);
    const missing = this.team.length < SQUAD_SIZE ? ` · ${SQUAD_SIZE - this.team.length} slot(s) left` : '';
    const dupes = new Set(roles).size < roles.length ? ' · tip: mixing archetypes covers more situations' : '';
    this.coverage.setText(`Roles: ${roles.join(', ') || '—'}${missing}${dupes}`);
  }

  // ---------------------------------------------------------------- PC box

  /** PC box grouped by archetype: one labelled row per archetype, in the archetype order. */
  private drawBox(): void {
    this.boxLayer.removeAll(true);
    let y = BOX.y;
    for (const archetype of Object.keys(ARCHETYPES) as (keyof typeof ARCHETYPES)[]) {
      const members = this.pc.filter((e) => speciesOf(e.species).archetype === archetype);
      if (members.length === 0) continue;
      this.boxLayer.add(
        this.add.text(BOX.x, y, ARCHETYPES[archetype].name.toUpperCase(), textStyle(6.5, '#c79bff', { fontStyle: 'bold' })),
      );
      y += BOX.header;
      members.forEach((entry, i) => {
        const x = BOX.x + (i % BOX.cols) * (BOX.cardW + BOX.gap);
        const cy = y + Math.floor(i / BOX.cols) * (BOX.cardH + BOX.gap);
        this.boxCard(entry, x, cy);
      });
      y += Math.ceil(members.length / BOX.cols) * (BOX.cardH + BOX.gap) + 2;
    }
  }

  private boxCard(entry: BoxEntry, x: number, y: number): void {
    const picked = this.inTeam(entry);
    const full = !picked && this.team.length >= SQUAD_SIZE;
    // The row header already names the archetype.
    const card = this.speciesCard(entry, x, y, BOX.cardW, BOX.cardH, picked ? 0xffe066 : 0x46546e, false);
    if (picked) card.push(this.add.text(x + BOX.cardW - 2, y + 2, '✓', textStyle(8, '#ffe066', { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 2 })).setOrigin(1, 0));
    if (full) for (const o of card) (o as unknown as Phaser.GameObjects.Components.Alpha).setAlpha?.(0.45);
    const zone = this.add.zone(x, y, BOX.cardW, BOX.cardH).setOrigin(0).setInteractive({ useHandCursor: !full || picked });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => this.hover(entry));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.hover(null));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.toggle(entry));
    this.boxLayer.add([...card, zone]);
  }


  /** Card with portrait, name and archetype; returns its objects. */
  private speciesCard(
    entry: BoxEntry,
    x: number,
    y: number,
    w: number,
    h: number,
    border: number,
    showArchetype = true,
  ): Phaser.GameObjects.GameObject[] {
    const def = speciesOf(entry.species);
    const g = this.add.graphics();
    drawPanel(g, x, y, w, h, border);
    const size = Math.min(40, w - 14, h - 15);
    g.fillStyle(0x0b0d12).fillRect(x + w / 2 - size / 2 - 1, y + 3, size + 2, size + 2);
    const portrait = this.add.image(x + w / 2, y + 4, portraitKey(entry.species)).setOrigin(0.5, 0).setDisplaySize(size, size);
    const name = this.add
      .text(x + w / 2, y + size + 5, displayName(entry.species), textStyle(6.5, '#e6ebf2', { fontStyle: 'bold' }))
      .setOrigin(0.5, 0);
    const arch = this.add
      .text(x + 2, y + 2, ARCHETYPES[def.archetype].name.toUpperCase(), textStyle(5, '#c79bff', { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 2 }))
      .setOrigin(0, 0);
    const level = this.add
      .text(x + w - 2, y + size - 4, `Lv${levelOf(entry.xp)}`, textStyle(5.5, '#ffe066', { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 2 }))
      .setOrigin(1, 0);
    if (!showArchetype) arch.destroy();
    return showArchetype ? [g, portrait, name, arch, level] : [g, portrait, name, level];
  }

  // ---------------------------------------------------------------- team slots

  private drawTeam(): void {
    this.teamLayer.removeAll(true);
    for (let i = 0; i < SQUAD_SIZE; i++) {
      const x = TEAM.x + i * (TEAM.slotW + TEAM.gap);
      const y = TEAM.y;
      const entry = this.team[i];
      if (!entry) {
        const g = this.add.graphics();
        drawPanel(g, x, y, TEAM.slotW, TEAM.slotH, 0x2a3242, 0x10141c);
        const t = this.add.text(x + TEAM.slotW / 2, y + TEAM.slotH / 2, `SLOT ${i + 1}\nempty`, textStyle(7, '#5c6578', { align: 'center' })).setOrigin(0.5);
        this.teamLayer.add([g, t]);
        continue;
      }
      const card = this.speciesCard(entry, x, y, TEAM.slotW, TEAM.slotH, 0x6fb7ff);
      // Type badges centered under the name (local coordinates, then scaled down).
      const types = this.add.container(x + TEAM.slotW / 2, y + 63).setScale(0.85);
      let bx = 0;
      for (const type of speciesOf(entry.species).types) bx += drawTypeBadge(this, types, bx, 0, type);
      for (const o of types.list) (o as unknown as Phaser.GameObjects.Components.Transform).x -= (bx - 3) / 2;
      const zone = this.add.zone(x, y, TEAM.slotW, TEAM.slotH).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => this.hover(entry));
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.hover(null));
      zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.toggle(entry));
      this.teamLayer.add([...card, types, zone]);
    }
  }

  // ---------------------------------------------------------------- details

  private drawDetail(): void {
    const entry = this.hovered ?? this.team[this.team.length - 1] ?? null;
    this.detail.show(entry ? asUnit(entry, `pc-${entry.species}`) : null, entry ? (this.inTeam(entry) ? 'In your team · click to remove' : 'Click to add to your team') : undefined);
    this.detail.setY(BOX.y);
  }

  // ---------------------------------------------------------------- enemy preview

  /** Matchup marks of the team (or the hovered PC Pokémon) against one wild species. */
  private ratingMarks(species: string, x: number, y: number): Phaser.GameObjects.GameObject[] {
    const attackers = this.hovered && !this.inTeam(this.hovered) ? [this.hovered] : this.team;
    return attackers.map((a, i) => {
      const r = RATING_STYLE[matchup(a.species, species).rating];
      const px = x - (attackers.length - 1 - i) * 13;
      const icon = this.add.image(px, y, portraitKey(a.species)).setDisplaySize(10, 10).setOrigin(1, 0.5);
      const mark = this.add.text(px - 11, y, r.mark, textStyle(7, Phaser.Display.Color.IntegerToColor(r.color).rgba, { fontStyle: 'bold' })).setOrigin(1, 0.5);
      return [icon, mark];
    }).flat();
  }

  private enemyRow(species: string, alpha: boolean, label: string, y: number): void {
    const def = speciesOf(species);
    const x = ENEMY.x + 6;
    const g = this.add.graphics();
    g.fillStyle(0x0b0d12).fillRect(x, y, 22, 22);
    const portrait = this.add.image(x + 1, y + 1, portraitKey(species)).setOrigin(0).setDisplaySize(20, 20);
    if (alpha) g.lineStyle(1, 0xffc83d).strokeRect(x, y, 22, 22);
    const name = this.add.text(x + 27, y, `${alpha ? 'Alpha ' : ''}${def.name}`, textStyle(7, alpha ? '#ffc83d' : '#e6ebf2', { fontStyle: 'bold' }));
    const sub = this.add.text(x + 27, y + 11, `${ARCHETYPES[def.archetype].name} · ${label}`, textStyle(6, '#8a95a8'));
    // Type badges right-aligned on the first line, matchup marks under them.
    const types = this.add.container();
    let bx = 0;
    for (const t of def.types) bx += drawTypeBadge(this, types, bx, y + 1, t);
    types.setX(ENEMY.x + ENEMY.w - 6 - (bx - 3));
    this.enemyLayer.add([g, portrait, name, sub, types, ...this.ratingMarks(species, ENEMY.x + ENEMY.w - 6, y + 16)]);
  }

  private drawEnemies(): void {
    this.enemyLayer.removeAll(true);
    const g = this.add.graphics();
    drawPanel(g, ENEMY.x, ENEMY.y, ENEMY.w, ENEMY.h);
    this.enemyLayer.add([
      g,
      this.add.text(ENEMY.x + 6, ENEMY.y + 5, 'WILD POKÉMON IN THIS AREA', textStyle(8, '#ff8a7a', { fontStyle: 'bold' })),
    ]);
    let y = ENEMY.y + 20;
    const header = (text: string) => {
      this.enemyLayer.add(this.add.text(ENEMY.x + 6, y, text, textStyle(6.5, '#8a95a8', { fontStyle: 'bold' })));
      y += 11;
    };

    header('ON THE FIELD');
    for (const u of this.mission.units.filter((u) => u.side === 'wild')) {
      this.enemyRow(u.species, u.alpha ?? false, 'ready', y);
      y += 25;
    }
    const reinf = this.mission.reinforcements ?? [];
    if (reinf.length) {
      y += 3;
      header('REINFORCEMENTS');
      for (const r of reinf) {
        const arrives = r.turn + r.delay;
        this.enemyRow(r.species, r.alpha ?? false, `arrives turn ${arrives}`, y);
        y += 25;
      }
    }

    // Legend.
    const legend = (['strong', 'weak', 'none'] as const).map((k) => `${RATING_STYLE[k].mark} ${RATING_STYLE[k].label}`).join('   ');
    const who = this.hovered && !this.inTeam(this.hovered) ? displayName(this.hovered.species) : 'your team';
    this.enemyLayer.add(
      this.add.text(ENEMY.x + 6, ENEMY.y + ENEMY.h - 13, `Matchups for ${who}:  ${legend}`, textStyle(6, '#8a95a8')),
    );
  }

  // ---------------------------------------------------------------- mission bar

  private drawMissionBar(): void {
    const g = this.add.graphics();
    drawPanel(g, 8, GAME_HEIGHT - 44, GAME_WIDTH - 16, 36);
    const m = this.mission;
    const buildings = (m.structures ?? []).length;
    const node = this.node;
    const name = node
      ? `${NODE_LABEL[node.kind].toUpperCase()}${node.boss ? `: ${speciesOf(node.boss).name.toUpperCase()}` : ''} · FLOOR ${node.floor + 1}`
      : this.seed === null
        ? 'DEMO MISSION'
        : `AREA #${this.seed}`;
    const goal = m.bossId ? `Knock out ${speciesOf(m.units.find((u) => u.id === m.bossId)!.species).name}` : `Survive ${m.maxTurns ?? '—'} turns`;
    this.add.text(16, GAME_HEIGHT - 38, name, textStyle(9, node?.kind === 'elite' || node?.boss ? '#ffc83d' : '#e6ebf2', { fontStyle: 'bold' }));
    this.add.text(16, GAME_HEIGHT - 25, `${goal} · ${trustLabel(m.region)} ${m.trust ?? '—'}/${m.maxTrust ?? '—'} · ${buildings} buildings to protect`, textStyle(7, '#aab4c6'));
    if (!node) {
      new Button(this, GAME_WIDTH - 226, GAME_HEIGHT - 38, 90, 24, 'NEW AREA', () =>
        this.scene.restart({ seed: Math.floor(Math.random() * 1_000_000), squad: this.team }),
      );
    }
    this.startButton = new Button(
      this,
      GAME_WIDTH - 130,
      GAME_HEIGHT - 38,
      114,
      24,
      'START BATTLE',
      () => {
        setLastTeam(this, this.team);
        this.scene.start('battle', { seed: this.seed, squad: this.team, ...(node ? { node } : {}) } satisfies BattleSetup);
      },
      10,
    );
  }
}
