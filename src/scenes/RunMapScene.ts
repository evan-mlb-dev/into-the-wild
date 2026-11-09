import Phaser from 'phaser';
import { audio } from '../audio/audio';
import {
  availableNodes,
  currentNode,
  encounterFor,
  enterNode,
  FLOORS,
  isBattleNode,
  levelOf,
  MAP_COLUMNS,
  nodeDifficulty,
  pendingLevelUp,
  speciesOf,
  regionOf,
  trustLabel,
  type RunNode,
  type RunState,
} from '../engine';
import { portraitKey } from '../render/pmdSprites';
import { drawTypeBadge } from '../ui/format';
import { drawPanel } from '../ui/panel';
import { textStyle } from '../ui/text';
import { TrustMeter } from '../ui/TrustMeter';
import { fitCameraToWindow, GAME_HEIGHT, GAME_WIDTH } from './camera';
import { getRun, NODE_HINT, NODE_LABEL, setRun, type NodeSetup } from './runStore';

/** Map area: columns left to right, floors bottom (start) to top (legendary). */
const MAP = { left: 200, right: 528, bottom: 332, top: 30 };
const colX = (col: number) => MAP.left + (col * (MAP.right - MAP.left)) / (MAP_COLUMNS - 1);
const floorY = (floor: number) => MAP.bottom - (floor * (MAP.bottom - MAP.top)) / (FLOORS - 1);

const KIND_STYLE: Record<RunNode['kind'], { color: number }> = {
  battle: { color: 0xc8553f },
  elite: { color: 0xe0a030 },
  event: { color: 0x9b6fe0 },
  shop: { color: 0x4caf50 },
  rest: { color: 0x4aa3df },
  tutor: { color: 0xd8679f },
  boss: { color: 0xb03a2e },
  legendary: { color: 0xffd25a },
};

/**
 * Slay the Spire-style route map. Pick the next node among those linked to the current one;
 * battles lead to the team screen, other nodes to an encounter.
 */
export class RunMapScene extends Phaser.Scene {
  private run!: RunState;
  private tooltip!: Phaser.GameObjects.Container;

  constructor() {
    super('map');
  }

  create(): void {
    const run = getRun(this);
    if (!run) throw new Error('No run in progress');
    this.run = run;
    // A new run starts by picking its 3 partners, then the route map shows.
    if (run.status === 'active' && !run.startersChosen) {
      this.scene.start('team', { starters: true });
      return;
    }
    // Reward level-ups (evolutions, talents) before showing the map.
    if (run.status === 'active' && pendingLevelUp(run)) {
      this.scene.start('choice', { mode: 'levelup' });
      return;
    }
    fitCameraToWindow(this);
    audio.music('map');
    this.drawSidebar();
    this.drawLegend();
    this.drawMap();
    this.tooltip = this.add.container().setDepth(100);
  }

