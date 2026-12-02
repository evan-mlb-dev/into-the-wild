import Phaser from 'phaser';
import { audio } from '../audio/audio';
import {
  continueToRegion,
  nextRegion,
  regionOf,
  encounterFor,
  levelOf,
  ownsFamily,
  levelUpEncounter,
  pendingLevelUp,
  FLOORS,
  rewardEncounter,
  speciesOf,
  trustLabel,
  type Choice,
  type Encounter,
  type RunNode,
  type RunState,
} from '../engine';
import { portraitKey } from '../render/pmdSprites';
import { drawPanel } from '../ui/panel';
import { textStyle } from '../ui/text';
import { TrustMeter } from '../ui/TrustMeter';
import { fitCameraToWindow, GAME_WIDTH } from './camera';
import { getRun, newRun, setRun } from './runStore';
import { unlockRegion } from './progress';

/** What the choice screen shows: a map node's encounter, a battle reward, or the end of the run. */
export type ChoiceSetup =
  | { readonly mode: 'node'; readonly node: RunNode }
  | { readonly mode: 'reward'; readonly node: RunNode; readonly money: number; readonly offers: readonly string[]; readonly fainted?: readonly string[]; readonly bonus?: readonly string[] }
  | { readonly mode: 'end' }
  /** A Pokémon reached a new level: evolution or talent. */
  | { readonly mode: 'levelup' };

const PANEL = { w: 380, x: (GAME_WIDTH - 380) / 2, y: 40 };

/** Event, Poké Mart, Pokémon Center, rewards and run end: a title, a text and choices. */
export class ChoiceScene extends Phaser.Scene {
  /** Choice waiting for a PC Pokémon to be picked (Rare Candy). */
  private picking: Choice | null = null;
  private setup!: ChoiceSetup;
  /** Encounter currently on screen (kept while showing the result of a choice). */
  private shown: Encounter | null = null;
  private layer!: Phaser.GameObjects.Container;

  constructor() {
    super('choice');
  }

  create(setup: ChoiceSetup): void {
    this.setup = setup;
    this.picking = null;
    this.shown = null;
    fitCameraToWindow(this);
    audio.music('map');
    if (setup.mode === 'levelup') audio.play('levelUp');
    if (setup.mode === 'end') audio.play(getRun(this)?.status === 'won' ? 'victory' : 'defeat');
    // Beating a region's legendary unlocks the next region for good.
    const ended = getRun(this);
    const unlocked = setup.mode === 'end' && ended?.status === 'won' ? nextRegion(ended.region) : undefined;
    if (unlocked) unlockRegion(unlocked);
    this.layer = this.add.container();
    this.render();
  }

  private run(): RunState {
    const run = getRun(this);
    if (!run) throw new Error('No run in progress');
    return run;
  }

  private encounter(run: RunState): Encounter {
    const s = this.setup;
    if (s.mode === 'reward') return rewardEncounter(s.money, s.offers.filter((o) => !ownsFamily(run, o)), s.node, s.fainted, s.bonus);
    if (s.mode === 'node') return encounterFor(run, s.node) ?? { title: '...', text: '', choices: [] };
    if (s.mode === 'levelup') {
      const up = pendingLevelUp(run);
      return up ? levelUpEncounter(up) : { title: '', text: '', choices: [] };
    }
    const won = run.status === 'won';
    const next = won ? nextRegion(run.region) : undefined;
    return {
      title: won ? `Champion of ${regionOf(run.region).name}!` : 'The route ends here',
      text: won
        ? next
          ? `The legendary Pokémon has been calmed and the villages are safe. ${regionOf(next).name} is now open: carry on with your team, or start over.`
          : 'The legendary Pokémon has been calmed and the villages are safe. Your team will be remembered.'
        : run.trust <= 0
          ? `The villagers lost faith in you. ${trustLabel(run.region)} fell to 0.`
          : run.pc.length === 0
            ? 'Every Pokémon of your team has fainted. There is no one left to fight.'
          : 'Your team was defeated. Rest, regroup, and try a new route.',
      choices: [
        ...(next
          ? [{ id: 'continue-region', label: `Travel to ${regionOf(next).name}`, detail: 'Same team, harder battles', enabled: true, apply: (r: RunState) => ({ run: continueToRegion(r, next), message: '' }) }]
          : []),
        {
          id: 'new',
          label: 'Start a new run',
          enabled: true,
          apply: (r) => ({ run: r, message: '' }),
        },
      ],
    };
  }

