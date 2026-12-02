import Phaser from 'phaser';
import {
  BOSS_FLOORS,
  FLOORS,
  isBattleNode,
  jumpToFloor,
  LEGENDARY_FLOOR,
  regionOf,
  recruit,
  RECRUITABLE_SPECIES,
  type NodeKind,
  type RunNode,
} from '../engine';
import { Button } from '../ui/Button';
import { drawPanel } from '../ui/panel';
import { textStyle } from '../ui/text';
import { fitCameraToWindow } from './camera';
import { getRun, newRun, setRun } from './runStore';
import type { TeamSelectScene } from './TeamSelectScene';
import { unlockRegion } from './progress';

/** Secret word that instantly wins the current battle (not shown in the menu). */
const SECRET_WIN = 'masterball';

/** Scenes the debug menu replaces when it navigates. */
const GAME_SCENES = ['map', 'team', 'battle', 'choice'];

/**
 * Developer menu (F2 or `): jump to any floor, play any node type at any difficulty, and cheat.
 * Runs on top of the other scenes.
 */
export class DebugScene extends Phaser.Scene {
  private panel!: Phaser.GameObjects.Container;
  /** Floor used by "Play node" buttons. */
  private floor = 0;
  private floorLabel!: Phaser.GameObjects.Text;

  constructor() {
    super('debug');
  }

