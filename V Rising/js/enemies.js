// enemies.js - Enemy types, AI, spawning, patrol/chase/attack

let enemyIdCounter = 0;

class Enemy {
    constructor(engine, type, x, z, level, bossData) {
        this.id = enemyIdCounter++;
        this.engine = engine;
        this.type = type;
        this.typeData = ENEMY_TYPES[type];
        this.level = level || 1;
        this.bossData = bossData || null;
        this.isBoss = !!bossData;

        // Stats (scaled by level)
        const levelMult = 1 + (this.level - 1) * 0.1;
        const bossMult = this.isBoss ? bossData.healthMult : 1;
        const bossDmgMult = this.isBoss ? bossData.damageMult : 1;

        this.maxHealth = this.typeData.health * levelMult * bossMult;
        this.health = this.maxHealth;
        this.damage = this.typeData.damage * levelMult * bossDmgMult;
        this.speed = this.typeData.speed;
        this.xpReward = Math.floor(this.typeData.xpReward * levelMult * (this.isBoss ? 5 : 1));
        this.bloodReward = this.typeData.bloodReward * (this.isBoss ? 3 : 1);
        this.essenceReward = Math.floor(this.typeData.essenceReward * levelMult * (this.isBoss ? 5 : 1));

        // State
        this.state = 'idle'; // idle, patrol, chase, attack, flee, dead
        this.dead = false;
        this.position = new THREE.Vector3(x, 0, z);
        this.velocity = new THREE.Vector3();
        this.facing = new THREE.Vector3(1, 0, 0);

        // AI
        this.aggroRange = this.typeData.aggroRange * (this.isBoss ? 1.5 : 1);
        this.attackRange = this.typeData.attackRange;
        this.attackCooldown = 0;
        this.attackCooldownMax = this.typeData.attackCooldown;
        this.patrolTarget = null;
        this.patrolTimer = 0;
        this.patrolCenter = new THREE.Vector3(x, 0, z);
        this.hitTimer = 0;
        this.deathTimer = 0;
        this.stuckTimer = 0;
        this.lastPosition = new THREE.Vector3(x, 0, z);

        this.createMesh();
    }

    createMesh() {
        this.mesh = new THREE.Group();
        const size = this.typeData.size * (this.isBoss ? this.bossData.sizeMult : 1);
        const color = this.isBoss ? this.bossData.color : this.typeData.color;

        if (this.typeData.bodyType === 'humanoid') {
            // Body
            const bodyGeo = new THREE.CylinderGeometry(0.35 * size, 0.4 * size, 1.6 * size, 6);
            const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
            const body = new THREE.Mesh(bodyGeo, bodyMat);
            body.position.y = 1.0 * size;
            body.castShadow = true;
            this.mesh.add(body);

            // Head
            const headGeo = new THREE.SphereGeometry(0.25 * size, 6, 6);
            const headMat = new THREE.MeshStandardMaterial({ color: 0xddccbb, roughness: 0.5 });
            const head = new THREE.Mesh(headGeo, headMat);
            head.position.y = 2.0 * size;
            head.castShadow = true;
            this.mesh.add(head);

            // Weapon for armed types
            if (['militia', 'soldier', 'paladin', 'undead_knight'].includes(this.type)) {
                const wpnGeo = new THREE.BoxGeometry(0.08 * size, 1.0 * size, 0.05 * size);
                const wpnMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.5 });
                const wpn = new THREE.Mesh(wpnGeo, wpnMat);
                wpn.position.set(0.5 * size, 1.2 * size, 0);
                this.mesh.add(wpn);
            }

