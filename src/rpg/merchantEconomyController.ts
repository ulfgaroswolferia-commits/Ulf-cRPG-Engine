import { getMerchantWares } from './dialogueSystem';
import type { ActorEntity, CrpgGameState } from './gameLoop';
import {
  createItemInstance,
  getItemDefinition,
  getItemPriceInSiekance
} from './inventorySystem';

export const MERCHANT_ACTOR_IDS = [
  'npc_dobromir',
  'npc_bogusz',
  'npc_gniewosz',
  'npc_wislawa',
  'npc_guslarz'
];

export type MerchantEconomyHost = Pick<
  CrpgGameState,
  | 'activeDialogue'
  | 'npcs'
  | 'player'
  | 'equipmentManager'
  | 'backpack'
  | 'siekance'
  | 'lastDuplicateSaleResult'
  | 'addLog'
  | 'sayPlayerBark'
>;

export function isNearMerchant(game: MerchantEconomyHost, maxDist = 2.8): boolean {
  if (
    game.activeDialogue &&
    (MERCHANT_ACTOR_IDS.includes(game.activeDialogue.actorId) ||
      game.activeDialogue.node.id.includes('trade') ||
      game.activeDialogue.node.id.includes('sold'))
  ) {
    return true;
  }

  return game.npcs.some((npc) => {
    if (!MERCHANT_ACTOR_IDS.includes(npc.id) && !npc.isMerchant) return false;
    const dist = Math.hypot(game.player.x - npc.x, game.player.y - npc.y);
    return dist <= maxDist;
  });
}

export function getActiveOrNearbyMerchant(game: MerchantEconomyHost, maxDist = 2.8): ActorEntity | null {
  if (game.activeDialogue && MERCHANT_ACTOR_IDS.includes(game.activeDialogue.actorId)) {
    const active = game.npcs.find((n) => n.id === game.activeDialogue?.actorId);
    if (active) return active;
  }

  let closest: ActorEntity | null = null;
  let closestDist = maxDist;

  for (const npc of game.npcs) {
    if (!MERCHANT_ACTOR_IDS.includes(npc.id) && !npc.isMerchant) continue;
    const dist = Math.hypot(game.player.x - npc.x, game.player.y - npc.y);
    if (dist <= closestDist) {
      closestDist = dist;
      closest = npc;
    }
  }

  return closest;
}

export function sellItemForSiekance(game: MerchantEconomyHost, instanceId: string): { success: boolean; earned: number; itemName: string } {
  if (!isNearMerchant(game, )) {
    game.addLog('⚠️ Sprzedaż możliwa tylko u kupca! Podejdź i porozmawiaj z handlarzem.');
    game.sayPlayerBark('Mogę sprzedawać przedmioty tylko u kupca.', 2.5);
    return { success: false, earned: 0, itemName: '' };
  }

  const isCurrentlyEquipped = Object.values(game.equipmentManager.getAllEquipped()).some(
    (eq) => eq?.instanceId === instanceId
  );
  if (isCurrentlyEquipped) {
    game.addLog('⚠️ Nie można sprzedać założonego ekwipunku! Najpierw zdejmij lub podmień przedmiot.');
    game.sayPlayerBark('Nie sprzedam tego, co mam na sobie!', 2.5);
    return { success: false, earned: 0, itemName: '' };
  }

  const found = game.backpack.findByInstanceId(instanceId);
  if (!found || !found.item) {
    return { success: false, earned: 0, itemName: '' };
  }

  const item = found.item;
  const def = getItemDefinition(item.definitionId);
  const itemName = def?.name ?? item.definitionId;
  const price = getItemPriceInSiekance(item);

  const removed = game.backpack.removeItem(instanceId, item.stackCount);
  if (!removed) {
    return { success: false, earned: 0, itemName: '' };
  }

  game.siekance += price;
  const countText = item.stackCount > 1 ? ` (×${item.stackCount})` : '';
  game.addLog(`💰 Sprzedano: ${itemName}${countText} za ${price} siekańców.`);
  game.sayPlayerBark(`Sprzedano: ${itemName} (+${price} siekańców)`, 2.5);

  return { success: true, earned: price, itemName };
}

