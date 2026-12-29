import { generateRandomCharacterRecipe } from '../assets/characterBakery';
import type { PropKind, TileTerrainType } from '../core/worldMap';
import { createDefaultProficiencies } from '../rpg/combatSystem';
import type { CrpgGameState } from '../rpg/gameLoop';

export interface IsoMapEditorState {
  activeTool: string;
  editorBrushSize: 1 | 3;
  editorTerrainType: TileTerrainType;
  editorTerrainWalkable: boolean;
  editorTargetElevation: number;
  editorPropKind: PropKind;
  editorPropVariant: number;
  editorPropOrientation: '1x1' | '2x1' | '1x2';
  editorEnemyDifficulty: 'easy' | 'normal' | 'very_hard';
}

export function applyEditorToolAtTile(
  game: CrpgGameState,
  editor: IsoMapEditorState,
  centerX: number,
  centerY: number
): void {
  const map = game.map;
  if (centerX < 0 || centerX >= map.width || centerY < 0 || centerY >= map.height) {
    return;
  }

  const radius = editor.editorBrushSize === 3 ? 1 : 0;
  const affectedCoords: Array<{ x: number; y: number }> = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = centerX + dx;
      const ty = centerY + dy;
      if (tx >= 0 && tx < map.width && ty >= 0 && ty < map.height) {
        affectedCoords.push({ x: tx, y: ty });
      }
    }
  }

  if (editor.activeTool === 'paint_terrain') {
    for (const c of affectedCoords) {
      map.tiles[c.y][c.x].terrain = editor.editorTerrainType;
      map.tiles[c.y][c.x].walkable =
        editor.editorTerrainType === 'abyss_water' ? false : editor.editorTerrainWalkable;
    }
    game.bumpMapRevision();
    game.recomputeFov();
    game.addLog(
      `[Edytor] Pomalowano teren (${centerX}, ${centerY}) pędzlem ${editor.editorBrushSize}×${editor.editorBrushSize}: ${editor.editorTerrainType}.`
    );
    return;
  }

  const syncEntitiesElevationAtCoords = (): void => {
    for (const c of affectedCoords) {
      const tz = map.tiles[c.y][c.x].z;
      if (tz > map.maxElevation) {
        map.maxElevation = tz;
      }
      for (const prop of map.props) {
        if (prop.x === c.x && prop.y === c.y) {
          prop.z = tz;
        }
      }
      for (const npc of game.npcs) {
        if (npc.tileX === c.x && npc.tileY === c.y) {
          npc.z = tz;
        }
      }
      if (game.player.tileX === c.x && game.player.tileY === c.y) {
        game.player.z = tz;
      }
    }
    game.bumpMapRevision();
  };

  if (editor.activeTool === 'raise_elevation') {
    for (const c of affectedCoords) {
      map.tiles[c.y][c.x].z = Math.min(4, map.tiles[c.y][c.x].z + 1);
    }
    syncEntitiesElevationAtCoords();
    game.addLog(
      `[Edytor] Podniesiono wysokość kafla (${centerX}, ${centerY}) do Z=${map.tiles[centerY][centerX].z}.`
    );
    return;
  }

  if (editor.activeTool === 'lower_elevation') {
    for (const c of affectedCoords) {
      map.tiles[c.y][c.x].z = Math.max(0, map.tiles[c.y][c.x].z - 1);
    }
    syncEntitiesElevationAtCoords();
    game.addLog(
      `[Edytor] Obniżono wysokość kafla (${centerX}, ${centerY}) do Z=${map.tiles[centerY][centerX].z}.`
    );
    return;
  }

  if (editor.activeTool === 'flatten_elevation') {
    const targetZ = Math.max(0, Math.min(4, Math.round(editor.editorTargetElevation)));
    for (const c of affectedCoords) {
      map.tiles[c.y][c.x].z = targetZ;
    }
    syncEntitiesElevationAtCoords();
    game.addLog(`[Edytor] Wyrównano wysokość (${centerX}, ${centerY}) do Z=${targetZ}.`);
    return;
  }

  if (editor.activeTool === 'remove_prop') {
    const existing = game.getPropAtTile(centerX, centerY);
    if (existing) {
      const idx = map.props.findIndex((p) => p.id === existing.id);
      if (idx >= 0) {
        map.props.splice(idx, 1);
      }
      if (existing.linkedLightId) {
        const lIdx = map.lights.findIndex((l) => l.id === existing.linkedLightId);
        if (lIdx >= 0) map.lights.splice(lIdx, 1);
      }
      game.rebuildPropGrid();
      game.bumpMapRevision();
      game.recomputeFov();
      game.addLog(`[Edytor] Usunięto obiekt „${existing.name}” z (${centerX}, ${centerY}).`);
      return;
    }
    const npcIdx = game.npcs.findIndex((n) => n.tileX === centerX && n.tileY === centerY);
    if (npcIdx >= 0) {
      const removedNpc = game.npcs.splice(npcIdx, 1)[0];
      game.addLog(`[Edytor] Usunięto postać „${removedNpc.recipe.name}” z (${centerX}, ${centerY}).`);
    }
    return;
  }

  if (editor.activeTool === 'place_prop') {
    const kind = editor.editorPropKind;
    const multiTileKinds: ReadonlyArray<PropKind> = [
      'slavic_cottage',
      'market_stall',
      'ranger_tent',
      'runic_altar',
      'sarcophagus',
      'fallen_log'
    ];
    let sizeX = 1;
    let sizeY = 1;
    if (multiTileKinds.includes(kind)) {
      if (editor.editorPropOrientation === '2x1') {
        sizeX = 2;
        sizeY = 1;
      } else if (editor.editorPropOrientation === '1x2') {
        sizeX = 1;
        sizeY = 2;
      }
    }

    for (let dy = 0; dy < sizeY; dy++) {
      for (let dx = 0; dx < sizeX; dx++) {
        const overlap = game.getPropAtTile(centerX + dx, centerY + dy);
        if (overlap) {
          const idx = map.props.findIndex((p) => p.id === overlap.id);
          if (idx >= 0) map.props.splice(idx, 1);
        }
      }
    }

    const passableKinds: ReadonlyArray<PropKind> = [
      'wildflower_patch',
      'ground_loot',
      'exit_path',
      'watermill_wheel',
      'perched_crow'
    ];
    const sightBlockingKinds: ReadonlyArray<PropKind> = [
      'wall_block',
      'pillar',
      'dungeon_column',
      'door',
      'pine_tree',
      'ancient_oak',
      'dead_tree',
      'slavic_cottage',
      'watchtower',
      'rock_cliff'
    ];
    const interactiveKinds: ReadonlyArray<PropKind> = [
      'door',
      'torch_sconce',
      'arcane_crystal',
      'chest',
      'sarcophagus',
      'campfire',
      'ground_loot',
      'exit_path',
      'market_stall',
      'slavic_shrine',
      'slavic_well',
      'watermill_wheel',
      'perched_crow',
      'travel_signpost',
      'watchtower',
      'dungeon_barrel',
      'dungeon_crate'
    ];

    const z = map.tiles[centerY][centerX].z;
    const propId = `editor_prop_${kind}_${centerX}_${centerY}_${Date.now()}`;
    let linkedLightId: string | undefined;

    if (kind === 'campfire' || kind === 'torch_sconce' || kind === 'arcane_crystal') {
      linkedLightId = `light_${propId}`;
      const isArcane = kind === 'arcane_crystal';
      map.lights.push({
        id: linkedLightId,
        x: centerX,
        y: centerY,
        z: z + 1.4,
        color: isArcane ? { r: 72, g: 224, b: 255 } : { r: 255, g: 164, b: 64 },
        intensity: 1.5,
        radius: 6.5,
        flickerSpeed: isArcane ? 1.8 : 4.2,
        enabled: true
      });
    }

    map.props.push({
      id: propId,
      name: `${kind} (#${editor.editorPropVariant})`,
      kind,
      variant: editor.editorPropVariant,
      x: centerX,
      y: centerY,
      z,
      sizeX,
      sizeY,
      heightZ: sightBlockingKinds.includes(kind) ? 2.6 : 1.2,
      blocksMovement: !passableKinds.includes(kind),
      blocksSight: sightBlockingKinds.includes(kind),
      interactive: interactiveKinds.includes(kind),
      isOpen: false,
      lootItems:
        kind === 'chest' ||
        kind === 'sarcophagus' ||
        kind === 'market_stall' ||
        kind === 'ground_loot' ||
        kind === 'dungeon_barrel' ||
        kind === 'dungeon_crate'
          ? ['item_raw_sausage']
          : undefined,
      linkedLightId
    });

    game.rebuildPropGrid();
    game.bumpMapRevision();
    game.recomputeFov();
    game.addLog(
      `[Edytor] Postawiono obiekt „${kind}” (wariant #${editor.editorPropVariant}, ${sizeX}×${sizeY}) na (${centerX}, ${centerY}).`
    );
    return;
  }

  if (editor.activeTool === 'place_torch_light' || editor.activeTool === 'place_arcane_light') {
    const isArcane = editor.activeTool === 'place_arcane_light';
    const z = map.tiles[centerY][centerX].z + 1.5;
    map.lights.push({
      id: `custom_light_${Date.now()}_${Math.random()}`,
      x: centerX,
      y: centerY,
      z,
      color: isArcane ? { r: 68, g: 228, b: 255 } : { r: 255, g: 168, b: 64 },
      intensity: 1.45,
      radius: 6.2,
      flickerSpeed: isArcane ? 1.8 : 4.2,
      enabled: true
    });
    game.addLog(
      `[Edytor] Dodano źródło światła PBR (${isArcane ? 'Eteryczny Kryształ' : 'Płomień Pochodni'}) na (${centerX}, ${centerY}).`
    );
    return;
  }

  if (editor.activeTool === 'remove_light') {
    let nearestIdx = -1;
    let nearestDist = 2.5;
    map.lights.forEach((l, idx) => {
      const d = Math.hypot(l.x - centerX, l.y - centerY);
      if (d <= nearestDist) {
        nearestDist = d;
        nearestIdx = idx;
      }
    });
    if (nearestIdx >= 0) {
      const removed = map.lights.splice(nearestIdx, 1)[0];
      game.addLog(`[Edytor] Usunięto źródło światła PBR (${removed.id}) w pobliżu (${centerX}, ${centerY}).`);
    }
    return;
  }

  if (editor.activeTool === 'spawn_npc') {
    const seed = Math.floor(Math.random() * 89000) + 1000;
    const recipe = generateRandomCharacterRecipe(seed);
    const z = map.tiles[centerY][centerX].z;
    game.npcs.push({
      id: `npc_editor_${seed}_${Date.now()}`,
      recipe,
      x: centerX + 0.5,
      y: centerY + 0.5,
      z,
      tileX: centerX,
      tileY: centerY,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      dialogueId: 'npc_dobromir'
    });
    game.addLog(`[Edytor] Umieszczono NPC „${recipe.name}” na kaflu (${centerX}, ${centerY}).`);
    return;
  }

  if (editor.activeTool === 'spawn_enemy') {
    const diff = editor.editorEnemyDifficulty;
    const seed = Math.floor(Math.random() * 89000) + 2000;
    const recipe = generateRandomCharacterRecipe(seed);
    const z = map.tiles[centerY][centerX].z;

    const tierConfig =
      diff === 'easy'
        ? {
            name: 'Zdziczały Maruder Szlaku',
            label: '🟢 ŁATWY',
            hp: 48,
            ap: 8,
            skill: 56,
            armorBonus: -2,
            dmgBonus: -4
          }
        : diff === 'very_hard'
          ? {
              name: 'Upadły Czempion Pogranicza',
              label: '🔴 BARDZO TRUDNY',
              hp: 168,
              ap: 11,
              skill: 92,
              armorBonus: 18,
              dmgBonus: 8
            }
          : {
              name: 'Najemny Wiarus z Jaru',
              label: '🟡 NORMALNY',
              hp: 96,
              ap: 10,
              skill: 74,
              armorBonus: 4,
              dmgBonus: 2
            };

    recipe.name = tierConfig.name;
    recipe.title = `${tierConfig.label} Przeciwnik`;

    game.npcs.push({
      id: `enemy_editor_${diff}_${Date.now()}`,
      recipe,
      x: centerX + 0.5,
      y: centerY + 0.5,
      z,
      tileX: centerX,
      tileY: centerY,
      direction: 4,
      isMoving: false,
      animFrame: 0,
      animTimer: 0,
      path: [],
      combat: {
        isHostile: true,
        difficulty: diff,
        difficultyLabel: tierConfig.label,
        aggroRadius: 3.5,
        hp: tierConfig.hp,
        maxHp: tierConfig.hp,
        ap: tierConfig.ap,
        maxAp: tierConfig.ap,
        proficiencies: createDefaultProficiencies({ blades: tierConfig.skill }),
        defending: false,
        dazedHeadTurns: 0,
        crippledLegsTurns: 0,
        xpReward: 6,
        lootTable: ['item_raw_sausage'],
        isAlive: true,
        customArmorBonus: tierConfig.armorBonus,
        customDamageBonus: tierConfig.dmgBonus
      }
    });
    game.addLog(`[Edytor] Umieszczono przeciwnika (${tierConfig.label}) na kaflu (${centerX}, ${centerY}).`);
  }
}