            // Staff for priests
            if (this.type === 'holy_priest') {
                const staffGeo = new THREE.CylinderGeometry(0.03 * size, 0.03 * size, 2 * size);
                const staffMat = new THREE.MeshStandardMaterial({ color: 0xffddaa });
                const staff = new THREE.Mesh(staffGeo, staffMat);
                staff.position.set(0.4 * size, 1.2 * size, 0);
                this.mesh.add(staff);

                // Glowing orb
                const orbGeo = new THREE.SphereGeometry(0.12 * size, 6, 6);
                const orbMat = new THREE.MeshBasicMaterial({ color: 0xffffaa });
                const orb = new THREE.Mesh(orbGeo, orbMat);
                orb.position.set(0.4 * size, 2.3 * size, 0);
                this.mesh.add(orb);
            }
        } else {
            // Quadruped (wolf)
            const bodyGeo = new THREE.BoxGeometry(0.6 * size, 0.4 * size, 1.0 * size);
            const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
            const body = new THREE.Mesh(bodyGeo, bodyMat);
            body.position.y = 0.6 * size;
            body.castShadow = true;
            this.mesh.add(body);

            // Head
            const headGeo = new THREE.BoxGeometry(0.3 * size, 0.3 * size, 0.4 * size);
            const headMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
            const head = new THREE.Mesh(headGeo, headMat);
            head.position.set(0, 0.75 * size, -0.55 * size);
            head.castShadow = true;
            this.mesh.add(head);

            // Legs
            const legGeo = new THREE.CylinderGeometry(0.06 * size, 0.06 * size, 0.5 * size);
            const legMat = new THREE.MeshStandardMaterial({ color });
            for (let lx = -1; lx <= 1; lx += 2) {
                for (let lz = -1; lz <= 1; lz += 2) {
                    const leg = new THREE.Mesh(legGeo, legMat);
                    leg.position.set(lx * 0.2 * size, 0.25 * size, lz * 0.35 * size);
                    this.mesh.add(leg);
                }
            }
        }

        // Boss indicator
        if (this.isBoss) {
            const crownGeo = new THREE.ConeGeometry(0.3, 0.4, 5);
            const crownMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
            const crown = new THREE.Mesh(crownGeo, crownMat);
            const topY = this.typeData.bodyType === 'humanoid' ? 2.5 * this.typeData.size * this.bossData.sizeMult : 1.2;
            crown.position.y = topY;
            this.mesh.add(crown);

            // Boss light
            const bossLight = new THREE.PointLight(this.bossData.color, 1, 10);
            bossLight.position.y = 2;
            this.mesh.add(bossLight);
        }

        // Health bar background
        const hbBgGeo = new THREE.PlaneGeometry(1.2, 0.15);
        const hbBgMat = new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide, depthTest: false });
        this.healthBarBg = new THREE.Mesh(hbBgGeo, hbBgMat);
        const hbY = this.typeData.bodyType === 'humanoid' ?
            2.5 * this.typeData.size * (this.isBoss ? this.bossData.sizeMult : 1) :
            1.3 * this.typeData.size * (this.isBoss ? this.bossData.sizeMult : 1);
        this.healthBarBg.position.y = hbY + (this.isBoss ? 0.5 : 0);
        this.healthBarBg.renderOrder = 999;
        this.mesh.add(this.healthBarBg);

        // Health bar fill
        const hbGeo = new THREE.PlaneGeometry(1.1, 0.1);
        const hbMat = new THREE.MeshBasicMaterial({ color: 0xff0000, side: THREE.DoubleSide, depthTest: false });
        this.healthBarFill = new THREE.Mesh(hbGeo, hbMat);
        this.healthBarFill.position.y = hbY + (this.isBoss ? 0.5 : 0);
        this.healthBarFill.renderOrder = 1000;
        this.mesh.add(this.healthBarFill);

        // Level text
        // Skipping canvas text for performance, level shown in UI on hover

        this.mesh.position.copy(this.position);
        this.engine.scene.add(this.mesh);
    }

    update(dt, playerPos, player) {
        if (this.dead) {
            this.deathTimer -= dt;
            if (this.deathTimer <= 0) {
                this.remove();
            }
            return;
        }

        if (this.hitTimer > 0) this.hitTimer -= dt;
        if (this.attackCooldown > 0) this.attackCooldown -= dt;

        const distToPlayer = this.position.distanceTo(playerPos);

        // State machine
        switch (this.state) {
            case 'idle':
                this.patrolTimer -= dt;
                if (this.patrolTimer <= 0) {
                    this.state = 'patrol';
                    this.pickPatrolTarget();
                }
                if (distToPlayer < this.aggroRange && !player.dead) {
                    this.state = 'chase';
                }
                break;

            case 'patrol':
                if (this.patrolTarget) {
                    const dir = this.patrolTarget.clone().sub(this.position);
                    dir.y = 0;
                    if (dir.length() < 1) {
                        this.state = 'idle';
                        this.patrolTimer = 2 + Math.random() * 3;
                    } else {
                        dir.normalize();
                        this.velocity.lerp(dir.multiplyScalar(this.speed * 0.4), 0.1);
                        this.facing.copy(dir);
                    }
                }
                if (distToPlayer < this.aggroRange && !player.dead) {
                    this.state = 'chase';
                }
                break;

            case 'chase':
                if (distToPlayer > this.aggroRange * 2) {
                    this.state = 'idle';
                    this.patrolTimer = 1;
                    this.velocity.set(0, 0, 0);
                    break;
                }
                if (player.dead) {
                    this.state = 'idle';
                    this.patrolTimer = 2;
                    break;
                }

                // Fleeing enemies
                if (this.typeData.flees && this.health < this.maxHealth * 0.5) {
                    this.state = 'flee';
                    break;
                }

                if (distToPlayer <= this.attackRange) {
                    this.state = 'attack';
                    this.velocity.set(0, 0, 0);
                } else {
                    const dir = playerPos.clone().sub(this.position);
                    dir.y = 0;
                    dir.normalize();
                    this.velocity.lerp(dir.multiplyScalar(this.speed), 0.12);
                    this.facing.copy(dir.normalize());
                }
                break;

            case 'attack':
                if (player.dead) {
                    this.state = 'idle';
                    this.patrolTimer = 2;
                    break;
                }
                if (distToPlayer > this.attackRange * 1.5) {
                    this.state = 'chase';
                    break;
                }

                // Face player
                const toPlayer = playerPos.clone().sub(this.position);
                toPlayer.y = 0;
                if (toPlayer.length() > 0) this.facing.copy(toPlayer.normalize());

                if (this.attackCooldown <= 0) {
                    this.performAttack(player);
                    this.attackCooldown = this.attackCooldownMax;
                }
                break;

            case 'flee':
                if (distToPlayer > this.aggroRange * 2) {
                    this.state = 'idle';
                    this.patrolTimer = 3;
                    break;
                }
                const fleeDir = this.position.clone().sub(playerPos);
                fleeDir.y = 0;
                if (fleeDir.length() > 0) {
                    fleeDir.normalize();
                    this.velocity.lerp(fleeDir.multiplyScalar(this.speed * 1.2), 0.1);
                    this.facing.copy(fleeDir);
                }
                break;
        }

        // Apply velocity
        this.position.add(this.velocity.clone().multiplyScalar(dt));
        this.velocity.multiplyScalar(0.9);

        // Stuck detection
        this.stuckTimer += dt;
        if (this.stuckTimer > 2) {
            const moved = this.position.distanceTo(this.lastPosition);
            if (moved < 0.5 && this.state === 'chase') {
                // Try to path around
                const perpDir = new THREE.Vector3(-this.facing.z, 0, this.facing.x);
                this.position.add(perpDir.multiplyScalar(2));
            }
            this.lastPosition.copy(this.position);
            this.stuckTimer = 0;
        }

        // Keep in world bounds
        this.position.x = Math.max(-CONFIG.WORLD_SIZE, Math.min(CONFIG.WORLD_SIZE, this.position.x));
        this.position.z = Math.max(-CONFIG.WORLD_SIZE, Math.min(CONFIG.WORLD_SIZE, this.position.z));

        // Update mesh
        this.mesh.position.copy(this.position);
        if (this.facing.length() > 0) {
            this.mesh.rotation.y = Math.atan2(this.facing.x, this.facing.z);
        }

        // Animation
        if (this.velocity.length() > 0.5) {
            this.mesh.position.y += Math.sin(Date.now() * 0.01 * this.speed) * 0.1;
        }

        // Hit flash
        if (this.hitTimer > 0) {
            this.mesh.children.forEach(c => {
                if (c.material && c !== this.healthBarBg && c !== this.healthBarFill) {
                    c.material.emissive = c.material.emissive || new THREE.Color();
                    c.material.emissive.setHex(0xff0000);
                    c.material.emissiveIntensity = this.hitTimer;
                }
            });
        } else {
            this.mesh.children.forEach(c => {
                if (c.material && c.material.emissive) {
                    c.material.emissiveIntensity = 0;
                }
            });
        }

        // Health bar
        this.updateHealthBar();

        // Make health bars face camera
        if (this.healthBarBg) {
            this.healthBarBg.lookAt(this.engine.camera.position);
            this.healthBarFill.lookAt(this.engine.camera.position);
        }
    }

    performAttack(player) {
        if (this.typeData.ranged) {
            // Ranged attack
            const dir = player.position.clone().sub(this.position);
            dir.y = 0;
            dir.normalize();
            const startPos = this.position.clone().add(dir.clone().multiplyScalar(1));
            this.engine.spawnProjectile(
                startPos, dir, 15, this.damage,
                this.type === 'holy_priest' ? 0xffffaa : 0xff4400,
                this.typeData.attackRange, 'enemy'
            );
            if (window.audio) audio.playEnemyAttack();
        } else {
            // Melee attack
            player.takeDamage(this.damage);
            if (window.audio) audio.playEnemyAttack();
        }

        // Attack animation
        this.mesh.scale.set(1.1, 0.9, 1.1);
        setTimeout(() => {
            if (this.mesh) this.mesh.scale.set(1, 1, 1);
        }, 150);
    }

    takeDamage(damage, sourcePos) {
        if (this.dead) return;
        this.health -= damage;
        this.hitTimer = 0.3;

        // Knockback
        if (sourcePos) {
            const kb = this.position.clone().sub(sourcePos).normalize().multiplyScalar(1.5);
            kb.y = 0;
            this.position.add(kb);
        }

        // Aggro
        if (this.state === 'idle' || this.state === 'patrol') {
            this.state = 'chase';
        }

        if (this.health <= 0) {
            this.die();
        }
    }

    die() {
        this.dead = true;
        this.state = 'dead';
        this.deathTimer = 2;

        // Death effect
        this.engine.spawnParticleBurst(this.mesh.position.clone(), 0xff0000, 15, 4, 1);

        // Fall over
        this.mesh.rotation.z = Math.PI / 2;
        this.mesh.position.y -= 0.5;

        // Fade out
        this.mesh.children.forEach(c => {
            if (c.material) {
                c.material.transparent = true;
                c.material.opacity = 0.5;
            }
        });

        if (window.audio) audio.playEnemyDeath();
    }

    remove() {
        this.engine.scene.remove(this.mesh);
        this.mesh.children.forEach(c => {
            if (c.geometry) c.geometry.dispose();
            if (c.material) c.material.dispose();
        });
    }

    updateHealthBar() {
        if (!this.healthBarFill) return;
        const ratio = Math.max(0, this.health / this.maxHealth);
        this.healthBarFill.scale.x = ratio;
        this.healthBarFill.position.x = -(1 - ratio) * 0.55;

        // Color based on health
        if (ratio > 0.5) {
            this.healthBarFill.material.color.setHex(0x00ff00);
        } else if (ratio > 0.25) {
            this.healthBarFill.material.color.setHex(0xffaa00);
        } else {
            this.healthBarFill.material.color.setHex(0xff0000);
        }
    }

    pickPatrolTarget() {
        const angle = Math.random() * Math.PI * 2;
        const dist = 5 + Math.random() * 15;
        this.patrolTarget = new THREE.Vector3(
            this.patrolCenter.x + Math.cos(angle) * dist,
            0,
            this.patrolCenter.z + Math.sin(angle) * dist
        );
    }
}