  /**
   * Draws the encounter. With `outcome`, the encounter that was just answered stays on screen
   * with the result message and a single working Continue button.
   */
  private render(message = '', outcome = false): void {
    this.layer.removeAll(true);
    const run = this.run();
    const current = outcome && this.shown ? this.shown : this.encounter(run);
    this.shown = current;
    const continueChoice: Choice = { id: 'continue', label: 'Continue', enabled: true, apply: (r) => ({ run: r, message: '' }) };
    const enc: Encounter = outcome ? { ...current, choices: [continueChoice] } : this.picking ? this.targetPicker(current, this.picking) : current;

    // Run status strip.
    const strip = this.add.graphics();
    drawPanel(strip, 8, 8, GAME_WIDTH - 16, 22);
    const here = this.setup.mode === 'end' || this.setup.mode === 'levelup' ? null : this.setup.node;
    this.layer.add([
      strip,
      this.add.text(16, 19, `₽ ${run.money}`, textStyle(10, '#ffd25a', { fontStyle: 'bold' })).setOrigin(0, 0.5),
      new TrustMeter(this, 90, 10, run.trust, run.maxTrust, 150, trustLabel(run.region)),
      this.add
        .text(GAME_WIDTH - 16, 19, here ? `Floor ${here.floor + 1} / ${FLOORS}` : '', textStyle(8, '#8a95a8'))
        .setOrigin(1, 0.5),
    ]);

    // Encounter panel.
    const g = this.add.graphics();
    this.layer.add(g);
    let y = PANEL.y + 10;
    const title = this.add.text(PANEL.x + 12, y, enc.title, textStyle(14, '#e6ebf2', { fontStyle: 'bold' }));
    y += title.height + 4;
    const art = enc.species ? this.add.image(PANEL.x + PANEL.w - 54, PANEL.y + 10, portraitKey(enc.species)).setOrigin(0).setDisplaySize(42, 42) : null;
    const text = this.add.text(PANEL.x + 12, y, enc.text, textStyle(8, '#c8cdd8', { wordWrap: { width: PANEL.w - (art ? 80 : 24) } }));
    y = Math.max(y + text.height, art ? PANEL.y + 56 : 0) + 10;
    this.layer.add([title, text, ...(art ? [art] : [])]);

    if (message) {
      const m = this.add.text(PANEL.x + 12, y, message, textStyle(8, '#ffe066', { fontStyle: 'bold', wordWrap: { width: PANEL.w - 24 } }));
      this.layer.add(m);
      y += m.height + 8;
    }

    // Long lists (a big PC to pick from) get tighter rows.
    const rowH = enc.choices.length > 6 ? 22 : 28;
    for (const choice of enc.choices) {
      this.choiceButton(choice, PANEL.x + 12, y, PANEL.w - 24, rowH);
      y += rowH + 4;
    }
    drawPanel(g, PANEL.x, PANEL.y, PANEL.w, y - PANEL.y + 4);
  }

  /** The encounter, with its choices replaced by one per PC Pokémon, plus Back. */
  private targetPicker(enc: Encounter, choice: Choice): Encounter {
    const target = choice.target!;
    const run = this.run();
    return {
      ...enc,
      text: target.prompt,
      choices: [
        ...target.options.map((species): Choice => {
          const entry = run.pc.find((p) => p.species === species);
          return {
            id: `target-${species}`,
            label: speciesOf(species).name,
            detail: target.detail ? target.detail(species) : entry ? `Lv${levelOf(entry.xp)} · ${entry.xp} XP` : '',
            species,
            enabled: true,
            apply: (r) => target.apply(r, species),
          };
        }),
        { id: 'back', label: 'Back', enabled: true, apply: (r) => ({ run: r, message: '', again: true }) },
      ],
    };
  }

  private choiceButton(choice: Choice, x: number, y: number, w: number, h = 28): void {
    const g = this.add.graphics();
    const draw = (hover: boolean) => {
      g.clear();
      drawPanel(g, x, y, w, h, hover && choice.enabled ? 0xdfe4ea : choice.enabled ? 0x6c7890 : 0x2a3242, hover && choice.enabled ? 0x1d2536 : 0x10141c);
    };
    draw(false);
    const alpha = choice.enabled ? 1 : 0.4;
    let tx = x + 8;
    const objects: Phaser.GameObjects.GameObject[] = [g];
    if (choice.species) {
      objects.push(this.add.image(x + 4, y + 2, portraitKey(choice.species)).setOrigin(0).setDisplaySize(h - 4, h - 4).setAlpha(alpha));
      tx = x + 34;
    }
    objects.push(
      this.add.text(tx, y + (h < 28 ? 2 : 4), choice.label, textStyle(h < 28 ? 8 : 9, '#e6ebf2', { fontStyle: 'bold' })).setAlpha(alpha),
      this.add.text(tx, y + (h < 28 ? 12 : 16), choice.detail ?? (choice.species ? speciesOf(choice.species).name : ''), textStyle(7, '#8a95a8')).setAlpha(alpha),
    );
    if (choice.cost) {
      objects.push(this.add.text(x + w - 8, y + h / 2, `₽ ${choice.cost}`, textStyle(10, '#ffd25a', { fontStyle: 'bold' })).setOrigin(1, 0.5).setAlpha(alpha));
    }
    const zone = this.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: choice.enabled });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => draw(true));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => draw(false));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      audio.play(!choice.enabled ? 'deny' : choice.cost ? 'coin' : choice.id.startsWith('evolve') ? 'evolve' : choice.id.startsWith('talent') || choice.id.startsWith('learn') ? 'levelUp' : 'select');
      if (choice.enabled) this.pick(choice);
    });
    this.layer.add([...objects, zone]);
  }

  private pick(choice: Choice): void {
    if (this.setup.mode === 'end') {
      if (choice.id === 'continue-region') setRun(this, choice.apply(this.run()).run);
      else newRun(this);
      this.scene.start('map');
      return;
    }
    // Choices that need a target first (Rare Candy) open the picker.
    if (choice.target && !this.picking) {
      this.picking = choice;
      this.render();
      return;
    }
    this.picking = null;
    const result = choice.apply(this.run());
    setRun(this, result.run);
    if (result.again) {
      this.render(result.message);
      return;
    }
    if (!result.message) {
      this.scene.start('map');
      return;
    }
    // Show the outcome with a single Continue (which leads back to the map).
    this.render(result.message, true);
  }
}