export function exportMapToJson(game: CrpgGameState): string {
  return JSON.stringify(game.map, null, 2);
}

export function importMapFromJson(game: CrpgGameState, jsonText: string): boolean {
  try {
    const parsed = JSON.parse(jsonText);
    if (
      !parsed ||
      typeof parsed.width !== 'number' ||
      typeof parsed.height !== 'number' ||
      !Array.isArray(parsed.tiles) ||
      !Array.isArray(parsed.props)
    ) {
      game.addLog('[Edytor] Błąd importu: nieprawidłowy format JSON mapy.');
      return false;
    }
    game.map.width = parsed.width;
    game.map.height = parsed.height;
    game.map.name = parsed.name || game.map.name;
    game.map.subtitle = parsed.subtitle || game.map.subtitle;
    game.map.tiles = parsed.tiles;
    game.map.props = parsed.props;
    game.map.lights = Array.isArray(parsed.lights) ? parsed.lights : [];
    game.rebuildPropGrid();
    game.bumpMapRevision();
    game.recomputeFov();
    game.addLog(`[Edytor] Wczytano mapę „${game.map.name}” (${parsed.width}×${parsed.height}) z pliku JSON.`);
    return true;
  } catch {
    game.addLog('[Edytor] Błąd parsowania pliku JSON mapy.');
    return false;
  }
}