class EnemyManager {
    constructor(engine, world) {
        this.engine = engine;
        this.world = world;
        this.enemies = [];
        this.maxEnemies = 80;
        this.spawnTimer = 0;
        this.spawnInterval = 2;
        this.bossesSpawned = new Set();
    }

    update(dt, playerPos, player) {
        // Update existing enemies
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const enemy = this.enemies[i];
            const dist = enemy.position.distanceTo(playerPos);

            // Only update nearby enemies
            if (dist < CONFIG.RENDER_DISTANCE) {
                enemy.update(dt, playerPos, player);
            }

            // Remove dead enemies after timer
            if (enemy.dead && enemy.deathTimer <= 0) {
                this.enemies.splice(i, 1);
            }

            // Despawn far enemies (non-bosses)
            if (dist > CONFIG.RENDER_DISTANCE * 1.5 && !enemy.isBoss) {
                enemy.remove();
                this.enemies.splice(i, 1);
            }
        }

        // Spawn new enemies
        this.spawnTimer += dt;
        if (this.spawnTimer >= this.spawnInterval && this.enemies.length < this.maxEnemies) {
            this.spawnTimer = 0;
            this.spawnNearPlayer(playerPos);
        }

        // Spawn bosses
        this.checkBossSpawns(playerPos);
    }

    spawnNearPlayer(playerPos) {
        // Spawn at edge of render distance
        const angle = Math.random() * Math.PI * 2;
        const dist = CONFIG.RENDER_DISTANCE * 0.6 + Math.random() * 20;
        const x = playerPos.x + Math.cos(angle) * dist;
        const z = playerPos.z + Math.sin(angle) * dist;

        const biome = this.world.getBiome(x, z);
        if (!biome.enemies || biome.enemies.length === 0) return;

        const type = biome.enemies[Math.floor(Math.random() * biome.enemies.length)];
        if (!ENEMY_TYPES[type]) return;

        const level = biome.enemyLevel[0] + Math.floor(Math.random() * (biome.enemyLevel[1] - biome.enemyLevel[0]));

        const enemy = new Enemy(this.engine, type, x, z, level);
        this.enemies.push(enemy);
    }

    checkBossSpawns(playerPos) {
        for (const boss of VBLOOD_BOSSES) {
            if (this.bossesSpawned.has(boss.id)) continue;

            const dist = Math.sqrt(
                (boss.position.x - playerPos.x) ** 2 +
                (boss.position.z - playerPos.z) ** 2
            );

            if (dist < 60) {
                this.spawnBoss(boss);
            }
        }
    }

    spawnBoss(bossData) {
        if (this.bossesSpawned.has(bossData.id)) return;

        // Check if already alive
        for (const e of this.enemies) {
            if (e.isBoss && e.bossData.id === bossData.id && !e.dead) return;
        }

        const enemy = new Enemy(
            this.engine, bossData.type,
            bossData.position.x, bossData.position.z,
            bossData.level, bossData
        );
        this.enemies.push(enemy);
        this.bossesSpawned.add(bossData.id);

        if (window.ui) ui.showMessage(`V Blood Boss: ${bossData.name} has appeared!`);
    }

    getAliveEnemies() {
        return this.enemies.filter(e => !e.dead);
    }

    respawnBoss(bossId) {
        this.bossesSpawned.delete(bossId);
    }
}