  private drawSidebar(): void {
    const g = this.add.graphics();
    drawPanel(g, 8, 8, 160, GAME_HEIGHT - 16);
    const run = this.run;
    const here = currentNode(run);
    this.add.text(16, 14, `${regionOf(run.region).name.toUpperCase()} · ROUTE TO THE LEGEND`, textStyle(9, '#e6ebf2', { fontStyle: 'bold' }));
    this.add.text(16, 27, `Floor ${here ? here.floor + 1 : 0} / ${FLOORS}`, textStyle(7, '#8a95a8'));
    this.add.text(16, 42, `₽ ${run.money}`, textStyle(12, '#ffd25a', { fontStyle: 'bold' }));
    new TrustMeter(this, 16, 60, run.trust, run.maxTrust, 144, trustLabel(run.region));

    this.add.text(16, 88, `PC BOX (${run.pc.length})`, textStyle(8, '#c8cdd8', { fontStyle: 'bold' }));
    run.pc.forEach((p, i) => {
      const x = 16 + (i % 4) * 36;
      const y = 100 + Math.floor(i / 4) * 44;
      const frame = this.add.graphics();
      drawPanel(frame, x, y, 32, 32, 0x2a3242, 0x0b0d12);
      this.add.image(x + 16, y + 16, portraitKey(p.species)).setDisplaySize(30, 30);
      this.add
        .text(x + 16, y + 34, `Lv${levelOf(p.xp)}`, textStyle(6, '#aab4c6'))
        .setOrigin(0.5, 0);
      this.add.zone(x, y, 32, 32).setOrigin(0).setInteractive().on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () =>
        this.showTooltip(x + 36, y, speciesOf(p.species).name, `${p.xp} XP`),
      ).on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => this.hideTooltip());
    });
    this.add.text(16, GAME_HEIGHT - 22, 'F2: debug menu', textStyle(6.5, '#5c6578'));
  }

  private drawLegend(): void {
    const g = this.add.graphics();
    drawPanel(g, GAME_WIDTH - 84, 8, 76, 117);
    const kinds: RunNode['kind'][] = ['battle', 'elite', 'event', 'shop', 'rest', 'tutor', 'boss', 'legendary'];
    kinds.forEach((k, i) => {
      const y = 18 + i * 13;
      // Same medallion as on the map, scaled down.
      const icon = this.add.graphics({ x: GAME_WIDTH - 74, y }).setScale(0.55);
      icon.fillStyle(0x0b0d12).fillCircle(0, 0, 11);
      icon.fillStyle(shade(KIND_STYLE[k].color, 0.62)).fillCircle(0, 0, 9.5);
      icon.fillStyle(KIND_STYLE[k].color).fillCircle(0, -0.5, 8);
      drawNodeIcon(icon, k, 0xffffff);
      this.add.text(GAME_WIDTH - 66, y, NODE_LABEL[k], textStyle(6.5, '#c8cdd8')).setOrigin(0, 0.5);
    });
  }

  private drawMap(): void {
    const run = this.run;
    const reachable = new Set(availableNodes(run).map((n) => n.id));
    const visited = new Set(run.visited);
    this.drawBackdrop();

    const lines = this.add.graphics();
    for (const floor of run.map.floors) {
      for (const n of floor) {
        for (const id of n.next) {
          const to = run.map.floors[n.floor + 1]!.find((x) => x.id === id)!;
          const walked = visited.has(n.id) && visited.has(to.id);
          const open = run.currentId === n.id && reachable.has(to.id);
          const ax = colX(n.col), ay = floorY(n.floor), bx = colX(to.col), by = floorY(to.floor);
          if (walked) {
            lines.lineStyle(4, 0x0b0d12, 0.8).lineBetween(ax, ay, bx, by);
            lines.lineStyle(2, 0xe6ebf2, 0.95).lineBetween(ax, ay, bx, by);
            continue;
          }
          // Dotted trail: gold toward the next choices, faint elsewhere.
          const len = Math.hypot(bx - ax, by - ay);
          for (let d = 8; d < len - 8; d += 5) {
            const k = d / len;
            const px = ax + (bx - ax) * k;
            const py = ay + (by - ay) * k;
            lines.fillStyle(0x0b0d12, 0.9).fillCircle(px, py, open ? 2.2 : 1.6);
            lines.fillStyle(open ? 0xffe066 : 0x56627a, open ? 1 : 0.9).fillCircle(px, py, open ? 1.4 : 0.9);
          }
        }
      }
    }
    for (const floor of run.map.floors) {
      for (const n of floor) {
        const big = n.kind === 'boss' || n.kind === 'legendary';
        if (big) this.drawBossFrame(n, reachable.has(n.id), visited.has(n.id), run.currentId === n.id);
        else this.drawNode(n, reachable.has(n.id), visited.has(n.id), run.currentId === n.id);
      }
    }
    this.drawPlayerMarker();
  }

  /** Map panel with one band per floor (tinted on boss floors) and floor numbers. */
  private drawBackdrop(): void {
    const g = this.add.graphics();
    const x = MAP.left - 22;
    const w = MAP.right - MAP.left + 44;
    drawPanel(g, x, 8, w, GAME_HEIGHT - 16, 0x46546e, 0x0e131c);
    const band = (MAP.bottom - MAP.top) / (FLOORS - 1);
    for (let f = 0; f < FLOORS; f++) {
      const kind = this.run.map.floors[f]?.[0]?.kind;
      const tint = kind === 'legendary' ? 0x2a2210 : kind === 'boss' ? 0x1f1630 : f % 2 ? 0x121823 : 0x0f141d;
      g.fillStyle(tint).fillRect(x + 1, floorY(f) - band / 2, w - 2, band);
      const label = kind === 'legendary' ? '★' : kind === 'boss' ? 'B' : `${f + 1}`;
      this.add
        .text(x + 8, floorY(f), label, textStyle(7, kind === 'legendary' ? '#ffd25a' : kind === 'boss' ? '#c79bff' : '#4a5468', { fontStyle: 'bold' }))
        .setOrigin(0.5);
    }
    // Clip the bands to the panel frame.
    g.lineStyle(1, 0x46546e).strokeRect(x, 8, w, GAME_HEIGHT - 16);
  }

  /** Small portrait of the team leader above the node the player stands on. */
  private drawPlayerMarker(): void {
    const here = currentNode(this.run);
    const leader = this.run.pc[0];
    if (!leader) return;
    if (!here) return;
    const big = here.kind === 'boss' || here.kind === 'legendary';
    const x = colX(here.col);
    const y = floorY(here.floor) - (big ? 34 : 22);
    const marker = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x0b0d12).fillTriangle(-4, 8, 4, 8, 0, 13);
    g.fillStyle(0xffe066).fillTriangle(-3, 8, 3, 8, 0, 12);
    drawPanel(g, -9, -9, 18, 18, 0xffe066, 0x0b0d12);
    marker.add([g, this.add.image(0, 0, portraitKey(leader.species)).setDisplaySize(16, 16)]);
    this.tweens.add({ targets: marker, y: y - 2, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private nodeTooltip(n: RunNode, reachable: boolean, visited: boolean, x: number, y: number): void {
    const danger = isBattleNode(n) ? `  ·  Danger ${'●'.repeat(Math.min(5, 1 + Math.floor(nodeDifficulty(n) / 2)))}` : '';
    const title = n.boss ? `${NODE_LABEL[n.kind]}: ${speciesOf(n.boss).name}` : NODE_LABEL[n.kind];
    this.showTooltip(x, y, title + danger, `Floor ${n.floor + 1}. ${NODE_HINT[n.kind]}${reachable ? '' : visited ? ' (visited)' : ''}`);
  }

  private drawNode(n: RunNode, reachable: boolean, visited: boolean, current: boolean): void {
    const x = colX(n.col);
    const y = floorY(n.floor);
    const r = 9;
    // Opaque medallions: future nodes are muted toward the background instead of transparent.
    const upcoming = !reachable && !visited && !current;
    const base = visited && !current ? 0x4a5468 : upcoming ? mix(KIND_STYLE[n.kind].color, 0x1c2230, 0.45) : KIND_STYLE[n.kind].color;
    const iconColor = upcoming ? 0xc8cdd8 : 0xffffff;

    const node = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.45).fillCircle(0, 2, r + 2);
    g.fillStyle(current ? 0xffe066 : reachable ? 0xffffff : 0x0b0d12).fillCircle(0, 0, r + 2);
    g.fillStyle(0x0b0d12).fillCircle(0, 0, r + 0.5);
    g.fillStyle(shade(base, 0.62)).fillCircle(0, 0, r);
    g.fillStyle(base).fillCircle(0, -0.5, r - 1.5);
    g.fillStyle(0xffffff, upcoming ? 0.08 : 0.2).fillEllipse(0, -r * 0.45, r * 1.2, r * 0.6);
    drawNodeIcon(g, visited && !current ? 'visited' : n.kind, iconColor);
    node.add(g);

    if (reachable) {
      // Crisp ring expanding outward, inviting the click.
      const pulse = this.add.circle(0, 0, r + 3).setStrokeStyle(1.5, 0xffe066, 1);
      node.addAt(pulse, 0);
      this.tweens.add({ targets: pulse, scale: 1.45, alpha: 0, duration: 900, repeat: -1, ease: 'Sine.easeOut' });
    }

    const zone = this.add.zone(x - r - 3, y - r - 3, r * 2 + 6, r * 2 + 6).setOrigin(0).setInteractive({ useHandCursor: reachable });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      node.setScale(1.2);
      this.nodeTooltip(n, reachable, visited, x + r + 8, y - 10);
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      node.setScale(1);
      this.hideTooltip();
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      audio.play(reachable ? 'select' : 'deny');
      if (reachable) this.travel(n);
    });
  }

  /** Boss and legendary nodes: a framed card with the Pokémon's portrait, name and types. */
  private drawBossFrame(n: RunNode, reachable: boolean, visited: boolean, current: boolean): void {
    if (!n.boss) return;
    const legendary = n.kind === 'legendary';
    const def = speciesOf(n.boss);
    const x = colX(n.col);
    const y = floorY(n.floor);
    const W = legendary ? 126 : 114;
    const H = 38;
    const border = legendary ? 0xffd25a : 0xb07cff;
    const fill = legendary ? 0x1e180a : 0x170f26;
    const card = this.add.container(x, y);

    // Glow behind the frame: always for the legendary, when reachable for a boss.
    const glow = this.add.rectangle(0, 0, W + 8, H + 8, border, legendary || reachable ? 0.35 : 0);
    if (legendary || reachable) this.tweens.add({ targets: glow, alpha: 0.08, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const g = this.add.graphics();
    drawPanel(g, -W / 2, -H / 2, W, H, current ? 0xffe066 : border, fill);
    g.lineStyle(1, border, 0.45).strokeRect(-W / 2 + 2.5, -H / 2 + 2.5, W - 5, H - 5);
    // Corner studs.
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      g.fillStyle(0x0b0d12).fillRect(cx * (W / 2 - 2) - 2, cy * (H / 2 - 2) - 2, 4, 4);
      g.fillStyle(border).fillRect(cx * (W / 2 - 2) - 1, cy * (H / 2 - 2) - 1, 2, 2);
    }
    // Portrait in its own frame.
    const px = -W / 2 + 4;
    drawPanel(g, px, -15, 30, 30, border, 0x0b0d12);
    const portrait = this.add.image(px + 15, 0, portraitKey(n.boss)).setDisplaySize(28, 28);

    const tx = px + 35;
    const name = this.add.text(tx, -14, def.name.toUpperCase(), textStyle(9, '#ffffff', { fontStyle: 'bold', stroke: '#0b0d12', strokeThickness: 2 }));
    const sub = this.add.text(tx, -3, legendary ? 'LEGENDARY · FINAL' : `BOSS · FLOOR ${n.floor + 1}`, textStyle(6, Phaser.Display.Color.IntegerToColor(border).rgba, { fontStyle: 'bold' }));
    const types = this.add.container(tx, 0);
    let bx = 0;
    for (const t of def.types) bx += drawTypeBadge(this, types, bx, 6, t);
    types.setScale(0.8);
    card.add([glow, g, portrait, name, sub, types]);

    if (visited && !current) {
      portrait.setTint(0x555555);
      card.add(this.add.text(W / 2 - 6, H / 2 - 4, 'DEFEATED', textStyle(6, '#8a95a8', { fontStyle: 'bold' })).setOrigin(1, 1));
    }
    if (!reachable && !visited && !current) card.setAlpha(0.8);

    const zone = this.add.zone(x - W / 2, y - H / 2, W, H).setOrigin(0).setInteractive({ useHandCursor: reachable });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      card.setScale(1.06);
      this.nodeTooltip(n, reachable, visited, x + W / 2 + 6, y - 12);
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      card.setScale(1);
      this.hideTooltip();
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      audio.play(reachable ? 'select' : 'deny');
      if (reachable) this.travel(n);
    });
  }

  private showTooltip(x: number, y: number, title: string, text: string): void {
    this.tooltip.removeAll(true);
    const t1 = this.add.text(6, 4, title, textStyle(8, '#e6ebf2', { fontStyle: 'bold' }));
    const t2 = this.add.text(6, 16, text, textStyle(7, '#aab4c6', { wordWrap: { width: 170 } }));
    const w = Math.max(t1.width, t2.width) + 12;
    const h = t2.y + t2.height + 5;
    const g = this.add.graphics();
    drawPanel(g, 0, 0, w, h);
    this.tooltip.add([g, t1, t2]);
    this.tooltip.setPosition(Math.min(x, GAME_WIDTH - w - 4), Math.max(4, Math.min(y, GAME_HEIGHT - h - 4)));
    this.tooltip.setVisible(true);
  }

  private hideTooltip(): void {
    this.tooltip.setVisible(false);
  }

  private travel(node: RunNode): void {
    this.run = setRun(this, enterNode(this.run, node.id));
    const setup: NodeSetup = { node };
    if (isBattleNode(node)) this.scene.start('team', setup);
    else if (encounterFor(this.run, node)) this.scene.start('choice', { mode: 'node', node });
  }
}

