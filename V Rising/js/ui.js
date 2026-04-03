// ui.js - HUD, health/blood bars, minimap, menus, inventory screen

class UI {
    constructor() {
        this.messageQueue = [];
        this.messageTimer = 0;
        this.currentMessage = null;
        this.inventoryVisible = false;
        this.mapVisible = false;
        this.buildMenuVisible = false;
        this.deathScreenVisible = false;
        this.craftingTab = 'all';

        // Biome color palette for richer rendering
        this.biomeColors = {
            'Farbane Woods': { fill: '#1a2e1a', edge: '#0d1a0d' },
            'Dunley Farmlands': { fill: '#2e2a1a', edge: '#1a180d' },
            'Cursed Forest': { fill: '#1a1a2e', edge: '#0d0d1a' },
            'Silverlight Hills': { fill: '#2a2a2e', edge: '#18181a' },
        };

        this.setupElements();
    }

    setupElements() {
        // All elements are in HTML already, grab references
        this.healthBar = document.getElementById('health-fill');
        this.healthText = document.getElementById('health-text');
        this.bloodBar = document.getElementById('blood-fill');
        this.bloodText = document.getElementById('blood-text');
        this.xpBar = document.getElementById('xp-fill');
        this.gearScoreEl = document.getElementById('gear-score');
        this.levelEl = document.getElementById('player-level');
        this.timeEl = document.getElementById('time-display');
        this.dayNightIcon = document.getElementById('daynight-icon');
        this.biomeEl = document.getElementById('biome-name');
        this.fpsEl = document.getElementById('fps-display');

        // Resources
        this.resourceEls = {
            wood: document.getElementById('res-wood'),
            stone: document.getElementById('res-stone'),
            iron: document.getElementById('res-iron'),
            blood_essence: document.getElementById('res-essence'),
            bone: document.getElementById('res-bone'),
            cloth: document.getElementById('res-cloth'),
            leather: document.getElementById('res-leather'),
        };

        // Ability slots
        this.abilitySlots = document.querySelectorAll('.ability-slot');

        // Message area
        this.messageEl = document.getElementById('game-message');

        // Minimap canvas
        this.minimapCanvas = document.getElementById('minimap-canvas');
        this.minimapCtx = this.minimapCanvas.getContext('2d');

        // Inventory panel
        this.inventoryPanel = document.getElementById('inventory-panel');

        // Map panel
        this.mapPanel = document.getElementById('map-panel');
        this.mapCanvas = document.getElementById('map-canvas');
        this.mapCtx = this.mapCanvas ? this.mapCanvas.getContext('2d') : null;

        // Build menu
        this.buildMenu = document.getElementById('build-menu');

        // Death screen
        this.deathScreen = document.getElementById('death-screen');

        // Crosshair
        this.crosshair = document.getElementById('crosshair');

        // Tooltip
        this.tooltip = document.getElementById('tooltip');

        // Station prompt
        this.stationPrompt = document.getElementById('station-prompt');
    }

