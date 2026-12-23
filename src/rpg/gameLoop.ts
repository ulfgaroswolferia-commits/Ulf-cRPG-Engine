import { generateRandomCharacterRecipe } from '../assets/characterBakery';
import {
  resolveCustomActorSprite,
  type SpriteSheet3DClipRole
} from '../assets/customActorSpriteRegistry';
import { CombatAudioEngine } from '../audio/combatAudio';
import { computeFieldOfView, FovGridState } from '../core/fov';
import { Direction8, WorldGridPoint } from '../core/mapRotation';
import { deltaToDirection8, findPathAStar3D, PathStepNode } from '../core/pathfinding';
import {
  createForestClearingMap,
  createSanctumWorldMap,
  createSlavicVillageMap,
  isDungeonLocation,
  IsometricWorldMap,
  MapId,
  WorldPropEntity
} from '../core/worldMap';
import {
  CharacterAttributes,
  CharacterVisualRecipe,
  EQUIPMENT_CATALOG
} from './characterData';
import {
  ActorCombatComponent,
  ATTACK_MODE_META,
  CombatantSnapshot,
  CombatAttackMode,
  CombatAttackOutcome,
  computeAttackPreview,
  computeDerivedCombatStats,
  createDefaultProficiencies,
  PROFICIENCY_META,
  ProgressionCombatBonuses,
  resolveCombatAttack,
  TurnBasedCombatSession
} from './combatSystem';
import { DIALOGUE_TREES, DialogueChoice, DialogueNode, getMerchantWares } from './dialogueSystem';
import {
  accusative,
  dative,
  declinePolish,
  genitive,
  instrumental
} from './polishDeclension';
import {
  CharacterStatSheet,
  createItemInstance,
  EquipmentManager,
  EquipOperationResult,
  EquipSlot,
  getAllItemModifiers,
  getItemDefinition,
  getItemPriceInSiekance,
  InventoryContainer,
  StatType
} from './inventorySystem';
import {
  allocateAttributePoint,
  CharacterProgressionState,
  createInitialProgressionState,
  getSkillRank,
  grantXpToProgression,
  respecProgressionState,
  SKILL_TREE_BY_ID,
  SkillUnlockCheck,
  syncSkillModifiersOnStatSheet,
  unlockSkillNode,
  XpGrantResult
} from './progressionSystem';

export const MERCHANT_ACTOR_IDS: ReadonlyArray<string> = [
  'npc_dobromir',
  'npc_bogusz',
  'npc_gniewosz',
  'npc_wislawa',
  'npc_guslarz'
];

export interface ActorEntity {
  id: string;
  recipe: CharacterVisualRecipe;
  x: number; // Continuous world X (tile center is floor(x) + 0.5)
  y: number; // Continuous world Y
  z: number; // Continuous world Z
  tileX: number;
  tileY: number;
  direction: Direction8;
  isMoving: boolean;
  animFrame: number;
  animTimer: number;
  path: PathStepNode[];
  /** Smooth 0..1 locomotion speed envelope for natural acceleration and arrival deceleration. */
  moveMomentum?: number;
  /** Normalized world-space movement vector for fluid forward lean & turn pivot rendering. */
  moveDirX?: number;
  moveDirY?: number;
  speechBubbleText?: string | null;
  speechBubbleTimer?: number;
  dialogueId?: string;
  isMerchant?: boolean;
  patrolPoints?: WorldGridPoint[];
  shelterPoint?: WorldGridPoint;
  patrolIndex?: number;
  patrolWaitTimer?: number;
  pendingInteractionPropId?: string | null;
  pendingDialogueActorId?: string | null;
  pendingAttackTargetId?: string | null;
  pendingLootCorpseId?: string | null;
  combat?: ActorCombatComponent;
  attackAnimTimer?: number;
  attackAnimMaxTimer?: number;
  attackVariant?: 0 | 1 | 2;
  attackTargetX?: number;
  attackTargetY?: number;
  hitRecoilTimer?: number;
  hitRecoilMaxTimer?: number;
  hitFromX?: number;
  hitFromY?: number;
  damageFlashTimer?: number;
  deathAnimTimer?: number;
  isLooted?: boolean;
  /** Story NPC already lying dead on the ground (e.g. fallen companions after an ambush). */
  isFallenCorpse?: boolean;
  aggroCooldownTimer?: number;
  aggroReactionTimer?: number;
}

export function pickNextAttackVariant(prev?: 0 | 1 | 2): 0 | 1 | 2 {
  const candidates: Array<0 | 1 | 2> =
    prev === 0 ? [1, 2] : prev === 1 ? [0, 2] : prev === 2 ? [0, 1] : [0, 1, 2];
  return candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
}

export interface CombatAttackEvent {
  attacker: ActorEntity;
  target: ActorEntity;
  outcome: CombatAttackOutcome;
  /** True when the projectile arrow was already fired at Swing frame 0 (Impact Frame fires hit VFX only). */
  projectileLaunchedAtSwing?: boolean;
}

export interface CombatSwingEvent {
  attacker: ActorEntity;
  target: ActorEntity;
  isProjectile: boolean;
  isHeavy: boolean;
  isMiss: boolean;
  weaponCategory?: string;
}

export interface PendingCombatImpact {
  delaySec: number;
  fire: () => void;
}

export type LogSeverity = 'info' | 'important' | 'critical' | 'combat';
export type WeatherMode = 'clear' | 'rain' | 'fog' | 'spark_storm';

export interface ChronicleEntry {
  id: string;
  text: string;
  severity: LogSeverity;
  timestamp: number;
  combatReportId?: string;
}

export interface CombatReport {
  id: string;
  targetName: string;
  timestamp: number;
  outcome?: 'victory' | 'defeat' | 'fled';
  entries: string[];
}

export type CombatBeltCategory = 'heal' | 'remedy' | 'buff' | 'throwable';

export interface CombatQuickBeltSlot {
  slotIndex: 0 | 1 | 2 | 3;
  itemId: string;
  name: string;
  qty: number;
  apCost: number;
  category: CombatBeltCategory;
  summary: string;
  canUse: boolean;
  disabledReason?: string;
}