  create(): void {
    fitCameraToWindow(this);
    this.panel = this.add.container(8, 8).setVisible(false);
    this.build();
    // Hidden, the menu must not swallow clicks meant for the scenes below it.
    this.input.enabled = false;
    const toggle = (e: KeyboardEvent) => {
      if (e.key !== 'F2' && e.key !== '`') return;
      e.preventDefault();
      this.panel.setVisible(!this.panel.visible);
      this.input.enabled = this.panel.visible;
      this.scene.bringToTop();
    };
    // A window listener keeps the shortcut working whatever scene has focus.
    window.addEventListener('keydown', toggle);
    // Secret word: typing "masterball" anywhere wins the current battle on the spot.
    let typed = '';
    const secret = (e: KeyboardEvent) => {
      if (e.key.length !== 1) return;
      typed = (typed + e.key.toLowerCase()).slice(-SECRET_WIN.length);
      if (typed !== SECRET_WIN) return;
      typed = '';
      this.game.events.emit('debug:end-battle', true);
    };
    window.addEventListener('keydown', secret);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', toggle);
      window.removeEventListener('keydown', secret);
    });
  }

  private goTo(scene: string, data?: object): void {
    for (const key of GAME_SCENES) if (this.scene.isActive(key)) this.scene.stop(key);
    this.scene.launch(scene, data);
    this.scene.bringToTop();
  }

  private build(): void {
    const W = 300;
    const g = this.add.graphics();
    drawPanel(g, 0, 0, W, 254, 0xb07cff, 0x10101a);
    this.panel.add([g, this.add.text(8, 6, 'DEBUG MENU  (F2 to close)', textStyle(9, '#c79bff', { fontStyle: 'bold' }))]);

    // Jump to floor.
    this.panel.add(this.add.text(8, 22, 'JUMP TO FLOOR (opens the map)', textStyle(7, '#8a95a8', { fontStyle: 'bold' })));
    for (let f = 0; f < FLOORS; f++) {
      const label = f === LEGENDARY_FLOOR ? 'L' : f in BOSS_FLOORS ? 'B' : `${f + 1}`;
      this.button(8 + f * 26, 32, 24, 16, label, () => {
        const run = getRun(this) ?? newRun(this);
        setRun(this, jumpToFloor(run, f));
        this.setFloor(f);
        this.goTo('map');
      });
    }

    // Play a node of any kind at the chosen floor's difficulty.
    this.floorLabel = this.add.text(8, 54, '', textStyle(7, '#8a95a8', { fontStyle: 'bold' }));
    this.panel.add(this.floorLabel);
    this.button(200, 52, 20, 13, '-', () => this.setFloor(this.floor - 1));
    this.button(224, 52, 20, 13, '+', () => this.setFloor(this.floor + 1));
    const kinds: [string, NodeKind, string?][] = [
      ['Battle', 'battle'],
      ['Elite', 'elite'],
      ['Event', 'event'],
      ['Shop', 'shop'],
      ['Center', 'rest'],
      ['Tutor', 'tutor'],
      ['Boss 1', 'boss', regionOf(getRun(this)?.region).bosses[0]],
      ['Boss 2', 'boss', regionOf(getRun(this)?.region).bosses[1]],
      ['Legend', 'legendary', regionOf(getRun(this)?.region).legendary],
    ];
    kinds.forEach(([label, kind, boss], i) => {
      this.button(8 + (i % 4) * 72, 70 + Math.floor(i / 4) * 20, 68, 16, label, () => this.playNode(kind, boss));
    });

    // Cheats.
    this.panel.add(this.add.text(8, 134, 'CHEATS', textStyle(7, '#8a95a8', { fontStyle: 'bold' })));
    const cheats: [string, () => void][] = [
      ['+200 ₽', () => this.patchRun((r) => ({ ...r, money: r.money + 200 }))],
      ['Max trust', () => this.patchRun((r) => ({ ...r, trust: r.maxTrust }))],
      ['+10 XP all', () => this.patchRun((r) => ({ ...r, pc: r.pc.map((p) => ({ ...p, xp: p.xp + 10 })) }))],
      ['Recruit all', () => this.patchRun((r) => RECRUITABLE_SPECIES.reduce(recruit, r))],
      ['Win battle', () => this.game.events.emit('debug:end-battle', true)],
      ['Lose battle', () => this.game.events.emit('debug:end-battle', false)],
      ['Open map', () => this.goTo('map')],
      ['New run', () => {
        newRun(this);
        this.goTo('map');
      }],
      ['Unlock Johto', () => unlockRegion('johto')],
      ['Johto run', () => {
        newRun(this, undefined, 'johto');
        this.goTo('map');
      }],
    ];
    cheats.forEach(([label, action], i) => this.button(8 + (i % 4) * 72, 144 + Math.floor(i / 4) * 20, 68, 16, label, action));
    this.panel.add(
      this.add.text(8, 210, 'Cheats on money/trust/XP/PC refresh the map and team screens.\nWin/Lose only act during a battle.', textStyle(6.5, '#5c6578')),
    );
    this.setFloor(0);
  }

  private button(x: number, y: number, w: number, h: number, label: string, onClick: () => void): void {
    this.panel.add(new Button(this, x, y, w, h, label, onClick, 7));
  }

  private setFloor(f: number): void {
    this.floor = Math.max(0, Math.min(FLOORS - 1, f));
    this.floorLabel?.setText(`PLAY A NODE NOW · difficulty of floor ${this.floor + 1}`);
  }

  private patchRun(fn: (r: NonNullable<ReturnType<typeof getRun>>) => NonNullable<ReturnType<typeof getRun>>): void {
    const run = getRun(this) ?? newRun(this);
    setRun(this, fn(run));
    if (this.scene.isActive('map')) this.goTo('map');
    // The team screen (start of a run, or before a battle) shows the new PC right away.
    if (this.scene.isActive('team')) (this.scene.get('team') as TeamSelectScene).refreshPc();
  }

  /** Starts a made-up node of `kind` at the selected floor, outside the map. */
  private playNode(kind: NodeKind, boss?: string): void {
    if (!getRun(this)) newRun(this);
    const node: RunNode = {
      id: `debug-${kind}-${Date.now()}`,
      floor: this.floor,
      col: 3,
      kind,
      next: [],
      seed: Math.floor(Math.random() * 1_000_000),
      ...(boss ? { boss } : {}),
    };
    if (isBattleNode(node)) this.goTo('team', { node });
    else this.goTo('choice', { mode: 'node', node });
  }
}
