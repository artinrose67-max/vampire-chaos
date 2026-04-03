// player.js - Vampire player, movement, abilities, blood system, combat

class Player {
    constructor(engine, world) {
        this.engine = engine;
        this.world = world;

        // Stats
        this.health = CONFIG.PLAYER_MAX_HEALTH;
        this.maxHealth = CONFIG.PLAYER_MAX_HEALTH;
        this.blood = CONFIG.PLAYER_MAX_BLOOD;
        this.maxBlood = CONFIG.PLAYER_MAX_BLOOD;
        this.level = 1;
        this.xp = 0;
        this.xpToLevel = 100;

        // Gear
        this.weapon = 'fists';
        this.armor = null;
        this.gearScore = 0;

        // Resources
        this.resources = {
            wood: 0,
            stone: 0,
            iron: 0,
            blood_essence: 0,
            bone: 0,
            cloth: 0,
            leather: 0,
        };

        // Movement
        this.position = new THREE.Vector3(0, 0, 0);
        this.velocity = new THREE.Vector3();
        this.facing = new THREE.Vector3(1, 0, 0);
        this.speed = CONFIG.PLAYER_SPEED;
        this.isDashing = false;
        this.dashTimer = 0;
        this.dashCooldown = 0;
        this.dashDirection = new THREE.Vector3();

        // Combat
        this.attackCooldown = 0;
        this.isAttacking = false;
        this.attackTimer = 0;
        this.comboCount = 0;

        // Abilities
        this.abilities = {};
        this.abilityCooldowns = {};
        this.bloodRageActive = false;
        this.bloodRageTimer = 0;

        // State
        this.dead = false;
        this.inSunlight = false;
        this.sunDamageTimer = 0;
        this.invulnTimer = 0;

        // Unlocked abilities
        this.unlockedAbilities = new Set();

        // Items/inventory
        this.inventory = [];
        this.maxInventory = 20;

        // Crafting stations nearby
        this.nearStation = null;

        // Animation state
        this._animTime = 0;
        this._walkCycle = 0;
        this._breathCycle = 0;
        this._attackAnim = 0;
        this._damageFlashTimer = 0;
        this._dashTrailTimer = 0;

        this.createMesh();
    }

