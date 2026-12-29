import { generateRandomCharacterRecipe } from '../assets/characterBakery';
import type { IsometricWorldMap } from '../core/worldMap';
import { createDefaultProficiencies } from '../rpg/combatSystem';
import type { ActorEntity } from '../rpg/gameLoop';

export function populateSlavicVillageNpcs(map: IsometricWorldMap, npcs: ActorEntity[]): void {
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
  npcs.push({
    id: 'npc_gniewko',
    recipe: gniewkoRecipe,
    x: 20.5,
    y: 14.5,
    z: map.tiles[14][20].z,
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
  npcs.push({
    id: 'npc_dobromir',
    recipe: dobromirRecipe,
    x: 20.5,
    y: 20.5,
    z: map.tiles[20][20].z,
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
  npcs.push({
    id: 'npc_bozydar',
    recipe: bozydarRecipe,
    x: 26.5,
    y: 23.5,
    z: map.tiles[23][26].z,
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
  npcs.push({
    id: 'npc_radogost',
    recipe: radogostRecipe,
    x: 10.5,
    y: 10.5,
    z: map.tiles[10][10].z,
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
  npcs.push({
    id: 'npc_wislawa',
    recipe: wislawaRecipe,
    x: 23.5,
    y: 19.5,
    z: map.tiles[19][23].z,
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
  npcs.push({
    id: 'npc_sambor',
    recipe: samborRecipe,
    x: 15.5,
    y: 13.5,
    z: map.tiles[13][15].z,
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
  npcs.push({
    id: 'npc_milosz_patrol',
    recipe: miloszRecipe,
    x: 21.5,
    y: 25.5,
    z: map.tiles[25][21].z,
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
  npcs.push({
    id: 'enemy_kurhan_skeleton',
    recipe: wojKurhanRecipe,
    x: 35.5,
    y: 8.5,
    z: map.tiles[8][35].z,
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

export function populateForestClearingNpcs(map: IsometricWorldMap, npcs: ActorEntity[]): void {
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
  npcs.push({
    id: 'npc_vaelen',
    recipe: vaelenRecipe,
    x: 16.5,
    y: 14.5,
    z: map.tiles[14][16].z,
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
  npcs.push({
    id: 'npc_lyra',
    recipe: lyraRecipe,
    x: 9.5,
    y: 8.5,
    z: map.tiles[8][9].z,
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
  npcs.push({
    id: 'npc_bogusz',
    recipe: boguszRecipe,
    x: 21.5,
    y: 20.5,
    z: map.tiles[20][21].z,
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
  npcs.push({
    id: 'npc_guslarz',
    recipe: guslarzRecipe,
    x: 18.5,
    y: 17.5,
    z: map.tiles[17][18].z,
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
  npcs.push({
    id: 'npc_warden_patrol',
    recipe: patrolRecipe,
    x: 13.5,
    y: 20.5,
    z: map.tiles[20][13].z,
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
  npcs.push({
    id: 'enemy_bandit_easy',
    recipe: easyRecipe,
    x: 10.5,
    y: 21.5,
    z: map.tiles[21][10].z,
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
  npcs.push({
    id: 'enemy_mercenary_normal',
    recipe: normalRecipe,
    x: 21.5,
    y: 19.5,
    z: map.tiles[19][21].z,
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
  npcs.push({
    id: 'enemy_dread_champion_hard',
    recipe: hardRecipe,
    x: 22.5,
    y: 13.5,
    z: map.tiles[13][22].z,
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
  npcs.push({
    id: 'enemy_leszy',
    recipe: leszyRecipe,
    x: 8.5,
    y: 5.5,
    z: map.tiles[5][8].z,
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
  npcs.push({
    id: 'enemy_utopiec',
    recipe: utopiecRecipe,
    x: 8.5,
    y: 24.5,
    z: map.tiles[24][8].z,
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

export function populateSanctumNpcs(map: IsometricWorldMap, npcs: ActorEntity[]): void {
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
  npcs.push({
    id: 'npc_gniewosz',
    recipe: gniewoszRecipe,
    x: 5.5,
    y: 4.5,
    z: map.tiles[4][5].z,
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
  npcs.push({
    id: 'dungeon_bandit_1',
    recipe: b1Recipe,
    x: 7.5,
    y: 6.5,
    z: map.tiles[6][7].z,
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
  npcs.push({
    id: 'dungeon_bandit_2',
    recipe: b2Recipe,
    x: 12.5,
    y: 5.5,
    z: map.tiles[5][12].z,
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
  npcs.push({
    id: 'dungeon_skulker',
    recipe: b3Recipe,
    x: 6.5,
    y: 12.5,
    z: map.tiles[12][6].z,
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
  npcs.push({
    id: 'dungeon_cultist_novice',
    recipe: b4Recipe,
    x: 12.5,
    y: 11.5,
    z: map.tiles[11][12].z,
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
  npcs.push({
    id: 'dungeon_guard_1',
    recipe: g1Recipe,
    x: 20.5,
    y: 7.5,
    z: map.tiles[7][20].z,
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
  npcs.push({
    id: 'dungeon_guard_2',
    recipe: g2Recipe,
    x: 28.5,
    y: 6.5,
    z: map.tiles[6][28].z,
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
  npcs.push({
    id: 'dungeon_cultist_sorcerer',
    recipe: g3Recipe,
    x: 24.5,
    y: 13.5,
    z: map.tiles[13][24].z,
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
  npcs.push({
    id: 'dungeon_boss_champion',
    recipe: bossRecipe,
    x: 24.5,
    y: 27.5,
    z: map.tiles[27][24].z,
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