    update(player, dayNight, world, enemies, building) {
        // Health bar
        const healthPct = (player.health / player.maxHealth) * 100;
        this.healthBar.style.width = healthPct + '%';
        this.healthText.textContent = `${Math.ceil(player.health)} / ${player.maxHealth}`;
        if (healthPct < 25) {
            this.healthBar.style.background = 'linear-gradient(180deg, #ff2020 0%, #cc0000 40%, #880000 100%)';
            this.healthBar.style.boxShadow = '0 0 15px rgba(255, 0, 0, 0.6), inset 0 1px 0 rgba(255, 150, 150, 0.3)';
        } else if (healthPct < 50) {
            this.healthBar.style.background = 'linear-gradient(180deg, #e04000 0%, #b03000 40%, #802000 100%)';
            this.healthBar.style.boxShadow = '0 0 12px rgba(220, 60, 0, 0.5), inset 0 1px 0 rgba(255, 150, 100, 0.2)';
        } else {
            this.healthBar.style.background = 'linear-gradient(180deg, #cc1a1a 0%, #8b0000 40%, #660000 100%)';
            this.healthBar.style.boxShadow = '0 0 10px rgba(200, 0, 0, 0.4), inset 0 1px 0 rgba(255, 100, 100, 0.2)';
        }

        // Blood bar
        const bloodPct = (player.blood / player.maxBlood) * 100;
        this.bloodBar.style.width = bloodPct + '%';
        this.bloodText.textContent = `${Math.ceil(player.blood)} / ${player.maxBlood}`;

        // XP bar
        const xpPct = (player.xp / player.xpToLevel) * 100;
        this.xpBar.style.width = xpPct + '%';

        // Gear score
        this.gearScoreEl.textContent = player.gearScore;

        // Level
        this.levelEl.textContent = player.level;

        // Time
        this.timeEl.textContent = dayNight.getTimeString();
        this.dayNightIcon.textContent = dayNight.isDay ? '\u2600' : '\uD83C\uDF19';
        this.dayNightIcon.style.color = dayNight.isDay ? '#ffcc00' : '#8888cc';

        // Sun warning
        const sunWarning = document.getElementById('sun-warning');
        if (player.inSunlight) {
            sunWarning.style.display = 'block';
            sunWarning.style.opacity = 0.5 + Math.sin(Date.now() * 0.005) * 0.5;
        } else {
            sunWarning.style.display = 'none';
        }

        // Blood rage indicator
        const rageIndicator = document.getElementById('rage-indicator');
        if (player.bloodRageActive) {
            rageIndicator.style.display = 'block';
        } else {
            rageIndicator.style.display = 'none';
        }

        // Biome name
        const biome = world.getBiome(player.position.x, player.position.z);
        this.biomeEl.textContent = biome.name;

        // Resources
        for (const [res, el] of Object.entries(this.resourceEls)) {
            if (el) el.textContent = player.resources[res] || 0;
        }

        // Abilities
        this.updateAbilities(player);

        // Station prompt
        if (player.nearStation && !this.inventoryVisible) {
            this.stationPrompt.style.display = 'block';
            this.stationPrompt.textContent = `Press I to open ${player.nearStation} (Crafting)`;
        } else {
            this.stationPrompt.style.display = 'none';
        }

        // Messages
        this.updateMessages();

        // Update minimap
        this.updateMinimap(player, enemies, world, building);
    }

    updateAbilities(player) {
        const abilityKeys = ['blood_bolt', 'shadow_dash', 'bat_swarm', 'crimson_beam', 'blood_rage'];
        const keyLabels = ['Q', 'E', 'R', 'T', 'F'];
        const abilityIcons = ['\u2726', '\u2694', '\u2763', '\u2756', '\u2620'];

        this.abilitySlots.forEach((slot, i) => {
            const abilityId = abilityKeys[i];
            const ability = ABILITIES[abilityId];
            const keyLabel = slot.querySelector('.ability-key');
            const icon = slot.querySelector('.ability-icon');
            const cooldown = slot.querySelector('.ability-cooldown');

            if (keyLabel) keyLabel.textContent = keyLabels[i];

            if (player.unlockedAbilities.has(abilityId)) {
                slot.classList.remove('locked');
                if (icon) {
                    icon.textContent = abilityIcons[i] || ability.name.charAt(0);
                    const hexColor = '#' + ability.color.toString(16).padStart(6, '0');
                    icon.style.color = hexColor;
                    icon.style.textShadow = `0 0 8px ${hexColor}80`;
                }
                // Cooldown overlay - sweep from top
                const cd = player.abilityCooldowns[abilityId] || 0;
                if (cd > 0 && cooldown) {
                    const pct = (cd / ability.cooldown * 100);
                    cooldown.style.height = pct + '%';
                    cooldown.style.display = 'block';
                    cooldown.style.background = `linear-gradient(180deg, rgba(0,0,0,0.8) 0%, rgba(20,0,0,0.6) 100%)`;
                } else if (cooldown) {
                    cooldown.style.display = 'none';
                }
            } else {
                slot.classList.add('locked');
                if (icon) {
                    icon.textContent = '\u2022';
                    icon.style.color = '#2a1515';
                    icon.style.textShadow = 'none';
                }
                if (cooldown) cooldown.style.display = 'none';
            }
        });

        // Dash cooldown
        const dashSlot = document.getElementById('dash-cooldown');
        if (dashSlot) {
            if (player.dashCooldown > 0) {
                dashSlot.style.width = (player.dashCooldown / CONFIG.PLAYER_DASH_COOLDOWN * 100) + '%';
            } else {
                dashSlot.style.width = '0%';
            }
        }
    }