const DIR8_VECTORS: Record<Direction8, { x: number; y: number }> = {
  0: { x: 0, y: 1 },
  1: { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
  2: { x: -1, y: 0 },
  3: { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
  4: { x: 0, y: -1 },
  5: { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
  6: { x: 1, y: 0 },
  7: { x: Math.SQRT1_2, y: Math.SQRT1_2 }
};

export function direction8ToVector(dir: Direction8): { x: number; y: number } {
  return DIR8_VECTORS[dir] ?? DIR8_VECTORS[0];
}

/**
 * Checks whether grid coordinate (tileX, tileY) falls inside an enemy's forward
 * vision cone (default ±48° arc up to `range` tiles) or immediate 1.35-tile proximity bubble.
 */
export function isTileInEnemyVisionCone(
  enemy: Pick<ActorEntity, 'tileX' | 'tileY' | 'direction'>,
  tileX: number,
  tileY: number,
  range = 5.5
): boolean {
  const dx = tileX - enemy.tileX;
  const dy = tileY - enemy.tileY;
  const dist = Math.hypot(dx, dy);
  if (dist > range) return false;
  if (dist <= 1.35) return true;
  const fwd = direction8ToVector(enemy.direction);
  const dot = (dx / dist) * fwd.x + (dy / dist) * fwd.y;
  // cos(48°) ≈ 0.669
  return dot >= 0.669;
}

export function detectLogSeverity(message: string): LogSeverity {
  if (message.startsWith('⚔️ Walka z:') || message.startsWith('📜 Raport z walki:') || message.includes('Walka z:') || message.includes('Raport z walki:')) {
    return 'combat';
  }
  if (message.includes('☠️') || message.includes('Porażka') || message.includes('Zostałeś powalony')) {
    return 'critical';
  }
  if (
    message.includes('🏆') ||
    message.includes('Pokonano') ||
    message.includes('🛒') ||
    message.includes('Zakupiono') ||
    message.includes('💰') ||
    message.includes('skarb') ||
    message.includes('Awans') ||
    message.includes('Zadanie') ||
    message.includes('Misj') ||
    message.includes('Osiągnięcie') ||
    message.includes('Wkroczono do') ||
    message.includes('Awansował') ||
    message.includes('Nowy poziom') ||
    message.includes('Artefakt') ||
    message.includes('Tajemnic') ||
    message.includes('Klucz') ||
    message.includes('⭐') ||
    message.includes('🌟') ||
    message.includes('Otrzymano') ||
    message.includes('Zdobyto') ||
    message.includes('Zwycięstwo')
  ) {
    return 'important';
  }
  return 'info';
}

/** Resolves destination map, display label, and arrival bark for a travel signpost prop. */
export function resolveTravelSignpostDestination(
  propId: string,
  currentMapId: MapId
): { mapId: MapId; label: string; bark: string } {
  if (propId.includes('dungeon') || propId.includes('sanctum')) {
    return {
      mapId: 'sanctum_dungeon',
      label: 'Lochy i Jaskinie Aethelgardu',
      bark: 'Zstąpiłem w głąb ponurych lochów i jaskiń Aethelgardu!'
    };
  }
  if (propId.includes('clearing') || propId.includes('forest')) {
    return {
      mapId: 'forest_clearing',
      label: 'Polana Wilczego Ognia',
      bark: 'Powróciłem na Polanę Wilczego Ognia.'
    };
  }
  if (propId.includes('village')) {
    return {
      mapId: 'slavic_village',
      label: 'Słowiańska Osada i Targowisko',
      bark: 'Dotarłem do słowiańskiej osady i targowiska!'
    };
  }
  const mapId: MapId = currentMapId === 'forest_clearing' ? 'slavic_village' : 'forest_clearing';
  return mapId === 'slavic_village'
    ? {
        mapId,
        label: 'Słowiańska Osada i Targowisko',
        bark: 'Dotarłem do słowiańskiej osady i targowiska!'
      }
    : {
        mapId,
        label: 'Polana Wilczego Ognia',
        bark: 'Powróciłem na Polanę Wilczego Ognia.'
      };
}

export interface EnemyAiMovePlan {
  targetTile: { x: number; y: number };
  maxSteps?: number;
  logMessage?: string;
}

export type EnemyAiAttackDecision =
  | {
      kind: 'attack';
      mode: CombatAttackMode;
      apCostOverride?: number;
      damageRangeOverride?: [number, number];
      labelOverride?: string;
    }
  | {
      kind: 'special';
      apCost: number;
      execute: (rng: () => number) => void;
    }
  | {
      kind: 'stop';
    };

export interface NpcPatrolRoutine {
  preferShelter: boolean;
  waitSeconds: number;
  moveSpeed: number;
}

export interface FlankingAdvantage {
  active: boolean;
  kind: 'none' | 'backstab' | 'flank';
  hitBonusPct: number;
  damageMultiplier: number;
  label: string;
}

export function direction8ToUnitVector(dir: Direction8): { x: number; y: number } {
  const v = DIR8_VECTORS[dir];
  const len = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / len, y: v.y / len };
}

/**
 * Pure tactical positioning evaluation:
 * - Backstab: attacking from >110° behind target's facing direction (+15% hit, +20% dmg)
 * - Flank: attacking while a living ally engages the opposite side of the target (+15% hit, +20% dmg)
 */
export function evaluateFlankingAdvantage(params: {
  attacker: { tileX: number; tileY: number };
  target: { tileX: number; tileY: number; direction: Direction8 };
  allies?: ReadonlyArray<{ tileX: number; tileY: number }>;
}): FlankingAdvantage {
  const dx = params.attacker.tileX - params.target.tileX;
  const dy = params.attacker.tileY - params.target.tileY;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.01) {
    return { active: false, kind: 'none', hitBonusPct: 0, damageMultiplier: 1, label: '' };
  }
  const ax = dx / dist;
  const ay = dy / dist;

  // 1. Companion flanking check (ally adjacent on opposite side)
  if (params.allies && params.allies.length > 0) {
    for (const ally of params.allies) {
      const adx = ally.tileX - params.target.tileX;
      const ady = ally.tileY - params.target.tileY;
      const aDist = Math.hypot(adx, ady);
      if (aDist > 0.01 && aDist <= 1.6) {
        const dotAlly = ax * (adx / aDist) + ay * (ady / aDist);
        if (dotAlly <= -0.25) {
          return {
            active: true,
            kind: 'flank',
            hitBonusPct: 15,
            damageMultiplier: 1.2,
            label: 'Flankowanie (+15% traf. · +20% obr.)'
          };
        }
      }
    }
  }

  // 2. Backstab check (attacker behind target's facing vector, > ~110 deg)
  const face = direction8ToUnitVector(params.target.direction);
  const dotFace = ax * face.x + ay * face.y;
  if (dotFace <= -0.35) {
    return {
      active: true,
      kind: 'backstab',
      hitBonusPct: 15,
      damageMultiplier: 1.2,
      label: 'Cios w plecy (+15% traf. · +20% obr.)'
    };
  }

  return { active: false, kind: 'none', hitBonusPct: 0, damageMultiplier: 1, label: '' };
}

/**
 * Pure Opportunity Attack check: returns living hostile melee enemies whose engagement zone
 * (<= 1.55 tiles) is being exited without active Guard (Garda).
 */
export function findOpportunityAttackers(params: {
  fromTile: { x: number; y: number };
  toTile: { x: number; y: number };
  playerDefending: boolean;
  enemies: ReadonlyArray<ActorEntity>;
}): ActorEntity[] {
  if (params.playerDefending) return [];
  if (params.fromTile.x === params.toTile.x && params.fromTile.y === params.toTile.y) return [];
  const threateners: ActorEntity[] = [];
  for (const enemy of params.enemies) {
    if (!enemy.combat?.isAlive || !enemy.combat.isHostile) continue;
    const startDist = Math.hypot(enemy.tileX - params.fromTile.x, enemy.tileY - params.fromTile.y);
    const endDist = Math.hypot(enemy.tileX - params.toTile.x, enemy.tileY - params.toTile.y);
    if (startDist <= 1.55 && endDist > 1.55) {
      threateners.push(enemy);
    }
  }
  return threateners;
}

/**
 * Pure helper adjusting NPC patrol cadence & shelter preference based on night/storm atmosphere.
 * NPCs never disappear from the map (quests stay accessible), but slow down or gather near
 * campfires / eaves at night or in heavy rain.
 */
export function computeNpcPatrolRoutine(
  ambientLightIntensity: number,
  weather: WeatherMode
): NpcPatrolRoutine {
  const isNight = ambientLightIntensity < 0.45;
  const isStormy = weather === 'rain' || weather === 'spark_storm';
  if (isNight || isStormy) {
    return {
      preferShelter: true,
      waitSeconds: isStormy ? 5.4 : 4.6,
      moveSpeed: 1.65
    };
  }
  return {
    preferShelter: false,
    waitSeconds: 2.8,
    moveSpeed: 2.2
  };
}

export class CrpgGameState {
  public map!: IsometricWorldMap;
  public fov!: FovGridState;
  public player!: ActorEntity;
  public readonly npcs: ActorEntity[] = [];
  public onCombatAttackResolved?: (event: CombatAttackEvent) => void;
  public onCombatAttackSwing?: (event: CombatSwingEvent) => void;
  public combatAnimLockTimer = 0;
  public enemyTurnSpeedMultiplier = 1.0;
  public isEnemyTurnFastForwardHeld = false;
  private readonly combatSwingListeners = new Set<(event: CombatSwingEvent) => void>();
  private readonly pendingCombatImpacts: PendingCombatImpact[] = [];
  public getCombatQuickBeltSlots?: () => Array<CombatQuickBeltSlot | null>;
  public onUseCombatQuickBeltSlot?: (slotIndex: number) => boolean;
  public isStealthActive = false;
  public isPlayerRunning = false;
  public isSurpriseAmbushActive = false;
  public surpriseBonusPending = false;
  public onStealthDetectionCheck?: (enemy: ActorEntity, distance: number) => boolean;
  /** Optional host hook invoked before dungeon auto-aggro / stealth detection starts combat. Return true if handled. */
  public onAutoAggroCombatStart?: (npcId: string) => boolean;
  /** Optional host predicate returning true when an external DOM modal/dialogue is open (pauses dungeon auto-aggro). */
  public isExternalModalOpen?: () => boolean;
  private readonly combatAttackListeners = new Set<(event: CombatAttackEvent) => void>();

  public toggleStealth(): boolean {
    if (this.combatState.active) {
      this.addLog('Nie możesz wejść w tryb skradania podczas otwartej walki.', 'info');
      return false;
    }
    this.isStealthActive = !this.isStealthActive;
    if (this.isStealthActive) {
      this.isPlayerRunning = false;
      this.addLog('Tryb skradania aktywny — unikaj stożków wzroku wrogów, aby zaatakować z zaskoczenia.', 'info');
    } else {
      this.addLog('Wstajesz z ukrycia.', 'info');
    }
    return this.isStealthActive;
  }

  public useCombatQuickBeltSlot(slotIndex: number): boolean {
    if (
      !this.combatState.active ||
      this.isSequentialEnemyTurnActive ||
      this.isCombatAnimationLocked() ||
      this.combatState.activeTurnActorId !== this.player.id
    ) {
      return false;
    }
    if (this.onUseCombatQuickBeltSlot) {
      return this.onUseCombatQuickBeltSlot(slotIndex);
    }
    return false;
  }

  public isSequentialEnemyTurnActive = false;
  public enemyCombatMoveSpeed = 4.6;
  public enemyCombatPauseScale = 0.55;
  public pendingSurpriseAttack = false;
  private pendingEnemyCombatTurnIds: string[] = [];
  private currentEnemyTurnPhase: 'move' | 'pause_before_attack' | 'attack' | 'pause_after_attack' = 'move';
  private enemyTurnPhaseTimer = 0;
  private currentEnemyAttacksThisTurn = 0;

  public addCombatAttackListener(listener: (event: CombatAttackEvent) => void): () => void {
    this.combatAttackListeners.add(listener);
    return () => {
      this.combatAttackListeners.delete(listener);
    };
  }

  public addCombatSwingListener(listener: (event: CombatSwingEvent) => void): () => void {
    this.combatSwingListeners.add(listener);
    return () => {
      this.combatSwingListeners.delete(listener);
    };
  }

  public triggerCombatAttackSwing(event: CombatSwingEvent): void {
    for (const listener of this.combatSwingListeners) {
      try {
        listener(event);
      } catch (err) {
        console.error('Error in combat swing listener:', err);
      }
    }
    this.onCombatAttackSwing?.(event);
  }

  public scheduleCombatImpact(delaySec: number, fire: () => void): void {
    if (delaySec <= 0.001) {
      fire();
      return;
    }
    this.pendingCombatImpacts.push({ delaySec, fire });
  }

  public flushPendingCombatImpacts(): void {
    while (this.pendingCombatImpacts.length > 0) {
      const next = this.pendingCombatImpacts.shift();
      try {
        next?.fire();
      } catch (err) {
        console.error('Error flushing combat impact:', err);
      }
    }
  }

  public isCombatAnimationLocked(): boolean {
    return this.combatAnimLockTimer > 0.01 || this.pendingCombatImpacts.length > 0;
  }

  public getEffectiveEnemyTurnSpeed(): number {
    if (this.isEnemyTurnFastForwardHeld) {
      return Math.max(2.0, this.enemyTurnSpeedMultiplier);
    }
    return Math.max(0.5, this.enemyTurnSpeedMultiplier);
  }

  public getAliveHostileCount(): number {
    let count = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (n.combat && n.combat.isAlive && n.combat.isHostile) count++;
    }
    return count;
  }

  public triggerCombatAttackResolved(event: CombatAttackEvent): void {
    for (const listener of this.combatAttackListeners) {
      try {
        listener(event);
      } catch (err) {
        console.error('Error in combat attack listener:', err);
      }
    }
    this.onCombatAttackResolved?.(event);
  }
  public readonly statSheet: CharacterStatSheet;
  public readonly backpack: InventoryContainer;
  public readonly equipmentManager: EquipmentManager;
  public progression: CharacterProgressionState = createInitialProgressionState();
  public readonly combatState: TurnBasedCombatSession = {
    active: false,
    round: 1,
    participantIds: [],
    activeTurnActorId: null,
    selectedAttackMode: 'quick',
    selectedTargetId: null,
    floatingTexts: []
  };
  public readonly logs: string[] = [];
  public readonly chronicleEntries: ChronicleEntry[] = [];
  public readonly combatLogs: string[] = [];
  public readonly combatReports: Record<string, CombatReport> = {};
  public activeCombatReportId: string | null = null;
  public lastLogSeverity: LogSeverity = 'info';
  public lastLogTimestamp: number = 0;
  public activeDialogue: { actorId: string; node: DialogueNode } | null = null;
  public pendingCombatConfirmation: {
    npcId: string;
    npcName: string;
    difficultyLabel: string;
  } | null = null;
  public siekance: number = 45;
  public lastDuplicateSaleResult: {
    soldCount: number;
    earnedTotal: number;
    itemsSold: Array<{ name: string; count: number; earned: number }>;
  } | null = null;
  public fogOfWarEnabled = false;
  public wallCutawayEnabled = true;
  public ambientLightIntensity = 0.46;
  public activeWeather: WeatherMode = 'clear';
  public mapRevision = 1;
  public sceneLoadNonce = 0;

  public bumpMapRevision(): void {
    this.mapRevision++;
  }

  /**
   * Returns a flat list of all definitionIds currently held in the backpack or equipped,
   * preserving backward-compatibility with existing map/quest checks.
   */
  public get inventory(): string[] {
    const ids: string[] = [];
    for (const entry of this.backpack.getOccupiedSlots()) {
      if (entry.item) {
        ids.push(entry.item.definitionId);
      }
    }
    for (const eq of Object.values(this.equipmentManager.getAllEquipped())) {
      if (eq && !ids.includes(eq.definitionId)) {
        ids.push(eq.definitionId);
      }
    }
    return ids;
  }

  constructor(initialMapId: MapId = 'forest_clearing') {
    const baseAttrs = {
      might: 15,
      finesse: 13,
      resolve: 14,
      lore: 14,
      perception: 15
    };

    const playerRecipe: CharacterVisualRecipe = {
      id: 'player_hero',
      name: 'Kaelen Vane',
      title: 'Wędrowiec z Wilczego Szlaku',
      seed: 1001,
      skinTone: { r: 232, g: 194, b: 164 },
      hairColor: { r: 36, g: 28, b: 24 },
      hairStyle: 'noble_crest',
      equipment: {
        head: null,
        torso: 'torso_warden_brigandine',
        cloak: null,
        legs: 'legs_leather_boots',
        mainHand: 'weapon_sunblade_longsword',
        offHand: 'offhand_torch'
      },
      attributes: { ...baseAttrs }
    };

    this.player = {
      id: 'player_hero',
      recipe: playerRecipe,
      x: 15.5,
      y: 17.5,
      z: 0,
      tileX: 15,
      tileY: 17,
      direction: 0,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      speechBubbleText: null,
      speechBubbleTimer: 0,
      combat: {
        isHostile: false,
        aggroRadius: 0,
        hp: 215,
        maxHp: 215,
        ap: 11,
        maxAp: 11,
        proficiencies: createDefaultProficiencies(),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 0,
        lootTable: [],
        isAlive: true
      }
    };

    this.statSheet = new CharacterStatSheet(baseAttrs);
    this.backpack = new InventoryContainer(20, this.statSheet.getMaxCarryWeight());
    this.equipmentManager = new EquipmentManager(this.backpack, this.statSheet);

    const syncPlayerCombatMax = (): void => {
      if (!this.player?.combat) return;
      const derived = computeDerivedCombatStats(
        this.statSheet,
        this.player.combat.proficiencies,
        this.player.recipe.equipment.mainHand,
        this.player.recipe.equipment.offHand,
        this.player.combat.defending,
        this.player.combat.dazedHeadTurns > 0,
        this.player.combat.customArmorBonus ?? 0,
        this.player.combat.customDamageBonus ?? 0,
        this.getPlayerProgressionBonuses()
      );
      const prevMaxHp = this.player.combat.maxHp;
      this.player.combat.maxHp = derived.maxHp;
      if (this.player.combat.hp > derived.maxHp || this.player.combat.hp === prevMaxHp) {
        this.player.combat.hp = derived.maxHp;
      }
      const prevMaxMana = this.player.combat.maxMana ?? derived.maxMana;
      const curMana = this.player.combat.mana ?? derived.maxMana;
      this.player.combat.maxMana = derived.maxMana;
      if (curMana > derived.maxMana || curMana === prevMaxMana) {
        this.player.combat.mana = derived.maxMana;
      } else {
        this.player.combat.mana = curMana;
      }
      this.player.combat.maxAp = derived.maxAp;
      if (!this.combatState.active) {
        this.player.combat.ap = derived.maxAp;
      } else {
        this.player.combat.ap = Math.min(this.player.combat.ap, derived.maxAp);
      }
    };

    // Sync CharacterStatSheet and Visual Paperdoll whenever equipment or stats change
    this.statSheet.onStatsChanged(() => {
      this.backpack.maxWeight = this.statSheet.getMaxCarryWeight();
      if (this.player) {
        this.player.recipe = {
          ...this.player.recipe,
          attributes: this.statSheet.getEffectiveAttributes()
        };
      }
      syncPlayerCombatMax();
    });

    this.equipmentManager.onEquipmentChanged(() => {
      if (this.player) {
        this.player.recipe = {
          ...this.player.recipe,
          equipment: this.equipmentManager.toVisualLoadout(),
          attributes: this.statSheet.getEffectiveAttributes()
        };
      }
      syncPlayerCombatMax();
    });

    this.resetToNewGame(initialMapId);
  }

  /**
   * Resets the entire game state back to a brand-new pristine game.
   * Completely restores starter equipment, clears backpack, resets siekańce,
   * base attributes, combat state, chronicle logs, and reloads the starting map.
   */
  public resetToNewGame(initialMapId: MapId = 'forest_clearing'): void {
    const baseAttrs = {
      might: 15,
      finesse: 13,
      resolve: 14,
      lore: 14,
      perception: 15
    };

    this.progression = createInitialProgressionState();
    syncSkillModifiersOnStatSheet(this.progression, this.statSheet);
    this.statSheet.setBaseAttributes(baseAttrs);

    this.player.recipe = {
      id: 'player_hero',
      name: 'Kaelen Vane',
      title: 'Wędrowiec z Wilczego Szlaku',
      seed: 1001,
      skinTone: { r: 232, g: 194, b: 164 },
      hairColor: { r: 36, g: 28, b: 24 },
      hairStyle: 'noble_crest',
      equipment: {
        head: null,
        torso: 'torso_warden_brigandine',
        cloak: null,
        legs: 'legs_leather_boots',
        mainHand: 'weapon_sunblade_longsword',
        offHand: 'offhand_torch'
      },
      attributes: { ...baseAttrs }
    };

    this.player.direction = 0;
    this.player.isMoving = false;
    this.player.animFrame = 0;
    this.player.animTimer = 0;
    this.player.path = [];
    this.player.speechBubbleText = null;
    this.player.speechBubbleTimer = 0;

    if (this.player.combat) {
      this.player.combat.isHostile = false;
      this.player.combat.aggroRadius = 0;
      this.player.combat.hp = 215;
      this.player.combat.maxHp = 215;
      this.player.combat.mana = 90;
      this.player.combat.maxMana = 90;
      this.player.combat.ap = 11;
      this.player.combat.maxAp = 11;
      this.player.combat.proficiencies = createDefaultProficiencies();
      this.player.combat.defending = false;
      this.player.combat.dazedHeadTurns = 0;
      this.player.combat.crippledLegsTurns = 0;
      this.player.combat.xpReward = 0;
      this.player.combat.lootTable = [];
      this.player.combat.isAlive = true;
    }

    this.equipmentManager.clearAllEquipped();
    this.backpack.clearAllSlots();

    // Equip starter gear
    this.equipmentManager.equipDirectInstance(createItemInstance('torso_warden_brigandine', 1), 'torso');
    this.equipmentManager.equipDirectInstance(createItemInstance('legs_leather_boots', 1), 'legs');
    this.equipmentManager.equipDirectInstance(createItemInstance('weapon_sunblade_longsword', 1), 'mainHand');
    this.equipmentManager.equipDirectInstance(createItemInstance('offhand_torch', 1), 'offHand');
    this.equipmentManager.equipDirectInstance(createItemInstance('ring_wolf_signet', 1), 'ring1');

    // Add initial items to backpack for immediate comparison & loadout customization
    this.backpack.tryAddItem(createItemInstance('torso_linen_tunic', 1), true);
    this.backpack.tryAddItem(createItemInstance('helm_shadow_hood', 1), true);
    this.backpack.tryAddItem(createItemInstance('offhand_heraldic_shield', 1), true);
    this.backpack.tryAddItem(createItemInstance('ring_emerald_seal', 1), true);
    this.backpack.tryAddItem(createItemInstance('torso_slavic_lamellar', 1), true);
    this.backpack.tryAddItem(createItemInstance('cloak_ranger_quiver', 1), true);
    this.backpack.tryAddItem(createItemInstance('weapon_hunting_bow', 1), true);
    this.backpack.tryAddItem(createItemInstance('offhand_slavic_shield', 1), true);

    this.siekance = 45;
    this.lastDuplicateSaleResult = null;
    this.activeDialogue = null;
    this.pendingCombatConfirmation = null;
    this.logs.length = 0;
    this.chronicleEntries.length = 0;
    this.combatLogs.length = 0;
    for (const key of Object.keys(this.combatReports)) {
      delete this.combatReports[key];
    }
    this.activeCombatReportId = null;

    this.combatState.active = false;
    this.isSequentialEnemyTurnActive = false;
    this.pendingEnemyCombatTurnIds = [];
    this.combatState.round = 1;
    this.combatState.participantIds = [];
    this.combatState.activeTurnActorId = null;
    this.combatState.selectedTargetId = null;
    this.combatState.floatingTexts = [];

    this.loadMap(initialMapId);
  }

  protected clearPendingPlayerActions(): void {
    this.player.pendingInteractionPropId = null;
    this.player.pendingDialogueActorId = null;
    this.player.pendingAttackTargetId = null;
    this.player.pendingLootCorpseId = null;
  }

  protected clearPendingCombatRuntime(): void {
    this.pendingCombatImpacts.length = 0;
    this.combatAnimLockTimer = 0;
    this.isEnemyTurnFastForwardHeld = false;
    this.progression.activeCooldowns = {};
  }

  /**
   * Bresenham tile line-of-sight check: returns false if an intermediate tile has
   * a sight-blocking prop (walls, closed doors, buildings).
   */
  public hasTileLineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    let cx = Math.floor(x0);
    let cy = Math.floor(y0);
    const tx = Math.floor(x1);
    const ty = Math.floor(y1);
    const dx = Math.abs(tx - cx);
    const dy = Math.abs(ty - cy);
    const sx = cx < tx ? 1 : -1;
    const sy = cy < ty ? 1 : -1;
    let err = dx - dy;

    while (cx !== tx || cy !== ty) {
      const e2 = err * 2;
      if (e2 > -dy) {
        err -= dy;
        cx += sx;
      }
      if (e2 < dx) {
        err += dx;
        cy += sy;
      }
      if (cx === tx && cy === ty) break;
      const prop = this.getPropAtTile(cx, cy);
      if (prop && prop.blocksSight && !prop.isOpen) {
        return false;
      }
    }
    return true;
  }

  protected resetRuntimeStateForCustomMap(): void {
    this.npcs.length = 0;
    this.activeDialogue = null;
    this.pendingCombatConfirmation = null;
    this.clearPendingPlayerActions();
    this.combatState.active = false;
    this.isSequentialEnemyTurnActive = false;
    this.pendingEnemyCombatTurnIds = [];
    this.combatState.round = 1;
    this.combatState.participantIds = [];
    this.combatState.activeTurnActorId = null;
    this.combatState.selectedTargetId = null;
    this.combatState.floatingTexts = [];
    this.isStealthActive = false;
    this.isSurpriseAmbushActive = false;
    this.surpriseBonusPending = false;
    this.clearPendingCombatRuntime();
  }

  public loadMap(mapId: MapId): void {
    this.map =
      mapId === 'forest_clearing'
        ? createForestClearingMap()
        : mapId === 'slavic_village'
          ? createSlavicVillageMap()
          : createSanctumWorldMap();
    this.fov = new FovGridState(this.map.width, this.map.height);
    this.bumpMapRevision();
    this.sceneLoadNonce += 1;
    this.resetRuntimeStateForCustomMap();

    const startX = mapId === 'forest_clearing' ? 15 : mapId === 'slavic_village' ? 22 : 4;
    const startY = mapId === 'forest_clearing' ? 17 : mapId === 'slavic_village' ? 26 : 4;
    this.player.tileX = startX;
    this.player.tileY = startY;
    this.player.x = startX + 0.5;
    this.player.y = startY + 0.5;
    this.player.z = this.map.tiles[startY][startX].z;
    this.player.path = [];
    this.player.isMoving = false;
    this.player.speechBubbleText = null;
    this.player.speechBubbleTimer = 0;

    if (mapId === 'forest_clearing') {
      this.initForestClearingNpcs();
      this.addLog(
        'Witaj na Polanie Wilczego Ognia (32×32). Podnieś porozrzucany ekwipunek oraz Surową Kiełbasę, upiecz ją na ognisku lub ruszaj drogowskazem do Słowiańskiej Osady bądź Lochów!'
      );
    } else if (mapId === 'slavic_village') {
      this.initSlavicVillageNpcs();
      this.addLog(
        'Witaj w powiększonej Osadzie Żerców — Targowisko pod Światowidem (44×44). Obejrzyj kramy kupieckie, porozmawiaj z Kupcem Dobromirem i odwiedź Święty Gaj oraz Kurhan!'
      );
    } else {
      this.initSanctumNpcs();
      this.addLog('Wkroczono do lochów: Sanktuarium Zatopionej Korony & Jaskinie Aethelgardu (36×36). Pokonaj potwory w pieczarach, przedrzyj się przez krypty i zmierz się z Mrocznym Czempionem!');
    }

    this.recomputeFov();
  }

  private initSlavicVillageNpcs(): void {
    // 0. Sovereign King Gniewomir at the Starosta / Kniaź Manor (verbal collapse dialogue)
    const gniewkoRecipe = generateRandomCharacterRecipe(488, 'npc_gniewko');
    gniewkoRecipe.name = 'Król Gniewomir';
    gniewkoRecipe.title = 'Suweren Pogranicza';
    gniewkoRecipe.equipment = {
      head: 'helm_arcane_circlet',
      torso: 'torso_aethel_plate',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_steel_greaves',
      mainHand: 'weapon_sunblade_longsword',
      offHand: 'offhand_slavic_shield'
    };
    this.npcs.push({
      id: 'npc_gniewko',
      recipe: gniewkoRecipe,
      x: 20.5,
      y: 14.5,
      z: this.map.tiles[14][20].z,
      tileX: 20,
      tileY: 14,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_gniewko'
    });

    // 1. Merchant Dobromir at the central marketplace stall
    const dobromirRecipe = generateRandomCharacterRecipe(512, 'npc_dobromir');
    dobromirRecipe.name = 'Kupiec Dobromir';
    dobromirRecipe.title = 'Starszy Targowiska pod Światowidem';
    dobromirRecipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_warden_brigandine',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_leather_boots',
      mainHand: null,
      offHand: 'offhand_grimoire'
    };
    this.npcs.push({
      id: 'npc_dobromir',
      recipe: dobromirRecipe,
      x: 20.5,
      y: 20.5,
      z: this.map.tiles[20][20].z,
      tileX: 20,
      tileY: 20,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_dobromir',
      isMerchant: true
    });

    // 2. Blacksmith Bożydar by the eastern marketplace stall & forge
    const bozydarRecipe = generateRandomCharacterRecipe(576, 'npc_bozydar');
    bozydarRecipe.name = 'Płatnerz Bożydar';
    bozydarRecipe.title = 'Kowal Grodowy';
    bozydarRecipe.hairStyle = 'slavic_parted';
    bozydarRecipe.equipment = {
      head: null,
      torso: 'torso_przeszywanica',
      cloak: null,
      legs: 'legs_leather_boots',
      mainHand: 'weapon_slavic_axe',
      offHand: null
    };
    this.npcs.push({
      id: 'npc_bozydar',
      recipe: bozydarRecipe,
      x: 26.5,
      y: 23.5,
      z: this.map.tiles[23][26].z,
      tileX: 26,
      tileY: 23,
      direction: 5,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_bozydar'
    });

    // 3. Pagan Priest (Żerca) Radogost on the Sacred Grove hill of Światowid
    const radogostRecipe = generateRandomCharacterRecipe(618, 'npc_radogost');
    radogostRecipe.name = 'Żerca Radogost';
    radogostRecipe.title = 'Strażnik Świętego Gaju Światowida';
    radogostRecipe.hairStyle = 'elder_beard';
    radogostRecipe.hairColor = { r: 215, g: 220, b: 226 };
    radogostRecipe.equipment = {
      head: 'helm_druid_antlers',
      torso: 'torso_slavic_giezlo',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_lapcie',
      mainHand: 'weapon_astral_staff',
      offHand: 'offhand_grimoire'
    };
    this.npcs.push({
      id: 'npc_radogost',
      recipe: radogostRecipe,
      x: 10.5,
      y: 10.5,
      z: this.map.tiles[10][10].z,
      tileX: 10,
      tileY: 10,
      direction: 3,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_radogost'
    });

    // 4. Herbalist Wisława at the herbalist marketplace stall
    const wislawaRecipe = generateRandomCharacterRecipe(642, 'npc_wislawa');
    wislawaRecipe.name = 'Zielarka Wisława';
    wislawaRecipe.title = 'Zielarka • Eliksiry i Zioła';
    wislawaRecipe.hairStyle = 'wreath_braids';
    wislawaRecipe.hairColor = { r: 178, g: 132, b: 68 };
    wislawaRecipe.equipment = {
      head: null,
      torso: 'torso_slavic_giezlo',
      cloak: null,
      legs: 'legs_lapcie',
      mainHand: null,
      offHand: 'offhand_grimoire'
    };
    this.npcs.push({
      id: 'npc_wislawa',
      recipe: wislawaRecipe,
      x: 23.5,
      y: 19.5,
      z: this.map.tiles[19][23].z,
      tileX: 23,
      tileY: 19,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_wislawa',
      isMerchant: true
    });

    // 5. Peasant Sambor guarding the village granary
    const samborRecipe = generateRandomCharacterRecipe(684, 'npc_sambor');
    samborRecipe.name = 'Kmieć Sambor';
    samborRecipe.title = 'Gospodarz Spichlerza';
    samborRecipe.hairStyle = 'slavic_parted';
    samborRecipe.equipment = {
      head: 'helm_klobuk',
      torso: 'torso_slavic_giezlo',
      cloak: null,
      legs: 'legs_lapcie',
      mainHand: null,
      offHand: null
    };
    this.npcs.push({
      id: 'npc_sambor',
      recipe: samborRecipe,
      x: 15.5,
      y: 13.5,
      z: this.map.tiles[13][15].z,
      tileX: 15,
      tileY: 13,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_sambor'
    });

    // 6. Town Guard Miłosz patrolling the marketplace and cottages
    const miloszRecipe = generateRandomCharacterRecipe(724, 'npc_milosz_patrol');
    miloszRecipe.name = 'Drużynnik Miłosz';
    miloszRecipe.title = 'Strażnik Grodowy';
    miloszRecipe.equipment = {
      head: 'helm_szyszak',
      torso: 'torso_przeszywanica',
      cloak: 'cloak_steel_pauldrons',
      legs: 'legs_steel_greaves',
      mainHand: 'weapon_slavic_axe',
      offHand: 'offhand_slavic_shield'
    };
    this.npcs.push({
      id: 'npc_milosz_patrol',
      recipe: miloszRecipe,
      x: 21.5,
      y: 25.5,
      z: this.map.tiles[25][21].z,
      tileX: 21,
      tileY: 25,
      direction: 2,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      patrolPoints: [
        { x: 21, y: 25 },
        { x: 25, y: 21 },
        { x: 22, y: 17 },
        { x: 18, y: 21 }
      ],
      patrolIndex: 0,
      patrolWaitTimer: 1.5
    });

    // 7. SLAVIC BESTIARY: Zardzewiały Woj Mogił (Ancestral Kurhan, x=35, y=8, Z=2)
    const wojKurhanRecipe = generateRandomCharacterRecipe(915, 'enemy_kurhan_skeleton');
    wojKurhanRecipe.name = 'Zardzewiały Woj Mogił';
    wojKurhanRecipe.title = '💀 [KURHAN] Ożywieńczy Tarczownik Kniazia';
    wojKurhanRecipe.attributes = {
      might: 17,
      finesse: 13,
      resolve: 16,
      lore: 10,
      perception: 13
    };
    wojKurhanRecipe.equipment = {
      head: 'helm_szyszak',
      torso: 'torso_przeszywanica',
      cloak: 'cloak_steel_pauldrons',
      legs: 'legs_leather_boots',
      mainHand: 'weapon_slavic_axe',
      offHand: 'offhand_slavic_shield'
    };
    this.npcs.push({
      id: 'enemy_kurhan_skeleton',
      recipe: wojKurhanRecipe,
      x: 35.5,
      y: 8.5,
      z: this.map.tiles[8][35].z,
      tileX: 35,
      tileY: 8,
      direction: 6,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'very_hard',
        difficultyLabel: '🔴 UMARŁY WOJ',
        aggroRadius: 3.8,
        hp: 135,
        maxHp: 135,
        ap: 10,
        maxAp: 10,
        proficiencies: createDefaultProficiencies({ axes_blunt: 85, unarmed_shield: 80 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 8,
        lootTable: ['weapon_slavic_axe', 'offhand_slavic_shield', 'trinket_kolowrot'],
        isAlive: true,
        customArmorBonus: 12,
        customDamageBonus: 6
      }
    });
  }

  private initForestClearingNpcs(): void {
    // 1. Captain Vaelen resting by the campfire
    const vaelenRecipe = generateRandomCharacterRecipe(202, 'npc_vaelen');
    vaelenRecipe.name = 'Kapitan Vaelen';
    vaelenRecipe.title = 'Zwiadowca Puszczy';
    vaelenRecipe.equipment = {
      head: 'helm_dread_plate',
      torso: 'torso_aethel_plate',
      cloak: 'cloak_steel_pauldrons',
      legs: 'legs_steel_greaves',
      mainHand: 'weapon_sunblade_longsword',
      offHand: 'offhand_heraldic_shield'
    };
    this.npcs.push({
      id: 'npc_vaelen',
      recipe: vaelenRecipe,
      x: 16.5,
      y: 14.5,
      z: this.map.tiles[14][16].z,
      tileX: 16,
      tileY: 14,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_vaelen'
    });

    // 2. Scholar Lyra examining the Ancient Druid Hill
    const lyraRecipe = generateRandomCharacterRecipe(303, 'npc_lyra');
    lyraRecipe.name = 'Uczona Lyra';
    lyraRecipe.title = 'Badaczka Leśnych Run';
    lyraRecipe.equipment = {
      head: 'helm_arcane_circlet',
      torso: 'torso_archmage_robes',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_leather_boots',
      mainHand: 'weapon_astral_staff',
      offHand: 'offhand_grimoire'
    };
    this.npcs.push({
      id: 'npc_lyra',
      recipe: lyraRecipe,
      x: 9.5,
      y: 8.5,
      z: this.map.tiles[8][9].z,
      tileX: 9,
      tileY: 8,
      direction: 5,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_lyra'
    });

    // 2b. Wandering Merchant Bogusz resting by the eastern herbalist cottage (tile 21, 20)
    const boguszRecipe = generateRandomCharacterRecipe(731, 'npc_bogusz');
    boguszRecipe.name = 'Wędrowny Kramarz Bogusz';
    boguszRecipe.title = 'Kupiec Szlaku Puszczańskiego';
    boguszRecipe.hairStyle = 'slavic_parted';
    boguszRecipe.equipment = {
      head: 'helm_ranger_cowl',
      torso: 'torso_slavic_lamellar',
      cloak: 'cloak_ranger_quiver',
      legs: 'legs_leather_boots',
      mainHand: 'weapon_hunting_bow',
      offHand: 'offhand_torch'
    };
    this.npcs.push({
      id: 'npc_bogusz',
      recipe: boguszRecipe,
      x: 21.5,
      y: 20.5,
      z: this.map.tiles[20][21].z,
      tileX: 21,
      tileY: 20,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_bogusz',
      isMerchant: true
    });

    // 2c. Alchemist & Guślarz Boruta near the clearing campfire (tile 18, 17)
    const guslarzRecipe = generateRandomCharacterRecipe(755, 'npc_guslarz');
    guslarzRecipe.name = 'Guślarz Boruta';
    guslarzRecipe.title = 'Guślarz • Eliksiry i Wywary';
    guslarzRecipe.hairStyle = 'elder_beard';
    guslarzRecipe.hairColor = { r: 205, g: 210, b: 218 };
    guslarzRecipe.equipment = {
      head: 'helm_druid_antlers',
      torso: 'torso_archmage_robes',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_lapcie',
      mainHand: 'weapon_astral_staff',
      offHand: 'offhand_grimoire'
    };
    this.npcs.push({
      id: 'npc_guslarz',
      recipe: guslarzRecipe,
      x: 18.5,
      y: 17.5,
      z: this.map.tiles[17][18].z,
      tileX: 18,
      tileY: 17,
      direction: 5,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_guslarz',
      isMerchant: true
    });

    // 3. Patrolling Forest Ranger walking across the clearing & hill stairs
    const patrolRecipe = generateRandomCharacterRecipe(408, 'npc_warden_patrol');
    patrolRecipe.name = 'Tropiciel Aldric';
    patrolRecipe.title = 'Strażnik Szlaku';
    this.npcs.push({
      id: 'npc_warden_patrol',
      recipe: patrolRecipe,
      x: 13.5,
      y: 20.5,
      z: this.map.tiles[20][13].z,
      tileX: 13,
      tileY: 20,
      direction: 2,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      patrolPoints: [
        { x: 13, y: 20 },
        { x: 19, y: 18 },
        { x: 16, y: 12 },
        { x: 10, y: 9 }
      ],
      patrolIndex: 0,
      patrolWaitTimer: 1.5
    });

    // 4. EASY TEST ENEMY: Zdziczały Maruder Szlaku (South-West Clearing, x=10, y=21)
    const easyRecipe = generateRandomCharacterRecipe(801, 'enemy_bandit_easy');
    easyRecipe.name = 'Zdziczały Maruder Szlaku';
    easyRecipe.title = '🟢 [ŁATWY] Maruder z Uroczyska';
    easyRecipe.attributes = {
      might: 10,
      finesse: 10,
      resolve: 9,
      lore: 6,
      perception: 10
    };
    easyRecipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_linen_tunic',
      cloak: null,
      legs: 'legs_leather_boots',
      mainHand: 'weapon_sunblade_longsword',
      offHand: null
    };
    this.npcs.push({
      id: 'enemy_bandit_easy',
      recipe: easyRecipe,
      x: 10.5,
      y: 21.5,
      z: this.map.tiles[21][10].z,
      tileX: 10,
      tileY: 21,
      direction: 1,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'easy',
        difficultyLabel: '🟢 ŁATWY',
        aggroRadius: 3.5,
        hp: 48,
        maxHp: 48,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies({ blades: 56 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 4,
        lootTable: ['item_raw_sausage'],
        isAlive: true,
        customArmorBonus: -2,
        customDamageBonus: -4
      }
    });

    // 5. NORMAL TEST ENEMY: Najemny Wiarus — Kosynier z Jaru (South-East Clearing, x=21, y=19)
    const normalRecipe = generateRandomCharacterRecipe(805, 'enemy_mercenary_normal');
    normalRecipe.name = 'Najemny Wiarus z Jaru';
    normalRecipe.title = '🟡 [NORMALNY] Dezerter Straży';
    normalRecipe.attributes = {
      might: 13,
      finesse: 12,
      resolve: 12,
      lore: 8,
      perception: 12
    };
    normalRecipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_warden_brigandine',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_leather_boots',
      mainHand: 'weapon_sunblade_longsword',
      offHand: 'offhand_heraldic_shield'
    };
    this.npcs.push({
      id: 'enemy_mercenary_normal',
      recipe: normalRecipe,
      x: 21.5,
      y: 19.5,
      z: this.map.tiles[19][21].z,
      tileX: 21,
      tileY: 19,
      direction: 6,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'normal',
        difficultyLabel: '🟡 NORMALNY',
        aggroRadius: 3.5,
        hp: 96,
        maxHp: 96,
        ap: 10,
        maxAp: 10,
        proficiencies: createDefaultProficiencies({ blades: 74 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 6,
        lootTable: ['ring_wolf_signet'],
        isAlive: true,
        customArmorBonus: 4,
        customDamageBonus: 2
      }
    });

    // 6. VERY HARD TEST ENEMY: Upadły Czempion Aethelgardu (North-East Ruins, x=22, y=13)
    const hardRecipe = generateRandomCharacterRecipe(809, 'enemy_dread_champion_hard');
    hardRecipe.name = 'Upadły Czempion Aethelgardu';
    hardRecipe.title = '🔴 [BARDZO TRUDNY] Zakuty Strażnik Kurhanu';
    hardRecipe.attributes = {
      might: 19,
      finesse: 14,
      resolve: 18,
      lore: 12,
      perception: 15
    };
    hardRecipe.equipment = {
      head: 'helm_dread_plate',
      torso: 'torso_aethel_plate',
      cloak: 'cloak_steel_pauldrons',
      legs: 'legs_steel_greaves',
      mainHand: 'weapon_Executioner_axe',
      offHand: null
    };
    this.npcs.push({
      id: 'enemy_dread_champion_hard',
      recipe: hardRecipe,
      x: 22.5,
      y: 13.5,
      z: this.map.tiles[13][22].z,
      tileX: 22,
      tileY: 13,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'very_hard',
        difficultyLabel: '🔴 BARDZO TRUDNY',
        aggroRadius: 3.8,
        hp: 168,
        maxHp: 168,
        ap: 11,
        maxAp: 11,
        proficiencies: createDefaultProficiencies({ axes_blunt: 92 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 10,
        lootTable: ['weapon_Executioner_axe', 'torso_aethel_plate'],
        isAlive: true,
        customArmorBonus: 18,
        customDamageBonus: 8
      }
    });

    // 7. SLAVIC BESTIARY: Leszy — Leśne Licho z Puszczy (Druid Hill, x=8, y=5, Z=2)
    const leszyRecipe = generateRandomCharacterRecipe(911, 'enemy_leszy');
    leszyRecipe.name = 'Leszy — Duch Puszczy';
    leszyRecipe.title = '🌲 [PAN BORU] Pradawny Duch Matecznika';
    leszyRecipe.attributes = {
      might: 16,
      finesse: 14,
      resolve: 18,
      lore: 18,
      perception: 16
    };
    leszyRecipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_archmage_robes',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_lapcie',
      mainHand: 'weapon_astral_staff',
      offHand: null
    };
    this.npcs.push({
      id: 'enemy_leszy',
      recipe: leszyRecipe,
      x: 8.5,
      y: 5.5,
      z: this.map.tiles[5][8].z,
      tileX: 8,
      tileY: 5,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'very_hard',
        difficultyLabel: '🔴 DUCH PUSZCZY',
        aggroRadius: 4.0,
        hp: 140,
        maxHp: 140,
        ap: 10,
        maxAp: 10,
        proficiencies: createDefaultProficiencies({ runic_staffs: 88 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 9,
        lootTable: ['trinket_motanka', 'item_piolun_herb', 'item_dziurawiec_herb'],
        isAlive: true,
        customArmorBonus: 6,
        customDamageBonus: 6
      }
    });

    // 8. SLAVIC BESTIARY: Utopiec Moczarowy (South-West Pond shore, x=8, y=24, Z=0)
    const utopiecRecipe = generateRandomCharacterRecipe(912, 'enemy_utopiec');
    utopiecRecipe.name = 'Utopiec Moczarowy';
    utopiecRecipe.title = '🌊 [POTWÓR] Zmora z Rzęsy Wodnej';
    utopiecRecipe.attributes = {
      might: 12,
      finesse: 15,
      resolve: 11,
      lore: 7,
      perception: 14
    };
    utopiecRecipe.equipment = {
      head: null,
      torso: 'torso_linen_tunic',
      cloak: null,
      legs: 'legs_lapcie',
      mainHand: null,
      offHand: null
    };
    this.npcs.push({
      id: 'enemy_utopiec',
      recipe: utopiecRecipe,
      x: 8.5,
      y: 24.5,
      z: this.map.tiles[24][8].z,
      tileX: 8,
      tileY: 24,
      direction: 0,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'normal',
        difficultyLabel: '🟡 POTWÓR',
        aggroRadius: 3.5,
        hp: 75,
        maxHp: 75,
        ap: 9,
        maxAp: 9,
        proficiencies: createDefaultProficiencies({ unarmed_shield: 72 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 5,
        lootTable: ['item_dziurawiec_herb', 'trinket_lunula'],
        isAlive: true,
        customArmorBonus: 2,
        customDamageBonus: 2
      }
    });
  }

  private initSanctumNpcs(): void {
    // 0. Shady Merchant / Fence Gniewosz in the Upper Cavern safe alcove (tile 5, 4)
    const gniewoszRecipe = generateRandomCharacterRecipe(842, 'npc_gniewosz');
    gniewoszRecipe.name = 'Paser Gniewosz';
    gniewoszRecipe.title = 'Handlarz z Jaskiniowych Przełęczy';
    gniewoszRecipe.hairStyle = 'short_crop';
    gniewoszRecipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_warden_brigandine',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_leather_boots',
      mainHand: 'weapon_sunblade_longsword',
      offHand: 'offhand_grimoire'
    };
    this.npcs.push({
      id: 'npc_gniewosz',
      recipe: gniewoszRecipe,
      x: 5.5,
      y: 4.5,
      z: this.map.tiles[4][5].z,
      tileX: 5,
      tileY: 4,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_gniewosz',
      isMerchant: true
    });

    // ==========================================
    // ZONE 1: UPPER CAVERNS (4 EASY ENEMIES)
    // ==========================================

    // Easy 1: Jaskiniowy Łupieżca (7, 6)
    const b1Recipe = generateRandomCharacterRecipe(851, 'dungeon_bandit_1');
    b1Recipe.name = 'Jaskiniowy Łupieżca';
    b1Recipe.title = '🟢 [ŁATWY] Maruder Skalnych Pieczar';
    b1Recipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_linen_tunic',
      cloak: null,
      legs: 'legs_leather_boots',
      mainHand: 'weapon_sunblade_longsword',
      offHand: null
    };
    this.npcs.push({
      id: 'dungeon_bandit_1',
      recipe: b1Recipe,
      x: 7.5,
      y: 6.5,
      z: this.map.tiles[6][7].z,
      tileX: 7,
      tileY: 6,
      direction: 2,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'easy',
        difficultyLabel: '🟢 ŁATWY',
        aggroRadius: 3.5,
        hp: 42,
        maxHp: 42,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies({ blades: 50 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 4,
        lootTable: ['item_raw_sausage', 'legs_leather_boots'],
        isAlive: true
      }
    });

    // Easy 2: Kłusownik z Głębin (12, 5)
    const b2Recipe = generateRandomCharacterRecipe(852, 'dungeon_bandit_2');
    b2Recipe.name = 'Kłusownik z Głębin';
    b2Recipe.title = '🟢 [ŁATWY] Zwiadowca Jaskiń';
    b2Recipe.equipment = {
      head: 'helm_ranger_cowl',
      torso: 'torso_linen_tunic',
      cloak: null,
      legs: 'legs_leather_boots',
      mainHand: 'weapon_slavic_axe',
      offHand: null
    };
    this.npcs.push({
      id: 'dungeon_bandit_2',
      recipe: b2Recipe,
      x: 12.5,
      y: 5.5,
      z: this.map.tiles[5][12].z,
      tileX: 12,
      tileY: 5,
      direction: 3,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'easy',
        difficultyLabel: '🟢 ŁATWY',
        aggroRadius: 3.5,
        hp: 45,
        maxHp: 45,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies({ axes_blunt: 52 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 4,
        lootTable: ['item_raw_sausage'],
        isAlive: true
      }
    });

    // Easy 3: Zdziczały Szczurołap (6, 12)
    const b3Recipe = generateRandomCharacterRecipe(853, 'dungeon_skulker');
    b3Recipe.name = 'Zdziczały Szczurołap';
    b3Recipe.title = '🟢 [ŁATWY] Podziemny Włóczęga';
    b3Recipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_slavic_giezlo',
      cloak: null,
      legs: 'legs_lapcie',
      mainHand: 'weapon_sunblade_longsword',
      offHand: null
    };
    this.npcs.push({
      id: 'dungeon_skulker',
      recipe: b3Recipe,
      x: 6.5,
      y: 12.5,
      z: this.map.tiles[12][6].z,
      tileX: 6,
      tileY: 12,
      direction: 1,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'easy',
        difficultyLabel: '🟢 ŁATWY',
        aggroRadius: 3.5,
        hp: 40,
        maxHp: 40,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies({ blades: 48 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 4,
        lootTable: ['item_moon_herbs'],
        isAlive: true
      }
    });

    // Easy 4: Nowicjusz Kultu Cieni (12, 11)
    const b4Recipe = generateRandomCharacterRecipe(854, 'dungeon_cultist_novice');
    b4Recipe.name = 'Nowicjusz Kultu Cieni';
    b4Recipe.title = '🟢 [ŁATWY] Akolita Mrocznych Rytuałów';
    b4Recipe.equipment = {
      head: null,
      torso: 'torso_slavic_giezlo',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_leather_boots',
      mainHand: 'weapon_astral_staff',
      offHand: null
    };
    this.npcs.push({
      id: 'dungeon_cultist_novice',
      recipe: b4Recipe,
      x: 12.5,
      y: 11.5,
      z: this.map.tiles[11][12].z,
      tileX: 12,
      tileY: 11,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'easy',
        difficultyLabel: '🟢 ŁATWY',
        aggroRadius: 3.5,
        hp: 44,
        maxHp: 44,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies({ runic_staffs: 50, blades: 48 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 5,
        lootTable: ['item_piolun_herb', 'trinket_motanka'],
        isAlive: true
      }
    });

    // ==========================================
    // ZONE 2: CATACOMBS & CRYPTS (3 MEDIUM ENEMIES)
    // ==========================================

    // Medium 1: Zbrojny Strażnik Krypt (20, 7)
    const g1Recipe = generateRandomCharacterRecipe(861, 'dungeon_guard_1');
    g1Recipe.name = 'Zbrojny Strażnik Krypt';
    g1Recipe.title = '🟡 [ŚREDNI] Opancerzony Strażnik Grobowców';
    g1Recipe.equipment = {
      head: 'helm_szyszak',
      torso: 'torso_przeszywanica',
      cloak: 'cloak_steel_pauldrons',
      legs: 'legs_steel_greaves',
      mainHand: 'weapon_slavic_axe',
      offHand: 'offhand_slavic_shield'
    };
    this.npcs.push({
      id: 'dungeon_guard_1',
      recipe: g1Recipe,
      x: 20.5,
      y: 7.5,
      z: this.map.tiles[7][20].z,
      tileX: 20,
      tileY: 7,
      direction: 2,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'normal',
        difficultyLabel: '🟡 ŚREDNI',
        aggroRadius: 3.8,
        hp: 75,
        maxHp: 75,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies({ axes_blunt: 68, unarmed_shield: 65 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 9,
        lootTable: ['weapon_slavic_axe', 'offhand_slavic_shield'],
        isAlive: true,
        customArmorBonus: 6,
        customDamageBonus: 3
      }
    });

    // Medium 2: Fanatyczny Tarczownik Cieni (28, 6)
    const g2Recipe = generateRandomCharacterRecipe(862, 'dungeon_guard_2');
    g2Recipe.name = 'Fanatyczny Tarczownik Cieni';
    g2Recipe.title = '🟡 [ŚREDNI] Weteran Mrocznej Gwardii';
    g2Recipe.equipment = {
      head: 'helm_shadow_hood',
      torso: 'torso_warden_brigandine',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_steel_greaves',
      mainHand: 'weapon_sunblade_longsword',
      offHand: 'offhand_heraldic_shield'
    };
    this.npcs.push({
      id: 'dungeon_guard_2',
      recipe: g2Recipe,
      x: 28.5,
      y: 6.5,
      z: this.map.tiles[6][28].z,
      tileX: 28,
      tileY: 6,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'normal',
        difficultyLabel: '🟡 ŚREDNI',
        aggroRadius: 3.8,
        hp: 80,
        maxHp: 80,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies({ blades: 70, unarmed_shield: 70 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 10,
        lootTable: ['torso_przeszywanica', 'weapon_sunblade_longsword'],
        isAlive: true,
        customArmorBonus: 8,
        customDamageBonus: 4
      }
    });

    // Medium 3: Mroczny Guślarz Katakumb (24, 13)
    const g3Recipe = generateRandomCharacterRecipe(863, 'dungeon_cultist_sorcerer');
    g3Recipe.name = 'Mroczny Guślarz Katakumb';
    g3Recipe.title = '🟡 [ŚREDNI] Czarnoksiężnik Przeklętego Kręgu';
    g3Recipe.equipment = {
      head: 'helm_arcane_circlet',
      torso: 'torso_archmage_robes',
      cloak: 'cloak_crimson_mantle',
      legs: 'legs_leather_boots',
      mainHand: 'weapon_astral_staff',
      offHand: 'offhand_grimoire'
    };
    this.npcs.push({
      id: 'dungeon_cultist_sorcerer',
      recipe: g3Recipe,
      x: 24.5,
      y: 13.5,
      z: this.map.tiles[13][24].z,
      tileX: 24,
      tileY: 13,
      direction: 2,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'normal',
        difficultyLabel: '🟡 ŚREDNI',
        aggroRadius: 4.0,
        hp: 68,
        maxHp: 68,
        ap: 9,
        maxAp: 9,
        proficiencies: createDefaultProficiencies({ runic_staffs: 72, blades: 60 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 11,
        lootTable: ['helm_arcane_circlet', 'ring_emerald_seal', 'weapon_astral_staff'],
        isAlive: true,
        customArmorBonus: 4,
        customDamageBonus: 5
      }
    });

    // ==========================================
    // ZONE 3: INNER SANCTUM (1 VERY HARD BOSS)
    // ==========================================

    // Boss: Mroczny Czempion Zatopionej Korony (24, 27)
    const bossRecipe = generateRandomCharacterRecipe(999, 'dungeon_boss_champion');
    bossRecipe.name = 'Mroczny Czempion Zatopionej Korony';
    bossRecipe.title = '🔴 [BOSS] Dawny Władyka Głębin Aethelgardu';
    bossRecipe.attributes = {
      might: 18,
      finesse: 14,
      resolve: 16,
      lore: 12,
      perception: 14
    };
    bossRecipe.equipment = {
      head: 'helm_dread_plate',
      torso: 'torso_aethel_plate',
      cloak: 'cloak_steel_pauldrons',
      legs: 'legs_steel_greaves',
      mainHand: 'weapon_Executioner_axe',
      offHand: 'offhand_heraldic_shield'
    };
    this.npcs.push({
      id: 'dungeon_boss_champion',
      recipe: bossRecipe,
      x: 24.5,
      y: 27.5,
      z: this.map.tiles[27][24].z,
      tileX: 24,
      tileY: 27,
      direction: 2,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: 'very_hard',
        difficultyLabel: '🔴 BOSS LOCHÓW',
        aggroRadius: 4.5,
        hp: 220,
        maxHp: 220,
        ap: 10,
        maxAp: 10,
        proficiencies: createDefaultProficiencies({ axes_blunt: 88, unarmed_shield: 85, blades: 80 }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 25,
        lootTable: [
          'weapon_Executioner_axe',
          'torso_aethel_plate',
          'helm_dread_plate',
          'trinket_kolowrot'
        ],
        isAlive: true,
        customArmorBonus: 16,
        customDamageBonus: 8
      }
    });
  }

  public sayPlayerBark(text: string, durationSeconds = 4.5): void {
    this.player.speechBubbleText = text;
    this.player.speechBubbleTimer = durationSeconds;
    this.addLog(`${this.player.recipe.name}: „${text}”`);
  }

  public sayNpcBark(npcId: string, text: string, durationSeconds = 3.5): void {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) return;
    npc.speechBubbleText = text;
    npc.speechBubbleTimer = durationSeconds;
    this.addLog(`${npc.recipe.name}: „${text}”`);
  }

  public addLog(message: string, severity?: LogSeverity, combatReportId?: string): void {
    const resolvedSeverity = severity ?? detectLogSeverity(message);
    const now = Date.now();
    this.lastLogSeverity = resolvedSeverity;
    this.lastLogTimestamp = now;

    this.logs.unshift(message);
    if (this.logs.length > 80) {
      this.logs.pop();
    }

    const entry: ChronicleEntry = {
      id: 'log_' + now + '_' + Math.random().toString(36).slice(2, 6),
      text: message,
      severity: resolvedSeverity,
      timestamp: now,
      combatReportId
    };
    this.chronicleEntries.unshift(entry);
    if (this.chronicleEntries.length > 80) {
      this.chronicleEntries.pop();
    }
  }

  public addCombatLog(message: string): void {
    this.combatLogs.unshift(message);
    if (this.combatLogs.length > 200) {
      this.combatLogs.pop();
    }
    if (this.activeCombatReportId && this.combatReports[this.activeCombatReportId]) {
      this.combatReports[this.activeCombatReportId].entries.push(message);
    }
  }

  private propGrid: Array<WorldPropEntity | undefined> = [];
  private propGridMapRef: IsometricWorldMap | null = null;
  private propGridPropsLen = -1;

  public rebuildPropGrid(): void {
    const w = this.map.width;
    const h = this.map.height;
    this.propGrid = new Array(w * h);
    const propPriority = (p: WorldPropEntity): number =>
      (p.blocksMovement ? 4 : 0) + (p.blocksSight ? 2 : 0) + (p.interactive ? 1 : 0);
    for (const p of this.map.props) {
      const pPrio = propPriority(p);
      for (let py = p.y; py < p.y + p.sizeY; py++) {
        if (py < 0 || py >= h) continue;
        const rowOffset = py * w;
        for (let px = p.x; px < p.x + p.sizeX; px++) {
          if (px < 0 || px >= w) continue;
          const existing = this.propGrid[rowOffset + px];
          if (!existing || pPrio > propPriority(existing)) {
            this.propGrid[rowOffset + px] = p;
          }
        }
      }
    }
    this.propGridMapRef = this.map;
    this.propGridPropsLen = this.map.props.length;
  }

  public getPropAtTile(x: number, y: number): WorldPropEntity | undefined {
    if (this.propGridMapRef !== this.map || this.propGridPropsLen !== this.map.props.length) {
      this.rebuildPropGrid();
    }
    if (x < 0 || x >= this.map.width || y < 0 || y >= this.map.height) return undefined;
    return this.propGrid[y * this.map.width + x];
  }

  public isTileWalkable(x: number, y: number, ignoreActorId?: string): boolean {
    if (x < 0 || x >= this.map.width || y < 0 || y >= this.map.height) return false;
    const cell = this.map.tiles[y][x];
    if (!cell.walkable) return false;

    const prop = this.getPropAtTile(x, y);
    if (prop) {
      if (prop.kind === 'door') {
        if (!prop.isOpen) return false;
      } else if (prop.blocksMovement) {
        return false;
      }
    }

    if (this.player && this.player.id !== ignoreActorId && this.player.tileX === x && this.player.tileY === y) {
      return false;
    }

    for (const npc of this.npcs) {
      if (npc.combat && !npc.combat.isAlive) continue;
      if (npc.id !== ignoreActorId && npc.tileX === x && npc.tileY === y) {
        return false;
      }
    }

    return true;
  }

  public isTileOpaque(x: number, y: number): boolean {
    if (x < 0 || x >= this.map.width || y < 0 || y >= this.map.height) return true;
    const prop = this.getPropAtTile(x, y);
    if (!prop) return false;
    if (prop.kind === 'door') {
      return !prop.isOpen;
    }
    return prop.blocksSight;
  }

  public recomputeFov(): void {
    if (!this.fogOfWarEnabled) {
      this.fov.revealAll();
      return;
    }
    computeFieldOfView(this.fov, this.player.tileX, this.player.tileY, 10.5, (x, y) =>
      this.isTileOpaque(x, y)
    );
  }

  public pushFloatingCombatText(
    x: number,
    y: number,
    z: number,
    text: string,
    colorHex: number
  ): void {
    this.combatState.floatingTexts.push({
      id: `fct_${Date.now()}_${Math.random()}`,
      x,
      y,
      z,
      text,
      colorHex,
      elapsed: 0,
      duration: 1.55
    });
  }

  public getPlayerProgressionBonuses(includeFirstStrike = false): ProgressionCombatBonuses {
    const shadowRank = getSkillRank(this.progression, 'zwiadowca_cien');
    return {
      ironGripRank: getSkillRank(this.progression, 'witez_chwyt'),
      shieldWallRank: getSkillRank(this.progression, 'witez_mur'),
      catStepRank: getSkillRank(this.progression, 'zwiadowca_krok'),
      steadyHandRank: getSkillRank(this.progression, 'zwiadowca_reka'),
      keenEyeRank: getSkillRank(this.progression, 'zwiadowca_oko'),
      shadowOfForestRank: shadowRank,
      runicEmpowerRank: getSkillRank(this.progression, 'zerca_wzmocnienie'),
      ancestorsWillRank: getSkillRank(this.progression, 'zerca_wola'),
      firstStrikeBonusCritPct:
        includeFirstStrike && shadowRank > 0 && this.progression.firstStrikeReady ? 35 : 0
    };
  }

  public grantPlayerXp(amount: number): XpGrantResult {
    const res = grantXpToProgression(this.progression, amount);
    if (res.leveledUp && this.player?.combat) {
      this.player.combat.hp = this.player.combat.maxHp;
      this.player.combat.mana = this.player.combat.maxMana ?? Math.round(this.statSheet.getStatValue(StatType.ManaMax));
      this.addLog(
        `⭐ AWANS! Osiągnięto Poziom ${res.newLevel} (+${res.levelsGained * 2} pkt atrybutów, +${res.levelsGained} pkt umiejętności)!`,
        'combat'
      );
      this.pushFloatingCombatText(
        this.player.x,
        this.player.y,
        this.player.z + 2.3,
        `⭐ POZIOM ${res.newLevel}!`,
        0xf5c451
      );
    }
    return res;
  }

  public allocatePlayerAttribute(stat: keyof CharacterAttributes): boolean {
    const ok = allocateAttributePoint(this.progression, this.statSheet, stat);
    if (ok && this.player?.combat) {
      const derived = this.getActorCombatant(this.player).derived;
      this.player.combat.maxHp = derived.maxHp;
      this.player.combat.maxMana = derived.maxMana;
      this.player.combat.maxAp = derived.maxAp;
    }
    return ok;
  }

  public unlockPlayerSkill(skillId: string): SkillUnlockCheck {
    const res = unlockSkillNode(this.progression, this.statSheet, skillId);
    if (res.ok && this.player?.combat) {
      const derived = this.getActorCombatant(this.player).derived;
      this.player.combat.maxHp = derived.maxHp;
      this.player.combat.maxMana = derived.maxMana;
      this.player.combat.maxAp = derived.maxAp;
    }
    return res;
  }

  public respecPlayerProgression(): { ok: boolean; cost: number; reason?: string } {
    const res = respecProgressionState(
      this.progression,
      this.statSheet,
      this.siekance,
      this.combatState.active
    );
    if (res.ok) {
      this.siekance -= res.cost;
      if (this.player?.combat) {
        const derived = this.getActorCombatant(this.player).derived;
        this.player.combat.maxHp = derived.maxHp;
        this.player.combat.hp = Math.min(this.player.combat.hp, derived.maxHp);
        this.player.combat.maxMana = derived.maxMana;
        this.player.combat.mana = Math.min(
          this.player.combat.mana ?? derived.maxMana,
          derived.maxMana
        );
        this.player.combat.maxAp = derived.maxAp;
        this.player.combat.ap = Math.min(this.player.combat.ap, derived.maxAp);
      }
      this.addLog(`🔄 Zresetowano rozwój postaci za ${res.cost} siekańców.`);
    }
    return res;
  }

  public getActorCombatant(actor: ActorEntity): CombatantSnapshot {
    if (!actor.combat) {
      actor.combat = {
        isHostile: false,
        aggroRadius: 0,
        hp: 100,
        maxHp: 100,
        ap: 8,
        maxAp: 8,
        proficiencies: createDefaultProficiencies(),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 0,
        lootTable: [],
        isAlive: true
      };
    }

    if (actor.id === this.player.id) {
      const attrs = this.statSheet.getEffectiveAttributes();
      const derived = computeDerivedCombatStats(
        this.statSheet,
        actor.combat.proficiencies,
        actor.recipe.equipment.mainHand,
        actor.recipe.equipment.offHand,
        actor.combat.defending,
        actor.combat.dazedHeadTurns > 0,
        actor.combat.customArmorBonus ?? 0,
        actor.combat.customDamageBonus ?? 0,
        this.getPlayerProgressionBonuses()
      );
      return {
        actorId: actor.id,
        name: actor.recipe.name,
        perception: attrs.perception,
        finesse: attrs.finesse,
        might: attrs.might,
        resolve: attrs.resolve,
        lore: attrs.lore,
        combat: actor.combat,
        derived
      };
    }

    // Build transient stat sheet for NPC from their recipe attributes and equipped items
    const npcSheet = new CharacterStatSheet(actor.recipe.attributes);
    for (const eqId of Object.values(actor.recipe.equipment)) {
      if (eqId) {
        const def = getItemDefinition(eqId);
        if (def) {
          for (const mod of def.baseModifiers) {
            npcSheet.addModifier(mod);
          }
        }
      }
    }
    const npcAttrs = npcSheet.getEffectiveAttributes();
    const derived = computeDerivedCombatStats(
      npcSheet,
      actor.combat.proficiencies,
      actor.recipe.equipment.mainHand,
      actor.recipe.equipment.offHand,
      actor.combat.defending,
      actor.combat.dazedHeadTurns > 0,
      actor.combat.customArmorBonus ?? 0,
      actor.combat.customDamageBonus ?? 0
    );

    return {
      actorId: actor.id,
      name: actor.recipe.name,
      perception: npcAttrs.perception,
      finesse: npcAttrs.finesse,
      might: npcAttrs.might,
      resolve: npcAttrs.resolve,
      lore: npcAttrs.lore,
      combat: actor.combat,
      derived
    };
  }

  /**
   * Fallout / Planescape: Torment style exploration combat initiation:
   * approaches a living hostile enemy if needed and opens turn-based combat
   * with an immediate opening strike (marking `pendingSurpriseAttack` if unseen/stealthed).
   */
  public commandAttackEnemyFromExploration(enemyId: string): boolean {
    if (this.combatState.active) return false;
    const enemy = this.npcs.find((n) => n.id === enemyId);
    if (!enemy || !enemy.combat?.isHostile || !enemy.combat.isAlive) {
      return false;
    }

    this.pendingSurpriseAttack = this.isStealthActive || enemy.aggroReactionTimer === undefined;
    const playerSnap = this.getActorCombatant(this.player);
    const maxRange = Math.max(1.4, playerSnap.derived.weaponProfile.maxRange);
    const dist = Math.hypot(enemy.tileX - this.player.tileX, enemy.tileY - this.player.tileY);

    if (dist <= maxRange + 0.45) {
      this.player.pendingAttackTargetId = null;
      this.startCombatWithEnemy(enemy.id);
      this.performPlayerCombatAttack(enemy.id, this.combatState.selectedAttackMode);
      return true;
    }

    const candidates = [
      { x: enemy.tileX - 1, y: enemy.tileY },
      { x: enemy.tileX + 1, y: enemy.tileY },
      { x: enemy.tileX, y: enemy.tileY - 1 },
      { x: enemy.tileX, y: enemy.tileY + 1 },
      { x: enemy.tileX - 1, y: enemy.tileY - 1 },
      { x: enemy.tileX + 1, y: enemy.tileY + 1 },
      { x: enemy.tileX - 1, y: enemy.tileY + 1 },
      { x: enemy.tileX + 1, y: enemy.tileY - 1 }
    ]
      .filter((t) => this.isTileWalkable(t.x, t.y, this.player.id))
      .sort(
        (a, b) =>
          Math.hypot(a.x - this.player.tileX, a.y - this.player.tileY) -
          Math.hypot(b.x - this.player.tileX, b.y - this.player.tileY)
      );

    if (candidates.length === 0) {
      this.startCombatWithEnemy(enemy.id);
      return true;
    }

    const dest = candidates[0];
    const startedMove = this.commandPlayerMoveTo(dest.x, dest.y);
    if (startedMove) {
      this.player.pendingAttackTargetId = enemy.id;
    }
    return startedMove;
  }

  public startCombatWithEnemy(enemyId: string): boolean {
    const enemy = this.npcs.find((n) => n.id === enemyId);
    if (!enemy || !enemy.combat || !enemy.combat.isAlive) return false;

    if (this.combatState.active) {
      this.combatState.selectedTargetId = enemy.id;
      if (!this.combatState.participantIds.includes(enemy.id)) {
        this.combatState.participantIds.push(enemy.id);
      }
      return true;
    }

    this.player.path = [];
    this.player.isMoving = false;
    this.clearPendingPlayerActions();

    const participants: ActorEntity[] = [this.player, enemy];
    // Other nearby hostile enemies auto-join combat ONLY in dungeon locations (dung/dng);
    // on town/clearing maps only the deliberately attacked enemy engages.
    if (isDungeonLocation(this.map)) {
      for (const other of this.npcs) {
        if (
          other.id !== enemy.id &&
          other.combat?.isHostile &&
          other.combat.isAlive &&
          (Math.hypot(other.tileX - this.player.tileX, other.tileY - this.player.tileY) <= 6.5 ||
            Math.hypot(other.tileX - enemy.tileX, other.tileY - enemy.tileY) <= 5.5)
        ) {
          participants.push(other);
        }
      }
    }

    const initiatedFromStealth = this.isStealthActive;
    this.isStealthActive = false;
    this.isSurpriseAmbushActive = initiatedFromStealth;
    this.surpriseBonusPending = initiatedFromStealth;

    for (const p of participants) {
      const snap = this.getActorCombatant(p);
      p.combat!.maxAp = snap.derived.maxAp;
      p.combat!.ap =
        initiatedFromStealth && p.id !== this.player.id
          ? Math.max(1, Math.floor(snap.derived.maxAp / 2))
          : snap.derived.maxAp;
      p.combat!.defending = false;
      p.path = [];
      p.isMoving = false;
    }

    this.combatState.active = true;
    this.combatState.round = 1;
    this.combatState.participantIds = participants.map((p) => p.id);
    this.combatState.activeTurnActorId = this.player.id;
    this.combatState.selectedTargetId = enemy.id;
    this.combatLogs.length = 0;
    this.progression.activeCooldowns = {};
    this.progression.firstStrikeReady = true;
    this.progression.furyApRefundedThisTurn = false;

    const reportId = 'rep_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    this.activeCombatReportId = reportId;
    this.combatReports[reportId] = {
      id: reportId,
      targetName: enemy.recipe.name,
      timestamp: Date.now(),
      entries: []
    };
    const reportKeys = Object.keys(this.combatReports);
    if (reportKeys.length > 20) {
      reportKeys.sort((a, b) => this.combatReports[a].timestamp - this.combatReports[b].timestamp);
      for (let i = 0; i < reportKeys.length - 20; i++) {
        delete this.combatReports[reportKeys[i]];
      }
    }

    const diffTag = enemy.combat.difficultyLabel ?? 'WRÓG';
    this.addLog(`⚔️ Walka z: ${instrumental(enemy.recipe.name)} (${diffTag})`, 'combat', reportId);
    if (initiatedFromStealth) {
      this.addCombatLog(
        `ZASKOCZENIE! Atakujesz z ukrycia (${enemy.recipe.name}) — pierwszy cios ma +25% trafienia i +35% obrażeń, a wrogowie tracą połowę AP w 1. rundzie!`
      );
    } else {
      this.addCombatLog(
        `⚔️ ROZPOCZĘTO WALKĘ TUROWĄ (Runda 1)! Cel: ${enemy.recipe.name} (${diffTag}, ${enemy.combat.hp}/${enemy.combat.maxHp} HP). Twoja tura: masz ${this.player.combat!.ap} AP.`
      );
    }
    this.pushFloatingCombatText(
      this.player.x,
      this.player.y,
      this.player.z + 1.8,
      '⚔️ WALKA TUROWA!',
      0xf5c451
    );
    return true;
  }

  public commandAttackEnemy(enemyId: string): void {
    const enemy = this.npcs.find((n) => n.id === enemyId);
    if (!enemy || !enemy.combat || !enemy.combat.isAlive) return;

    const playerSnap = this.getActorCombatant(this.player);
    const maxRange = playerSnap.derived.weaponProfile.maxRange;
    const dist = Math.hypot(enemy.tileX - this.player.tileX, enemy.tileY - this.player.tileY);

    if (this.combatState.active) {
      this.combatState.selectedTargetId = enemy.id;
      if (dist <= maxRange + 0.45) {
        this.performPlayerCombatAttack(enemy.id, this.combatState.selectedAttackMode);
        return;
      }
      // In combat but out of range -> move closer using AP
      const adj = this.findBestAdjacentWalkableTile(enemy.tileX, enemy.tileY, 1, 1);
      if (adj) {
        this.commandPlayerMoveTo(adj.x, adj.y);
      }
      return;
    }

    // Out of combat: if within weapon range (or within 2.5 tiles), start combat right away!
    if (dist <= Math.max(2.2, maxRange + 0.45)) {
      this.startCombatWithEnemy(enemy.id);
      if (dist <= maxRange + 0.45) {
        this.performPlayerCombatAttack(enemy.id, this.combatState.selectedAttackMode);
      }
      return;
    }

    // Walk up to the enemy and then start combat
    const adj = this.findBestAdjacentWalkableTile(enemy.tileX, enemy.tileY, 1, 1);
    if (adj && this.commandPlayerMoveTo(adj.x, adj.y)) {
      this.player.pendingAttackTargetId = enemy.id;
    }
  }

  public performPlayerCombatAttack(
    targetId: string,
    mode: CombatAttackMode = this.combatState.selectedAttackMode,
    rng: () => number = Math.random
  ): CombatAttackOutcome | null {
    const enemy = this.npcs.find((n) => n.id === targetId);
    if (!enemy || !enemy.combat || !enemy.combat.isAlive) return null;

    if (!this.combatState.active) {
      this.startCombatWithEnemy(enemy.id);
    }

    if (this.combatState.activeTurnActorId !== this.player.id) {
      this.addLog('⏳ Poczekaj na swoją turę!');
      return null;
    }

    this.combatState.selectedTargetId = enemy.id;
    this.combatState.selectedAttackMode = mode;

    const playerSnap = this.getActorCombatant(this.player);
    const enemySnap = this.getActorCombatant(enemy);
    const dist = Math.hypot(enemy.tileX - this.player.tileX, enemy.tileY - this.player.tileY);
    const bonuses = this.getPlayerProgressionBonuses(true);
    const preview = computeAttackPreview(playerSnap, enemySnap, dist, mode, bonuses);

    if (!preview.inRange) {
      this.addLog(
        `⚠️ Cel „${enemy.recipe.name}” jest poza zasięgiem broni (${dist.toFixed(1)} kafli, maks. zasięg: ${preview.maxRange}). Podejdź bliżej za AP!`
      );
      return null;
    }

    if (!preview.hasEnoughAp) {
      this.addLog(
        `⚠️ Za mało Punktów Akcji (AP)! Wymagane: ${preview.apCost} AP, posiadasz: ${this.player.combat!.ap} AP. Zakończ turę (Spacja / przycisk Koniec Tury).`
      );
      return null;
    }

    // Evaluate tactical Flanking / Backstab BEFORE turning enemy to face attacker
    const livingAllies = this.npcs.filter(
      (n) => n.id !== enemy.id && n.combat?.isAlive && !n.combat.isHostile
    );
    const flanking = evaluateFlankingAdvantage({
      attacker: this.player,
      target: enemy,
      allies: livingAllies
    });

    // Face each other
    this.player.direction = deltaToDirection8(
      enemy.tileX - this.player.tileX,
      enemy.tileY - this.player.tileY
    );
    enemy.direction = deltaToDirection8(
      this.player.tileX - enemy.tileX,
      this.player.tileY - enemy.tileY
    );

    if (flanking.active) {
      playerSnap.derived.activeProficiency = Math.min(
        99,
        playerSnap.derived.activeProficiency + flanking.hitBonusPct
      );
      playerSnap.derived.minDamage = Math.max(
        1,
        Math.round(playerSnap.derived.minDamage * flanking.damageMultiplier)
      );
      playerSnap.derived.maxDamage = Math.max(
        playerSnap.derived.minDamage,
        Math.round(playerSnap.derived.maxDamage * flanking.damageMultiplier)
      );
    }

    const usedSurpriseBonus = this.surpriseBonusPending;
    if (usedSurpriseBonus) {
      this.surpriseBonusPending = false;
      playerSnap.derived.activeProficiency = Math.min(99, playerSnap.derived.activeProficiency + 25);
      playerSnap.derived.minDamage = Math.max(1, Math.round(playerSnap.derived.minDamage * 1.35));
      playerSnap.derived.maxDamage = Math.max(
        playerSnap.derived.minDamage,
        Math.round(playerSnap.derived.maxDamage * 1.35)
      );
    }

    const outcome = resolveCombatAttack(playerSnap, enemySnap, dist, mode, rng, bonuses);
    this.progression.firstStrikeReady = false;
    if (
      outcome.hit &&
      outcome.critical &&
      playerSnap.derived.weaponProfile.maxRange <= 1.5 &&
      getSkillRank(this.progression, 'witez_furia') > 0 &&
      !this.progression.furyApRefundedThisTurn
    ) {
      this.progression.furyApRefundedThisTurn = true;
      this.player.combat!.ap = Math.min(this.player.combat!.maxAp + 2, this.player.combat!.ap + 2);
      this.addCombatLog('⚡ Furia Peruna! Krytyczne trafienie w zwarciu przywraca +2 AP.');
    }
    const flankTag = flanking.active
      ? flanking.kind === 'flank'
        ? ' · Flanka'
        : ' · Cios w plecy'
      : '';
    const modeLabel = usedSurpriseBonus
      ? `${ATTACK_MODE_META[mode].label} · Zaskoczenie${flankTag}`
      : `${ATTACK_MODE_META[mode].label}${flankTag}`;

    if (!outcome.hit) {
      this.pushFloatingCombatText(
        enemy.x,
        enemy.y,
        enemy.z + 1.8,
        `PUDŁO! (${outcome.hitChancePct}%)`,
        0xb0b7c6
      );
      this.addCombatLog(
        `💨 [${modeLabel}] Pudło w ${accusative(enemy.recipe.name)}! (Szansa: ${outcome.hitChancePct}%, rzut: ${outcome.rollPct}%, koszt: -${outcome.apSpent} AP).`
      );
    } else {
      const statusText =
        outcome.appliedStatus === 'dazed_head'
          ? ' + OGŁUSZENIE (-3 AP)!'
          : outcome.appliedStatus === 'crippled_legs'
            ? ' + OKALECZENIE NÓG!'
            : '';
      const floatLabel = outcome.critical
        ? `💥 KRYTYK -${outcome.damageDealt} HP!${statusText}`
        : `-${outcome.damageDealt} HP${statusText}`;
      this.pushFloatingCombatText(
        enemy.x,
        enemy.y,
        enemy.z + 1.85,
        floatLabel,
        outcome.critical ? 0xffca28 : 0xff5252
      );
      this.addCombatLog(
        `${outcome.critical ? '💥 KRYTYK!' : '🗡️ Trafienie!'} [${modeLabel}] Zadano ${outcome.damageDealt} obr.: ${dative(enemy.recipe.name)} (wytłumiono ${outcome.mitigatedByArmor} przez DT/DR, szansa: ${outcome.hitChancePct}%)${statusText}.`
      );
    }

    // Trigger visual animation timers (native 3D models use full Blender clip duration @ native FPS)
    const nextVariant: 0 | 1 | 2 =
      outcome.critical || outcome.targetDefeated
        ? 2
        : pickNextAttackVariant(this.player.attackVariant);
    this.player.attackVariant = nextVariant;
    const attackRole = nextVariant === 1 ? 'attack_2' : nextVariant === 2 ? 'attack_3' : 'attack';
    const playerAttackDur = this.resolveCombatClipDuration(this.player, attackRole, 0.22);
    this.player.attackAnimTimer = playerAttackDur;
    this.player.attackAnimMaxTimer = playerAttackDur;
    this.player.attackTargetX = enemy.x;
    this.player.attackTargetY = enemy.y;

    const enemyHitDur = this.resolveCombatClipDuration(enemy, 'hit', 0.18);
    const enemyDeathDur = outcome.targetDefeated
      ? this.resolveCombatClipDuration(enemy, 'death', 0.55)
      : 0;
    const weaponCat = playerSnap.derived.weaponProfile.category;
    const mainHandLower = (this.player.recipe.equipment?.mainHand ?? '').toLowerCase();
    const isProjectile =
      playerSnap.derived.weaponProfile.maxRange > 2 ||
      /bow|luk|łuk|crossbow|kusza|sling/.test(mainHandLower);
    const distTiles = Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y);
    const impactDelaySec = isProjectile
      ? Math.min(0.45, Math.max(0.16, distTiles * 0.055))
      : playerAttackDur > 0.28
        ? playerAttackDur * 0.42
        : 0;

    // Frame 0 (Swing): anticipation audio + ballistic arrow launch
    this.triggerCombatAttackSwing({
      attacker: this.player,
      target: enemy,
      isProjectile,
      isHeavy: Boolean(outcome.critical || outcome.targetDefeated || nextVariant === 2),
      isMiss: !outcome.hit,
      weaponCategory: weaponCat
    });

    if (playerAttackDur > 0.28 || isProjectile) {
      const lockDur = Math.max(playerAttackDur, impactDelaySec + enemyDeathDur * 0.65);
      this.combatAnimLockTimer = Math.max(this.combatAnimLockTimer, lockDur);
    }

    const firePlayerImpact = (): void => {
      if (outcome.hit || outcome.mitigatedByArmor > 0) {
        enemy.hitRecoilTimer = enemyHitDur;
        enemy.hitRecoilMaxTimer = enemyHitDur;
        enemy.hitFromX = this.player.x;
        enemy.hitFromY = this.player.y;
      }
      if (outcome.hit) {
        enemy.damageFlashTimer = 0.2;
      }
      if (outcome.targetDefeated) {
        enemy.deathAnimTimer = enemyDeathDur;
      }

      // Procedural Web Audio playback at exact Impact Frame
      const audio = CombatAudioEngine.getInstance();
      if (!outcome.hit) {
        audio.playSound('miss_whoosh');
      } else {
        if (outcome.critical) {
          audio.playSound('critical_boom');
        } else if (outcome.mitigatedByArmor > 0 && rng() < 0.65) {
          audio.playSound('armor_clang');
        } else if (weaponCat === 'blades') {
          audio.playSound('slash_blade');
        } else if (weaponCat === 'axes_blunt') {
          audio.playSound('blunt_hit');
        } else {
          audio.playSound('flesh_impact');
        }
        if (outcome.targetDefeated) {
          audio.playSound('death_gasp');
        }
      }

      this.triggerCombatAttackResolved({
        attacker: this.player,
        target: enemy,
        outcome,
        projectileLaunchedAtSwing: isProjectile
      });
    };

    this.scheduleCombatImpact(impactDelaySec, firePlayerImpact);

    if (outcome.targetDefeated) {
      this.handleEnemyDefeated(enemy, playerSnap.derived.weaponProfile.category);
    }

    return outcome;
  }

  public performPlayerCombatSkill(
    skillId: string,
    targetId?: string,
    rng: () => number = Math.random
  ): { ok: boolean; reason?: string } {
    const def = SKILL_TREE_BY_ID[skillId];
    if (!def || def.kind !== 'active' || !def.activeAbility) {
      return { ok: false, reason: 'Nieznana zdolność aktywna.' };
    }
    if (getSkillRank(this.progression, skillId) <= 0) {
      return { ok: false, reason: 'Zdolność nie została jeszcze odblokowana.' };
    }
    if (!this.player?.combat) {
      return { ok: false, reason: 'Brak danych bojowych gracza.' };
    }

    const pc = this.player.combat;
    const ability = def.activeAbility;
    const reportBlocker = (msg: string): void => {
      if (this.combatState.active) {
        this.addCombatLog(msg);
      } else {
        this.addLog(msg);
      }
    };

    const cd = this.progression.activeCooldowns[skillId] ?? 0;
    if (cd > 0) {
      reportBlocker(`⏳ ${def.name} odnawia się jeszcze przez ${cd} t.`);
      return { ok: false, reason: `Odnowienie: ${cd} t.` };
    }
    if (pc.ap < ability.apCost) {
      reportBlocker(`⚠️ Za mało AP (${pc.ap}/${ability.apCost}) dla ${def.name}.`);
      return { ok: false, reason: 'Za mało AP.' };
    }
    const curMana = pc.mana ?? pc.maxMana ?? 0;
    if (curMana < ability.manaCost) {
      reportBlocker(`⚠️ Za mało Many (${curMana}/${ability.manaCost}) dla ${def.name}.`);
      return { ok: false, reason: 'Za mało Many.' };
    }

    // Self-target skill (e.g. Tchnienie Mokoszy)
    if (ability.targetType === 'self') {
      if (!this.combatState.active) {
        return { ok: false, reason: 'Dostępne w trakcie walki.' };
      }
      if (this.combatState.activeTurnActorId !== this.player.id) {
        return { ok: false, reason: 'Poczekaj na swoją turę.' };
      }
      pc.ap -= ability.apCost;
      pc.mana = Math.max(0, curMana - ability.manaCost);
      this.progression.activeCooldowns[skillId] = ability.cooldownTurns;

      const attrs = this.statSheet.getEffectiveAttributes();
      const healAmount = Math.round(25 + 2.0 * attrs.resolve);
      const prevHp = pc.hp;
      pc.hp = Math.min(pc.maxHp, pc.hp + healAmount);
      const actualHeal = pc.hp - prevHp;
      pc.dazedHeadTurns = 0;
      pc.crippledLegsTurns = 0;

      this.pushFloatingCombatText(
        this.player.x,
        this.player.y,
        this.player.z + 1.9,
        `🌿 +${actualHeal} HP`,
        0x69f0ae
      );
      this.addCombatLog(
        `🌿 [${def.name}] Przywrócono +${actualHeal} HP i usunięto negatywne statusy (-${ability.apCost} AP, -${ability.manaCost} Many).`
      );
      CombatAudioEngine.getInstance().playSound('shield_block');
      return { ok: true };
    }

    // Enemy-target skill
    const resolvedTargetId = targetId ?? this.combatState.selectedTargetId;
    const enemy = this.npcs.find((n) => n.id === resolvedTargetId);
    if (!enemy || !enemy.combat || !enemy.combat.isAlive) {
      return { ok: false, reason: 'Wybierz żywego przeciwnika.' };
    }

    if (!this.combatState.active) {
      this.startCombatWithEnemy(enemy.id);
    }
    if (this.combatState.activeTurnActorId !== this.player.id) {
      return { ok: false, reason: 'Poczekaj na swoją turę.' };
    }

    this.combatState.selectedTargetId = enemy.id;
    const playerSnap = this.getActorCombatant(this.player);
    const enemySnap = this.getActorCombatant(enemy);
    const dist = Math.hypot(enemy.tileX - this.player.tileX, enemy.tileY - this.player.tileY);

    const wp = playerSnap.derived.weaponProfile;
    const maxRange =
      ability.maxRange ??
      (wp.maxRange > 1.5 ? wp.maxRange + (ability.rangeBonus ?? 0) : wp.maxRange);

    if (dist < ability.minRange - 0.1 || dist > maxRange + 0.45) {
      reportBlocker(
        `⚠️ Cel „${enemy.recipe.name}” jest poza zasięgiem ${def.name} (${dist.toFixed(1)} kafli, wymagany zasięg: ${ability.minRange}–${maxRange}).`
      );
      return { ok: false, reason: 'Cel poza zasięgiem.' };
    }

    pc.ap -= ability.apCost;
    pc.mana = Math.max(0, curMana - ability.manaCost);
    pc.defending = false;
    this.progression.activeCooldowns[skillId] = ability.cooldownTurns;

    this.player.direction = deltaToDirection8(
      enemy.tileX - this.player.tileX,
      enemy.tileY - this.player.tileY
    );
    enemy.direction = deltaToDirection8(
      this.player.tileX - enemy.tileX,
      this.player.tileY - enemy.tileY
    );

    const bonuses = this.getPlayerProgressionBonuses(true);
    this.progression.firstStrikeReady = false;

    const hitChancePct = Math.max(
      5,
      Math.min(
        95,
        Math.round(
          (ability.isRunicBurst
            ? 85 + (playerSnap.lore - 10) * 2.5
            : playerSnap.derived.activeProficiency +
              (playerSnap.perception - 10) * 3.5 +
              wp.accuracyBonus) +
            (ability.hitBonus ?? 0) +
            (bonuses.keenEyeRank ?? 0) * 8 -
            enemySnap.derived.evasionPct
        )
      )
    );

    const rollPct = Math.floor(rng() * 100) + 1;
    const hit = rollPct <= hitChancePct;

    if (!hit) {
      this.pushFloatingCombatText(
        enemy.x,
        enemy.y,
        enemy.z + 1.8,
        `PUDŁO! (${hitChancePct}%)`,
        0xb0b7c6
      );
      this.addCombatLog(
        `💨 [${def.name}] Pudło w ${accusative(enemy.recipe.name)}! (Szansa: ${hitChancePct}%).`
      );
      CombatAudioEngine.getInstance().playSound('miss_whoosh');
      return { ok: true };
    }

    const critChancePct = Math.max(
      5,
      Math.min(
        95,
        Math.round(
          playerSnap.derived.critChancePct +
            (ability.critBonus ?? 0) +
            (bonuses.firstStrikeBonusCritPct ?? 0)
        )
      )
    );
    const critRoll = Math.floor(rng() * 100) + 1;
    const critical = critRoll <= critChancePct;

    const steadyBonus = (bonuses.steadyHandRank ?? 0) * 0.1;
    const critMult = critical ? 1.55 + steadyBonus : 1.0;

    let rawDamage = 0;
    if (ability.isRunicBurst) {
      const runicRank = bonuses.runicEmpowerRank ?? 0;
      const baseRunic = 14 + 1.8 * (playerSnap.lore + runicRank) + runicRank * 3;
      rawDamage = Math.round(baseRunic * critMult);
    } else {
      const span = Math.max(0, playerSnap.derived.maxDamage - playerSnap.derived.minDamage);
      const baseRoll = playerSnap.derived.minDamage + rng() * span;
      rawDamage = Math.max(2, Math.round(baseRoll * (ability.damageMult ?? 1.0) * critMult));
    }

    const effectivePen = ability.isRunicBurst
      ? Math.min(0.9, ability.armorPenBonus ?? 0.5)
      : Math.min(0.9, wp.armorPenetrationRatio + (ability.armorPenBonus ?? 0));
    const dtAfterPen = Math.max(0, Math.round(enemySnap.derived.damageThreshold * (1 - effectivePen)));
    const drAfterPen = Math.max(
      0,
      Math.round(enemySnap.derived.damageResistancePct * (1 - effectivePen))
    );
    const finalDt = critical ? Math.floor(dtAfterPen * 0.5) : dtAfterPen;
    const finalDr = critical ? Math.floor(drAfterPen * 0.5) : drAfterPen;

    const afterDt = Math.max(1, rawDamage - finalDt);
    const damageDealt = Math.max(1, Math.round(afterDt * (1 - finalDr / 100)));
    enemy.combat.hp = Math.max(0, enemy.combat.hp - damageDealt);

    let statusText = '';
    if (ability.isRunicBurst || (skillId === 'witez_rozplatanie' && critical)) {
      enemy.combat.dazedHeadTurns = Math.max(enemy.combat.dazedHeadTurns, 1);
      statusText = ' + OGŁUSZENIE (-3 AP)!';
    }

    if (
      critical &&
      !ability.isRunicBurst &&
      wp.maxRange <= 1.5 &&
      getSkillRank(this.progression, 'witez_furia') > 0 &&
      !this.progression.furyApRefundedThisTurn
    ) {
      this.progression.furyApRefundedThisTurn = true;
      pc.ap = Math.min(pc.maxAp + 2, pc.ap + 2);
      this.addCombatLog('⚡ Furia Peruna! Krytyczne trafienie w zwarciu przywraca +2 AP.');
    }

    this.pushFloatingCombatText(
      enemy.x,
      enemy.y,
      enemy.z + 1.85,
      critical ? `💥 ${def.icon} -${damageDealt} HP!${statusText}` : `${def.icon} -${damageDealt} HP${statusText}`,
      ability.isRunicBurst ? 0x56e2ff : critical ? 0xffca28 : 0xff5252
    );
    this.addCombatLog(
      `${def.icon} [${def.name}] ${critical ? 'KRYTYK! ' : ''}Zadano ${damageDealt} obr. ${dative(enemy.recipe.name)}${statusText}.`
    );

    const nextSkillVariant = pickNextAttackVariant(this.player.attackVariant);
    this.player.attackVariant = nextSkillVariant;
    const skillAttackRole =
      nextSkillVariant === 1 ? 'attack_2' : nextSkillVariant === 2 ? 'attack_3' : 'attack';
    const playerSkillAttackDur = this.resolveCombatClipDuration(this.player, skillAttackRole, 0.22);
    this.player.attackAnimTimer = playerSkillAttackDur;
    this.player.attackAnimMaxTimer = playerSkillAttackDur;
    this.player.attackTargetX = enemy.x;
    this.player.attackTargetY = enemy.y;
    const enemySkillHitDur = this.resolveCombatClipDuration(enemy, 'hit', 0.18);
    enemy.hitRecoilTimer = enemySkillHitDur;
    enemy.hitRecoilMaxTimer = enemySkillHitDur;
    enemy.hitFromX = this.player.x;
    enemy.hitFromY = this.player.y;
    enemy.damageFlashTimer = 0.2;

    const targetDefeated = enemy.combat.hp <= 0;
    this.triggerCombatAttackResolved({
      attacker: this.player,
      target: enemy,
      outcome: {
        attackerId: this.player.id,
        defenderId: enemy.id,
        mode: 'quick',
        apSpent: ability.apCost,
        hit: true,
        hitChancePct,
        rollPct,
        critical,
        rawDamage,
        mitigatedByArmor: Math.max(0, rawDamage - damageDealt),
        damageDealt,
        appliedStatus:
          ability.isRunicBurst || (skillId === 'witez_rozplatanie' && critical)
            ? 'dazed_head'
            : null,
        targetDefeated
      }
    });

    if (targetDefeated) {
      enemy.combat.isAlive = false;
      enemy.deathAnimTimer = 0.45;
      CombatAudioEngine.getInstance().playSound('death_gasp');
      this.handleEnemyDefeated(
        enemy,
        ability.isRunicBurst ? 'runic_staffs' : wp.category
      );
    } else if (critical) {
      CombatAudioEngine.getInstance().playSound('critical_boom');
    } else {
      CombatAudioEngine.getInstance().playSound('slash_blade');
    }

    return { ok: true };
  }

  private handleEnemyDefeated(
    enemy: ActorEntity,
    usedWeaponCategory: keyof ActorCombatComponent['proficiencies']
  ): void {
    const c = enemy.combat!;
    c.isAlive = false;
    c.hp = 0;
    enemy.path = [];
    enemy.isMoving = false;

    const gain = c.xpReward ?? 4;
    const prevProf = this.player.combat!.proficiencies[usedWeaponCategory];
    const nextProf = Math.min(150, prevProf + gain);
    this.player.combat!.proficiencies[usedWeaponCategory] = nextProf;
    this.grantPlayerXp(gain);

    const profLabel = PROFICIENCY_META[usedWeaponCategory].label;

    this.pushFloatingCombatText(
      enemy.x,
      enemy.y,
      enemy.z + 2.1,
      `☠️ POKONANO! (+${gain} XP, +${gain}% ${PROFICIENCY_META[usedWeaponCategory].shortLabel})`,
      0x4cd964
    );

    this.addCombatLog(
      `🏆 Pokonano: ${accusative(enemy.recipe.name)}! Zdobyto +${gain} XP oraz +${gain}% biegłości „${profLabel}” (do ${nextProf}%). Ciało wroga upadło na ziemię — podejdź i przeszukaj zwłoki.`
    );

    // Check if any hostile participants remain alive
    const remainingEnemies = this.combatState.participantIds
      .map((id) => this.npcs.find((n) => n.id === id))
      .filter((n): n is ActorEntity => Boolean(n && n.combat?.isHostile && n.combat.isAlive));

    this.pendingEnemyCombatTurnIds = this.pendingEnemyCombatTurnIds.filter((id) => id !== enemy.id);
    if (remainingEnemies.length === 0) {
      if (this.activeCombatReportId && this.combatReports[this.activeCombatReportId]) {
        this.combatReports[this.activeCombatReportId].outcome = 'victory';
      }
      this.isSequentialEnemyTurnActive = false;
      this.combatState.active = false;
      this.combatState.activeTurnActorId = null;
      this.combatState.selectedTargetId = null;
      this.player.combat!.ap = this.player.combat!.maxAp;
      this.player.combat!.mana = this.player.combat!.maxMana ?? this.player.combat!.mana ?? 90;
      this.player.combat!.defending = false;
      this.player.combat!.dazedHeadTurns = 0;
      this.player.combat!.crippledLegsTurns = 0;
      this.progression.activeCooldowns = {};
      this.sayPlayerBark('Starcie wygrane! Czas przejrzeć łupy.', 4.5);
      this.addCombatLog('✨ Walka turowa zakończona zwycięstwem! Punkty Akcji (AP) zostały odnowione.');
      this.addLog(`📜 Raport z walki: Zwycięstwo nad ${instrumental(enemy.recipe.name)}!`, 'combat', this.activeCombatReportId ?? undefined);
    } else {
      this.combatState.selectedTargetId = remainingEnemies[0].id;
    }
  }

  protected clearCombatRuntimeOnVictory(): void {
    this.isSequentialEnemyTurnActive = false;
    this.pendingEnemyCombatTurnIds = [];
    this.pendingCombatImpacts.length = 0;
    this.combatAnimLockTimer = 0;
    this.combatState.active = false;
    this.combatState.activeTurnActorId = null;
    this.combatState.selectedTargetId = null;
    if (this.player.combat) {
      this.player.combat.ap = this.player.combat.maxAp;
      this.player.combat.mana = this.player.combat.maxMana ?? this.player.combat.mana ?? 90;
      this.player.combat.defending = false;
      this.player.combat.dazedHeadTurns = 0;
      this.player.combat.crippledLegsTurns = 0;
    }
    this.progression.activeCooldowns = {};
  }

  public activatePlayerDefendStance(): boolean {
    if (!this.combatState.active || this.combatState.activeTurnActorId !== this.player.id) {
      return false;
    }
    const c = this.player.combat!;
    if (c.ap < 2) {
      this.addLog('⚠️ Potrzebujesz minimum 2 AP, aby przyjąć Postawę Obronną!');
      return false;
    }
    c.ap -= 2;
    c.defending = true;
    CombatAudioEngine.getInstance().playSound('shield_block', 1.0);
    this.pushFloatingCombatText(
      this.player.x,
      this.player.y,
      this.player.z + 1.8,
      '🛡️ POSTAWA OBRONNA (+20% Unik, +15% DR)',
      0x4da6ff
    );
    this.addCombatLog(
      '🛡️ Przyjęto Postawę Obronną (-2 AP): +20% Uniku, +2 DT oraz +15% Redukcji Obrażeń (DR) do kolejnej tury.'
    );
    return true;
  }

  public endPlayerCombatTurn(asyncSequence = false): void {
    if (
      !this.combatState.active ||
      this.isSequentialEnemyTurnActive ||
      this.combatState.activeTurnActorId !== this.player.id
    ) {
      return;
    }

    // Tick down player's temporary status effects from previous round
    if (this.player.combat) {
      if (this.player.combat.dazedHeadTurns > 0) this.player.combat.dazedHeadTurns--;
      if (this.player.combat.crippledLegsTurns > 0) this.player.combat.crippledLegsTurns--;
    }

    // Execute turn for each living hostile participant
    const livingEnemies = this.combatState.participantIds
      .map((id) => this.npcs.find((n) => n.id === id))
      .filter((n): n is ActorEntity => Boolean(n && n.combat?.isHostile && n.combat.isAlive));

    if (!asyncSequence) {
      this.isSequentialEnemyTurnActive = false;
      this.pendingEnemyCombatTurnIds = [];
      for (const enemy of livingEnemies) {
        if (!this.combatState.active) break;
        this.executeEnemyCombatTurn(enemy);
      }
      if (this.combatState.active) {
        this.finishRoundAndStartPlayerTurn();
      }
      return;
    }

    // Async animated sequential enemy turns
    this.isSequentialEnemyTurnActive = true;
    this.pendingEnemyCombatTurnIds = livingEnemies.map((e) => e.id);
    this.startNextQueuedEnemyTurn();
  }

  public finishRoundAndStartPlayerTurn(): void {
    this.isSequentialEnemyTurnActive = false;
    this.pendingEnemyCombatTurnIds = [];
    if (!this.combatState.active) return;

    // Start next round & restore player's AP + tick cooldowns + regen Mana
    this.combatState.round += 1;
    this.combatState.activeTurnActorId = this.player.id;
    const pSnap = this.getActorCombatant(this.player);
    this.player.combat!.maxAp = pSnap.derived.maxAp;
    this.player.combat!.ap = pSnap.derived.maxAp;
    this.player.combat!.defending = false;
    this.progression.furyApRefundedThisTurn = false;

    for (const [skillId, cd] of Object.entries(this.progression.activeCooldowns)) {
      if (cd > 1) {
        this.progression.activeCooldowns[skillId] = cd - 1;
      } else {
        delete this.progression.activeCooldowns[skillId];
      }
    }

    const zapasRank = getSkillRank(this.progression, 'zerca_zapas');
    const manaRegen = 4 + zapasRank * 4;
    const maxMana = this.player.combat!.maxMana ?? pSnap.derived.maxMana;
    this.player.combat!.maxMana = maxMana;
    this.player.combat!.mana = Math.min(maxMana, (this.player.combat!.mana ?? maxMana) + manaRegen);

    this.addCombatLog(
      `🔔 Runda ${this.combatState.round} — Twoja tura! Odnowiono ${this.player.combat!.ap}/${this.player.combat!.maxAp} AP i +${manaRegen} Many.`
    );

    this.onPlayerCombatTurnStarted();
  }

  protected onPlayerCombatTurnStarted(): void {
    // Subclass hook for custom status ticks / turn-start triggers.
  }

  protected planEnemyCombatMove(
    enemy: ActorEntity,
    eSnap: CombatantSnapshot,
    dist: number
  ): EnemyAiMovePlan | null {
    const ec = enemy.combat;
    if (!ec) return null;
    const moveApCost = ec.crippledLegsTurns > 0 ? 2 : 1;
    const maxRange = eSnap.derived.weaponProfile.maxRange;
    if (dist > maxRange + 0.45 && ec.ap >= moveApCost) {
      const adj = this.findBestAdjacentWalkableTile(
        this.player.tileX,
        this.player.tileY,
        1,
        1,
        enemy
      );
      if (adj) {
        return { targetTile: adj };
      }
    }
    return null;
  }

  protected chooseEnemyCombatAttack(
    enemy: ActorEntity,
    eSnap: CombatantSnapshot,
    _playerSnap: CombatantSnapshot,
    dist: number,
    attacksThisTurn: number
  ): EnemyAiAttackDecision {
    const ec = enemy.combat;
    if (!ec || attacksThisTurn >= 2) {
      return { kind: 'stop' };
    }
    const maxRange = eSnap.derived.weaponProfile.maxRange;
    const baseAttackAp = eSnap.derived.weaponProfile.baseApCost;
    if (dist > maxRange + 0.45 || ec.ap < baseAttackAp) {
      return { kind: 'stop' };
    }
    const mode: CombatAttackMode =
      ec.difficulty === 'very_hard' && ec.ap >= baseAttackAp + 1 ? 'power' : 'quick';
    return { kind: 'attack', mode };
  }

  protected onEnemyCombatTurnEnded(enemy: ActorEntity, _attacksThisTurn: number): void {
    this.finalizeEnemyCombatTurn(enemy);
  }

  private startNextQueuedEnemyTurn(): void {
    if (!this.combatState.active) {
      this.isSequentialEnemyTurnActive = false;
      return;
    }

    while (this.pendingEnemyCombatTurnIds.length > 0) {
      const nextId = this.pendingEnemyCombatTurnIds.shift()!;
      const enemy = this.npcs.find((n) => n.id === nextId);
      if (!enemy || !enemy.combat || !enemy.combat.isAlive || !enemy.combat.isHostile) {
        continue;
      }

      this.combatState.activeTurnActorId = enemy.id;
      this.currentEnemyAttacksThisTurn = 0;
      const ec = enemy.combat;
      ec.defending = false;
      const eSnap = this.getActorCombatant(enemy);
      ec.maxAp = eSnap.derived.maxAp;
      ec.ap = eSnap.derived.maxAp;

      const moveApCost = ec.crippledLegsTurns > 0 ? 2 : 1;
      const dist = Math.hypot(this.player.tileX - enemy.tileX, this.player.tileY - enemy.tileY);

      const movePlan = ec.ap >= moveApCost ? this.planEnemyCombatMove(enemy, eSnap, dist) : null;
      if (movePlan) {
        const path = findPathAStar3D(
          {
            width: this.map.width,
            height: this.map.height,
            isWalkable: (x, y) => this.isTileWalkable(x, y, enemy.id),
            getElevation: (x, y) => this.map.tiles[y][x].z
          },
          { x: enemy.tileX, y: enemy.tileY },
          movePlan.targetTile
        );
        if (path.length > 1) {
          const apSteps = Math.floor(ec.ap / moveApCost);
          const maxSteps =
            typeof movePlan.maxSteps === 'number' ? Math.min(apSteps, movePlan.maxSteps) : apSteps;
          const stepsToTake = Math.min(path.length - 1, maxSteps);
          if (stepsToTake > 0) {
            ec.ap -= stepsToTake * moveApCost;
            enemy.path = path.slice(1, stepsToTake + 1);
            enemy.isMoving = true;
            this.currentEnemyTurnPhase = 'move';
            this.enemyTurnPhaseTimer = 0;
            this.addCombatLog(
              movePlan.logMessage ??
                `👣 ${enemy.recipe.name} przemieszcza się o ${stepsToTake} kafli (-${stepsToTake * moveApCost} AP).`
            );
            return;
          }
        }
      }

      // If no move was needed or possible, pause slightly before attacking
      this.currentEnemyTurnPhase = 'pause_before_attack';
      this.enemyTurnPhaseTimer = 0.35;
      return;
    }

    // No more enemies left in queue for this round
    this.finishRoundAndStartPlayerTurn();
  }

  public updateSequentialEnemyTurn(dtSeconds: number): void {
    if (!this.combatState.active) {
      this.isSequentialEnemyTurnActive = false;
      return;
    }

    // Wait for player's last 1:1 swing/death animation to complete before the first enemy acts
    if (
      this.combatAnimLockTimer > 0.01 &&
      this.currentEnemyAttacksThisTurn === 0 &&
      (this.currentEnemyTurnPhase === 'move' || this.currentEnemyTurnPhase === 'pause_before_attack')
    ) {
      return;
    }

    const turnDt = dtSeconds * this.getEffectiveEnemyTurnSpeed();

    const currentEnemyId = this.combatState.activeTurnActorId;
    const enemy = this.npcs.find((n) => n.id === currentEnemyId);
    if (!enemy || !enemy.combat || !enemy.combat.isAlive) {
      this.startNextQueuedEnemyTurn();
      return;
    }

    if (this.currentEnemyTurnPhase === 'move') {
      const hay = `${enemy.id} ${enemy.recipe.name} ${enemy.recipe.title ?? ''}`.toLowerCase();
      const speedMult = /(wilk|wolf|basior|pies|ogar|dzik|odyniec|boar|skrzat|chochlik)/.test(hay)
        ? 1.14
        : enemy.combat?.difficulty === 'very_hard' ||
            /(utopiec|topielec|herszt|wodz|wódz|olbrzym|golem)/.test(hay)
          ? 0.86
          : 1.0;
      this.updateActorMovement(enemy, turnDt, this.enemyCombatMoveSpeed * speedMult, false);
      if (!enemy.isMoving) {
        this.currentEnemyTurnPhase = 'pause_before_attack';
        this.enemyTurnPhaseTimer = Math.max(0.08, 0.35 * this.enemyCombatPauseScale);
      }
      return;
    }

    if (
      this.currentEnemyTurnPhase === 'pause_before_attack' ||
      this.currentEnemyTurnPhase === 'pause_after_attack'
    ) {
      this.enemyTurnPhaseTimer -= turnDt;
      const stillAnimatingAttack =
        this.currentEnemyTurnPhase === 'pause_after_attack' &&
        ((enemy.attackAnimTimer ?? 0) > 0.02 || this.pendingCombatImpacts.length > 0);
      if (this.enemyTurnPhaseTimer <= 0 && !stillAnimatingAttack) {
        const freshEnemySnap = this.getActorCombatant(enemy);
        const freshPlayerSnap = this.getActorCombatant(this.player);
        const dist = Math.hypot(this.player.tileX - enemy.tileX, this.player.tileY - enemy.tileY);
        const decision = this.chooseEnemyCombatAttack(
          enemy,
          freshEnemySnap,
          freshPlayerSnap,
          dist,
          this.currentEnemyAttacksThisTurn
        );
        if (decision.kind !== 'stop') {
          this.currentEnemyAttacksThisTurn++;
          this.executeEnemyDecision(enemy, decision);
          if (!this.combatState.active) {
            this.isSequentialEnemyTurnActive = false;
            return;
          }
          this.currentEnemyTurnPhase = 'pause_after_attack';
          const clipTail = Math.max(0.4 * this.enemyCombatPauseScale, (enemy.attackAnimTimer ?? 0) + 0.08);
          this.enemyTurnPhaseTimer = Math.max(0.12, clipTail);
        } else {
          this.onEnemyCombatTurnEnded(enemy, this.currentEnemyAttacksThisTurn);
          this.startNextQueuedEnemyTurn();
        }
      }
      return;
    }
  }

  protected finalizeEnemyCombatTurn(enemy: ActorEntity): void {
    const ec = enemy.combat;
    if (!ec) return;
    if (ec.ap >= 2) {
      ec.ap -= 2;
      ec.defending = true;
    }
    if (ec.dazedHeadTurns > 0) ec.dazedHeadTurns--;
    if (ec.crippledLegsTurns > 0) ec.crippledLegsTurns--;
  }

  private executeEnemyDecision(
    enemy: ActorEntity,
    decision: Exclude<EnemyAiAttackDecision, { kind: 'stop' }>,
    rng: () => number = Math.random
  ): void {
    const ec = enemy.combat!;
    enemy.direction = deltaToDirection8(
      this.player.tileX - enemy.tileX,
      this.player.tileY - enemy.tileY
    );

    if (decision.kind === 'special') {
      ec.ap = Math.max(0, ec.ap - Math.max(0, decision.apCost));
      decision.execute(rng);
      if (this.player.combat && this.player.combat.hp <= 0) {
        this.handlePlayerDefeated();
      }
      return;
    }

    this.executeSingleEnemyAttack(enemy, decision, rng);
  }

  private executeSingleEnemyAttack(
    enemy: ActorEntity,
    decision?: Extract<EnemyAiAttackDecision, { kind: 'attack' }>,
    rng: () => number = Math.random
  ): void {
    const ec = enemy.combat!;
    const baseEnemySnap = this.getActorCombatant(enemy);
    const freshPlayerSnap = this.getActorCombatant(this.player);
    const dist = Math.hypot(this.player.tileX - enemy.tileX, this.player.tileY - enemy.tileY);
    const baseAttackAp = baseEnemySnap.derived.weaponProfile.baseApCost;

    const chosenMode: CombatAttackMode =
      decision?.mode ??
      (ec.difficulty === 'very_hard' && ec.ap >= baseAttackAp + 1 ? 'power' : 'quick');

    const freshEnemySnap: CombatantSnapshot =
      decision && (decision.apCostOverride !== undefined || decision.damageRangeOverride !== undefined)
        ? {
            ...baseEnemySnap,
            derived: {
              ...baseEnemySnap.derived,
              minDamage: decision.damageRangeOverride
                ? decision.damageRangeOverride[0]
                : baseEnemySnap.derived.minDamage,
              maxDamage: decision.damageRangeOverride
                ? decision.damageRangeOverride[1]
                : baseEnemySnap.derived.maxDamage,
              weaponProfile:
                decision.apCostOverride !== undefined
                  ? {
                      ...baseEnemySnap.derived.weaponProfile,
                      baseApCost: decision.apCostOverride
                    }
                  : baseEnemySnap.derived.weaponProfile
            }
          }
        : baseEnemySnap;

    enemy.direction = deltaToDirection8(
      this.player.tileX - enemy.tileX,
      this.player.tileY - enemy.tileY
    );

    const out = resolveCombatAttack(freshEnemySnap, freshPlayerSnap, dist, chosenMode, rng);
    const wolaRank = getSkillRank(this.progression, 'zerca_wola');
    if (out.hit && out.appliedStatus && wolaRank > 0) {
      if (out.appliedStatus === 'dazed_head' && this.player.combat!.dazedHeadTurns > 0) {
        if (wolaRank >= 2 || rng() < 0.5) {
          this.player.combat!.dazedHeadTurns = Math.max(0, this.player.combat!.dazedHeadTurns - 1);
          this.addCombatLog('🕯️ Wola Przodków odparła ogłuszenie!');
        }
      } else if (out.appliedStatus === 'crippled_legs' && this.player.combat!.crippledLegsTurns > 0) {
        this.player.combat!.crippledLegsTurns = Math.max(
          0,
          this.player.combat!.crippledLegsTurns - wolaRank
        );
      }
    }
    const attackLabel = decision?.labelOverride ?? ATTACK_MODE_META[chosenMode].label;
    if (!out.hit) {
      this.pushFloatingCombatText(
        this.player.x,
        this.player.y,
        this.player.z + 1.8,
        `UNIK! (${enemy.recipe.name})`,
        0x69f0ae
      );
      this.addCombatLog(
        `🛡️ Uniknąłeś ataku ${genitive(enemy.recipe.name)}! (Szansa wroga: ${out.hitChancePct}%, rzut: ${out.rollPct}%).`
      );
    } else {
      const critPrefix = out.critical ? '💥 KRYTYK! ' : '';
      this.pushFloatingCombatText(
        this.player.x,
        this.player.y,
        this.player.z + 1.85,
        out.critical ? `💥 KRYTYK -${out.damageDealt} HP!` : `-${out.damageDealt} HP`,
        out.critical ? 0xffca28 : 0xff453a
      );
      this.addCombatLog(
        `${critPrefix}🩸 ${enemy.recipe.name} trafia Cię (${attackLabel}) za ${out.damageDealt} obr.! (Pancerz DT/DR pochłonął ${out.mitigatedByArmor} obr.).`
      );
    }

    // Visual combat feedback on enemy attack (native 3D models play full clip @ native FPS)
    const enemyAttackDur = this.resolveCombatClipDuration(enemy, 'attack', 0.22);
    enemy.attackAnimTimer = enemyAttackDur;
    enemy.attackAnimMaxTimer = enemyAttackDur;
    enemy.attackTargetX = this.player.x;
    enemy.attackTargetY = this.player.y;

    const playerHitDur = this.resolveCombatClipDuration(this.player, 'hit', 0.18);
    const weaponDef = freshEnemySnap.derived.weaponProfile;
    const isProjectile =
      weaponDef.maxRange > 2 ||
      /bow|luk|łuk|crossbow|kusza/.test((enemy.recipe.equipment?.mainHand ?? '').toLowerCase());
    const distTiles = Math.hypot(this.player.x - enemy.x, this.player.y - enemy.y);
    const impactDelaySec = isProjectile
      ? Math.min(0.45, Math.max(0.16, distTiles * 0.055))
      : enemyAttackDur > 0.28
        ? enemyAttackDur * 0.42
        : 0;

    this.triggerCombatAttackSwing({
      attacker: enemy,
      target: this.player,
      isProjectile,
      isHeavy: Boolean(out.critical),
      isMiss: !out.hit,
      weaponCategory: weaponDef.category
    });

    const fireEnemyImpact = (): void => {
      if (out.hit || out.mitigatedByArmor > 0) {
        this.player.hitRecoilTimer = playerHitDur;
        this.player.hitRecoilMaxTimer = playerHitDur;
        this.player.hitFromX = enemy.x;
        this.player.hitFromY = enemy.y;
      }
      if (out.hit) {
        this.player.damageFlashTimer = 0.2;
      }

      const audio = CombatAudioEngine.getInstance();
      if (!out.hit) {
        audio.playSound('miss_whoosh');
      } else {
        const isBlade =
          weaponDef.category === 'blades' ||
          weaponDef.label.toLowerCase().includes('miecz') ||
          weaponDef.label.toLowerCase().includes('topór') ||
          weaponDef.label.toLowerCase().includes('sztylet');

        if (isBlade) {
          audio.playSound('slash_blade');
        }
        if (out.critical) {
          audio.playSound('critical_boom');
        } else if (out.mitigatedByArmor > 0 && rng() < 0.65) {
          audio.playSound('armor_clang');
        } else if (!isBlade) {
          audio.playSound('flesh_impact');
        }
      }

      this.triggerCombatAttackResolved({
        attacker: enemy,
        target: this.player,
        outcome: out,
        projectileLaunchedAtSwing: isProjectile
      });
    };

    this.scheduleCombatImpact(impactDelaySec, fireEnemyImpact);

    if (this.player.combat!.hp <= 0) {
      this.handlePlayerDefeated();
      return;
    }
  }

  private executeEnemyCombatTurn(enemy: ActorEntity): void {
    const ec = enemy.combat!;
    this.combatState.activeTurnActorId = enemy.id;
    this.currentEnemyAttacksThisTurn = 0;
    ec.defending = false;

    const eSnap = this.getActorCombatant(enemy);
    ec.maxAp = eSnap.derived.maxAp;
    ec.ap = eSnap.derived.maxAp;

    const moveApCost = ec.crippledLegsTurns > 0 ? 2 : 1;

    // 1. Plan and execute movement (approach, flank, or kite)
    let dist = Math.hypot(this.player.tileX - enemy.tileX, this.player.tileY - enemy.tileY);
    const movePlan = ec.ap >= moveApCost ? this.planEnemyCombatMove(enemy, eSnap, dist) : null;
    if (movePlan) {
      const path = findPathAStar3D(
        {
          width: this.map.width,
          height: this.map.height,
          isWalkable: (x, y) => this.isTileWalkable(x, y, enemy.id),
          getElevation: (x, y) => this.map.tiles[y][x].z
        },
        { x: enemy.tileX, y: enemy.tileY },
        movePlan.targetTile
      );
      if (path.length > 1) {
        const apSteps = Math.floor(ec.ap / moveApCost);
        const maxSteps =
          typeof movePlan.maxSteps === 'number' ? Math.min(apSteps, movePlan.maxSteps) : apSteps;
        const stepsToTake = Math.min(path.length - 1, maxSteps);
        if (stepsToTake > 0) {
          const destNode = path[stepsToTake];
          ec.ap -= stepsToTake * moveApCost;
          enemy.tileX = destNode.x;
          enemy.tileY = destNode.y;
          enemy.x = destNode.x + 0.5;
          enemy.y = destNode.y + 0.5;
          enemy.z = destNode.z;
          enemy.direction = destNode.direction;
          this.addCombatLog(
            movePlan.logMessage ??
              `👣 ${enemy.recipe.name} przemieszcza się o ${stepsToTake} kafli (-${stepsToTake * moveApCost} AP).`
          );
        }
      }
    }

    // 2. Attack / execute special actions until strategy returns 'stop'
    let attacksMade = 0;
    while (attacksMade < 6) {
      dist = Math.hypot(this.player.tileX - enemy.tileX, this.player.tileY - enemy.tileY);
      const freshEnemySnap = this.getActorCombatant(enemy);
      const freshPlayerSnap = this.getActorCombatant(this.player);
      const decision = this.chooseEnemyCombatAttack(
        enemy,
        freshEnemySnap,
        freshPlayerSnap,
        dist,
        attacksMade
      );
      if (decision.kind === 'stop') {
        break;
      }
      attacksMade++;
      this.currentEnemyAttacksThisTurn = attacksMade;
      this.executeEnemyDecision(enemy, decision);
      if (!this.combatState.active || this.player.combat!.hp <= 0) {
        return;
      }
    }

    // 3. Finalize turn
    this.onEnemyCombatTurnEnded(enemy, attacksMade);
  }

  protected handlePlayerDefeated(): void {
    this.isSequentialEnemyTurnActive = false;
    this.pendingEnemyCombatTurnIds = [];
    this.pendingCombatImpacts.length = 0;
    this.combatAnimLockTimer = 0;
    this.isEnemyTurnFastForwardHeld = false;
    this.combatState.active = false;
    this.combatState.activeTurnActorId = null;
    this.combatState.selectedTargetId = null;

    // Respawn / Second Wind at campfire so player never gets soft-locked
    this.player.combat!.isAlive = true;
    this.player.combat!.hp = this.player.combat!.maxHp;
    this.player.combat!.ap = this.player.combat!.maxAp;
    this.player.combat!.mana = this.player.combat!.maxMana ?? this.player.combat!.mana ?? 90;
    this.player.combat!.defending = false;
    this.progression.activeCooldowns = {};
    this.player.combat!.dazedHeadTurns = 0;
    this.player.combat!.crippledLegsTurns = 0;

    const respawnX =
      this.map.id === 'forest_clearing' ? 15 : this.map.id === 'slavic_village' ? 22 : 4;
    const respawnY =
      this.map.id === 'forest_clearing' ? 17 : this.map.id === 'slavic_village' ? 26 : 4;

    this.player.tileX = respawnX;
    this.player.tileY = respawnY;
    this.player.x = respawnX + 0.5;
    this.player.y = respawnY + 0.5;
    this.player.z = this.map.tiles[respawnY][respawnX].z;
    this.player.path = [];
    this.player.isMoving = false;

    // Reset hostile NPC paths and apply aggro cooldown so they do not chase old pre-defeat coordinates
    for (const npc of this.npcs) {
      npc.path = [];
      npc.isMoving = false;
      npc.aggroCooldownTimer = 5.0;
    }

    this.sayPlayerBark(
      'Ten przeciwnik był zbyt silny... Muszę dobrać lepszy pancerz i broń!',
      5.0
    );
    if (this.activeCombatReportId && this.combatReports[this.activeCombatReportId]) {
      this.combatReports[this.activeCombatReportId].outcome = 'defeat';
    }
    this.addCombatLog(
      '💀 Zostałeś powalony w walce! Ocucono Cię w bezpiecznym miejscu (pełne HP). Wskazówka: na trudnego wroga użyj Dwuręcznego Topora Kata (przebicie pancerza) lub Kostura Runicznego!'
    );
    this.addLog(
      '📜 Raport z walki: Porażka w starciu z potworem!',
      'critical',
      this.activeCombatReportId ?? undefined
    );
    this.recomputeFov();
  }

  public fleeCombat(): void {
    if (!this.combatState.active) return;
    if (this.isSequentialEnemyTurnActive) {
      this.addLog('⏳ Nie możesz uciekać podczas tury przeciwnika!');
      return;
    }
    this.isSequentialEnemyTurnActive = false;
    this.pendingEnemyCombatTurnIds = [];
    this.combatState.active = false;
    this.combatState.activeTurnActorId = null;
    this.combatState.selectedTargetId = null;
    this.player.combat!.ap = this.player.combat!.maxAp;
    this.player.combat!.mana = this.player.combat!.maxMana ?? this.player.combat!.mana ?? 90;
    this.player.combat!.defending = false;
    this.player.combat!.dazedHeadTurns = 0;
    this.player.combat!.crippledLegsTurns = 0;
    this.clearPendingCombatRuntime();
    this.player.path = [];
    this.player.isMoving = false;

    // Reset NPC chase paths and apply retreat aggro cooldown
    for (const npc of this.npcs) {
      npc.path = [];
      npc.isMoving = false;
      npc.aggroCooldownTimer = 4.0;
    }

    if (this.activeCombatReportId && this.combatReports[this.activeCombatReportId]) {
      this.combatReports[this.activeCombatReportId].outcome = 'fled';
    }
    this.sayPlayerBark('Taktyczny odwrót! Przegrupuję się.', 3.5);
    this.addCombatLog('🏃 Wycofano się z walki turowej.');
    this.addLog(
      '📜 Raport z walki: Ucieczka ze starcia.',
      'info',
      this.activeCombatReportId ?? undefined
    );
  }

  public evaluatePlayerFlanking(enemy: ActorEntity): FlankingAdvantage {
    const livingAllies = this.npcs.filter(
      (n) => n.id !== enemy.id && n.combat?.isAlive && !n.combat.isHostile
    );
    return evaluateFlankingAdvantage({
      attacker: this.player,
      target: enemy,
      allies: livingAllies
    });
  }

  public getOpportunityAttackersForMove(toX: number, toY: number): ActorEntity[] {
    if (!this.combatState.active || !this.player.combat) return [];
    return findOpportunityAttackers({
      fromTile: { x: this.player.tileX, y: this.player.tileY },
      toTile: { x: toX, y: toY },
      playerDefending: Boolean(this.player.combat.defending),
      enemies: this.npcs
    });
  }

  public commandPlayerMoveTo(targetX: number, targetY: number, run = false): boolean {
    this.isPlayerRunning = run && !this.combatState.active;
    if (this.isPlayerRunning && this.isStealthActive) {
      this.isStealthActive = false;
    }
    this.clearPendingPlayerActions();

    if (
      this.combatState.active &&
      (this.combatState.activeTurnActorId !== this.player.id ||
        this.isCombatAnimationLocked() ||
        this.isSequentialEnemyTurnActive)
    ) {
      this.addLog('⏳ Poczekaj na swoją turę!');
      return false;
    }

    // Check if the player clicked beyond the exit barrier on the forest clearing path
    if (this.map.id === 'forest_clearing' && targetY >= 29 && targetX >= 14 && targetX <= 17) {
      const exitProp = this.map.props.find((p) => p.kind === 'exit_path');
      if (exitProp) {
        this.commandInteractWithProp(exitProp.id);
        return true;
      }
    }

    const path = findPathAStar3D(
      {
        width: this.map.width,
        height: this.map.height,
        isWalkable: (x, y) => this.isTileWalkable(x, y, this.player.id),
        getElevation: (x, y) => this.map.tiles[y][x].z
      },
      { x: this.player.tileX, y: this.player.tileY },
      { x: targetX, y: targetY }
    );

    if (path.length <= 1) return false;

    if (this.combatState.active && this.player.combat) {
      const apPerStep = this.player.combat.crippledLegsTurns > 0 ? 2 : 1;
      const maxSteps = Math.floor(this.player.combat.ap / apPerStep);
      if (maxSteps <= 0) {
        this.addLog('⚠️ Brak Punktów Akcji (AP) na ruch! Zakończ turę.');
        return false;
      }
      const steps = path.slice(1, 1 + maxSteps);
      const apCost = steps.length * apPerStep;
      const dest = steps[steps.length - 1];

      // Opportunity Attack when leaving melee engagement without Guard (Garda)
      const oppAttackers = this.getOpportunityAttackersForMove(dest.x, dest.y);
      if (oppAttackers.length > 0) {
        const opp = oppAttackers[0];
        this.triggerCombatAttackSwing({
          attacker: opp,
          target: this.player,
          isProjectile: false,
          isHeavy: false,
          isMiss: false
        });
        const enemySnap = this.getActorCombatant(opp);
        const playerSnap = this.getActorCombatant(this.player);
        const oppDist = Math.hypot(opp.tileX - this.player.tileX, opp.tileY - this.player.tileY);
        const rng = () => Math.random();
        // resolveCombatAttack already subtracts oppOut.damageDealt from this.player.combat.hp
        const oppOut = resolveCombatAttack(enemySnap, playerSnap, oppDist, 'quick', rng);
        opp.direction = deltaToDirection8(
          this.player.tileX - opp.tileX,
          this.player.tileY - opp.tileY
        );
        const oppAttackDur = this.resolveCombatClipDuration(opp, 'attack', 0.28);
        opp.attackAnimTimer = oppAttackDur;
        opp.attackAnimMaxTimer = oppAttackDur;
        opp.attackTargetX = this.player.x;
        opp.attackTargetY = this.player.y;
        this.triggerCombatAttackResolved({
          attacker: opp,
          target: this.player,
          outcome: oppOut
        });
        if (oppOut.hit) {
          this.player.hitRecoilTimer = 0.24;
          this.pushFloatingCombatText(
            this.player.x,
            this.player.y,
            this.player.z + 1.9,
            `⚡ OKAZYJNY -${oppOut.damageDealt} HP!`,
            0xff5252
          );
          this.addCombatLog(
            `⚡ Cios okazyjny! ${opp.recipe.name} wykorzystał wycofanie bez Gardy i zadał -${oppOut.damageDealt} HP!`
          );
        } else {
          this.pushFloatingCombatText(
            this.player.x,
            this.player.y,
            this.player.z + 1.9,
            '⚡ OKAZYJNY: UNIK!',
            0x93c5fd
          );
          this.addCombatLog(
            `💨 ${opp.recipe.name} wyprowadził cios okazyjny przy wycofaniu, lecz chybił!`
          );
        }
        if (this.player.combat.hp <= 0) {
          this.handlePlayerDefeated();
          return true;
        }
      }

      this.player.combat.ap = Math.max(0, this.player.combat.ap - apCost);
      this.player.tileX = dest.x;
      this.player.tileY = dest.y;
      this.player.x = dest.x + 0.5;
      this.player.y = dest.y + 0.5;
      this.player.z = dest.z;
      this.player.direction = dest.direction;
      this.player.path = [];
      this.player.isMoving = false;
      this.recomputeFov();
      this.addCombatLog(
        `👣 Ruch taktyczny o ${steps.length} kafli (-${apCost} AP, pozostało: ${this.player.combat.ap} AP).`
      );
      return true;
    }

    this.player.path = path.slice(1);
    this.player.isMoving = true;
    return true;
  }

  public findBestAdjacentWalkableTile(
    centerX: number,
    centerY: number,
    sizeX = 1,
    sizeY = 1,
    mover: ActorEntity = this.player
  ): WorldGridPoint | null {
    const candidates: WorldGridPoint[] = [];
    for (let y = centerY - 1; y <= centerY + sizeY; y++) {
      for (let x = centerX - 1; x <= centerX + sizeX; x++) {
        const insideFootprint =
          x >= centerX && x < centerX + sizeX && y >= centerY && y < centerY + sizeY;
        if (!insideFootprint && this.isTileWalkable(x, y, mover.id)) {
          candidates.push({ x, y });
        }
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort(
      (a, b) =>
        Math.hypot(a.x - mover.tileX, a.y - mover.tileY) -
        Math.hypot(b.x - mover.tileX, b.y - mover.tileY)
    );
    for (const candidate of candidates) {
      const path = findPathAStar3D(
        {
          width: this.map.width,
          height: this.map.height,
          isWalkable: (x, y) => this.isTileWalkable(x, y, mover.id),
          getElevation: (x, y) => this.map.tiles[y][x].z
        },
        { x: mover.tileX, y: mover.tileY },
        candidate
      );
      if (path.length > 1) {
        return candidate;
      }
    }
    return candidates[0];
  }

  public commandInteractWithProp(propId: string): void {
    const prop = this.map.props.find((p) => p.id === propId);
    if (!prop || !prop.interactive) return;

    const nearestX = Math.max(prop.x, Math.min(prop.x + prop.sizeX - 1, this.player.tileX));
    const nearestY = Math.max(prop.y, Math.min(prop.y + prop.sizeY - 1, this.player.tileY));
    const dist = Math.hypot(nearestX - this.player.tileX, nearestY - this.player.tileY);
    if (dist <= 1.85) {
      this.togglePropInteraction(prop.id);
      return;
    }

    const adj = this.findBestAdjacentWalkableTile(prop.x, prop.y, prop.sizeX, prop.sizeY);
    if (adj && this.commandPlayerMoveTo(adj.x, adj.y)) {
      this.player.pendingInteractionPropId = prop.id;
    }
  }

  public confirmPendingCombat(): void {
    const pending = this.pendingCombatConfirmation;
    if (!pending) return;
    this.pendingCombatConfirmation = null;
    this.commandAttackEnemy(pending.npcId);
  }

  public cancelPendingCombat(): void {
    if (!this.pendingCombatConfirmation) return;
    this.pendingCombatConfirmation = null;
    this.addLog('🚶 Odstąpiono od ataku.');
  }

  public commandTalkToNpc(npcId: string): void {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) return;

    if (npc.combat?.isHostile) {
      if (!npc.combat.isAlive) {
        this.commandLootCorpse(npc.id);
        return;
      }
      if (!isDungeonLocation(this.map) && !this.combatState.active) {
        this.pendingCombatConfirmation = {
          npcId: npc.id,
          npcName: npc.recipe.name,
          difficultyLabel: npc.combat.difficultyLabel ?? 'WRÓG'
        };
        return;
      }
      this.commandAttackEnemy(npc.id);
      return;
    }

    const dist = Math.hypot(npc.tileX - this.player.tileX, npc.tileY - this.player.tileY);
    if (dist <= 1.85) {
      this.startDialogueWithNpc(npc.id);
      return;
    }

    const adj = this.findBestAdjacentWalkableTile(npc.tileX, npc.tileY, 1, 1);
    if (adj && this.commandPlayerMoveTo(adj.x, adj.y)) {
      this.player.pendingDialogueActorId = npc.id;
    }
  }

  public commandLootCorpse(enemyId: string): boolean {
    const enemy = this.npcs.find((n) => n.id === enemyId);
    if (!enemy || !enemy.combat || enemy.combat.isAlive) return false;
    if (enemy.isLooted) {
      this.addLog(`💀 Ciało ${genitive(enemy.recipe.name)} zostało już przeszukane (brak dodatkowego łupu).`);
      return false;
    }
    const dist = Math.hypot(enemy.tileX - this.player.tileX, enemy.tileY - this.player.tileY);
    if (dist > 1.85) {
      const adj = this.findBestAdjacentWalkableTile(enemy.tileX, enemy.tileY, 1, 1);
      if (adj && this.commandPlayerMoveTo(adj.x, adj.y)) {
        this.player.pendingDialogueActorId = null;
        this.player.pendingInteractionPropId = null;
        this.player.pendingLootCorpseId = enemy.id;
      }
      return false;
    }

    const c = enemy.combat;
    const lootNames: string[] = [];
    const itemsToAdd = [...(c.lootTable ?? [])];
    for (const itemId of itemsToAdd) {
      const added = this.backpack.tryAddItem(createItemInstance(itemId, 1), true);
      if (added) {
        lootNames.push(EQUIPMENT_CATALOG[itemId]?.name ?? itemId);
      }
    }
    const coinReward =
      c.difficulty === 'very_hard' ? 24 : c.difficulty === 'normal' ? 12 : 6;
    this.siekance += coinReward;

    enemy.isLooted = true;
    c.lootTable = [];

    const lootSummary =
      lootNames.length > 0
        ? ` Przedmioty: ${lootNames.join(', ')} oraz +${coinReward} siekańców.`
        : ` Znaleziono +${coinReward} siekańców.`;
    this.addLog(`💰 Przeszukano ciało ${genitive(enemy.recipe.name)}.${lootSummary}`);
    this.pushFloatingCombatText(enemy.x, enemy.y, enemy.z + 1.8, `+${coinReward} 🪙`, 0xf5c451);
    CombatAudioEngine.getInstance().playSound('armor_clang', 0.85);
    return true;
  }

  public togglePropInteraction(propId: string): void {
    const prop = this.map.props.find((p) => p.id === propId);
    if (!prop) return;

    if (prop.kind === 'exit_path') {
      this.player.isMoving = false;
      this.player.path = [];
      this.sayPlayerBark('Jeszcze nie czas iść dalej...', 5.0);
      return;
    }

    if (prop.kind === 'travel_signpost') {
      const dest = resolveTravelSignpostDestination(prop.id, this.map.id);
      this.loadMap(dest.mapId);
      this.sayPlayerBark(dest.bark, 4.5);
      return;
    }

    if (prop.kind === 'slavic_well') {
      prop.isOpen = !prop.isOpen;
      this.sayPlayerBark('Zimna, źródlana woda ze studni dodaje sił!', 4.0);
      this.addLog('💧 Zaczerpnięto krystalicznie czystej wody ze studni gromadnej.');
      return;
    }

    if (prop.kind === 'slavic_shrine') {
      prop.isOpen = !prop.isOpen;
      if (prop.linkedLightId) {
        const light = this.map.lights.find((l) => l.id === prop.linkedLightId);
        if (light) light.enabled = Boolean(prop.isOpen);
      }
      this.sayPlayerBark(
        'Cztery oblicza Światowida spoglądają przychylnie na moją wędrówkę.',
        4.5
      );
      this.addLog(
        `🔥 ${prop.name}: ${prop.isOpen ? 'rozpalono święty znicz ofiarny' : 'wygaszono płomień u stóp posągu'}.`
      );
      return;
    }

    if (prop.kind === 'slavic_cottage') {
      prop.isOpen = !prop.isOpen;
      if (prop.linkedLightId) {
        const light = this.map.lights.find((l) => l.id === prop.linkedLightId);
        if (light) light.enabled = Boolean(prop.isOpen);
      }
      this.addLog(
        `🏠 ${prop.name}: ${prop.isOpen ? 'zza błony okiennej bije ciepły blask paleniska' : 'okiennice chaty zostały przymknięte'}.`
      );
      return;
    }

    if (prop.kind === 'market_stall') {
      if (!prop.isOpen && prop.lootItems && prop.lootItems.length > 0) {
        const taken: string[] = [];
        const remaining: string[] = [];
        for (const itemId of prop.lootItems) {
          if (this.backpack.tryAddItem(createItemInstance(itemId, 1), true)) {
            taken.push(itemId);
          } else {
            remaining.push(itemId);
          }
        }
        prop.lootItems = remaining;
        if (remaining.length === 0) {
          prop.isOpen = true;
        }
        if (taken.length > 0) {
          const names = taken.map((id) => EQUIPMENT_CATALOG[id]?.name ?? id).join(', ');
          this.sayPlayerBark(`Nabyto z kramu: ${names}`, 4.0);
          this.addLog(`🛒 Odebrano towary z „${prop.name}”: ${names}.`);
        }
        if (remaining.length > 0) {
          this.addLog('⚠️ Plecak jest pełny — część towarów pozostała na kramie.');
        }
      } else {
        this.addLog(`🛒 Obejrzano towary wyłożone na: ${prop.name}.`);
      }
      return;
    }

    if (prop.kind === 'campfire') {
      if (this.backpack.hasDefinitionId('item_raw_sausage')) {
        if (!prop.isOpen) {
          prop.isOpen = true;
          if (prop.linkedLightId) {
            const l = this.map.lights.find((lt) => lt.id === prop.linkedLightId);
            if (l) l.enabled = true;
          }
        }
        this.backpack.removeByDefinitionId('item_raw_sausage', 1);
        this.backpack.tryAddItem(createItemInstance('item_roasted_sausage', 1), true);
        this.sayPlayerBark('Kiełbasa pięknie się upiekła nad ogniskiem!', 4.5);
        this.addLog(
          '🔥 Upieczono Surową Kiełbasę Myśliwską na ognisku! Otrzymano: Upieczona Kiełbasa z Ogniska.'
        );
        return;
      }

      prop.isOpen = !prop.isOpen;
      if (prop.linkedLightId) {
        const light = this.map.lights.find((l) => l.id === prop.linkedLightId);
        if (light) light.enabled = Boolean(prop.isOpen);
      }
      this.addLog(
        prop.isOpen
          ? 'Dorzucono drew do ogniska. Jeśli znajdziesz Surową Kiełbasę, kliknij ognisko, aby ją upiec!'
          : 'Przygaszono ognisko obozowe.'
      );
      return;
    }

    if (prop.kind === 'door') {
      prop.isOpen = !prop.isOpen;
      this.bumpMapRevision();
      this.addLog(`${prop.name}: ${prop.isOpen ? 'otwarto' : 'zamknięto'}.`);
      this.recomputeFov();
      return;
    }

    if (
      prop.kind === 'chest' ||
      prop.kind === 'ground_loot' ||
      (prop.kind === 'sarcophagus' && prop.lootItems !== undefined)
    ) {
      if (!prop.isOpen) {
        const loot = prop.lootItems ?? [];
        const taken: string[] = [];
        const remaining: string[] = [];
        for (const itemId of loot) {
          if (this.backpack.tryAddItem(createItemInstance(itemId, 1), true)) {
            taken.push(itemId);
          } else {
            remaining.push(itemId);
          }
        }
        prop.lootItems = remaining;
        if (remaining.length === 0) {
          prop.isOpen = true;
        }
        if (taken.length > 0) {
          const names = taken.map((id) => EQUIPMENT_CATALOG[id]?.name ?? id).join(', ');
          this.sayPlayerBark(`Znaleziono: ${names}`, 3.5);
          this.addLog(`Podniesiono z „${prop.name}”: ${names}.`);
        }
        if (remaining.length > 0) {
          this.addLog(`⚠️ Plecak jest pełny — część łupów pozostała w „${prop.name}”.`);
        }
      } else {
        this.addLog(`${prop.name} — wszystko zostało już zabrane.`);
      }
      return;
    }

    if (prop.kind === 'torch_sconce' || prop.kind === 'arcane_crystal') {
      prop.isOpen = !prop.isOpen;
      if (prop.linkedLightId) {
        const light = this.map.lights.find((l) => l.id === prop.linkedLightId);
        if (light) {
          light.enabled = Boolean(prop.isOpen);
        }
      }
      this.addLog(
        `${prop.name}: ${prop.isOpen ? 'rozpalono płomień / aktywowano blask' : 'wygaszono źródło światła'}.`
      );
      return;
    }

    if (
      prop.kind === 'runic_altar' ||
      prop.kind === 'sarcophagus' ||
      prop.kind === 'ranger_tent' ||
      prop.kind === 'fallen_log'
    ) {
      this.addLog(`Zbadano obiekt wielokaflowy: ${prop.name}.`);
      return;
    }

    if (prop.kind === 'dungeon_barrel' || prop.kind === 'dungeon_crate') {
      const wasOpen = Boolean(prop.isOpen);
      if (!wasOpen && prop.lootItems && prop.lootItems.length > 0) {
        const taken: string[] = [];
        const remaining: string[] = [];
        for (const itemId of prop.lootItems) {
          if (this.backpack.tryAddItem(createItemInstance(itemId, 1), true)) {
            taken.push(itemId);
          } else {
            remaining.push(itemId);
          }
        }
        prop.lootItems = remaining;
        if (remaining.length === 0) {
          prop.isOpen = true;
        }
        if (taken.length > 0) {
          const names = taken.map((id) => EQUIPMENT_CATALOG[id]?.name ?? id).join(', ');
          this.sayPlayerBark(`Znaleziono: ${names}`, 3.5);
          this.addLog(`📦 Przeszukano obiekt magazynowy: ${prop.name}. Znaleziono: ${names}.`);
        }
        if (remaining.length > 0) {
          this.addLog('⚠️ Plecak jest pełny — część przedmiotów pozostała w środku.');
        }
      } else {
        prop.isOpen = true;
        this.addLog(`📦 Przeszukano obiekt magazynowy: ${prop.name}.`);
      }
      return;
    }
  }

  public startDialogueWithNpc(npcId: string): void {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) return;

    this.player.direction = deltaToDirection8(
      npc.tileX - this.player.tileX,
      npc.tileY - this.player.tileY
    );
    npc.direction = deltaToDirection8(
      this.player.tileX - npc.tileX,
      this.player.tileY - npc.tileY
    );

    const tree = npc.dialogueId ? DIALOGUE_TREES[npc.dialogueId] : undefined;
    if (!tree) {
      this.addLog(`${npc.recipe.name} (${npc.recipe.title}): „Czuwam nad bezpieczeństwem szlaku.”`);
      return;
    }

    this.activeDialogue = {
      actorId: npc.id,
      node: tree.root
    };
  }

  public isNearMerchant(maxDist = 2.8): boolean {
    if (
      this.activeDialogue &&
      (MERCHANT_ACTOR_IDS.includes(this.activeDialogue.actorId) ||
        this.activeDialogue.node.id.includes('trade') ||
        this.activeDialogue.node.id.includes('sold'))
    ) {
      return true;
    }

    return this.npcs.some((npc) => {
      if (!MERCHANT_ACTOR_IDS.includes(npc.id) && !npc.isMerchant) return false;
      const dist = Math.hypot(this.player.x - npc.x, this.player.y - npc.y);
      return dist <= maxDist;
    });
  }

  public getActiveOrNearbyMerchant(maxDist = 2.8): ActorEntity | null {
    if (this.activeDialogue && MERCHANT_ACTOR_IDS.includes(this.activeDialogue.actorId)) {
      const active = this.npcs.find((n) => n.id === this.activeDialogue?.actorId);
      if (active) return active;
    }

    let closest: ActorEntity | null = null;
    let closestDist = maxDist;

    for (const npc of this.npcs) {
      if (!MERCHANT_ACTOR_IDS.includes(npc.id) && !npc.isMerchant) continue;
      const dist = Math.hypot(this.player.x - npc.x, this.player.y - npc.y);
      if (dist <= closestDist) {
        closestDist = dist;
        closest = npc;
      }
    }

    return closest;
  }

  public sellItemForSiekance(instanceId: string): { success: boolean; earned: number; itemName: string } {
    if (!this.isNearMerchant()) {
      this.addLog('⚠️ Sprzedaż możliwa tylko u kupca! Podejdź i porozmawiaj z handlarzem.');
      this.sayPlayerBark('Mogę sprzedawać przedmioty tylko u kupca.', 2.5);
      return { success: false, earned: 0, itemName: '' };
    }

    const isCurrentlyEquipped = Object.values(this.equipmentManager.getAllEquipped()).some(
      (eq) => eq?.instanceId === instanceId
    );
    if (isCurrentlyEquipped) {
      this.addLog('⚠️ Nie można sprzedać założonego ekwipunku! Najpierw zdejmij lub podmień przedmiot.');
      this.sayPlayerBark('Nie sprzedam tego, co mam na sobie!', 2.5);
      return { success: false, earned: 0, itemName: '' };
    }

    const found = this.backpack.findByInstanceId(instanceId);
    if (!found || !found.item) {
      return { success: false, earned: 0, itemName: '' };
    }

    const item = found.item;
    const def = getItemDefinition(item.definitionId);
    const itemName = def?.name ?? item.definitionId;
    const price = getItemPriceInSiekance(item);

    const removed = this.backpack.removeItem(instanceId, item.stackCount);
    if (!removed) {
      return { success: false, earned: 0, itemName: '' };
    }

    this.siekance += price;
    const countText = item.stackCount > 1 ? ` (×${item.stackCount})` : '';
    this.addLog(`💰 Sprzedano: ${itemName}${countText} za ${price} siekańców.`);
    this.sayPlayerBark(`Sprzedano: ${itemName} (+${price} siekańców)`, 2.5);

    return { success: true, earned: price, itemName };
  }

  public buyItemFromMerchant(merchantId: string, definitionId: string): { success: boolean; reason?: string } {
    if (!this.isNearMerchant()) {
      this.addLog('⚠️ Zakupy możliwe tylko u kupca! Podejdź do handlarza.');
      this.sayPlayerBark('Mogę kupować przedmioty tylko u kupca.', 2.5);
      return { success: false, reason: 'not_near_merchant' };
    }

    const wares = getMerchantWares(merchantId);
    const item = wares.find((w) => w.id === definitionId);
    if (!item) {
      this.addLog('⚠️ Kupiec nie posiada tego towaru w ofercie.');
      return { success: false, reason: 'item_not_found' };
    }

    if (this.siekance < item.priceSiekance) {
      const missing = item.priceSiekance - this.siekance;
      this.addLog(
        `⚠️ Brakuje Ci siekańców! Potrzebujesz ${item.priceSiekance} siek., a masz ${this.siekance} (brakuje ${missing} siekańców).`
      );
      this.sayPlayerBark(`Brakuje mi jeszcze ${missing} siekańców! Ruszam na grind.`, 3.0);
      return { success: false, reason: 'insufficient_funds' };
    }

    if (this.backpack.isFull) {
      this.addLog('⚠️ Twój plecak jest pełny! Zwolnij miejsce na zakupiony ekwipunek.');
      this.sayPlayerBark('Mój plecak jest pełny!', 2.5);
      return { success: false, reason: 'inventory_full' };
    }

    const instance = createItemInstance(definitionId, 1);
    const added = this.backpack.tryAddItem(instance, true);
    if (!added) {
      this.addLog('⚠️ Nie udało się umieścić przedmiotu w plecaku (zbyt duży ciężar).');
      this.sayPlayerBark('Ten rynsztunek jest dla mnie za ciężki!', 2.5);
      return { success: false, reason: 'too_heavy' };
    }

    this.siekance -= item.priceSiekance;
    const def = getItemDefinition(definitionId);
    const itemName = def?.name ?? item.title;

    this.addLog(`🛒 Zakupiono u kupca: ${itemName} za ${item.priceSiekance} siekańców.`);
    this.sayPlayerBark(`Kupiono: ${itemName} (-${item.priceSiekance} siekańców)`, 3.0);

    return { success: true };
  }

  public sellAllDuplicatesForSiekance(): {
    soldCount: number;
    earnedTotal: number;
    itemsSold: Array<{ name: string; count: number; earned: number }>;
  } {
    // Sprzedaż duplikatów jest dostępna TYLKO w rozmowie z handlarzem!
    const dialogueNpc = this.activeDialogue
      ? this.npcs.find((n) => n.id === this.activeDialogue?.actorId)
      : undefined;
    const isMerchantDialogue =
      Boolean(this.activeDialogue) &&
      (Boolean(dialogueNpc?.isMerchant) || MERCHANT_ACTOR_IDS.includes(this.activeDialogue!.actorId));
    if (!isMerchantDialogue) {
      this.addLog('⚠️ Odkup duplikatów jest dostępny wyłącznie podczas rozmowy z kupcem!');
      this.sayPlayerBark('Mogę sprzedać duplikaty tylko podczas rozmowy z kupcem.', 2.5);
      return { soldCount: 0, earnedTotal: 0, itemsSold: [] };
    }

    const result = {
      soldCount: 0,
      earnedTotal: 0,
      itemsSold: [] as Array<{ name: string; count: number; earned: number }>
    };

    // 1. All equipped items are considered already owned
    const equippedDefs = new Set<string>();
    for (const eq of Object.values(this.equipmentManager.getAllEquipped())) {
      if (eq) {
        equippedDefs.add(eq.definitionId);
      }
    }

    // 2. Track definitions seen in backpack. If an item is not equipped, the first backpack slot is kept.
    const keptDefs = new Set<string>();
    const occupied = this.backpack.getOccupiedSlots();

    for (const entry of occupied) {
      const item = entry.item;
      if (!item) continue;

      const defId = item.definitionId;
      const isEquipped = equippedDefs.has(defId);
      const isAlreadyKeptInBag = keptDefs.has(defId);

      if (isEquipped || isAlreadyKeptInBag) {
        // It's an excess duplicate! Sell it!
        const price = getItemPriceInSiekance(item);
        const def = getItemDefinition(defId);
        const itemName = def?.name ?? defId;

        const removed = this.backpack.removeItem(item.instanceId, item.stackCount);
        if (removed) {
          result.soldCount += item.stackCount;
          result.earnedTotal += price;
          result.itemsSold.push({
            name: itemName,
            count: item.stackCount,
            earned: price
          });
        }
      } else {
        // First copy preserved in backpack
        keptDefs.add(defId);
      }
    }

    this.siekance += result.earnedTotal;
    this.lastDuplicateSaleResult = result;

    if (result.soldCount > 0) {
      this.addLog(
        `💰 Kupiec odkupił ${result.soldCount} zdublowanych przedmiotów za łączną sumę ${result.earnedTotal} siekańców!`
      );
      this.sayPlayerBark(
        `Sprzedano ${result.soldCount} zdublowanych przedmiotów (+${result.earnedTotal} siekańców)!`,
        3.5
      );
    } else {
      this.addLog('ℹ️ Kupiec: „Nie masz przy sobie żadnych zdublowanych przedmiotów w plecaku.”');
      this.sayPlayerBark('Nie mam żadnych zdublowanych przedmiotów.', 2.8);
    }

    return result;
  }

  public selectDialogueChoice(choice: DialogueChoice): void {
    if (!this.activeDialogue) return;

    if (choice.requiredAttribute) {
      const attrs = this.statSheet.getEffectiveAttributes();
      if ((attrs[choice.requiredAttribute.stat] ?? 0) < choice.requiredAttribute.minValue) {
        this.addLog('⚠️ Nie spełniasz wymaganego poziomu atrybutu dla tej opcji dialogowej.');
        return;
      }
    }

    if (choice.action === 'sell_duplicates') {
      this.sellAllDuplicatesForSiekance();
    }

    if (choice.unlocksDoorId) {
      const door = this.map.props.find(
        (p) =>
          p.id === choice.unlocksDoorId ||
          (choice.unlocksDoorId === 'door_vault_west' && p.id === 'door_watchtower')
      );
      if (door && !door.isOpen) {
        door.isOpen = true;
        this.bumpMapRevision();
        this.recomputeFov();
      }
    }

    if (choice.grantsItemId) {
      const def = getItemDefinition(choice.grantsItemId);
      const alreadyEquipped =
        def?.equipSlot != null && this.equipmentManager.getEquipped(def.equipSlot)?.definitionId === choice.grantsItemId;
      if (!alreadyEquipped) {
        if (!this.backpack.hasDefinitionId(choice.grantsItemId)) {
          this.backpack.tryAddItem(createItemInstance(choice.grantsItemId, 1), true);
        }
        this.equipInventoryItem(choice.grantsItemId);
      }
    }

    if (choice.logMessage) {
      this.addLog(choice.logMessage);
    }

    if (choice.xpReward && choice.xpReward > 0) {
      const claimKey = `${this.activeDialogue.actorId}:${choice.id}`;
      if (!this.progression.claimedDialogueXpIds.includes(claimKey)) {
        this.progression.claimedDialogueXpIds.push(claimKey);
        this.addLog(`✨ Zdobyto +${choice.xpReward} XP za pomyślne rozegranie rozmowy.`);
        this.grantPlayerXp(choice.xpReward);
      }
    }

    if (!choice.nextNodeId) {
      this.activeDialogue = null;
      return;
    }

    const npc = this.npcs.find((n) => n.id === this.activeDialogue?.actorId);
    const tree = npc?.dialogueId ? DIALOGUE_TREES[npc.dialogueId] : undefined;
    const nextNode = tree?.[choice.nextNodeId];
    if (nextNode) {
      let nodeToDisplay = nextNode;
      if (choice.action === 'sell_duplicates' && this.lastDuplicateSaleResult) {
        const s = this.lastDuplicateSaleResult;
        const text =
          s.soldCount > 0
            ? `${nodeToDisplay.speakerName}: „Ubiłem z tobą wyborny interes! Odkupiłem ${s.soldCount} sztuk zdublowanych gratów za łączną sumę ${s.earnedTotal} siekańców. Twoje srebro jest już w sakwie!”`
            : `${nodeToDisplay.speakerName}: „Przejrzałem dokładnie twój plecak... Nie masz przy sobie ani jednego zdublowanego przedmiotu. Wszystko co niesiesz to pojedyncze unikaty lub rzeczy, które masz na sobie!”`;
        nodeToDisplay = { ...nextNode, text };
      }
      this.activeDialogue = { actorId: this.activeDialogue.actorId, node: nodeToDisplay };
    } else {
      this.activeDialogue = null;
    }
  }

  public useOrEquipInstance(instanceId: string, preferredSlot?: EquipSlot): boolean {
    const found = this.backpack.findByInstanceId(instanceId);
    if (!found) return false;
    const def = getItemDefinition(found.item.definitionId);
    if (!def) return false;

    if (def.itemType === 'Consumable') {
      return this.consumeBackpackInstance(found.item.instanceId);
    }

    if (this.combatState.active) {
      if (this.combatState.activeTurnActorId !== this.player.id || this.isSequentialEnemyTurnActive) {
        this.addLog('⏳ Poczekaj na swoją turę, aby zmienić wyposażenie!');
        return false;
      }
      if (this.player.combat && this.player.combat.ap < 2) {
        this.addLog('⚠️ Zmiana wyposażenia w walce wymaga 2 AP!');
        return false;
      }
    }

    const res: EquipOperationResult = this.equipmentManager.equipFromInventory(
      instanceId,
      preferredSlot
    );
    if (!res.success) {
      this.addLog(`⚠️ Nie można założyć ${def.name}: ${res.reason}`);
      return false;
    }

    if (this.combatState.active && this.player.combat) {
      this.player.combat.ap = Math.max(0, this.player.combat.ap - 2);
      this.addCombatLog(
        `🛡️ Zmiana wyposażenia w walce: ${def.name} (-2 AP, pozostało: ${this.player.combat.ap} AP).`
      );
    }

    const unequippedNames = (res.unequippedItems ?? [])
      .map((u) => getItemDefinition(u.definitionId)?.name ?? u.definitionId)
      .join(', ');
    if (unequippedNames) {
      this.addLog(`Założono: ${def.name} (zdjęto do plecaka: ${unequippedNames}).`);
    } else {
      this.addLog(`Założono wyposażenie: ${def.name}.`);
    }
    return true;
  }

  public unequipSlotToBackpack(slot: EquipSlot): boolean {
    const current = this.equipmentManager.getEquipped(slot);
    if (!current) return false;
    const def = getItemDefinition(current.definitionId);

    if (this.combatState.active) {
      if (this.combatState.activeTurnActorId !== this.player.id || this.isSequentialEnemyTurnActive) {
        this.addLog('⏳ Poczekaj na swoją turę, aby zdjąć wyposażenie!');
        return false;
      }
      if (this.player.combat && this.player.combat.ap < 2) {
        this.addLog('⚠️ Zmiana wyposażenia w walce wymaga 2 AP!');
        return false;
      }
    }

    const res = this.equipmentManager.unequipToInventory(slot);
    if (!res.success) {
      this.addLog(`⚠️ ${res.reason}`);
      return false;
    }

    if (this.combatState.active && this.player.combat) {
      this.player.combat.ap = Math.max(0, this.player.combat.ap - 2);
      this.addCombatLog(
        `🛡️ Zdjęcie wyposażenia w walce: ${def?.name ?? current.definitionId} (-2 AP, pozostało: ${this.player.combat.ap} AP).`
      );
    }

    this.addLog(`Zdjęto z wyposażenia do plecaka: ${def?.name ?? current.definitionId}.`);
    return true;
  }

  private consumeBackpackInstance(instanceId: string): boolean {
    const found = this.backpack.findByInstanceId(instanceId);
    if (!found) return false;
    const item = EQUIPMENT_CATALOG[found.item.definitionId];
    if (!item) return false;

    if (item.id === 'item_raw_sausage') {
      const campfire = this.map.props.find((p) => p.kind === 'campfire');
      if (campfire) {
        this.commandInteractWithProp(campfire.id);
      } else {
        this.sayPlayerBark('Muszę najpierw znaleźć ognisko, żeby upiec surową kiełbasę!');
      }
      return true;
    }

    if (item.consumableEffect) {
      if (this.combatState.active && this.player.combat) {
        if (this.combatState.activeTurnActorId !== this.player.id || this.isSequentialEnemyTurnActive) {
          this.addLog('⏳ Poczekaj na swoją turę, aby użyć przedmiotu!');
          return false;
        }
        if (this.player.combat.ap < 2) {
          this.addLog('⚠️ Użycie przedmiotu w walce wymaga 2 AP!');
          return false;
        }
        this.player.combat.ap -= 2;
      }
      const eff = item.consumableEffect;
      const base = this.statSheet.getBaseAttributes();
      if (eff.might) base.might += eff.might;
      if (eff.resolve) base.resolve += eff.resolve;
      if (eff.perception) base.perception += eff.perception;
      if (eff.lore) base.lore += eff.lore;
      this.statSheet.setBaseAttributes(base);

      if (this.player.combat) {
        const healAmount = eff.healHp ?? 60;
        const healed = Math.min(healAmount, this.player.combat.maxHp - this.player.combat.hp);
        this.player.combat.hp = Math.min(
          this.player.combat.maxHp,
          this.player.combat.hp + healAmount
        );
        if (healed > 0) {
          this.pushFloatingCombatText(
            this.player.x,
            this.player.y,
            this.player.z + 1.8,
            `+${healed} HP`,
            0x4cd964
          );
        }
        if (eff.restoreAp && this.combatState.active) {
          this.player.combat.ap = Math.min(
            this.player.combat.maxAp + eff.restoreAp,
            this.player.combat.ap + eff.restoreAp
          );
          this.pushFloatingCombatText(
            this.player.x,
            this.player.y,
            this.player.z + 2.1,
            `+${eff.restoreAp} AP`,
            0x4deeea
          );
        }
        if (eff.clearDebuffs) {
          this.player.combat.dazedHeadTurns = 0;
          this.player.combat.crippledLegsTurns = 0;
        }
      }

      this.sayPlayerBark(eff.barkText, 4.0);
      this.backpack.removeItem(instanceId, 1);
      return true;
    }

    return false;
  }

  public equipInventoryItem(itemId: string): boolean {
    const item = EQUIPMENT_CATALOG[itemId];
    if (!item) return false;

    let inBag = this.backpack.findByDefinitionId(itemId);
    if (!inBag) {
      // Check if already equipped -> unequip if optional slot
      for (const [slotKey, eqInst] of Object.entries(this.equipmentManager.getAllEquipped())) {
        if (eqInst && eqInst.definitionId === itemId) {
          return this.unequipSlotToBackpack(slotKey as EquipSlot);
        }
      }
      // Otherwise create and add to backpack first (used by tests & grants)
      const created = createItemInstance(itemId, 1);
      this.backpack.tryAddItem(created, true);
      inBag = this.backpack.findByInstanceId(created.instanceId);
    }

    if (!inBag) return false;
    return this.useOrEquipInstance(inBag.item.instanceId);
  }

  public spawnRandomNpc(seed = Math.floor(Math.random() * 90000) + 1000): ActorEntity | null {
    const recipe = generateRandomCharacterRecipe(seed);
    const center = this.map.id === 'forest_clearing' ? 15 : 9;
    for (let radius = 1; radius < 12; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const tx = center + dx;
          const ty = center + dy;
          if (
            this.isTileWalkable(tx, ty) &&
            (tx !== this.player.tileX || ty !== this.player.tileY)
          ) {
            const npc: ActorEntity = {
              id: `npc_rand_${seed}_${this.npcs.length}`,
              recipe,
              x: tx + 0.5,
              y: ty + 0.5,
              z: this.map.tiles[ty][tx].z,
              tileX: tx,
              tileY: ty,
              direction: ((seed % 8) as Direction8),
              isMoving: false,
              animFrame: 0,
              animTimer: 0,
              path: []
            };
            this.npcs.push(npc);
            this.addLog(
              `Wygenerowano nową postać izometryczną: ${recipe.name} (${recipe.title}, seed #${seed}).`
            );
            return npc;
          }
        }
      }
    }
    return null;
  }

  private tickActorAnimTimers(a: ActorEntity, dtSeconds: number): void {
    if (a.attackAnimTimer && a.attackAnimTimer > 0) {
      a.attackAnimTimer = Math.max(0, a.attackAnimTimer - dtSeconds);
    }
    if (a.hitRecoilTimer && a.hitRecoilTimer > 0) {
      a.hitRecoilTimer = Math.max(0, a.hitRecoilTimer - dtSeconds);
    }
    if (a.damageFlashTimer && a.damageFlashTimer > 0) {
      a.damageFlashTimer = Math.max(0, a.damageFlashTimer - dtSeconds);
    }
    if (a.deathAnimTimer && a.deathAnimTimer > 0) {
      a.deathAnimTimer = Math.max(0, a.deathAnimTimer - dtSeconds);
    }
  }

  public update(dtSeconds: number): void {
    const enemyAnimScale = this.isSequentialEnemyTurnActive ? this.getEffectiveEnemyTurnSpeed() : 1.0;
    this.tickActorAnimTimers(this.player, dtSeconds);
    for (let i = 0; i < this.npcs.length; i++) {
      this.tickActorAnimTimers(this.npcs[i], dtSeconds * enemyAnimScale);
    }

    if (this.combatAnimLockTimer > 0) {
      this.combatAnimLockTimer = Math.max(0, this.combatAnimLockTimer - dtSeconds * enemyAnimScale);
    }
    if (this.pendingCombatImpacts.length > 0) {
      const impactDt = dtSeconds * enemyAnimScale;
      const due: Array<{ delaySec: number; fire: () => void }> = [];
      let writeIdx = 0;
      for (let i = 0; i < this.pendingCombatImpacts.length; i++) {
        const entry = this.pendingCombatImpacts[i];
        entry.delaySec -= impactDt;
        if (entry.delaySec <= 0) {
          due.push(entry);
        } else {
          this.pendingCombatImpacts[writeIdx++] = entry;
        }
      }
      this.pendingCombatImpacts.length = writeIdx;
      for (const item of due) {
        try {
          item.fire();
        } catch (err) {
          console.error('Error firing pending combat impact:', err);
        }
      }
    }

    if (this.player.speechBubbleTimer && this.player.speechBubbleTimer > 0) {
      this.player.speechBubbleTimer -= dtSeconds;
      if (this.player.speechBubbleTimer <= 0) {
        this.player.speechBubbleTimer = 0;
        this.player.speechBubbleText = null;
      }
    }

    for (let i = this.combatState.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.combatState.floatingTexts[i];
      ft.elapsed += dtSeconds;
      ft.z += dtSeconds * 0.65;
      if (ft.elapsed >= ft.duration) {
        this.combatState.floatingTexts.splice(i, 1);
      }
    }

    if (!this.player.isMoving || !this.player.path || this.player.path.length === 0) {
      this.isPlayerRunning = false;
    }
    const playerMoveSpeed = this.isStealthActive
      ? 2.1
      : this.combatState.active
        ? 3.55
        : this.isPlayerRunning
          ? 4.35
          : 2.75;
    this.updateActorMovement(this.player, dtSeconds, playerMoveSpeed, true);

    if (this.combatState.active) {
      if (this.isSequentialEnemyTurnActive) {
        this.updateSequentialEnemyTurn(dtSeconds);
      }
      return;
    }

    for (const npc of this.npcs) {
      if (npc.speechBubbleTimer && npc.speechBubbleTimer > 0) {
        npc.speechBubbleTimer -= dtSeconds;
        if (npc.speechBubbleTimer <= 0) {
          npc.speechBubbleTimer = 0;
          npc.speechBubbleText = null;
        }
      }

      if (npc.combat && !npc.combat.isAlive) continue;

      if (npc.aggroCooldownTimer && npc.aggroCooldownTimer > 0) {
        npc.aggroCooldownTimer -= dtSeconds;
      }

      // Aggro check: hostile NPCs auto-aggro ONLY in dungeon locations (dung/dng),
      // with a brief reaction delay so the player has initiative to react or back off.
      if (
        isDungeonLocation(this.map) &&
        npc.combat?.isHostile &&
        !this.combatState.active &&
        !this.activeDialogue &&
        !this.pendingCombatConfirmation &&
        !this.isExternalModalOpen?.() &&
        (!npc.aggroCooldownTimer || npc.aggroCooldownTimer <= 0)
      ) {
        const dist = Math.hypot(this.player.tileX - npc.tileX, this.player.tileY - npc.tileY);
        const aggroDist = npc.combat.aggroRadius || 3.5;
        if (this.isStealthActive) {
          const coneRange = Math.min(5.5, aggroDist + 1.5);
          if (
            isTileInEnemyVisionCone(npc, this.player.tileX, this.player.tileY, coneRange) &&
            this.hasTileLineOfSight(npc.tileX, npc.tileY, this.player.tileX, this.player.tileY)
          ) {
            const detected = this.onStealthDetectionCheck
              ? this.onStealthDetectionCheck(npc, dist)
              : dist <= 2.2;
            if (detected) {
              this.isStealthActive = false;
              npc.aggroReactionTimer = undefined;
              this.sayNpcBark(npc.id, 'Kto tam się skrada?! Alarm!', 3.0);
              this.addLog(
                `Wykryto Cię! ${npc.recipe.name} dostrzegł Twój ruch w cieniu.`,
                'critical'
              );
              if (!this.onAutoAggroCombatStart?.(npc.id)) {
                this.startCombatWithEnemy(npc.id);
              }
              break;
            } else {
              npc.aggroCooldownTimer = 3.5;
              this.addLog(`Przemknąłeś niezauważony obok: ${npc.recipe.name}.`, 'info');
            }
          }
        } else if (
          dist <= aggroDist &&
          this.hasTileLineOfSight(npc.tileX, npc.tileY, this.player.tileX, this.player.tileY)
        ) {
          if (npc.aggroReactionTimer === undefined) {
            npc.aggroReactionTimer = 0.65;
            npc.direction = deltaToDirection8(
              this.player.tileX - npc.tileX,
              this.player.tileY - npc.tileY
            );
            this.sayNpcBark(npc.id, 'Ktoś się zbliża...!', 1.1);
          } else {
            npc.aggroReactionTimer -= dtSeconds;
            if (npc.aggroReactionTimer <= 0) {
              npc.aggroReactionTimer = undefined;
              this.sayNpcBark(npc.id, 'Stój! Kto idzie?! Zbrojni, do mnie!', 3.0);
              if (!this.onAutoAggroCombatStart?.(npc.id)) {
                this.startCombatWithEnemy(npc.id);
              }
              break;
            }
          }
        } else if (npc.aggroReactionTimer !== undefined && dist > aggroDist + 0.5) {
          npc.aggroReactionTimer = undefined;
        }
      }

      const routine = computeNpcPatrolRoutine(this.ambientLightIntensity, this.activeWeather);
      if (!npc.isMoving && npc.patrolPoints && npc.patrolPoints.length > 1) {
        npc.patrolWaitTimer = (npc.patrolWaitTimer ?? 1.5) - dtSeconds;
        if (npc.patrolWaitTimer <= 0) {
          let target: WorldGridPoint;
          if (routine.preferShelter && npc.shelterPoint) {
            target = npc.shelterPoint;
          } else {
            npc.patrolIndex = ((npc.patrolIndex ?? 0) + 1) % npc.patrolPoints.length;
            target = npc.patrolPoints[npc.patrolIndex];
          }
          if (target.x !== npc.tileX || target.y !== npc.tileY) {
            const path = findPathAStar3D(
              {
                width: this.map.width,
                height: this.map.height,
                isWalkable: (x, y) =>
                  this.isTileWalkable(x, y, npc.id) &&
                  (x !== this.player.tileX || y !== this.player.tileY),
                getElevation: (x, y) => this.map.tiles[y][x].z
              },
              { x: npc.tileX, y: npc.tileY },
              target
            );
            if (path.length > 1) {
              npc.path = path.slice(1);
              npc.isMoving = true;
            }
          }
          npc.patrolWaitTimer = routine.waitSeconds;
        }
      }
      const npcSpec = resolveCustomActorSprite({
        id: npc.id,
        name: npc.recipe?.name,
        title: npc.recipe?.title,
        isPlayer: false,
        mainHand: npc.recipe?.equipment?.mainHand ?? undefined
      });
      const wantsGallop = /galop|bieg|run/i.test(`${npc.id} ${npc.recipe?.name ?? ''}`);
      const patrolSpeed = wantsGallop
        ? Math.max(routine.moveSpeed, 3.75)
        : npcSpec?.spriteSheet3D?.walkTilesPerCycle && npcSpec.spriteSheet3D.walkTilesPerCycle < 0.75
          ? routine.moveSpeed * 0.68
          : routine.moveSpeed;
      this.updateActorMovement(npc, dtSeconds, patrolSpeed, false);
    }
  }

  protected resolveCombatClipDuration(
    actor: ActorEntity,
    role: SpriteSheet3DClipRole,
    fallbackSec: number
  ): number {
    const spec = resolveCustomActorSprite({
      id: actor.id,
      name: actor.recipe?.name,
      title: actor.recipe?.title,
      isPlayer: actor.id === this.player.id,
      mainHand: actor.recipe?.equipment?.mainHand ?? undefined
    });
    const clip =
      spec?.spriteSheet3D?.clips[role] ??
      ((role === 'attack_2' || role === 'attack_3') ? spec?.spriteSheet3D?.clips.attack : undefined);
    if (clip && clip.frames > 0 && clip.fps > 0) {
      return Math.max(fallbackSec, clip.frames / clip.fps);
    }
    return fallbackSec;
  }

  private updateActorMovement(
    actor: ActorEntity,
    dt: number,
    speedTilesPerSec: number,
    isPlayer: boolean
  ): void {
    if (!actor.isMoving || actor.path.length === 0) {
      actor.isMoving = false;
      actor.animFrame = 0;
      if (actor.moveMomentum && actor.moveMomentum > 0) {
        actor.moveMomentum = Math.max(0, actor.moveMomentum - dt * 7.5);
      }
      return;
    }

    // Smooth acceleration ramp-up on start (snappy 0.58 -> 1.0 over ~0.12s)
    // and gentle arrival deceleration on the final half-tile for grounded foot-planting.
    const prevMomentum = actor.moveMomentum ?? 0.58;
    const rampUp = Math.min(1, Math.max(0.58, prevMomentum + dt * 3.6));
    let arrivalFactor = 1.0;
    if (actor.path.length === 1) {
      const lastNode = actor.path[0];
      const remDist = Math.hypot(lastNode.x + 0.5 - actor.x, lastNode.y + 0.5 - actor.y);
      if (remDist < 0.42) {
        const t = Math.max(0, Math.min(1, remDist / 0.42));
        arrivalFactor = 0.62 + 0.38 * (t * (2 - t));
      }
    }
    const effectiveMomentum = rampUp * arrivalFactor;
    actor.moveMomentum = rampUp;

    const effectiveSpeed = speedTilesPerSec * effectiveMomentum;
    // Symmetric 4-beat walk cycle coupled to actual ground speed so feet never skate
    actor.animTimer += dt * effectiveSpeed * 2.35;
    const walkBeat = Math.floor(actor.animTimer) % 4;
    actor.animFrame = walkBeat === 0 ? 1 : walkBeat === 1 ? 0 : walkBeat === 2 ? 3 : 2;

    let remainingStep = effectiveSpeed * dt;
    let safetyHops = 0;

    while (remainingStep > 1e-5 && actor.path.length > 0 && safetyHops < 6) {
      safetyHops++;
      const nextNode = actor.path[0];
      const targetX = nextNode.x + 0.5;
      const targetY = nextNode.y + 0.5;
      const targetZ = nextNode.z;

      const dx = targetX - actor.x;
      const dy = targetY - actor.y;
      const dist = Math.hypot(dx, dy);

      actor.direction = nextNode.direction;
      if (dist > 1e-4) {
        actor.moveDirX = dx / dist;
        actor.moveDirY = dy / dist;
      }

      if (dist <= remainingStep) {
        actor.x = targetX;
        actor.y = targetY;
        actor.z = targetZ;
        actor.tileX = nextNode.x;
        actor.tileY = nextNode.y;
        actor.path.shift();
        remainingStep -= dist;

        if (isPlayer) {
          this.recomputeFov();
          // If player stepped right up to the southern exit gate on the forest clearing path
          if (
            this.map.id === 'forest_clearing' &&
            actor.tileY >= 28 &&
            actor.tileX >= 14 &&
            actor.tileX <= 17
          ) {
            actor.path = [];
            actor.isMoving = false;
            actor.animFrame = 0;
            actor.moveMomentum = 0;
            actor.pendingInteractionPropId = null;
            this.sayPlayerBark('Jeszcze nie czas iść dalej...', 5.0);
            return;
          }
        }

        if (actor.path.length === 0) {
          actor.isMoving = false;
          actor.animFrame = 0;
          actor.moveMomentum = 0;
          if (isPlayer) {
            if (actor.pendingInteractionPropId) {
              const propId = actor.pendingInteractionPropId;
              actor.pendingInteractionPropId = null;
              this.togglePropInteraction(propId);
            }
            if (actor.pendingDialogueActorId) {
              const npcId = actor.pendingDialogueActorId;
              actor.pendingDialogueActorId = null;
              this.startDialogueWithNpc(npcId);
            }
            if (actor.pendingAttackTargetId) {
              const enemyId = actor.pendingAttackTargetId;
              actor.pendingAttackTargetId = null;
              this.startCombatWithEnemy(enemyId);
              this.performPlayerCombatAttack(enemyId, this.combatState.selectedAttackMode);
            }
            if (actor.pendingLootCorpseId) {
              const corpseId = actor.pendingLootCorpseId;
              actor.pendingLootCorpseId = null;
              this.commandLootCorpse(corpseId);
            }
          }
          return;
        }
      } else {
        const frac = remainingStep / dist;
        actor.x += dx * frac;
        actor.y += dy * frac;
        actor.z += (targetZ - actor.z) * Math.min(1, frac * 1.35);
        remainingStep = 0;
      }
    }
  }
}