export function buyItemFromMerchant(game: MerchantEconomyHost, merchantId: string, definitionId: string): { success: boolean; reason?: string } {
  if (!isNearMerchant(game, )) {
    game.addLog('⚠️ Zakupy możliwe tylko u kupca! Podejdź do handlarza.');
    game.sayPlayerBark('Mogę kupować przedmioty tylko u kupca.', 2.5);
    return { success: false, reason: 'not_near_merchant' };
  }

  const wares = getMerchantWares(merchantId);
  const item = wares.find((w) => w.id === definitionId);
  if (!item) {
    game.addLog('⚠️ Kupiec nie posiada tego towaru w ofercie.');
    return { success: false, reason: 'item_not_found' };
  }

  if (game.siekance < item.priceSiekance) {
    const missing = item.priceSiekance - game.siekance;
    game.addLog(
      `⚠️ Brakuje Ci siekańców! Potrzebujesz ${item.priceSiekance} siek., a masz ${game.siekance} (brakuje ${missing} siekańców).`
    );
    game.sayPlayerBark(`Brakuje mi jeszcze ${missing} siekańców! Ruszam na grind.`, 3.0);
    return { success: false, reason: 'insufficient_funds' };
  }

  if (game.backpack.isFull) {
    game.addLog('⚠️ Twój plecak jest pełny! Zwolnij miejsce na zakupiony ekwipunek.');
    game.sayPlayerBark('Mój plecak jest pełny!', 2.5);
    return { success: false, reason: 'inventory_full' };
  }

  const instance = createItemInstance(definitionId, 1);
  const added = game.backpack.tryAddItem(instance, true);
  if (!added) {
    game.addLog('⚠️ Nie udało się umieścić przedmiotu w plecaku (zbyt duży ciężar).');
    game.sayPlayerBark('Ten rynsztunek jest dla mnie za ciężki!', 2.5);
    return { success: false, reason: 'too_heavy' };
  }

  game.siekance -= item.priceSiekance;
  const def = getItemDefinition(definitionId);
  const itemName = def?.name ?? item.title;

  game.addLog(`🛒 Zakupiono u kupca: ${itemName} za ${item.priceSiekance} siekańców.`);
  game.sayPlayerBark(`Kupiono: ${itemName} (-${item.priceSiekance} siekańców)`, 3.0);

  return { success: true };
}

export function sellAllDuplicatesForSiekance(game: MerchantEconomyHost): {
  soldCount: number;
  earnedTotal: number;
  itemsSold: Array<{ name: string; count: number; earned: number }>;
} {
  // Sprzedaż duplikatów jest dostępna TYLKO w rozmowie z handlarzem!
  const dialogueNpc = game.activeDialogue
    ? game.npcs.find((n) => n.id === game.activeDialogue?.actorId)
    : undefined;
  const isMerchantDialogue =
    Boolean(game.activeDialogue) &&
    (Boolean(dialogueNpc?.isMerchant) || MERCHANT_ACTOR_IDS.includes(game.activeDialogue!.actorId));
  if (!isMerchantDialogue) {
    game.addLog('⚠️ Odkup duplikatów jest dostępny wyłącznie podczas rozmowy z kupcem!');
    game.sayPlayerBark('Mogę sprzedać duplikaty tylko podczas rozmowy z kupcem.', 2.5);
    return { soldCount: 0, earnedTotal: 0, itemsSold: [] };
  }

  const result = {
    soldCount: 0,
    earnedTotal: 0,
    itemsSold: [] as Array<{ name: string; count: number; earned: number }>
  };

  // 1. All equipped items are considered already owned
  const equippedDefs = new Set<string>();
  for (const eq of Object.values(game.equipmentManager.getAllEquipped())) {
    if (eq) {
      equippedDefs.add(eq.definitionId);
    }
  }

  // 2. Track definitions seen in backpack. If an item is not equipped, the first backpack slot is kept.
  const keptDefs = new Set<string>();
  const occupied = game.backpack.getOccupiedSlots();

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

      const removed = game.backpack.removeItem(item.instanceId, item.stackCount);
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

  game.siekance += result.earnedTotal;
  game.lastDuplicateSaleResult = result;

  if (result.soldCount > 0) {
    game.addLog(
      `💰 Kupiec odkupił ${result.soldCount} zdublowanych przedmiotów za łączną sumę ${result.earnedTotal} siekańców!`
    );
    game.sayPlayerBark(
      `Sprzedano ${result.soldCount} zdublowanych przedmiotów (+${result.earnedTotal} siekańców)!`,
      3.5
    );
  } else {
    game.addLog('ℹ️ Kupiec: „Nie masz przy sobie żadnych zdublowanych przedmiotów w plecaku.”');
    game.sayPlayerBark('Nie mam żadnych zdublowanych przedmiotów.', 2.8);
  }

  return result;
}