    updateMinimap(player, enemies, world, building) {
        const ctx = this.minimapCtx;
        const w = this.minimapCanvas.width;
        const h = this.minimapCanvas.height;
        const scale = 1.5;
        const centerX = w / 2;
        const centerY = h / 2;
        const radius = w / 2;

        // Clear with dark background
        ctx.save();
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.clip();

        // Dark base
        ctx.fillStyle = '#0a080c';
        ctx.fillRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const px = player.position.x;
        const pz = player.position.z;

        // Draw biome zones with better colors
        const mapRadius = 60;
        for (let mx = -mapRadius; mx < mapRadius; mx += 3) {
            for (let mz = -mapRadius; mz < mapRadius; mz += 3) {
                const wx = px + mx;
                const wz = pz + mz;
                const sx = cx + mx * scale;
                const sy = cy + mz * scale;

                // Skip pixels outside circular mask
                const dx = sx - centerX;
                const dy = sy - centerY;
                if (dx * dx + dy * dy > radius * radius) continue;

                const biome = world.getBiome(wx, wz);
                const biomeHex = '#' + biome.color.toString(16).padStart(6, '0');

                // Parse and darken the biome color for a gothic feel
                const r = (biome.color >> 16) & 0xff;
                const g = (biome.color >> 8) & 0xff;
                const b = biome.color & 0xff;
                ctx.fillStyle = `rgba(${Math.floor(r * 0.7)}, ${Math.floor(g * 0.7)}, ${Math.floor(b * 0.7)}, 0.6)`;
                ctx.fillRect(sx, sy, 3 * scale, 3 * scale);
            }
        }

        // Draw buildings with glow
        if (building) {
            for (const b of building.buildings) {
                const bx = cx + (b.x - px) * scale;
                const by = cy + (b.z - pz) * scale;
                if (bx < 0 || bx > w || by < 0 || by > h) continue;
                const dx = bx - centerX;
                const dy = by - centerY;
                if (dx * dx + dy * dy > radius * radius) continue;

                if (b.type === 'castle_heart') {
                    ctx.fillStyle = '#ff2020';
                    ctx.shadowColor = '#ff0000';
                    ctx.shadowBlur = 6;
                    ctx.beginPath();
                    ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.shadowBlur = 0;
                } else {
                    ctx.fillStyle = '#605050';
                    ctx.fillRect(bx - 1, by - 1, 3, 3);
                }
            }
        }

        // Draw enemies as smooth dots
        if (enemies) {
            const aliveEnemies = enemies.getAliveEnemies();
            for (const e of aliveEnemies) {
                const ex = cx + (e.position.x - px) * scale;
                const ey = cy + (e.position.z - pz) * scale;
                if (ex < 0 || ex > w || ey < 0 || ey > h) continue;
                const dx = ex - centerX;
                const dy = ey - centerY;
                if (dx * dx + dy * dy > radius * radius) continue;

                if (e.isBoss) {
                    ctx.fillStyle = '#c9a832';
                    ctx.shadowColor = '#c9a832';
                    ctx.shadowBlur = 4;
                    ctx.beginPath();
                    ctx.arc(ex, ey, 3, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.shadowBlur = 0;
                } else {
                    ctx.fillStyle = '#aa3030';
                    ctx.beginPath();
                    ctx.arc(ex, ey, 1.5, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        // Draw boss markers at edges (skull-like indicators)
        for (const boss of VBLOOD_BOSSES) {
            const bx = cx + (boss.position.x - px) * scale;
            const by = cy + (boss.position.z - pz) * scale;
            const clampedX = Math.max(8, Math.min(w - 8, bx));
            const clampedY = Math.max(8, Math.min(h - 8, by));
            if (bx !== clampedX || by !== clampedY) {
                // Check if clamped position is within circle
                const dx = clampedX - centerX;
                const dy = clampedY - centerY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                // Place on circle edge
                const edgeX = centerX + (dx / dist) * (radius - 6);
                const edgeY = centerY + (dy / dist) * (radius - 6);

                ctx.fillStyle = '#c9a832';
                ctx.shadowColor = '#c9a832';
                ctx.shadowBlur = 5;
                // Draw small skull-like diamond
                ctx.beginPath();
                ctx.moveTo(edgeX, edgeY - 3);
                ctx.lineTo(edgeX + 2.5, edgeY);
                ctx.lineTo(edgeX, edgeY + 3);
                ctx.lineTo(edgeX - 2.5, edgeY);
                ctx.closePath();
                ctx.fill();
                ctx.shadowBlur = 0;
            }
        }

        // Draw player (center) with glow
        ctx.fillStyle = '#20ff40';
        ctx.shadowColor = '#00ff20';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Draw player direction
        ctx.strokeStyle = '#20ff40';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
            cx + player.facing.x * 10,
            cy + player.facing.z * 10
        );
        ctx.stroke();

        ctx.restore();

        // Draw ornate circular border
        ctx.strokeStyle = '#3a1a1a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius - 1, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle outer glow ring
        ctx.strokeStyle = 'rgba(139, 0, 0, 0.15)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius + 1, 0, Math.PI * 2);
        ctx.stroke();
    }

    showInventory(inventorySystem) {
        this.inventoryVisible = true;
        this.inventoryPanel.style.display = 'flex';
        this.updateInventory(inventorySystem);
    }

    hideInventory() {
        this.inventoryVisible = false;
        this.inventoryPanel.style.display = 'none';
    }

    updateInventory(inventorySystem) {
        const player = inventorySystem.player;
        const panel = this.inventoryPanel;

        // Equipment section
        const equipSection = document.getElementById('equip-section');
        const weaponData = WEAPONS[player.weapon];
        const armorData = player.armor ? ARMOR[player.armor] : null;

        equipSection.innerHTML = `
            <h3>Equipment</h3>
            <div class="equip-slot">
                <span class="equip-label">Weapon:</span>
                <span class="equip-value">${weaponData.name} (DMG: ${weaponData.damage})</span>
            </div>
            <div class="equip-slot">
                <span class="equip-label">Armor:</span>
                <span class="equip-value">${armorData ? armorData.name + ' (DEF: ' + armorData.defense + ')' : 'None'}</span>
            </div>
            <div class="equip-slot">
                <span class="equip-label">Gear Score:</span>
                <span class="equip-value gear-score-val">${player.gearScore}</span>
            </div>
        `;

        // Resources section
        const resSection = document.getElementById('resource-section');
        resSection.innerHTML = '<h3>Resources</h3>';
        for (const [res, amount] of Object.entries(player.resources)) {
            resSection.innerHTML += `
                <div class="resource-row">
                    <span class="res-name">${res.replace('_', ' ')}</span>
                    <span class="res-amount">${amount}</span>
                </div>`;
        }

        // Crafting section
        const craftSection = document.getElementById('craft-section');
        const recipes = inventorySystem.getAvailableRecipes();
        craftSection.innerHTML = '<h3>Crafting</h3>';

        if (player.nearStation) {
            craftSection.innerHTML += `<div class="station-info">Station: ${player.nearStation}</div>`;
        } else {
            craftSection.innerHTML += `<div class="station-info">No crafting station nearby</div>`;
        }

        for (const recipe of recipes) {
            const canCraft = recipe.canCraft;
            const cls = canCraft ? 'craft-item craftable' : 'craft-item';
            let matsStr = Object.entries(recipe.recipe.materials)
                .map(([m, a]) => `${m.replace('_', ' ')}: ${a}`)
                .join(', ');

            craftSection.innerHTML += `
                <div class="${cls}" data-recipe="${recipe.id}" onclick="window.game.craftItem('${recipe.id}')">
                    <div class="craft-name">${recipe.name} ${recipe.isWeapon ? '\u2694' : '\uD83D\uDEE1'}</div>
                    <div class="craft-gs">GS: ${recipe.gearScore}</div>
                    <div class="craft-mats">${matsStr}</div>
                    <div class="craft-station">${recipe.stationNeeded || 'any'}</div>
                </div>`;
        }

        // Owned items
        const itemSection = document.getElementById('item-section');
        itemSection.innerHTML = '<h3>Items</h3>';
        for (const item of player.inventory) {
            const data = item.type === 'weapon' ? WEAPONS[item.id] : ARMOR[item.id];
            if (!data) continue;
            const equipped = (item.type === 'weapon' && player.weapon === item.id) ||
                           (item.type === 'armor' && player.armor === item.id);
            itemSection.innerHTML += `
                <div class="inv-item ${equipped ? 'equipped' : ''}"
                     onclick="window.game.equipItem('${item.type}', '${item.id}')">
                    <span>${data.name}</span>
                    <span>${equipped ? '(Equipped)' : 'Click to equip'}</span>
                </div>`;
        }
    }

    showMap(player, world) {
        this.mapVisible = true;
        this.mapPanel.style.display = 'block';
        this.drawMap(player, world);
    }

    hideMap() {
        this.mapVisible = false;
        this.mapPanel.style.display = 'none';
    }

    drawMap(player, world) {
        if (!this.mapCtx) return;
        const ctx = this.mapCtx;
        const w = this.mapCanvas.width;
        const h = this.mapCanvas.height;
        const scale = 0.3;

        // Dark parchment background
        ctx.fillStyle = '#0c080a';
        ctx.fillRect(0, 0, w, h);

        // Subtle vignette effect
        const vignette = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.7);
        vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vignette.addColorStop(1, 'rgba(0, 0, 0, 0.4)');

        const cx = w / 2;
        const cy = h / 2;
        const px = player.position.x;
        const pz = player.position.z;

        // Draw biome zones with richer colors
        for (let mx = -w / 2; mx < w / 2; mx += 3) {
            for (let my = -h / 2; my < h / 2; my += 3) {
                const wx = px + mx / scale;
                const wz = pz + my / scale;
                const biome = world.getBiome(wx, wz);

                const r = (biome.color >> 16) & 0xff;
                const g = (biome.color >> 8) & 0xff;
                const b = biome.color & 0xff;

                // Darken and enrich
                ctx.fillStyle = `rgba(${Math.floor(r * 0.6)}, ${Math.floor(g * 0.6)}, ${Math.floor(b * 0.6)}, 0.5)`;
                ctx.fillRect(cx + mx, cy + my, 3, 3);
            }
        }

        // Apply vignette
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, w, h);

        // Draw subtle road hints (grid lines)
        ctx.strokeStyle = 'rgba(60, 40, 30, 0.15)';
        ctx.lineWidth = 0.5;
        for (let gx = -w; gx < w; gx += 40) {
            const sx = cx + gx;
            ctx.beginPath();
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, h);
            ctx.stroke();
        }
        for (let gy = -h; gy < h; gy += 40) {
            const sy = cy + gy;
            ctx.beginPath();
            ctx.moveTo(0, sy);
            ctx.lineTo(w, sy);
            ctx.stroke();
        }

        // Biome labels with gothic styling
        const biomePositions = [
            { biome: BIOMES.FARBANE_WOODS, x: 0, z: 0 },
            { biome: BIOMES.DUNLEY_FARMLANDS, x: 0, z: -400 },
            { biome: BIOMES.CURSED_FOREST, x: 0, z: 400 },
            { biome: BIOMES.SILVERLIGHT_HILLS, x: -700, z: 0 },
        ];
        ctx.font = '12px Cinzel, Georgia, serif';
        ctx.textAlign = 'center';
        for (const bp of biomePositions) {
            const sx = cx + (bp.x - px) * scale;
            const sy = cy + (bp.z - pz) * scale;
            if (sx > 0 && sx < w && sy > 0 && sy < h) {
                ctx.fillStyle = 'rgba(200, 180, 150, 0.6)';
                ctx.fillText(bp.biome.name.toUpperCase(), sx, sy);
            }
        }

        // Boss markers as skull icons
        ctx.font = 'bold 10px Cinzel, Georgia, serif';
        for (const boss of VBLOOD_BOSSES) {
            const bx = cx + (boss.position.x - px) * scale;
            const by = cy + (boss.position.z - pz) * scale;
            if (bx > 0 && bx < w && by > 0 && by < h) {
                // Skull icon (diamond shape with glow)
                ctx.fillStyle = '#c9a832';
                ctx.shadowColor = '#c9a832';
                ctx.shadowBlur = 8;

                // Draw skull-like symbol
                ctx.font = '14px serif';
                ctx.textAlign = 'center';
                ctx.fillText('\u2620', bx, by + 5);
                ctx.shadowBlur = 0;

                // Boss label
                ctx.font = '9px Cinzel, Georgia, serif';
                ctx.fillStyle = '#d4c4b0';
                ctx.fillText(`Lv${boss.level} ${boss.name}`, bx, by - 10);
            }
        }

        // Player marker with glow
        ctx.fillStyle = '#20ff40';
        ctx.shadowColor = '#00ff20';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.font = '10px Cinzel, Georgia, serif';
        ctx.fillStyle = '#d4c4b0';
        ctx.textAlign = 'center';
        ctx.fillText('YOU', cx, cy - 10);

        // Legend with gothic styling
        ctx.textAlign = 'left';
        ctx.font = '10px Cinzel, Georgia, serif';
        ctx.fillStyle = '#7a6a6a';
        ctx.fillText('M - CLOSE MAP', 12, 20);
        ctx.fillStyle = '#c9a832';
        ctx.fillText('\u2620 V Blood Boss', 12, 36);
        ctx.fillStyle = '#20ff40';
        ctx.fillText('\u25CF You', 12, 52);

        // Ornate border
        ctx.strokeStyle = '#3a1a1a';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, 0, w, h);

        // Corner accents
        const cornerSize = 12;
        ctx.strokeStyle = 'rgba(139, 0, 0, 0.3)';
        ctx.lineWidth = 1;
        // Top-left
        ctx.beginPath(); ctx.moveTo(0, cornerSize); ctx.lineTo(0, 0); ctx.lineTo(cornerSize, 0); ctx.stroke();
        // Top-right
        ctx.beginPath(); ctx.moveTo(w - cornerSize, 0); ctx.lineTo(w, 0); ctx.lineTo(w, cornerSize); ctx.stroke();
        // Bottom-left
        ctx.beginPath(); ctx.moveTo(0, h - cornerSize); ctx.lineTo(0, h); ctx.lineTo(cornerSize, h); ctx.stroke();
        // Bottom-right
        ctx.beginPath(); ctx.moveTo(w - cornerSize, h); ctx.lineTo(w, h); ctx.lineTo(w, h - cornerSize); ctx.stroke();
    }

