// game.js - Main game loop, state management, save/load

class Game {
    constructor() {
        this.engine = null;
        this.world = null;
        this.player = null;
        this.enemyManager = null;
        this.building = null;
        this.inventory = null;
        this.dayNight = null;
        this.keys = {};
        this.mouseButtons = {};
        this.running = false;
        this.paused = false;
        this.frameCount = 0;
        this.fps = 0;
        this.fpsTimer = 0;
        this.lastTime = 0;
    }

    async init() {
        // Engine
        this.engine = new Engine();
        this.engine.init();

        // World
        this.world = new World(this.engine);

        // Player
        this.player = new Player(this.engine, this.world);

        // Enemies
        this.enemyManager = new EnemyManager(this.engine, this.world);

        // Building
        this.building = new BuildingSystem(this.engine, this.player);

        // Inventory
        this.inventory = new InventorySystem(this.player);

        // Day/Night
        this.dayNight = new DayNightCycle(this.engine);

        // Audio
        window.audio = new AudioSystem();

        // UI
        window.ui = new UI();

        // Input
        this.setupInput();

        // Try loading save
        this.loadGame();

        // Initial chunks
        this.world.updateChunks(this.player.position.x, this.player.position.z);

        // Start
        this.running = true;
        this.lastTime = performance.now();

        // Show intro message
        ui.showMessage('You have awoken from centuries of slumber...');
        setTimeout(() => ui.showMessage('WASD to move, Left Click to attack'), 2000);
        setTimeout(() => ui.showMessage('Press B to build, I for inventory, M for map'), 4000);

        this.gameLoop();
    }

