// inventory.js - Inventory, crafting, equipment, items

class InventorySystem {
    constructor(player) {
        this.player = player;
        this.isOpen = false;
        this.craftingOpen = false;
        this.selectedCraft = null;
    }

    toggle() {
        this.isOpen = !this.isOpen;
        if (window.ui) {
            if (this.isOpen) {
                ui.showInventory(this);
            } else {
                ui.hideInventory();
            }
        }
    }

    close() {
        this.isOpen = false;
        this.craftingOpen = false;
        if (window.ui) ui.hideInventory();
    }

    equipWeapon(weaponId) {
        if (!WEAPONS[weaponId]) return false;
        this.player.weapon = weaponId;
        this.player.updateWeaponMesh();
        this.player.updateGearScore();
        if (window.audio) audio.playEquip();
        if (window.ui && this.isOpen) ui.updateInventory(this);
        return true;
    }

    equipArmor(armorId) {
        if (!ARMOR[armorId]) return false;
        this.player.armor = armorId;
        this.player.updateGearScore();
        if (window.audio) audio.playEquip();
        // Update body color
        const bodyMesh = this.player.mesh.children[0];
        if (bodyMesh && bodyMesh.material) {
            bodyMesh.material.color.setHex(ARMOR[armorId].color);
        }
        if (window.ui && this.isOpen) ui.updateInventory(this);
        return true;
    }

    canCraft(recipeId) {
        const recipe = RECIPES[recipeId];
        if (!recipe) return false;

        // Check station
        if (recipe.station && this.player.nearStation !== recipe.station) return false;

        // Check materials
        for (const [mat, amount] of Object.entries(recipe.materials)) {
            if ((this.player.resources[mat] || 0) < amount) return false;
        }
        return true;
    }

    craft(recipeId) {
        if (!this.canCraft(recipeId)) {
            if (window.ui) ui.showMessage('Cannot craft: missing materials or station');
            return false;
        }

        const recipe = RECIPES[recipeId];

        // Deduct materials
        for (const [mat, amount] of Object.entries(recipe.materials)) {
            this.player.resources[mat] -= amount;
        }

        // Determine if weapon or armor
        if (WEAPONS[recipeId]) {
            this.player.inventory.push({ type: 'weapon', id: recipeId });
            this.equipWeapon(recipeId);
            if (window.ui) ui.showMessage(`Crafted ${WEAPONS[recipeId].name}!`);
        } else if (ARMOR[recipeId]) {
            this.player.inventory.push({ type: 'armor', id: recipeId });
            this.equipArmor(recipeId);
            if (window.ui) ui.showMessage(`Crafted ${ARMOR[recipeId].name}!`);
        }

        if (window.audio) audio.playCraft();
        if (window.ui && this.isOpen) ui.updateInventory(this);
        return true;
    }

    getAvailableRecipes() {
        const recipes = [];
        for (const [id, recipe] of Object.entries(RECIPES)) {
            const canCraft = this.canCraft(id);
            const stationNeeded = recipe.station;
            const hasStation = !recipe.station || this.player.nearStation === recipe.station;
            const itemData = WEAPONS[id] || ARMOR[id];
            recipes.push({
                id,
                name: itemData ? itemData.name : id,
                recipe,
                canCraft,
                stationNeeded,
                hasStation,
                isWeapon: !!WEAPONS[id],
                isArmor: !!ARMOR[id],
                gearScore: itemData ? itemData.gearScore : 0,
            });
        }
        // Sort by gear score
        recipes.sort((a, b) => a.gearScore - b.gearScore);
        return recipes;
    }
}