    showBuildMenu(types, selectedIndex) {
        this.buildMenuVisible = true;
        this.buildMenu.style.display = 'block';
        this.renderBuildMenu(types, selectedIndex);
    }

    hideBuildMenu() {
        this.buildMenuVisible = false;
        this.buildMenu.style.display = 'none';
    }

    renderBuildMenu(types, selectedIndex) {
        let html = '<h3>Build Mode (Scroll to cycle, Click to place, B to exit)</h3><div class="build-items">';
        types.forEach((type, i) => {
            const data = BUILDING_TYPES[type];
            const selected = i === selectedIndex ? 'selected' : '';
            const costStr = Object.entries(data.cost)
                .map(([r, a]) => `${r}: ${a}`)
                .join(', ');
            html += `
                <div class="build-item ${selected}" onclick="window.game.selectBuildItem(${i})">
                    <div class="build-name">${data.name}</div>
                    <div class="build-cost">${costStr}</div>
                </div>`;
        });
        html += '</div>';
        this.buildMenu.innerHTML = html;
    }

    updateBuildSelection(index) {
        const items = this.buildMenu.querySelectorAll('.build-item');
        items.forEach((item, i) => {
            item.classList.toggle('selected', i === index);
        });
    }

    showMessage(text) {
        this.messageQueue.push({ text, timer: 3 });
    }

    updateMessages() {
        if (this.messageQueue.length > 0 && !this.currentMessage) {
            this.currentMessage = this.messageQueue.shift();
            this.messageEl.textContent = this.currentMessage.text;
            this.messageEl.style.display = 'block';
            this.messageEl.style.opacity = '1';
        }
        if (this.currentMessage) {
            this.currentMessage.timer -= 0.016;
            if (this.currentMessage.timer < 1) {
                this.messageEl.style.opacity = this.currentMessage.timer;
            }
            if (this.currentMessage.timer <= 0) {
                this.messageEl.style.display = 'none';
                this.currentMessage = null;
            }
        }
    }

    showDeathScreen() {
        this.deathScreenVisible = true;
        this.deathScreen.style.display = 'flex';
    }

    hideDeathScreen() {
        this.deathScreenVisible = false;
        this.deathScreen.style.display = 'none';
    }

    flashResource(type) {
        const el = this.resourceEls[type];
        if (el) {
            el.classList.add('flash');
            setTimeout(() => el.classList.remove('flash'), 300);
        }
    }

    updateFPS(fps) {
        if (this.fpsEl) this.fpsEl.textContent = `FPS: ${fps}`;
    }
}