    setupInput() {
        window.addEventListener('keydown', (e) => {
            this.keys[e.key.toLowerCase()] = true;
            this.handleKeyPress(e.key.toLowerCase(), e);
        });

        window.addEventListener('keyup', (e) => {
            this.keys[e.key.toLowerCase()] = false;
        });

        window.addEventListener('mousedown', (e) => {
            // Init audio on first click
            if (window.audio && !window.audio.initialized) {
                window.audio.init();
                window.audio.startMusic();
            }
            if (window.audio) window.audio.resume();

            this.mouseButtons[e.button] = true;
            this.handleMouseDown(e.button);
        });

        window.addEventListener('mouseup', (e) => {
            this.mouseButtons[e.button] = false;
        });

        window.addEventListener('wheel', (e) => {
            if (this.building.buildMode) {
                this.building.cycleBuildType(e.deltaY > 0 ? 1 : -1);
            }
        });

        // Prevent context menu
        window.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    handleKeyPress(key, e) {
        if (this.player.dead) {
            if (key === 'r') {
                this.player.respawn(this.building.buildings);
            }
            return;
        }

        switch (key) {
            case 'b':
                if (!this.inventory.isOpen && !ui.mapVisible) {
                    this.building.toggleBuildMode();
                }
                break;

            case 'i':
                if (!this.building.buildMode && !ui.mapVisible) {
                    this.inventory.toggle();
                }
                break;

            case 'm':
                if (!this.building.buildMode && !this.inventory.isOpen) {
                    if (ui.mapVisible) {
                        ui.hideMap();
                    } else {
                        ui.showMap(this.player, this.world);
                    }
                }
                break;

            case ' ':
                e.preventDefault();
                if (!this.building.buildMode && !this.inventory.isOpen) {
                    this.player.dash(this.keys);
                }
                break;

            case 'q':
                if (!this.building.buildMode && !this.inventory.isOpen) {
                    // Use first unlocked Q ability
                    if (this.player.unlockedAbilities.has('crimson_beam')) {
                        this.player.useAbility('crimson_beam', this.enemyManager.enemies);
                    } else if (this.player.unlockedAbilities.has('blood_bolt')) {
                        this.player.useAbility('blood_bolt', this.enemyManager.enemies);
                    }
                }
                break;

            case 'e':
                if (!this.building.buildMode && !this.inventory.isOpen) {
                    if (this.player.unlockedAbilities.has('blood_rage')) {
                        this.player.useAbility('blood_rage', this.enemyManager.enemies);
                    } else if (this.player.unlockedAbilities.has('shadow_dash')) {
                        this.player.useAbility('shadow_dash', this.enemyManager.enemies);
                    }
                }
                break;

            case 'r':
                if (!this.building.buildMode && !this.inventory.isOpen) {
                    if (this.player.unlockedAbilities.has('bat_swarm')) {
                        this.player.useAbility('bat_swarm', this.enemyManager.enemies);
                    }
                }
                break;

            case 'f':
                // Fuel castle heart
                if (this.building.castleHeart) {
                    const dist = Math.sqrt(
                        (this.building.castleHeart.x - this.player.position.x) ** 2 +
                        (this.building.castleHeart.z - this.player.position.z) ** 2
                    );
                    if (dist < 5) {
                        if (this.building.fuelCastleHeart(10)) {
                            ui.showMessage('Fueled Castle Heart (+10 Blood Essence)');
                        } else {
                            ui.showMessage('Not enough Blood Essence!');
                        }
                    }
                }
                break;

            case 'escape':
                if (this.inventory.isOpen) {
                    this.inventory.close();
                } else if (ui.mapVisible) {
                    ui.hideMap();
                } else if (this.building.buildMode) {
                    this.building.toggleBuildMode();
                }
                break;

            case 'p':
                this.saveGame();
                ui.showMessage('Game Saved!');
                break;

            case 'x':
                // Delete building (in build mode)
                if (this.building.buildMode && this.engine.mouseWorld) {
                    const gx = Math.round(this.engine.mouseWorld.x / CONFIG.BUILD_GRID_SIZE) * CONFIG.BUILD_GRID_SIZE;
                    const gz = Math.round(this.engine.mouseWorld.z / CONFIG.BUILD_GRID_SIZE) * CONFIG.BUILD_GRID_SIZE;
                    if (this.building.removeBuilding(gx, gz)) {
                        ui.showMessage('Building removed');
                    }
                }
                break;
        }
    }

    handleMouseDown(button) {
        if (this.player.dead) return;

        if (button === 0) { // Left click
            if (this.building.buildMode) {
                this.building.place();
            } else if (!this.inventory.isOpen && !ui.mapVisible) {
                this.player.attack(this.enemyManager.enemies);
            }
        } else if (button === 2) { // Right click
            if (!this.building.buildMode && !this.inventory.isOpen && !ui.mapVisible) {
                this.player.secondaryAttack(this.enemyManager.enemies);
            }
        }
    }

    gameLoop() {
        if (!this.running) return;
        requestAnimationFrame(() => this.gameLoop());

        const now = performance.now();
        let dt = (now - this.lastTime) / 1000;
        this.lastTime = now;

        // Clamp dt to prevent physics issues
        dt = Math.min(dt, 0.05);

        // FPS counter
        this.frameCount++;
        this.fpsTimer += dt;
        if (this.fpsTimer >= 1) {
            this.fps = this.frameCount;
            this.frameCount = 0;
            this.fpsTimer = 0;
            ui.updateFPS(this.fps);
        }

        if (this.paused) {
            this.engine.render();
            return;
        }

        // Update systems
        this.dayNight.update(dt);

        // Check sunlight
        this.player.inSunlight = this.dayNight.isPlayerInSunlight(
            this.player.position,
            this.building.buildings
        );

        // Hold to attack
        if (this.mouseButtons[0] && !this.building.buildMode &&
            !this.inventory.isOpen && !ui.mapVisible) {
            this.player.attack(this.enemyManager.enemies);
        }

        // Update player
        this.player.update(dt, this.keys, this.mouseButtons,
            this.enemyManager.enemies, this.building.buildings);

        // Update enemies
        this.enemyManager.update(dt, this.player.position, this.player);

        // Update building
        this.building.update(dt);

        // Update world chunks
        if (this.frameCount % 30 === 0) {
            this.world.updateChunks(this.player.position.x, this.player.position.z);
        }

        // Update particles and projectiles
        this.engine.updateParticles(dt);
        this.engine.updateProjectiles(dt, this.enemyManager.enemies, this.player);
        this.engine.updateDamageNumbers(dt);

        // Update camera
        this.engine.updateCamera(this.player.position);

        // Update sun shadow target
        this.engine.sunLight.target.position.copy(this.player.position);
        this.engine.sunLight.target.updateMatrixWorld();

        // Update UI
        ui.update(this.player, this.dayNight, this.world,
            this.enemyManager, this.building);

        // Auto-save every 60 seconds
        if (this.frameCount % (60 * 60) === 0) {
            this.saveGame();
        }

        // Render
        this.engine.render();
    }

    craftItem(recipeId) {
        this.inventory.craft(recipeId);
    }

    equipItem(type, id) {
        if (type === 'weapon') {
            this.inventory.equipWeapon(id);
        } else if (type === 'armor') {
            this.inventory.equipArmor(id);
        }
    }

    selectBuildItem(index) {
        this.building.selectBuildType(index);
    }

    saveGame() {
        const saveData = {
            player: this.player.getSaveData(),
            building: this.building.getSaveData(),
            dayNight: { time: this.dayNight.time },
            version: 1,
        };
        try {
            localStorage.setItem('vrising_save', JSON.stringify(saveData));
        } catch (e) {
            console.warn('Failed to save game:', e);
        }
    }

    loadGame() {
        try {
            const data = localStorage.getItem('vrising_save');
            if (!data) return false;
            const saveData = JSON.parse(data);

            if (saveData.player) {
                this.player.loadSaveData(saveData.player);
            }
            if (saveData.building) {
                this.building.loadSaveData(saveData.building);
            }
            if (saveData.dayNight) {
                this.dayNight.time = saveData.dayNight.time;
            }
            ui.showMessage('Save data loaded!');
            return true;
        } catch (e) {
            console.warn('Failed to load save:', e);
            return false;
        }
    }

    deleteSave() {
        localStorage.removeItem('vrising_save');
        ui.showMessage('Save deleted. Refresh to start fresh.');
    }
}

// Game is started from index.html startGame() function