    createMesh() {
        this.mesh = new THREE.Group();

        // --- COLOR PALETTE ---
        const skinColor = 0xc9b8a5;
        const armorDark = 0x1a1a2e;
        const armorAccent = 0x2a1a3e;
        const armorMetal = 0x555566;
        const capeColorOuter = 0x220011;
        const capeColorInner = 0x880022;
        const eyeColor = 0xff1111;
        const hairColor = 0x111118;
        const beltColor = 0x3a2a1a;
        const bootColor = 0x1a1015;
        const fangColor = 0xffffff;

        // =====================
        // BODY / TORSO
        // =====================
        this.bodyGroup = new THREE.Group();

        // Lower torso (waist) - tapered
        const waistGeo = new THREE.CylinderGeometry(0.32, 0.38, 0.5, 8);
        const armorMat = new THREE.MeshStandardMaterial({ color: armorDark, roughness: 0.5, metalness: 0.3 });
        const waist = new THREE.Mesh(waistGeo, armorMat);
        waist.position.y = 0.95;
        waist.castShadow = true;
        this.bodyGroup.add(waist);

        // Upper torso (chest) - broader
        const chestGeo = new THREE.CylinderGeometry(0.42, 0.32, 0.7, 8);
        const chestMat = new THREE.MeshStandardMaterial({ color: armorDark, roughness: 0.45, metalness: 0.35 });
        const chest = new THREE.Mesh(chestGeo, chestMat);
        chest.position.y = 1.55;
        chest.castShadow = true;
        this.bodyGroup.add(chest);
        this._chestMesh = chest;

        // Chest plate detail (front armor plate)
        const platGeo = new THREE.BoxGeometry(0.36, 0.5, 0.12);
        const platMat = new THREE.MeshStandardMaterial({ color: armorMetal, roughness: 0.3, metalness: 0.7 });
        const chestPlate = new THREE.Mesh(platGeo, platMat);
        chestPlate.position.set(0, 1.55, -0.28);
        chestPlate.castShadow = true;
        this.bodyGroup.add(chestPlate);
        this._chestPlateMesh = chestPlate;

        // Chest plate ridge (center line)
        const ridgeGeo = new THREE.BoxGeometry(0.04, 0.45, 0.04);
        const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x880022, roughness: 0.4, metalness: 0.5, emissive: 0x330011, emissiveIntensity: 0.3 });
        const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
        ridge.position.set(0, 1.55, -0.36);
        this.bodyGroup.add(ridge);

        // Belt
        const beltGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.1, 12);
        const beltMat = new THREE.MeshStandardMaterial({ color: beltColor, roughness: 0.7, metalness: 0.2 });
        const belt = new THREE.Mesh(beltGeo, beltMat);
        belt.position.y = 1.18;
        this.bodyGroup.add(belt);

        // Belt buckle
        const buckleGeo = new THREE.BoxGeometry(0.12, 0.1, 0.06);
        const buckleMat = new THREE.MeshStandardMaterial({ color: 0xccaa44, roughness: 0.3, metalness: 0.8 });
        const buckle = new THREE.Mesh(buckleGeo, buckleMat);
        buckle.position.set(0, 1.18, -0.42);
        this.bodyGroup.add(buckle);

        this.mesh.add(this.bodyGroup);

        // =====================
        // SHOULDER PAULDRONS
        // =====================
        const pauldronGeo = new THREE.SphereGeometry(0.18, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6);
        const pauldronMat = new THREE.MeshStandardMaterial({ color: armorMetal, roughness: 0.3, metalness: 0.7 });

        const leftPauldron = new THREE.Mesh(pauldronGeo, pauldronMat);
        leftPauldron.position.set(-0.52, 1.88, 0);
        leftPauldron.scale.set(1, 1.2, 1.3);
        leftPauldron.castShadow = true;
        this.bodyGroup.add(leftPauldron);
        this._leftPauldron = leftPauldron;

        const rightPauldron = new THREE.Mesh(pauldronGeo, pauldronMat);
        rightPauldron.position.set(0.52, 1.88, 0);
        rightPauldron.scale.set(1, 1.2, 1.3);
        rightPauldron.castShadow = true;
        this.bodyGroup.add(rightPauldron);
        this._rightPauldron = rightPauldron;

        // Pauldron spike details
        const spikeGeo = new THREE.ConeGeometry(0.04, 0.15, 4);
        const spikeMat = new THREE.MeshStandardMaterial({ color: armorMetal, metalness: 0.8, roughness: 0.2 });
        for (const side of [-1, 1]) {
            const spike = new THREE.Mesh(spikeGeo, spikeMat);
            spike.position.set(side * 0.58, 2.05, 0);
            spike.rotation.z = side * -0.3;
            this.bodyGroup.add(spike);
        }

        // =====================
        // HEAD
        // =====================
        this.headGroup = new THREE.Group();
        this.headGroup.position.y = 2.15;

        // Cranium
        const craniumGeo = new THREE.SphereGeometry(0.28, 10, 10);
        const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.6, metalness: 0.05 });
        const cranium = new THREE.Mesh(craniumGeo, skinMat);
        cranium.position.y = 0.1;
        cranium.scale.set(1, 1.1, 1);
        cranium.castShadow = true;
        this.headGroup.add(cranium);

        // Jaw (lower face)
        const jawGeo = new THREE.SphereGeometry(0.22, 8, 6, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.5);
        const jaw = new THREE.Mesh(jawGeo, skinMat);
        jaw.position.set(0, -0.05, -0.04);
        jaw.scale.set(1, 0.8, 1.1);
        this.headGroup.add(jaw);

        // Pointed ears
        const earGeo = new THREE.ConeGeometry(0.06, 0.2, 4);
        const earMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.6 });
        const leftEar = new THREE.Mesh(earGeo, earMat);
        leftEar.position.set(-0.28, 0.1, 0);
        leftEar.rotation.z = Math.PI / 2 + 0.3;
        leftEar.rotation.y = 0.2;
        this.headGroup.add(leftEar);

        const rightEar = new THREE.Mesh(earGeo, earMat);
        rightEar.position.set(0.28, 0.1, 0);
        rightEar.rotation.z = -(Math.PI / 2 + 0.3);
        rightEar.rotation.y = -0.2;
        this.headGroup.add(rightEar);

        // Eyes - glowing red with emissive
        const eyeGeo = new THREE.SphereGeometry(0.05, 6, 6);
        const eyeMat = new THREE.MeshStandardMaterial({
            color: eyeColor,
            emissive: eyeColor,
            emissiveIntensity: 2.0,
            roughness: 0.1,
            metalness: 0.0,
        });
        this._leftEye = new THREE.Mesh(eyeGeo, eyeMat);
        this._leftEye.position.set(-0.11, 0.1, -0.23);
        this.headGroup.add(this._leftEye);

        this._rightEye = new THREE.Mesh(eyeGeo, eyeMat);
        this._rightEye.position.set(0.11, 0.1, -0.23);
        this.headGroup.add(this._rightEye);

        // Eye glow point lights (subtle)
        const eyeLight = new THREE.PointLight(0xff0000, 0.3, 1.5);
        eyeLight.position.set(0, 0.1, -0.3);
        this.headGroup.add(eyeLight);
        this._eyeLight = eyeLight;

        // Eyebrow ridges
        const browGeo = new THREE.BoxGeometry(0.1, 0.025, 0.04);
        const browMat = new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.7 });
        const leftBrow = new THREE.Mesh(browGeo, browMat);
        leftBrow.position.set(-0.11, 0.17, -0.24);
        leftBrow.rotation.z = -0.15;
        this.headGroup.add(leftBrow);
        const rightBrow = new THREE.Mesh(browGeo, browMat);
        rightBrow.position.set(0.11, 0.17, -0.24);
        rightBrow.rotation.z = 0.15;
        this.headGroup.add(rightBrow);

        // Fangs
        const fangGeo = new THREE.ConeGeometry(0.018, 0.08, 4);
        const fangMat = new THREE.MeshStandardMaterial({ color: fangColor, roughness: 0.2, metalness: 0.1 });
        const leftFang = new THREE.Mesh(fangGeo, fangMat);
        leftFang.position.set(-0.06, -0.12, -0.2);
        leftFang.rotation.x = Math.PI;
        this.headGroup.add(leftFang);

        const rightFang = new THREE.Mesh(fangGeo, fangMat);
        rightFang.position.set(0.06, -0.12, -0.2);
        rightFang.rotation.x = Math.PI;
        this.headGroup.add(rightFang);

        // Nose (small bump)
        const noseGeo = new THREE.SphereGeometry(0.035, 5, 5);
        const nose = new THREE.Mesh(noseGeo, skinMat);
        nose.position.set(0, 0.02, -0.27);
        nose.scale.set(0.8, 1, 1.2);
        this.headGroup.add(nose);

        // =====================
        // HAIR
        // =====================
        const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.9, metalness: 0.0 });

        // Hair cap on top
        const hairTopGeo = new THREE.SphereGeometry(0.3, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
        const hairTop = new THREE.Mesh(hairTopGeo, hairMat);
        hairTop.position.set(0, 0.12, 0.02);
        hairTop.scale.set(1, 1, 1);
        this.headGroup.add(hairTop);

        // Hair flowing back - multiple segments
        this._hairSegments = [];
        for (let i = 0; i < 5; i++) {
            const segGeo = new THREE.PlaneGeometry(0.12 + (i % 2) * 0.04, 0.25);
            const seg = new THREE.Mesh(segGeo, hairMat.clone());
            seg.material.side = THREE.DoubleSide;
            const spreadX = (i - 2) * 0.1;
            seg.position.set(spreadX, -0.05 - i * 0.08, 0.22 + i * 0.04);
            seg.rotation.x = 0.3 + i * 0.1;
            this.headGroup.add(seg);
            this._hairSegments.push(seg);
        }

        this.mesh.add(this.headGroup);

        // =====================
        // ARMS
        // =====================
        // Left arm group
        this._leftArmGroup = new THREE.Group();
        this._leftArmGroup.position.set(-0.48, 1.75, 0);

        const armMat = new THREE.MeshStandardMaterial({ color: armorDark, roughness: 0.5, metalness: 0.3 });
        const skinArmMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.6 });

        // Left upper arm
        const upperArmGeo = new THREE.CylinderGeometry(0.09, 0.1, 0.45, 6);
        const leftUpperArm = new THREE.Mesh(upperArmGeo, armMat);
        leftUpperArm.position.set(0, -0.22, 0);
        this._leftArmGroup.add(leftUpperArm);

        // Left forearm
        this._leftForearmGroup = new THREE.Group();
        this._leftForearmGroup.position.set(0, -0.45, 0);

        const forearmGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.4, 6);
        const leftForearm = new THREE.Mesh(forearmGeo, skinArmMat);
        leftForearm.position.y = -0.2;
        this._leftForearmGroup.add(leftForearm);

        // Left hand
        const handGeo = new THREE.SphereGeometry(0.06, 5, 5);
        const leftHand = new THREE.Mesh(handGeo, skinMat);
        leftHand.position.y = -0.42;
        this._leftForearmGroup.add(leftHand);

        // Left bracer
        const bracerGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.12, 6);
        const bracerMat = new THREE.MeshStandardMaterial({ color: armorMetal, roughness: 0.3, metalness: 0.6 });
        const leftBracer = new THREE.Mesh(bracerGeo, bracerMat);
        leftBracer.position.y = -0.12;
        this._leftForearmGroup.add(leftBracer);

        this._leftArmGroup.add(this._leftForearmGroup);
        this.mesh.add(this._leftArmGroup);

        // Right arm group
        this._rightArmGroup = new THREE.Group();
        this._rightArmGroup.position.set(0.48, 1.75, 0);

        const rightUpperArm = new THREE.Mesh(upperArmGeo, armMat);
        rightUpperArm.position.set(0, -0.22, 0);
        this._rightArmGroup.add(rightUpperArm);

        this._rightForearmGroup = new THREE.Group();
        this._rightForearmGroup.position.set(0, -0.45, 0);

        const rightForearm = new THREE.Mesh(forearmGeo, skinArmMat);
        rightForearm.position.y = -0.2;
        this._rightForearmGroup.add(rightForearm);

        const rightHand = new THREE.Mesh(handGeo, skinMat);
        rightHand.position.y = -0.42;
        this._rightForearmGroup.add(rightHand);

        const rightBracer = new THREE.Mesh(bracerGeo, bracerMat);
        rightBracer.position.y = -0.12;
        this._rightForearmGroup.add(rightBracer);

        this._rightArmGroup.add(this._rightForearmGroup);
        this.mesh.add(this._rightArmGroup);

        // =====================
        // LEGS
        // =====================
        const legMat = new THREE.MeshStandardMaterial({ color: armorAccent, roughness: 0.55, metalness: 0.25 });
        const bootMat = new THREE.MeshStandardMaterial({ color: bootColor, roughness: 0.6, metalness: 0.3 });

        // Left leg group
        this._leftLegGroup = new THREE.Group();
        this._leftLegGroup.position.set(-0.16, 0.7, 0);

        const upperLegGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.45, 6);
        const leftUpperLeg = new THREE.Mesh(upperLegGeo, legMat);
        leftUpperLeg.position.y = -0.22;
        this._leftLegGroup.add(leftUpperLeg);

        this._leftLowerLegGroup = new THREE.Group();
        this._leftLowerLegGroup.position.set(0, -0.45, 0);

        const lowerLegGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.4, 6);
        const leftLowerLeg = new THREE.Mesh(lowerLegGeo, legMat);
        leftLowerLeg.position.y = -0.2;
        this._leftLowerLegGroup.add(leftLowerLeg);

        // Left boot
        const bootGeo = new THREE.BoxGeometry(0.14, 0.16, 0.24);
        const leftBoot = new THREE.Mesh(bootGeo, bootMat);
        leftBoot.position.set(0, -0.42, -0.04);
        this._leftLowerLegGroup.add(leftBoot);

        // Boot top trim
        const bootTrimGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 6);
        const bootTrimMat = new THREE.MeshStandardMaterial({ color: armorMetal, roughness: 0.3, metalness: 0.5 });
        const leftBootTrim = new THREE.Mesh(bootTrimGeo, bootTrimMat);
        leftBootTrim.position.y = -0.08;
        this._leftLowerLegGroup.add(leftBootTrim);

        this._leftLegGroup.add(this._leftLowerLegGroup);
        this.mesh.add(this._leftLegGroup);

        // Right leg group
        this._rightLegGroup = new THREE.Group();
        this._rightLegGroup.position.set(0.16, 0.7, 0);

        const rightUpperLeg = new THREE.Mesh(upperLegGeo, legMat);
        rightUpperLeg.position.y = -0.22;
        this._rightLegGroup.add(rightUpperLeg);

        this._rightLowerLegGroup = new THREE.Group();
        this._rightLowerLegGroup.position.set(0, -0.45, 0);

        const rightLowerLeg = new THREE.Mesh(lowerLegGeo, legMat);
        rightLowerLeg.position.y = -0.2;
        this._rightLowerLegGroup.add(rightLowerLeg);

        const rightBoot = new THREE.Mesh(bootGeo, bootMat);
        rightBoot.position.set(0, -0.42, -0.04);
        this._rightLowerLegGroup.add(rightBoot);

        const rightBootTrim = new THREE.Mesh(bootTrimGeo, bootTrimMat);
        rightBootTrim.position.y = -0.08;
        this._rightLowerLegGroup.add(rightBootTrim);

        this._rightLegGroup.add(this._rightLowerLegGroup);
        this.mesh.add(this._rightLegGroup);

        // =====================
        // CAPE / CLOAK (multi-segment)
        // =====================
        this._capeSegments = [];
        this.capeGroup = new THREE.Group();
        this.capeGroup.position.set(0, 1.85, 0.25);

        const capeSegmentCount = 6;
        for (let i = 0; i < capeSegmentCount; i++) {
            const t = i / (capeSegmentCount - 1);
            const segWidth = 0.7 + t * 0.5; // wider at bottom
            const segHeight = 0.28;
            const segGeo = new THREE.PlaneGeometry(segWidth, segHeight);

            // Blend from outer to inner color
            const r1 = ((capeColorOuter >> 16) & 0xff) / 255;
            const g1 = ((capeColorOuter >> 8) & 0xff) / 255;
            const b1 = (capeColorOuter & 0xff) / 255;
            const r2 = ((capeColorInner >> 16) & 0xff) / 255;
            const g2 = ((capeColorInner >> 8) & 0xff) / 255;
            const b2 = (capeColorInner & 0xff) / 255;
            const blendColor = new THREE.Color(
                r1 + (r2 - r1) * t,
                g1 + (g2 - g1) * t,
                b1 + (b2 - b1) * t
            );

            const segMat = new THREE.MeshStandardMaterial({
                color: blendColor,
                side: THREE.DoubleSide,
                roughness: 0.75,
                metalness: 0.05,
            });
            const seg = new THREE.Mesh(segGeo, segMat);
            seg.position.set(0, -i * 0.26, i * 0.06);
            seg.rotation.x = 0.15;
            seg.castShadow = true;
            this.capeGroup.add(seg);
            this._capeSegments.push(seg);
        }

        // Cape collar (raised edges at shoulders)
        const collarGeo = new THREE.BoxGeometry(0.8, 0.25, 0.06);
        const collarMat = new THREE.MeshStandardMaterial({ color: armorDark, roughness: 0.4, metalness: 0.4 });
        const collar = new THREE.Mesh(collarGeo, collarMat);
        collar.position.set(0, 0.12, -0.02);
        this.capeGroup.add(collar);

        // Collar points (upturned collar tips)
        const collarPointGeo = new THREE.BoxGeometry(0.08, 0.18, 0.05);
        for (const side of [-1, 1]) {
            const cp = new THREE.Mesh(collarPointGeo, collarMat);
            cp.position.set(side * 0.38, 0.22, -0.02);
            cp.rotation.z = side * 0.2;
            this.capeGroup.add(cp);
        }

        this.mesh.add(this.capeGroup);
        // Keep this.cape reference for backwards compatibility in update()
        this.cape = this.capeGroup;

        // =====================
        // WEAPON
        // =====================
        this.weaponMesh = new THREE.Group();
        this.updateWeaponMesh();
        this.mesh.add(this.weaponMesh);

        // =====================
        // SHADOW
        // =====================
        const shadowGeo = new THREE.CircleGeometry(0.7, 24);
        const shadowMat = new THREE.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
        });
        const shadow = new THREE.Mesh(shadowGeo, shadowMat);
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.05;
        this.mesh.add(shadow);
        this._shadow = shadow;

        // Store material references for damage flash
        this._bodyMaterials = [];
        this.bodyGroup.traverse((child) => {
            if (child.isMesh && child.material) this._bodyMaterials.push(child.material);
        });

        this.engine.scene.add(this.mesh);
    }

    updateWeaponMesh() {
        // Clear old weapon
        while (this.weaponMesh.children.length) {
            const c = this.weaponMesh.children[0];
            this.weaponMesh.remove(c);
            if (c.geometry) c.geometry.dispose();
            if (c.material) c.material.dispose();
        }

        const w = WEAPONS[this.weapon];
        const color = w.color;
        const weaponType = w.type || this.weapon;

        // Common materials
        const handleMat = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.7, metalness: 0.1 });
        const bladeMat = new THREE.MeshStandardMaterial({ color, metalness: 0.75, roughness: 0.2 });
        const pommelMat = new THREE.MeshStandardMaterial({ color: 0x444455, metalness: 0.8, roughness: 0.2 });
        const guardMat = new THREE.MeshStandardMaterial({ color: 0x555566, metalness: 0.7, roughness: 0.25 });

        // Weapon is attached to right hand area
        const baseX = 0.5;
        const baseY = 1.0;
        const baseZ = -0.3;

        if (weaponType === 'fists') {
            // No weapon mesh for fists, but show clawed hands
            const clawGeo = new THREE.ConeGeometry(0.015, 0.08, 3);
            const clawMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.2, metalness: 0.3 });
            for (let i = 0; i < 3; i++) {
                const claw = new THREE.Mesh(clawGeo, clawMat);
                claw.position.set(baseX - 0.03 + i * 0.03, baseY - 0.15, baseZ - 0.06);
                claw.rotation.x = -0.5;
                this.weaponMesh.add(claw);
            }
        } else if (weaponType === 'axe' || this.weapon === 'iron_axe') {
            // Axe handle
            const handleGeo = new THREE.CylinderGeometry(0.035, 0.04, 1.1, 6);
            const handle = new THREE.Mesh(handleGeo, handleMat);
            handle.position.set(baseX, baseY + 0.2, baseZ);
            handle.rotation.z = -0.3;
            this.weaponMesh.add(handle);

            // Axe head (wedge shape using ExtrudeGeometry or boxes)
            const axeHeadGeo = new THREE.BoxGeometry(0.08, 0.35, 0.25);
            const axeHead = new THREE.Mesh(axeHeadGeo, bladeMat);
            axeHead.position.set(baseX + 0.08, baseY + 0.7, baseZ);
            axeHead.rotation.z = -0.3;
            this.weaponMesh.add(axeHead);

            // Axe blade edge (thinner leading edge)
            const edgeGeo = new THREE.BoxGeometry(0.02, 0.32, 0.3);
            const edge = new THREE.Mesh(edgeGeo, bladeMat);
            edge.position.set(baseX + 0.14, baseY + 0.7, baseZ);
            edge.rotation.z = -0.3;
            this.weaponMesh.add(edge);

            // Pommel
            const pommelGeo = new THREE.SphereGeometry(0.05, 6, 6);
            const pommel = new THREE.Mesh(pommelGeo, pommelMat);
            pommel.position.set(baseX - 0.14, baseY - 0.3, baseZ);
            this.weaponMesh.add(pommel);
        } else if (weaponType === 'mace' || this.weapon === 'iron_mace') {
            // Mace handle
            const handleGeo = new THREE.CylinderGeometry(0.035, 0.04, 1.0, 6);
            const handle = new THREE.Mesh(handleGeo, handleMat);
            handle.position.set(baseX, baseY + 0.15, baseZ);
            handle.rotation.z = -0.3;
            this.weaponMesh.add(handle);

            // Mace head (spiked sphere)
            const maceHeadGeo = new THREE.DodecahedronGeometry(0.16, 0);
            const maceHead = new THREE.Mesh(maceHeadGeo, bladeMat);
            maceHead.position.set(baseX + 0.06, baseY + 0.65, baseZ);
            this.weaponMesh.add(maceHead);

            // Spikes on mace head
            const spikeGeo = new THREE.ConeGeometry(0.03, 0.1, 4);
            for (let i = 0; i < 6; i++) {
                const angle = (i / 6) * Math.PI * 2;
                const spike = new THREE.Mesh(spikeGeo, bladeMat);
                spike.position.set(
                    baseX + 0.06 + Math.cos(angle) * 0.16,
                    baseY + 0.65 + Math.sin(angle) * 0.1,
                    baseZ + Math.sin(angle + 1) * 0.1
                );
                spike.lookAt(new THREE.Vector3(baseX + 0.06, baseY + 0.65, baseZ));
                this.weaponMesh.add(spike);
            }

            // Pommel
            const pommelGeo = new THREE.SphereGeometry(0.05, 6, 6);
            const pommel = new THREE.Mesh(pommelGeo, pommelMat);
            pommel.position.set(baseX - 0.12, baseY - 0.3, baseZ);
            this.weaponMesh.add(pommel);
        } else {
            // Default: Sword
            // Handle (wrapped grip)
            const handleGeo = new THREE.CylinderGeometry(0.03, 0.035, 0.4, 6);
            const handle = new THREE.Mesh(handleGeo, handleMat);
            handle.position.set(baseX - 0.06, baseY, baseZ);
            handle.rotation.z = -0.3;
            this.weaponMesh.add(handle);

            // Handle wrap detail (small rings)
            for (let i = 0; i < 4; i++) {
                const wrapGeo = new THREE.TorusGeometry(0.04, 0.008, 4, 8);
                const wrapMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0a, roughness: 0.8 });
                const wrap = new THREE.Mesh(wrapGeo, wrapMat);
                wrap.position.set(baseX - 0.06 + (i - 1.5) * 0.015, baseY - 0.08 + i * 0.06, baseZ);
                wrap.rotation.y = Math.PI / 2;
                this.weaponMesh.add(wrap);
            }

            // Cross guard
            const guardGeo = new THREE.BoxGeometry(0.3, 0.06, 0.06);
            const guard = new THREE.Mesh(guardGeo, guardMat);
            guard.position.set(baseX + 0.02, baseY + 0.2, baseZ);
            guard.rotation.z = -0.3;
            this.weaponMesh.add(guard);

            // Guard end spheres
            for (const side of [-1, 1]) {
                const guardEndGeo = new THREE.SphereGeometry(0.035, 5, 5);
                const guardEnd = new THREE.Mesh(guardEndGeo, guardMat);
                guardEnd.position.set(
                    baseX + 0.02 + side * 0.15 * Math.cos(-0.3),
                    baseY + 0.2 + side * 0.15 * Math.sin(-0.3),
                    baseZ
                );
                this.weaponMesh.add(guardEnd);
            }

            // Blade (main)
            const bladeGeo = new THREE.BoxGeometry(0.08, 0.9, 0.03);
            const blade = new THREE.Mesh(bladeGeo, bladeMat);
            blade.position.set(baseX + 0.16, baseY + 0.65, baseZ);
            blade.rotation.z = -0.3;
            blade.castShadow = true;
            this.weaponMesh.add(blade);

            // Blade edge (thinner, brighter strip down center)
            const edgeMat = new THREE.MeshStandardMaterial({
                color: 0xddddee,
                metalness: 0.9,
                roughness: 0.1,
            });
            const edgeGeo = new THREE.BoxGeometry(0.02, 0.88, 0.035);
            const edge = new THREE.Mesh(edgeGeo, edgeMat);
            edge.position.set(baseX + 0.16, baseY + 0.65, baseZ);
            edge.rotation.z = -0.3;
            this.weaponMesh.add(edge);

            // Blade tip (pointed)
            const tipGeo = new THREE.ConeGeometry(0.04, 0.15, 4);
            const tip = new THREE.Mesh(tipGeo, bladeMat);
            tip.position.set(baseX + 0.28, baseY + 1.08, baseZ);
            tip.rotation.z = -0.3;
            this.weaponMesh.add(tip);

            // Pommel
            const pommelGeo = new THREE.SphereGeometry(0.05, 6, 6);
            const pommel = new THREE.Mesh(pommelGeo, pommelMat);
            pommel.position.set(baseX - 0.14, baseY - 0.15, baseZ);
            this.weaponMesh.add(pommel);

            // Pommel gem (red glowing)
            const gemGeo = new THREE.SphereGeometry(0.025, 6, 6);
            const gemMat = new THREE.MeshStandardMaterial({
                color: 0xff0022,
                emissive: 0xff0022,
                emissiveIntensity: 0.8,
                roughness: 0.1,
                metalness: 0.2,
            });
            const gem = new THREE.Mesh(gemGeo, gemMat);
            gem.position.set(baseX - 0.14, baseY - 0.15, baseZ - 0.04);
            this.weaponMesh.add(gem);
        }
    }

    update(dt, keys, mouseButtons, enemies, buildings) {
        if (this.dead) return;

        // Blood drain
        this.blood -= CONFIG.PLAYER_BLOOD_DRAIN_RATE * dt;
        if (this.blood <= 0) {
            this.blood = 0;
            this.health -= 2 * dt; // Starving
        }

        // Sun damage
        if (this.inSunlight) {
            this.sunDamageTimer += dt;
            if (this.sunDamageTimer >= 0.5) {
                this.sunDamageTimer = 0;
                this.takeDamage(CONFIG.SUN_DAMAGE * 0.5);
                this.engine.spawnParticleBurst(
                    this.mesh.position.clone().add(new THREE.Vector3(0, 2, 0)),
                    0xffaa00, 5, 2, 0.5
                );
            }
        }

        // Invulnerability timer
        if (this.invulnTimer > 0) this.invulnTimer -= dt;

        // Blood rage
        if (this.bloodRageActive) {
            this.bloodRageTimer -= dt;
            if (this.bloodRageTimer <= 0) {
                this.bloodRageActive = false;
            }
        }

        // Cooldowns
        if (this.attackCooldown > 0) this.attackCooldown -= dt;
        if (this.dashCooldown > 0) this.dashCooldown -= dt;
        for (const key in this.abilityCooldowns) {
            if (this.abilityCooldowns[key] > 0) this.abilityCooldowns[key] -= dt;
        }

        // Death check
        if (this.health <= 0) {
            this.die();
            return;
        }

        // Movement
        this.handleMovement(dt, keys);

        // Dash
        if (this.isDashing) {
            this.dashTimer -= dt;
            if (this.dashTimer <= 0) {
                this.isDashing = false;
            } else {
                this.position.add(this.dashDirection.clone().multiplyScalar(CONFIG.PLAYER_DASH_SPEED * dt));
            }
        }

        // Attack animation
        if (this.isAttacking) {
            this.attackTimer -= dt;
            this.weaponMesh.rotation.y = Math.sin(this.attackTimer * 20) * 1.5;
            if (this.attackTimer <= 0) {
                this.isAttacking = false;
                this.weaponMesh.rotation.y = 0;
            }
        }

        // Update mesh position
        this.mesh.position.copy(this.position);
        const groundH = this.world.getGroundHeight(this.position.x, this.position.z);
        this.mesh.position.y = groundH;

        // Update facing direction based on mouse
        if (this.engine.mouseWorld) {
            const dir = new THREE.Vector3(
                this.engine.mouseWorld.x - this.position.x,
                0,
                this.engine.mouseWorld.z - this.position.z
            );
            if (dir.length() > 0.1) {
                this.facing.copy(dir.normalize());
                this.mesh.rotation.y = Math.atan2(this.facing.x, this.facing.z);
            }
        }

        // =====================
        // DETAILED ANIMATIONS
        // =====================
        this._animTime += dt;
        const now = this._animTime;
        const speed = this.velocity.length();
        const isMoving = speed > 0.5;

        // --- WALKING / LEG ANIMATION ---
        if (isMoving) {
            this._walkCycle += dt * 8;
            const legSwing = Math.sin(this._walkCycle) * 0.5;
            const kneeAngle = Math.max(0, Math.sin(this._walkCycle)) * 0.4;
            const kneeAngleBack = Math.max(0, Math.sin(this._walkCycle + Math.PI)) * 0.4;

            // Left leg
            this._leftLegGroup.rotation.x = legSwing;
            this._leftLowerLegGroup.rotation.x = kneeAngle;

            // Right leg (opposite phase)
            this._rightLegGroup.rotation.x = -legSwing;
            this._rightLowerLegGroup.rotation.x = kneeAngleBack;

            // Arm swing (opposite to legs)
            if (!this.isAttacking) {
                this._leftArmGroup.rotation.x = -legSwing * 0.6;
                this._rightArmGroup.rotation.x = legSwing * 0.6;
                this._leftForearmGroup.rotation.x = Math.abs(legSwing) * 0.3;
                this._rightForearmGroup.rotation.x = Math.abs(legSwing) * 0.3;
            }

            // Body bob
            this.bodyGroup.position.y = Math.abs(Math.sin(this._walkCycle * 2)) * 0.03;

            // Head slight bob
            this.headGroup.position.y = 2.15 + Math.abs(Math.sin(this._walkCycle * 2)) * 0.02;
        } else {
            // Return to idle pose smoothly
            this._walkCycle = 0;
            this._leftLegGroup.rotation.x *= 0.85;
            this._rightLegGroup.rotation.x *= 0.85;
            this._leftLowerLegGroup.rotation.x *= 0.85;
            this._rightLowerLegGroup.rotation.x *= 0.85;

            if (!this.isAttacking) {
                this._leftArmGroup.rotation.x *= 0.85;
                this._rightArmGroup.rotation.x *= 0.85;
                this._leftForearmGroup.rotation.x *= 0.85;
                this._rightForearmGroup.rotation.x *= 0.85;
            }

            this.bodyGroup.position.y *= 0.9;
            this.headGroup.position.y = 2.15;
        }

        // --- IDLE BREATHING ---
        this._breathCycle += dt * 1.5;
        const breathScale = 1 + Math.sin(this._breathCycle) * 0.015;
        if (this._chestMesh) {
            this._chestMesh.scale.set(breathScale, 1, breathScale);
        }

        // --- ATTACK ANIMATION ---
        if (this.isAttacking) {
            const attackProgress = 1 - (this.attackTimer / 0.3);
            // Right arm swings forward
            const swingAngle = Math.sin(attackProgress * Math.PI) * 1.2;
            this._rightArmGroup.rotation.x = -swingAngle;
            this._rightForearmGroup.rotation.x = swingAngle * 0.5;

            // Body leans forward during attack
            this.bodyGroup.rotation.x = -Math.sin(attackProgress * Math.PI) * 0.15;

            // Head follows body lean
            this.headGroup.rotation.x = -Math.sin(attackProgress * Math.PI) * 0.1;
        } else {
            this.bodyGroup.rotation.x *= 0.85;
            this.headGroup.rotation.x *= 0.85;
        }

        // --- CAPE ANIMATION (multi-segment) ---
        if (this._capeSegments && this._capeSegments.length > 0) {
            for (let i = 0; i < this._capeSegments.length; i++) {
                const seg = this._capeSegments[i];
                const t = i / this._capeSegments.length;
                const baseAngle = 0.15;

                // Wind / idle sway
                const idleSway = Math.sin(now * 2 + i * 0.5) * 0.06 * (1 + t);

                // Movement billowing
                let moveBillow = 0;
                if (isMoving) {
                    moveBillow = 0.2 + t * 0.4;
                }

                // Dash: cape streams back dramatically
                if (this.isDashing) {
                    moveBillow = 0.4 + t * 0.8;
                }

                // Attack: cape flies back
                if (this.isAttacking) {
                    moveBillow += 0.15 + t * 0.3;
                }

                seg.rotation.x = baseAngle + idleSway + moveBillow;

                // Lateral wave motion
                seg.rotation.z = Math.sin(now * 1.5 + i * 0.8) * 0.04 * (1 + t * 2);
            }
        }

        // --- DASH ANIMATION ---
        if (this.isDashing) {
            // Body tilts forward
            this.bodyGroup.rotation.x = -0.3;
            this.headGroup.rotation.x = -0.2;

            // Legs stream back
            this._leftLegGroup.rotation.x = 0.5;
            this._rightLegGroup.rotation.x = 0.5;

            // Arms stream back
            this._leftArmGroup.rotation.x = 0.4;
            this._rightArmGroup.rotation.x = 0.4;

            // Dash trail particles
            this._dashTrailTimer += dt;
            if (this._dashTrailTimer > 0.03) {
                this._dashTrailTimer = 0;
                const trailPos = this.mesh.position.clone();
                trailPos.y += 1;
                trailPos.x += (Math.random() - 0.5) * 0.5;
                trailPos.z += (Math.random() - 0.5) * 0.5;
                this.engine.spawnParticle(trailPos, 0x6600aa, null, 0.3, 0.15);
            }
        }

        // --- DAMAGE FLASH ---
        if (this._damageFlashTimer > 0) {
            this._damageFlashTimer -= dt;
            const flashIntensity = this._damageFlashTimer > 0 ? 0.6 : 0;
            for (const mat of this._bodyMaterials) {
                if (mat.emissive) {
                    mat.emissive.setHex(flashIntensity > 0 ? 0xff0000 : 0x000000);
                    mat.emissiveIntensity = flashIntensity;
                }
            }
        }

        // --- HAIR ANIMATION ---
        if (this._hairSegments) {
            for (let i = 0; i < this._hairSegments.length; i++) {
                const seg = this._hairSegments[i];
                const baseRot = 0.3 + i * 0.1;
                const sway = Math.sin(now * 2 + i * 0.7) * 0.08;
                let movePush = 0;
                if (isMoving) movePush = 0.1 + i * 0.04;
                if (this.isDashing) movePush = 0.2 + i * 0.08;
                seg.rotation.x = baseRot + sway + movePush;
            }
        }

        // --- EYE GLOW PULSATION ---
        if (this._leftEye && this._rightEye) {
            const glowIntensity = 1.5 + Math.sin(now * 3) * 0.5;
            this._leftEye.material.emissiveIntensity = glowIntensity;
            this._rightEye.material.emissiveIntensity = glowIntensity;

            // Blood rage: eyes glow brighter
            if (this.bloodRageActive) {
                this._leftEye.material.emissiveIntensity = 4.0;
                this._rightEye.material.emissiveIntensity = 4.0;
                if (this._eyeLight) this._eyeLight.intensity = 1.0;
            } else {
                if (this._eyeLight) this._eyeLight.intensity = 0.3;
            }
        }

        // --- BLOOD RAGE VISUAL ---
        if (this.bloodRageActive) {
            // Red aura pulsation on body
            const ragePulse = 0.15 + Math.sin(now * 6) * 0.1;
            for (const mat of this._bodyMaterials) {
                if (mat.emissive) {
                    mat.emissive.setHex(0xff0022);
                    mat.emissiveIntensity = ragePulse;
                }
            }
        }

        // Update player light
        this.engine.playerLight.position.copy(this.mesh.position);
        this.engine.playerLight.position.y += 2;

        // Update gear score
        this.updateGearScore();

        // Check nearby stations
        this.checkNearbyStations(buildings);
    }

    handleMovement(dt, keys) {
        if (this.isDashing) return;

        const moveDir = new THREE.Vector3();
        if (keys['w'] || keys['arrowup']) moveDir.z -= 1;
        if (keys['s'] || keys['arrowdown']) moveDir.z += 1;
        if (keys['a'] || keys['arrowleft']) moveDir.x -= 1;
        if (keys['d'] || keys['arrowright']) moveDir.x += 1;

        // Adjust for isometric camera rotation
        const cameraAngle = Math.PI / 4; // 45 degrees
        const rotatedDir = new THREE.Vector3(
            moveDir.x * Math.cos(cameraAngle) - moveDir.z * Math.sin(cameraAngle),
            0,
            moveDir.x * Math.sin(cameraAngle) + moveDir.z * Math.cos(cameraAngle)
        );

        if (rotatedDir.length() > 0) {
            rotatedDir.normalize();
            this.velocity.lerp(rotatedDir.multiplyScalar(this.speed), 0.15);
        } else {
            this.velocity.lerp(new THREE.Vector3(), 0.2);
        }

        this.position.add(this.velocity.clone().multiplyScalar(dt));
    }

    attack(enemies) {
        if (this.attackCooldown > 0 || this.isAttacking || this.dead) return;

        const w = WEAPONS[this.weapon];
        this.attackCooldown = w.speed;
        this.isAttacking = true;
        this.attackTimer = 0.3;

        // Play sound
        if (window.audio) audio.playSwing();

        // Check for resource gathering first
        const resource = this.world.getResourceAt(this.position.x, this.position.z, w.range + 1);
        if (resource) {
            const forward = this.facing.clone().multiplyScalar(w.range);
            const attackPos = this.position.clone().add(forward);
            const distToResource = Math.sqrt(
                (resource.x - attackPos.x) ** 2 + (resource.z - attackPos.z) ** 2
            );
            if (distToResource < 3) {
                const result = this.world.hitResource(resource, 1);
                if (result) {
                    this.addResource(result.resource, result.amount);
                    if (window.audio) audio.playHit();
                }
                this.engine.spawnParticleBurst(
                    new THREE.Vector3(resource.x, 1, resource.z),
                    0x886644, 5, 2
                );
            }
        }

        // Check for enemy hits
        let damage = w.damage;
        if (this.bloodRageActive) damage *= 2;
        if (this.armor && ARMOR[this.armor]) {
            // Armor doesn't boost damage but let's keep this simple
        }

        for (const enemy of enemies) {
            if (enemy.dead) continue;
            const dist = this.position.distanceTo(enemy.mesh.position);
            if (dist > w.range + 1) continue;

            // Check if enemy is in front of player
            const toEnemy = enemy.mesh.position.clone().sub(this.position).normalize();
            const dot = toEnemy.dot(this.facing);
            if (dot < 0.3) continue; // roughly 120 degree arc

            enemy.takeDamage(damage, this.position);
            this.engine.spawnDamageNumber(enemy.mesh.position.clone(), damage);
            if (window.audio) audio.playHit();

            // Blood drain effect
            if (!enemy.dead) {
                this.engine.spawnParticleBurst(enemy.mesh.position.clone(), 0xff0000, 4, 2);
            }

            if (enemy.dead) {
                this.onEnemyKill(enemy);
            }
        }
    }

    secondaryAttack(enemies) {
        // Heavy attack - slower but more damage and area
        if (this.attackCooldown > 0 || this.isAttacking || this.dead) return;

        const w = WEAPONS[this.weapon];
        this.attackCooldown = w.speed * 1.5;
        this.isAttacking = true;
        this.attackTimer = 0.5;

        if (window.audio) audio.playSwing();

        let damage = w.damage * 1.8;
        if (this.bloodRageActive) damage *= 2;

        for (const enemy of enemies) {
            if (enemy.dead) continue;
            const dist = this.position.distanceTo(enemy.mesh.position);
            if (dist > w.range + 2) continue;

            // Wider arc for secondary
            const toEnemy = enemy.mesh.position.clone().sub(this.position).normalize();
            const dot = toEnemy.dot(this.facing);
            if (dot < -0.2) continue;

            enemy.takeDamage(damage, this.position);
            this.engine.spawnDamageNumber(enemy.mesh.position.clone(), damage, '#ff8800');

            // Knockback
            const kb = toEnemy.multiplyScalar(3);
            enemy.mesh.position.add(kb);

            if (window.audio) audio.playHit();

            if (enemy.dead) {
                this.onEnemyKill(enemy);
            }
        }

        // Area effect particles
        this.engine.spawnParticleBurst(
            this.position.clone().add(this.facing.clone().multiplyScalar(2)),
            0xff4400, 8, 4
        );
    }

    dash(keys) {
        if (this.dashCooldown > 0 || this.isDashing || this.dead) return;

        this.isDashing = true;
        this.dashTimer = CONFIG.PLAYER_DASH_DURATION;
        this.dashCooldown = CONFIG.PLAYER_DASH_COOLDOWN;
        this.invulnTimer = CONFIG.PLAYER_DASH_DURATION;

        // Dash in movement direction or facing direction
        const moveDir = new THREE.Vector3();
        if (keys['w']) moveDir.z -= 1;
        if (keys['s']) moveDir.z += 1;
        if (keys['a']) moveDir.x -= 1;
        if (keys['d']) moveDir.x += 1;

        if (moveDir.length() > 0) {
            const cameraAngle = Math.PI / 4;
            this.dashDirection = new THREE.Vector3(
                moveDir.x * Math.cos(cameraAngle) - moveDir.z * Math.sin(cameraAngle),
                0,
                moveDir.x * Math.sin(cameraAngle) + moveDir.z * Math.cos(cameraAngle)
            ).normalize();
        } else {
            this.dashDirection = this.facing.clone();
        }

        // Dash particles
        this.engine.spawnParticleBurst(this.position.clone(), 0x6600aa, 10, 5);
        if (window.audio) audio.playDash();
    }

    useAbility(abilityId, enemies) {
        if (this.dead) return;
        const ability = ABILITIES[abilityId];
        if (!ability || !this.unlockedAbilities.has(abilityId)) return;
        if (this.abilityCooldowns[abilityId] > 0) return;
        if (this.blood < ability.bloodCost) return;

        this.blood -= ability.bloodCost;
        this.abilityCooldowns[abilityId] = ability.cooldown;

        if (window.audio) audio.playAbility();

        if (abilityId === 'blood_bolt' || abilityId === 'crimson_beam') {
            // Projectile ability
            const dir = this.facing.clone();
            const startPos = this.position.clone().add(dir.clone().multiplyScalar(1.5));
            let damage = ability.damage;
            if (this.bloodRageActive) damage *= 2;
            this.engine.spawnProjectile(
                startPos, dir, ability.speed, damage,
                ability.color, ability.range, 'player',
                abilityId === 'crimson_beam'
            );
        } else if (abilityId === 'shadow_dash') {
            // Teleport forward and damage
            const dir = this.facing.clone();
            const startPos = this.position.clone();
            this.position.add(dir.multiplyScalar(ability.range));
            let damage = ability.damage;
            if (this.bloodRageActive) damage *= 2;

            // Damage enemies in path
            for (const enemy of enemies) {
                if (enemy.dead) continue;
                const toEnemy = enemy.mesh.position.clone().sub(startPos);
                const dot = toEnemy.dot(this.facing);
                if (dot < 0 || dot > ability.range) continue;
                const cross = toEnemy.clone().cross(this.facing).length();
                if (cross < 3) {
                    enemy.takeDamage(damage, this.position);
                    this.engine.spawnDamageNumber(enemy.mesh.position.clone(), damage, '#9900ff');
                    if (enemy.dead) this.onEnemyKill(enemy);
                }
            }

            // Trail effect
            for (let i = 0; i < 15; i++) {
                const t = i / 15;
                const pos = startPos.clone().lerp(this.position, t);
                this.engine.spawnParticle(pos, ability.color, null, 0.5);
            }
        } else if (abilityId === 'bat_swarm') {
            // AOE around player
            let damage = ability.damage;
            if (this.bloodRageActive) damage *= 2;
            for (const enemy of enemies) {
                if (enemy.dead) continue;
                const dist = this.position.distanceTo(enemy.mesh.position);
                if (dist < ability.range) {
                    enemy.takeDamage(damage, this.position);
                    this.engine.spawnDamageNumber(enemy.mesh.position.clone(), damage, '#880088');
                    if (enemy.dead) this.onEnemyKill(enemy);
                }
            }
            // Bat particles
            for (let i = 0; i < 30; i++) {
                const angle = (i / 30) * Math.PI * 2;
                const r = Math.random() * ability.range;
                const pos = this.position.clone().add(new THREE.Vector3(
                    Math.cos(angle) * r, 1 + Math.random() * 2, Math.sin(angle) * r
                ));
                this.engine.spawnParticle(pos, ability.color,
                    new THREE.Vector3(Math.cos(angle) * 5, Math.random() * 3, Math.sin(angle) * 5),
                    0.8, 0.2
                );
            }
        } else if (abilityId === 'blood_rage') {
            this.bloodRageActive = true;
            this.bloodRageTimer = ability.duration;
            // Visual effect
            this.engine.spawnParticleBurst(this.position.clone(), 0xff0044, 20, 5, 1);
        }
    }

    onEnemyKill(enemy) {
        // Gain blood
        this.blood = Math.min(this.maxBlood, this.blood + enemy.bloodReward);
        // Gain blood essence
        this.addResource('blood_essence', enemy.essenceReward);
        // XP
        this.xp += enemy.xpReward;
        if (this.xp >= this.xpToLevel) {
            this.levelUp();
        }
        // Drops
        if (Math.random() < 0.3) {
            const drops = ['bone', 'cloth', 'leather'];
            this.addResource(drops[Math.floor(Math.random() * drops.length)], 1);
        }
        // V Blood boss check
        if (enemy.isBoss) {
            this.unlockAbility(enemy.bossData.reward);
        }
    }

    levelUp() {
        this.level++;
        this.xp -= this.xpToLevel;
        this.xpToLevel = Math.floor(this.xpToLevel * 1.5);
        this.maxHealth += 10;
        this.health = this.maxHealth;
        this.maxBlood += 5;
        this.engine.spawnParticleBurst(this.position.clone(), 0xffaa00, 20, 5, 1);
        if (window.audio) audio.playLevelUp();
        if (window.ui) ui.showMessage(`Level Up! Now level ${this.level}`);
    }

    unlockAbility(abilityId) {
        if (!ABILITIES[abilityId]) return;
        this.unlockedAbilities.add(abilityId);
        ABILITIES[abilityId].unlocked = true;
        if (window.ui) ui.showMessage(`New Ability: ${ABILITIES[abilityId].name}!`);
        if (window.audio) audio.playLevelUp();
    }

    takeDamage(damage) {
        if (this.invulnTimer > 0 || this.dead) return;

        // Armor reduction
        let reduction = 0;
        if (this.armor && ARMOR[this.armor]) {
            reduction = ARMOR[this.armor].defense;
        }
        const finalDamage = Math.max(1, damage - reduction);
        this.health -= finalDamage;
        this.invulnTimer = 0.2;

        // Trigger damage flash
        this._damageFlashTimer = 0.25;

        // Recoil animation - body leans back
        if (this.bodyGroup) {
            this.bodyGroup.rotation.x = 0.2;
        }

        this.engine.spawnDamageNumber(this.mesh.position.clone(), finalDamage, '#ff0000');
        this.engine.spawnParticleBurst(this.mesh.position.clone(), 0xff0000, 4, 2, 0.5);
        if (window.audio) audio.playPlayerHurt();

        if (this.health <= 0) {
            this.die();
        }
    }

    die() {
        this.dead = true;
        this.health = 0;
        if (window.audio) audio.playDeath();
        if (window.ui) ui.showDeathScreen();
    }

    respawn(buildings) {
        // Find coffin
        let spawnPos = new THREE.Vector3(0, 0, 0);
        if (buildings) {
            for (const b of buildings) {
                if (b.type === 'coffin') {
                    spawnPos = new THREE.Vector3(b.x, 0, b.z);
                    break;
                }
            }
        }
        this.position.copy(spawnPos);
        this.health = this.maxHealth * 0.5;
        this.blood = this.maxBlood * 0.3;
        this.dead = false;
        this.invulnTimer = 3;
        if (window.ui) ui.hideDeathScreen();
    }

    addResource(type, amount) {
        if (this.resources[type] !== undefined) {
            this.resources[type] += amount;
            if (window.ui) ui.flashResource(type);
        }
    }

    updateGearScore() {
        let score = 0;
        if (this.weapon && WEAPONS[this.weapon]) {
            score += WEAPONS[this.weapon].gearScore;
        }
        if (this.armor && ARMOR[this.armor]) {
            score += ARMOR[this.armor].gearScore;
        }
        this.gearScore = score;
    }

    checkNearbyStations(buildings) {
        this.nearStation = null;
        if (!buildings) return;
        for (const b of buildings) {
            if (b.stationType) {
                const dist = Math.sqrt(
                    (b.x - this.position.x) ** 2 + (b.z - this.position.z) ** 2
                );
                if (dist < 4) {
                    this.nearStation = b.stationType;
                    break;
                }
            }
        }
    }

    getSaveData() {
        return {
            position: { x: this.position.x, y: this.position.y, z: this.position.z },
            health: this.health,
            maxHealth: this.maxHealth,
            blood: this.blood,
            maxBlood: this.maxBlood,
            level: this.level,
            xp: this.xp,
            xpToLevel: this.xpToLevel,
            weapon: this.weapon,
            armor: this.armor,
            resources: { ...this.resources },
            unlockedAbilities: [...this.unlockedAbilities],
            inventory: [...this.inventory],
        };
    }

    loadSaveData(data) {
        this.position.set(data.position.x, data.position.y, data.position.z);
        this.health = data.health;
        this.maxHealth = data.maxHealth;
        this.blood = data.blood;
        this.maxBlood = data.maxBlood;
        this.level = data.level;
        this.xp = data.xp;
        this.xpToLevel = data.xpToLevel;
        this.weapon = data.weapon;
        this.armor = data.armor;
        this.resources = data.resources;
        this.unlockedAbilities = new Set(data.unlockedAbilities);
        this.inventory = data.inventory || [];
        this.updateWeaponMesh();

        // Restore ability unlock state
        for (const id of this.unlockedAbilities) {
            if (ABILITIES[id]) ABILITIES[id].unlocked = true;
        }
    }
}