export function fillMapTerrain(
  game: CrpgGameState,
  terrain: TileTerrainType,
  walkable: boolean
): void {
  const map = game.map;
  const isWalkable = terrain === 'abyss_water' ? false : walkable;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      map.tiles[y][x].terrain = terrain;
      map.tiles[y][x].walkable = isWalkable;
    }
  }
  game.bumpMapRevision();
  game.recomputeFov();
  game.addLog(`[Edytor] Wypełniono całą mapę (${map.width}×${map.height}) terenem: ${terrain}.`);
}

export function flattenAllMapElevation(game: CrpgGameState, targetZ = 0): void {
  const map = game.map;
  const clampedZ = Math.max(0, Math.min(4, Math.round(targetZ)));
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      map.tiles[y][x].z = clampedZ;
    }
  }
  for (const p of map.props) {
    p.z = clampedZ;
  }
  for (const n of game.npcs) {
    n.z = clampedZ;
  }
  game.player.z = clampedZ;
  map.maxElevation = Math.max(map.maxElevation, clampedZ);
  game.bumpMapRevision();
  game.addLog(`[Edytor] Wyrównano wysokość całej mapy do poziomu Z=${clampedZ}.`);
}

export function clearMapEntities(game: CrpgGameState): void {
  game.map.props.length = 0;
  game.map.lights.length = 0;
  game.npcs.length = 0;
  game.rebuildPropGrid();
  game.bumpMapRevision();
  game.recomputeFov();
  game.addLog('[Edytor] Wyczyszczono wszystkie obiekty, światła i NPC z mapy (czysta makieta).');
}