/** Multiplies a color's channels by `f`. */
function shade(color: number, f: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return Phaser.Display.Color.GetColor(Math.round(c.red * f), Math.round(c.green * f), Math.round(c.blue * f));
}

/** Blends `a` toward `b` by `t` (0..1). */
function mix(a: number, b: number, t: number): number {
  const ca = Phaser.Display.Color.IntegerToColor(a);
  const cb = Phaser.Display.Color.IntegerToColor(b);
  const l = (x: number, y: number) => Math.round(x + (y - x) * t);
  return Phaser.Display.Color.GetColor(l(ca.red, cb.red), l(ca.green, cb.green), l(ca.blue, cb.blue));
}

/** Vector icon for a map node, centered on (0, 0), with a dark outline for contrast. */
function drawNodeIcon(g: Phaser.GameObjects.Graphics, kind: RunNode['kind'] | 'visited', color: number): void {
  const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
  const stroke = (width: number, segments: [number, number, number, number][]) => {
    for (const [w, c] of [[width + 2, 0x0b0d12], [width, color]] as const) {
      g.lineStyle(w, c);
      for (const [x1, y1, x2, y2] of segments) g.lineBetween(x1, y1, x2, y2);
    }
  };
  switch (kind) {
    case 'battle':
      // Crossed swords.
      stroke(1.6, [[-4, -4, 4, 4], [4, -4, -4, 4]]);
      stroke(1.4, [[-5, 1, -1, 5], [5, 1, 1, 5]]);
      break;
    case 'elite': {
      const pts = Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 ? 2.3 : 5.4;
        return V(Math.cos(a) * rad, Math.sin(a) * rad + 0.3);
      });
      g.fillStyle(0x0b0d12).fillPoints(pts.map((p) => V(p.x * 1.25, p.y * 1.25)), true);
      g.fillStyle(color).fillPoints(pts, true);
      break;
    }
    case 'event':
      // Question mark.
      stroke(1.8, [[-2.5, -3.5, -1, -5], [-1, -5, 2, -5], [2, -5, 3, -3.5], [3, -3.5, 0, -0.5], [0, -0.5, 0, 1.5]]);
      g.fillStyle(0x0b0d12).fillCircle(0, 4.2, 1.9);
      g.fillStyle(color).fillCircle(0, 4.2, 1.1);
      break;
    case 'shop':
      // Shopping bag.
      g.fillStyle(0x0b0d12).fillRect(-5, -2.5, 10, 8.5);
      g.fillStyle(color).fillRect(-4, -1.5, 8, 6.5);
      stroke(1.2, [[-2, -2, -2, -4.5], [-2, -4.5, 2, -4.5], [2, -4.5, 2, -2]]);
      break;
    case 'rest':
      // Plus sign (Pokémon Center).
      g.fillStyle(0x0b0d12).fillRect(-2.5, -6, 5, 12).fillRect(-6, -2.5, 12, 5);
      g.fillStyle(color).fillRect(-1.5, -5, 3, 10).fillRect(-5, -1.5, 10, 3);
      break;
    case 'tutor':
      // A TM disc: ring with a hole and a shine.
      g.fillStyle(0x0b0d12).fillCircle(0, 0, 6.2);
      g.fillStyle(color).fillCircle(0, 0, 5.2);
      g.fillStyle(0x0b0d12).fillCircle(0, 0, 1.8);
      g.lineStyle(1, 0x0b0d12, 0.6).strokeCircle(0, 0, 3.4);
      break;
    case 'visited':
      stroke(2, [[-4, 0, -1, 3.5], [-1, 3.5, 4.5, -3.5]]);
      break;
    default:
      break;
  }
}
