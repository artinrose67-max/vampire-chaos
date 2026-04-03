// world.js - Terrain generation, biomes, resource nodes, trees/rocks

class World {
    constructor(engine) {
        this.engine = engine;
        this.chunks = new Map();
        this.resourceNodes = [];
        this.villages = [];
        this.loadedChunks = new Set();
        this.seed = Math.random() * 10000;

        // Shared geometry cache for performance
        this._geoCache = {};
        this._matCache = {};
    }

    // ---- Geometry / material helpers (cached for instancing-like perf) ----

    _getCachedGeo(key, factory) {
        if (!this._geoCache[key]) this._geoCache[key] = factory();
        return this._geoCache[key];
    }

    _getCachedMat(key, factory) {
        if (!this._matCache[key]) this._matCache[key] = factory();
        return this._matCache[key];
    }

    // Simple noise function
    noise(x, z) {
        const n = Math.sin(x * 0.1 + this.seed) * Math.cos(z * 0.1 + this.seed * 0.7) +
                  Math.sin(x * 0.05 + z * 0.03) * 0.5 +
                  Math.sin(x * 0.02 - z * 0.04 + this.seed * 0.3) * 0.25;
        return n;
    }

    fbm(x, z, octaves) {
        let value = 0;
        let amplitude = 1;
        let frequency = 1;
        let maxVal = 0;
        for (let i = 0; i < octaves; i++) {
            value += this.noise(x * frequency, z * frequency) * amplitude;
            maxVal += amplitude;
            amplitude *= 0.5;
            frequency *= 2;
        }
        return value / maxVal;
    }

    getBiome(x, z) {
        const dist = Math.sqrt(x * x + z * z);
        // Use angle and distance for biome placement
        const angle = Math.atan2(z, x);

        if (dist < BIOMES.FARBANE_WOODS.maxDist) return BIOMES.FARBANE_WOODS;
        if (dist < BIOMES.DUNLEY_FARMLANDS.maxDist) {
            if (angle > 0 && angle < Math.PI) return BIOMES.DUNLEY_FARMLANDS;
            return BIOMES.CURSED_FOREST;
        }
        return BIOMES.SILVERLIGHT_HILLS;
    }

    getGroundHeight(x, z) {
        return this.fbm(x, z, 3) * 1.5;
    }

    generateChunk(cx, cz) {
        const key = `${cx},${cz}`;
        if (this.chunks.has(key)) return;

        const chunkSize = CONFIG.CHUNK_SIZE;
        const tileSize = CONFIG.TILE_SIZE;

        // Ground plane for this chunk
        const worldX = cx * chunkSize;
        const worldZ = cz * chunkSize;
        const biome = this.getBiome(worldX + chunkSize / 2, worldZ + chunkSize / 2);

        // Create high-res ground mesh (16x16 subdivisions)
        const subdivisions = 16;
        const groundGeo = new THREE.PlaneGeometry(chunkSize, chunkSize, subdivisions, subdivisions);
        groundGeo.rotateX(-Math.PI / 2);

        // Vary vertex heights and colors with multi-layer noise
        const positions = groundGeo.attributes.position;
        const colors = new Float32Array(positions.count * 3);
        const baseColor = new THREE.Color(biome.groundColor);

        for (let i = 0; i < positions.count; i++) {
            const vx = positions.getX(i) + worldX;
            const vz = positions.getZ(i) + worldZ;
            const h = this.getGroundHeight(vx, vz);
            positions.setY(i, h);

            // Multi-layer color variation for natural terrain
            const n1 = this.noise(vx * 0.5, vz * 0.5) * 0.12;
            const n2 = this.noise(vx * 1.2, vz * 0.8) * 0.06;
            const n3 = this.noise(vx * 0.15, vz * 0.25) * 0.08;
            const variation = n1 + n2 + n3;

            // Dirt path darkening using a separate noise channel
            const pathNoise = this.noise(vx * 0.3 + 500, vz * 0.3 + 500);
            const isPath = Math.abs(pathNoise) < 0.08;

            const c = baseColor.clone();
            if (isPath) {
                // Darker dirt path
                c.r = c.r * 0.6 + 0.15;
                c.g = c.g * 0.5 + 0.08;
                c.b = c.b * 0.4 + 0.04;
            } else {
                c.r = Math.max(0, Math.min(1, c.r + variation));
                c.g = Math.max(0, Math.min(1, c.g + variation));
                c.b = Math.max(0, Math.min(1, c.b + variation * 0.5));
            }

            // Biome-specific tinting
            if (biome === BIOMES.FARBANE_WOODS) {
                // Slight green boost in dips (moss)
                if (h < 0.3) { c.g = Math.min(1, c.g + 0.05); }
            } else if (biome === BIOMES.CURSED_FOREST) {
                // Purple undertone
                c.r = Math.min(1, c.r + 0.02);
                c.b = Math.min(1, c.b + 0.03);
            } else if (biome === BIOMES.DUNLEY_FARMLANDS) {
                // Golden warmth
                c.r = Math.min(1, c.r + 0.04);
                c.g = Math.min(1, c.g + 0.02);
            } else if (biome === BIOMES.SILVERLIGHT_HILLS) {
                // Cool gray
                const gray = (c.r + c.g + c.b) / 3;
                c.r = c.r * 0.7 + gray * 0.3;
                c.g = c.g * 0.7 + gray * 0.3;
                c.b = c.b * 0.7 + gray * 0.3 + 0.03;
            }

            colors[i * 3] = c.r;
            colors[i * 3 + 1] = c.g;
            colors[i * 3 + 2] = c.b;
        }

        groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        groundGeo.computeVertexNormals();

        const groundMat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.9,
            metalness: 0.0,
        });
        const ground = new THREE.Mesh(groundGeo, groundMat);
        ground.position.set(worldX, 0, worldZ);
        ground.receiveShadow = true;
        this.engine.scene.add(ground);

        const chunkData = {
            ground,
            objects: [],
            biome,
        };

        // Seeded RNG for this chunk
        const rng = this.seededRandom(cx * 1000 + cz);

        // ---- Water puddles in low areas ----
        this._spawnWaterPuddles(worldX, worldZ, chunkSize, chunkData, rng);

        // ---- Grass patches (Farbane & Farmland) ----
        if (biome === BIOMES.FARBANE_WOODS || biome === BIOMES.DUNLEY_FARMLANDS) {
            this._spawnGrassPatches(worldX, worldZ, chunkSize, biome, chunkData, rng);
        }

        // Spawn trees
        const treeCount = Math.floor(biome.treeDensity * chunkSize * chunkSize / (tileSize * tileSize));
        for (let i = 0; i < treeCount; i++) {
            const rx = worldX + (rng() - 0.5) * chunkSize;
            const rz = worldZ + (rng() - 0.5) * chunkSize;
            // Don't place too close to origin (player start)
            if (Math.abs(rx) < 15 && Math.abs(rz) < 15) continue;
            this.spawnTree(rx, rz, biome, chunkData, rng);
        }

        // Spawn rocks
        const rockCount = Math.floor(biome.rockDensity * chunkSize * chunkSize / (tileSize * tileSize));
        for (let i = 0; i < rockCount; i++) {
            const rx = worldX + (rng() - 0.5) * chunkSize;
            const rz = worldZ + (rng() - 0.5) * chunkSize;
            if (Math.abs(rx) < 15 && Math.abs(rz) < 15) continue;
            this.spawnRock(rx, rz, biome, chunkData, rng);
        }

        // Iron ore in higher biomes
        if (biome !== BIOMES.FARBANE_WOODS) {
            const oreCount = Math.floor(rockCount * 0.3);
            for (let i = 0; i < oreCount; i++) {
                const rx = worldX + (rng() - 0.5) * chunkSize;
                const rz = worldZ + (rng() - 0.5) * chunkSize;
                this.spawnIronOre(rx, rz, chunkData, rng);
            }
        }

        // Bonus: bone piles in cursed forest, cloth/leather in farmlands
        if (biome === BIOMES.CURSED_FOREST) {
            const boneCount = Math.floor(rng() * 3);
            for (let i = 0; i < boneCount; i++) {
                const rx = worldX + (rng() - 0.5) * chunkSize;
                const rz = worldZ + (rng() - 0.5) * chunkSize;
                this.spawnResourceNode(rx, rz, 'bone_pile', chunkData, rng);
            }
        }
        if (biome === BIOMES.DUNLEY_FARMLANDS) {
            const clothCount = Math.floor(rng() * 2);
            for (let i = 0; i < clothCount; i++) {
                const rx = worldX + (rng() - 0.5) * chunkSize;
                const rz = worldZ + (rng() - 0.5) * chunkSize;
                this.spawnResourceNode(rx, rz, rng() > 0.5 ? 'cloth_rack' : 'leather_rack', chunkData, rng);
            }
        }

        // ---- Biome-specific environmental decorations ----
        this._spawnBiomeDecorations(worldX, worldZ, chunkSize, biome, chunkData, rng);

        this.chunks.set(key, chunkData);
    }

    // ======================== WATER PUDDLES ========================

    _spawnWaterPuddles(worldX, worldZ, chunkSize, chunkData, rng) {
        const count = Math.floor(rng() * 3);
        for (let i = 0; i < count; i++) {
            const px = worldX + (rng() - 0.5) * chunkSize;
            const pz = worldZ + (rng() - 0.5) * chunkSize;
            const h = this.getGroundHeight(px, pz);
            if (h > 0.4) continue; // only in low spots
            const size = 1.5 + rng() * 3;
            const geo = new THREE.CircleGeometry(size, 8);
            geo.rotateX(-Math.PI / 2);
            const mat = new THREE.MeshStandardMaterial({
                color: 0x2a4a6a,
                roughness: 0.15,
                metalness: 0.6,
                transparent: true,
                opacity: 0.7,
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(px, h + 0.05, pz);
            mesh.receiveShadow = true;
            this.engine.scene.add(mesh);
            chunkData.objects.push(mesh);
        }
    }

    // ======================== GRASS PATCHES ========================

    _spawnGrassPatches(worldX, worldZ, chunkSize, biome, chunkData, rng) {
        const patchCount = 8 + Math.floor(rng() * 12);
        const grassColor = biome === BIOMES.FARBANE_WOODS ? 0x3a7a2a : 0x6a8a3a;
        for (let i = 0; i < patchCount; i++) {
            const gx = worldX + (rng() - 0.5) * chunkSize;
            const gz = worldZ + (rng() - 0.5) * chunkSize;
            const h = this.getGroundHeight(gx, gz);

            const group = new THREE.Group();
            group.position.set(gx, h, gz);

            // 3-6 blades per patch
            const bladeCount = 3 + Math.floor(rng() * 4);
            for (let b = 0; b < bladeCount; b++) {
                const bw = 0.08 + rng() * 0.06;
                const bh = 0.3 + rng() * 0.5;
                const bladeGeo = new THREE.PlaneGeometry(bw, bh);
                const c = new THREE.Color(grassColor);
                c.r += (rng() - 0.5) * 0.08;
                c.g += (rng() - 0.5) * 0.1;
                const bladeMat = new THREE.MeshStandardMaterial({
                    color: c,
                    roughness: 0.9,
                    side: THREE.DoubleSide,
                });
                const blade = new THREE.Mesh(bladeGeo, bladeMat);
                blade.position.set((rng() - 0.5) * 0.6, bh * 0.5, (rng() - 0.5) * 0.6);
                blade.rotation.y = rng() * Math.PI;
                blade.rotation.x = (rng() - 0.5) * 0.3;
                group.add(blade);
            }

            this.engine.scene.add(group);
            chunkData.objects.push(group);
        }
    }

    // ======================== TREES ========================

    spawnTree(x, z, biome, chunkData, rng) {
        const h = this.getGroundHeight(x, z);
        const group = new THREE.Group();
        group.position.set(x, h, z);

        // Slight random lean
        group.rotation.x = (rng() - 0.5) * 0.06;
        group.rotation.z = (rng() - 0.5) * 0.06;

        if (biome === BIOMES.FARBANE_WOODS) {
            this._buildFarbaneTree(group, rng);
        } else if (biome === BIOMES.CURSED_FOREST) {
            this._buildCursedTree(group, rng);
        } else if (biome === BIOMES.DUNLEY_FARMLANDS) {
            this._buildFarmlandTree(group, rng);
        } else if (biome === BIOMES.SILVERLIGHT_HILLS) {
            this._buildPineTree(group, rng);
        } else {
            this._buildFarbaneTree(group, rng);
        }

        // Occasional fallen log near tree (5% chance)
        if (rng() < 0.05) {
            this._spawnFallenLog(x, z, h, chunkData, rng);
        }

        this.engine.scene.add(group);
        chunkData.objects.push(group);

        const node = {
            type: 'tree',
            mesh: group,
            x, z,
            health: RESOURCE_TYPES.tree.health,
            maxHealth: RESOURCE_TYPES.tree.health,
            resource: 'wood',
            amount: RESOURCE_TYPES.tree.amount,
            alive: true,
        };
        this.resourceNodes.push(node);
    }

    _buildFarbaneTree(group, rng) {
        const height = 4 + rng() * 4;
        // Tapered trunk
        const trunkGeo = new THREE.CylinderGeometry(0.15, 0.4, height, 7);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.95, metalness: 0 });
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = height / 2;
        trunk.castShadow = true;
        group.add(trunk);

        // Bark texture stripes via thin darker rings
        const ringGeo = new THREE.TorusGeometry(0.3, 0.04, 4, 8);
        const ringMat = new THREE.MeshStandardMaterial({ color: 0x3a2510, roughness: 1.0 });
        for (let r = 0; r < 3; r++) {
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.y = height * 0.2 + r * height * 0.25;
            ring.rotation.x = Math.PI / 2;
            group.add(ring);
        }

        // Multiple canopy layers (3-4 sections)
        const layers = 3 + Math.floor(rng() * 2);
        for (let l = 0; l < layers; l++) {
            const layerY = height * 0.6 + l * (height * 0.15);
            const layerRadius = (2.2 - l * 0.35) + rng() * 0.5;
            const layerHeight = 1.8 + rng() * 1.0;

            const leafGeo = rng() > 0.5
                ? new THREE.ConeGeometry(layerRadius, layerHeight, 7)
                : new THREE.SphereGeometry(layerRadius, 6, 5);

            const leafColor = new THREE.Color(0x1a5a14);
            leafColor.r += (rng() - 0.5) * 0.06;
            leafColor.g += (rng() - 0.5) * 0.12;
            leafColor.b += (rng() - 0.5) * 0.04;
            const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.85 });
            const leaf = new THREE.Mesh(leafGeo, leafMat);
            leaf.position.set((rng() - 0.5) * 0.4, layerY, (rng() - 0.5) * 0.4);
            leaf.castShadow = true;
            group.add(leaf);
        }
    }

    _buildCursedTree(group, rng) {
        const height = 5 + rng() * 5;
        const isDead = rng() < 0.3; // 30% bare/dead trees

        // Twisted trunk - slightly bent segments
        const segments = 3;
        let curY = 0;
        let curX = 0, curZ = 0;
        for (let s = 0; s < segments; s++) {
            const segH = height / segments;
            const topR = 0.35 - s * 0.08;
            const botR = 0.4 - s * 0.06;
            const segGeo = new THREE.CylinderGeometry(
                Math.max(0.06, topR), Math.max(0.1, botR), segH, 6
            );
            const segMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0a, roughness: 1.0 });
            const seg = new THREE.Mesh(segGeo, segMat);
            const offX = (rng() - 0.5) * 0.5;
            const offZ = (rng() - 0.5) * 0.5;
            seg.position.set(curX + offX * 0.5, curY + segH / 2, curZ + offZ * 0.5);
            seg.rotation.z = (rng() - 0.5) * 0.15;
            seg.rotation.x = (rng() - 0.5) * 0.15;
            seg.castShadow = true;
            group.add(seg);
            curY += segH;
            curX += offX;
            curZ += offZ;
        }

        // Dead branches (thin cylinders at angles)
        const branchCount = 2 + Math.floor(rng() * 4);
        for (let b = 0; b < branchCount; b++) {
            const bLen = 1.0 + rng() * 2.0;
            const bGeo = new THREE.CylinderGeometry(0.03, 0.06, bLen, 4);
            const bMat = new THREE.MeshStandardMaterial({ color: 0x1f0f05, roughness: 1.0 });
            const branch = new THREE.Mesh(bGeo, bMat);
            const bY = height * (0.3 + rng() * 0.5);
            branch.position.set((rng() - 0.5) * 0.8, bY, (rng() - 0.5) * 0.8);
            branch.rotation.z = (rng() - 0.5) * 1.2;
            branch.rotation.x = (rng() - 0.5) * 1.2;
            branch.castShadow = true;
            group.add(branch);
        }

        // Canopy (dark purple/black leaves) - skip if dead
        if (!isDead) {
            const layers = 2 + Math.floor(rng() * 2);
            for (let l = 0; l < layers; l++) {
                const lr = 1.8 + rng() * 1.0 - l * 0.3;
                const leafGeo = new THREE.SphereGeometry(lr, 5, 4);
                const leafColor = new THREE.Color(0x1a0a2a);
                leafColor.r += rng() * 0.05;
                leafColor.g += rng() * 0.03;
                leafColor.b += rng() * 0.08;
                const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.8 });
                const leaf = new THREE.Mesh(leafGeo, leafMat);
                leaf.position.set(
                    curX + (rng() - 0.5) * 0.6,
                    curY - 0.5 + l * 1.2,
                    curZ + (rng() - 0.5) * 0.6
                );
                leaf.castShadow = true;
                group.add(leaf);
            }
        }
    }

    _buildFarmlandTree(group, rng) {
        // Smaller orchard / fruit tree
        const height = 2.5 + rng() * 2.5;
        const trunkGeo = new THREE.CylinderGeometry(0.12, 0.25, height, 6);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9 });
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = height / 2;
        trunk.castShadow = true;
        group.add(trunk);

        // Round canopy
        const canopyR = 1.2 + rng() * 1.0;
        const canopyGeo = new THREE.SphereGeometry(canopyR, 7, 6);
        const canopyColor = new THREE.Color(0x4a7a2a);
        canopyColor.r += (rng() - 0.5) * 0.08;
        canopyColor.g += (rng() - 0.5) * 0.1;
        const canopyMat = new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.85 });
        const canopy = new THREE.Mesh(canopyGeo, canopyMat);
        canopy.position.y = height + canopyR * 0.4;
        canopy.castShadow = true;
        group.add(canopy);

        // Fruit dots (small spheres)
        if (rng() > 0.4) {
            const fruitCount = 2 + Math.floor(rng() * 4);
            const fruitColor = rng() > 0.5 ? 0xcc2222 : 0xccaa22;
            const fruitGeo = new THREE.SphereGeometry(0.1, 4, 4);
            const fruitMat = new THREE.MeshStandardMaterial({ color: fruitColor, roughness: 0.5 });
            for (let f = 0; f < fruitCount; f++) {
                const fruit = new THREE.Mesh(fruitGeo, fruitMat);
                const angle = rng() * Math.PI * 2;
                const dist = rng() * canopyR * 0.8;
                fruit.position.set(
                    Math.cos(angle) * dist,
                    height + canopyR * 0.2 + (rng() - 0.5) * canopyR * 0.6,
                    Math.sin(angle) * dist
                );
                group.add(fruit);
            }
        }
    }

    _buildPineTree(group, rng) {
        // Narrow, tall pine / spruce
        const height = 5 + rng() * 6;
        const trunkGeo = new THREE.CylinderGeometry(0.1, 0.3, height, 6);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3018, roughness: 0.95 });
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = height / 2;
        trunk.castShadow = true;
        group.add(trunk);

        // Stacked narrow cones for pine shape
        const layers = 4 + Math.floor(rng() * 3);
        for (let l = 0; l < layers; l++) {
            const ly = height * 0.3 + l * (height * 0.6 / layers);
            const lr = (1.8 - l * (1.2 / layers)) + rng() * 0.3;
            const lh = 1.5 + rng() * 0.5;
            const coneGeo = new THREE.ConeGeometry(lr, lh, 6);
            const coneColor = new THREE.Color(0x2a5a2a);
            coneColor.g += (rng() - 0.5) * 0.08;
            coneColor.b += rng() * 0.03;
            const coneMat = new THREE.MeshStandardMaterial({ color: coneColor, roughness: 0.85 });
            const cone = new THREE.Mesh(coneGeo, coneMat);
            cone.position.y = ly;
            cone.castShadow = true;
            group.add(cone);
        }
    }

    _spawnFallenLog(x, z, h, chunkData, rng) {
        const logLen = 2 + rng() * 3;
        const logGeo = new THREE.CylinderGeometry(0.15, 0.2, logLen, 6);
        const logMat = new THREE.MeshStandardMaterial({ color: 0x4a3018, roughness: 0.95 });
        const log = new THREE.Mesh(logGeo, logMat);
        log.position.set(x + (rng() - 0.5) * 3, h + 0.15, z + (rng() - 0.5) * 3);
        log.rotation.z = Math.PI / 2;
        log.rotation.y = rng() * Math.PI;
        log.castShadow = true;
        this.engine.scene.add(log);
        chunkData.objects.push(log);
    }

    // ======================== ROCKS ========================

    spawnRock(x, z, biome, chunkData, rng) {
        const h = this.getGroundHeight(x, z);
        const isCluster = rng() < 0.2; // 20% chance of rock cluster
        const rockCount = isCluster ? 2 + Math.floor(rng() * 2) : 1;

        const mainGroup = new THREE.Group();
        mainGroup.position.set(x, h, z);

        for (let r = 0; r < rockCount; r++) {
            const size = (r === 0 ? 0.5 + rng() * 1.2 : 0.3 + rng() * 0.6);
            // Varied rock shapes: dodecahedron, box, icosahedron
            const shapeType = rng();
            let geo;
            if (shapeType < 0.4) {
                geo = new THREE.DodecahedronGeometry(size, 0);
            } else if (shapeType < 0.7) {
                geo = new THREE.BoxGeometry(
                    size * (0.8 + rng() * 0.6),
                    size * (0.5 + rng() * 0.4),
                    size * (0.7 + rng() * 0.5)
                );
            } else {
                geo = new THREE.IcosahedronGeometry(size, 0);
            }

            const color = new THREE.Color(RESOURCE_TYPES.rock.color);
            color.r += (rng() - 0.5) * 0.1;
            color.g += (rng() - 0.5) * 0.1;
            color.b += (rng() - 0.5) * 0.1;
            const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0.1 });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(
                r === 0 ? 0 : (rng() - 0.5) * 1.5,
                size * 0.4,
                r === 0 ? 0 : (rng() - 0.5) * 1.5
            );
            mesh.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
            mesh.castShadow = true;
            mainGroup.add(mesh);

            // Moss patches on top for Farbane rocks (green-tinted cap)
            if (biome === BIOMES.FARBANE_WOODS && rng() < 0.5) {
                const mossGeo = new THREE.SphereGeometry(size * 0.6, 5, 3, 0, Math.PI * 2, 0, Math.PI * 0.4);
                const mossMat = new THREE.MeshStandardMaterial({ color: 0x3a6a2a, roughness: 1.0 });
                const moss = new THREE.Mesh(mossGeo, mossMat);
                moss.position.set(mesh.position.x, mesh.position.y + size * 0.3, mesh.position.z);
                mainGroup.add(moss);
            }
        }

        this.engine.scene.add(mainGroup);
        chunkData.objects.push(mainGroup);

        const node = {
            type: 'rock',
            mesh: mainGroup,
            x, z,
            health: RESOURCE_TYPES.rock.health,
            maxHealth: RESOURCE_TYPES.rock.health,
            resource: 'stone',
            amount: RESOURCE_TYPES.rock.amount,
            alive: true,
        };
        this.resourceNodes.push(node);
    }

    // ======================== IRON ORE ========================

    spawnIronOre(x, z, chunkData, rng) {
        const h = this.getGroundHeight(x, z);
        const group = new THREE.Group();
        group.position.set(x, h, z);

        // Main ore body
        const size = 0.6 + rng() * 0.8;
        const mainGeo = new THREE.DodecahedronGeometry(size, 0);
        const mainMat = new THREE.MeshStandardMaterial({
            color: RESOURCE_TYPES.iron_ore.color,
            roughness: 0.6,
            metalness: 0.5,
        });
        const mainMesh = new THREE.Mesh(mainGeo, mainMat);
        mainMesh.position.y = size * 0.3;
        mainMesh.rotation.set(rng() * Math.PI, rng() * Math.PI, 0);
        mainMesh.castShadow = true;
        group.add(mainMesh);

        // Rust/orange veins (thin boxes embedded)
        const veinCount = 2 + Math.floor(rng() * 3);
        for (let v = 0; v < veinCount; v++) {
            const vGeo = new THREE.BoxGeometry(size * 0.6, 0.04, 0.08 + rng() * 0.06);
            const vMat = new THREE.MeshStandardMaterial({
                color: 0xcc6622,
                roughness: 0.4,
                metalness: 0.7,
                emissive: 0x331100,
                emissiveIntensity: 0.3,
            });
            const vein = new THREE.Mesh(vGeo, vMat);
            const angle = rng() * Math.PI * 2;
            const dist = size * 0.5;
            vein.position.set(
                Math.cos(angle) * dist * 0.3,
                size * 0.3 + (rng() - 0.5) * size * 0.4,
                Math.sin(angle) * dist * 0.3
            );
            vein.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
            group.add(vein);
        }

        // Secondary smaller ore piece
        if (rng() < 0.4) {
            const s2 = size * 0.4;
            const secGeo = new THREE.IcosahedronGeometry(s2, 0);
            const secMesh = new THREE.Mesh(secGeo, mainMat);
            secMesh.position.set((rng() - 0.5) * 1.2, s2 * 0.3, (rng() - 0.5) * 1.2);
            secMesh.rotation.set(rng() * Math.PI, rng() * Math.PI, 0);
            secMesh.castShadow = true;
            group.add(secMesh);
        }

        this.engine.scene.add(group);
        chunkData.objects.push(group);

        const node = {
            type: 'iron_ore',
            mesh: group,
            x, z,
            health: RESOURCE_TYPES.iron_ore.health,
            maxHealth: RESOURCE_TYPES.iron_ore.health,
            resource: 'iron',
            amount: RESOURCE_TYPES.iron_ore.amount,
            alive: true,
        };
        this.resourceNodes.push(node);
    }

    // ======================== GENERIC RESOURCE NODES ========================

    spawnResourceNode(x, z, type, chunkData, rng) {
        const h = this.getGroundHeight(x, z);
        const info = RESOURCE_TYPES[type];
        const size = 0.4 + rng() * 0.5;
        const geo = new THREE.BoxGeometry(size, size * 0.6, size);
        const mat = new THREE.MeshStandardMaterial({ color: info.color, roughness: 0.8 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, h + size * 0.3, z);
        mesh.rotation.y = rng() * Math.PI;
        mesh.castShadow = true;
        this.engine.scene.add(mesh);
        chunkData.objects.push(mesh);

        const node = {
            type,
            mesh,
            x, z,
            health: info.health,
            maxHealth: info.health,
            resource: info.resource,
            amount: info.amount,
            alive: true,
        };
        this.resourceNodes.push(node);
    }

    // ======================== BIOME DECORATIONS ========================

    _spawnBiomeDecorations(worldX, worldZ, chunkSize, biome, chunkData, rng) {
        if (biome === BIOMES.FARBANE_WOODS) {
            this._decorateFarbane(worldX, worldZ, chunkSize, chunkData, rng);
        } else if (biome === BIOMES.DUNLEY_FARMLANDS) {
            this._decorateFarmlands(worldX, worldZ, chunkSize, chunkData, rng);
        } else if (biome === BIOMES.CURSED_FOREST) {
            this._decorateCursedForest(worldX, worldZ, chunkSize, chunkData, rng);
        } else if (biome === BIOMES.SILVERLIGHT_HILLS) {
            this._decorateSilverlight(worldX, worldZ, chunkSize, chunkData, rng);
        }
    }

    // ---- FARBANE WOODS DECORATIONS ----

    _decorateFarbane(worldX, worldZ, chunkSize, chunkData, rng) {
        const decoGroup = new THREE.Group();

        // Mushrooms (4-8 per chunk)
        const mushroomCount = 4 + Math.floor(rng() * 5);
        for (let i = 0; i < mushroomCount; i++) {
            const mx = worldX + (rng() - 0.5) * chunkSize;
            const mz = worldZ + (rng() - 0.5) * chunkSize;
            const mh = this.getGroundHeight(mx, mz);

            const stemH = 0.12 + rng() * 0.15;
            const stemGeo = new THREE.CylinderGeometry(0.03, 0.04, stemH, 5);
            const stemMat = new THREE.MeshStandardMaterial({ color: 0xddccaa, roughness: 0.9 });
            const stem = new THREE.Mesh(stemGeo, stemMat);
            stem.position.set(mx, mh + stemH / 2, mz);

            const capR = 0.06 + rng() * 0.08;
            const capGeo = new THREE.ConeGeometry(capR, capR * 0.7, 6);
            const capColor = rng() > 0.5 ? 0xcc3322 : 0xaa6622;
            const capMat = new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.7 });
            const cap = new THREE.Mesh(capGeo, capMat);
            cap.position.set(mx, mh + stemH + capR * 0.2, mz);
            cap.rotation.x = Math.PI;

            decoGroup.add(stem);
            decoGroup.add(cap);
        }

        // Fallen branches (3-5)
        const branchCount = 3 + Math.floor(rng() * 3);
        for (let i = 0; i < branchCount; i++) {
            const bx = worldX + (rng() - 0.5) * chunkSize;
            const bz = worldZ + (rng() - 0.5) * chunkSize;
            const bh = this.getGroundHeight(bx, bz);
            const bLen = 0.5 + rng() * 1.0;
            const bGeo = new THREE.CylinderGeometry(0.02, 0.03, bLen, 4);
            const bMat = new THREE.MeshStandardMaterial({ color: 0x5a3a18, roughness: 1.0 });
            const branch = new THREE.Mesh(bGeo, bMat);
            branch.position.set(bx, bh + 0.02, bz);
            branch.rotation.z = Math.PI / 2;
            branch.rotation.y = rng() * Math.PI;
            decoGroup.add(branch);
        }

        // Flower patches (2-4)
        const flowerPatches = 2 + Math.floor(rng() * 3);
        for (let i = 0; i < flowerPatches; i++) {
            const fx = worldX + (rng() - 0.5) * chunkSize;
            const fz = worldZ + (rng() - 0.5) * chunkSize;
            const fh = this.getGroundHeight(fx, fz);

            const flowerCount = 3 + Math.floor(rng() * 5);
            const flowerColor = [0xff6688, 0xffcc44, 0xaa66ff, 0xff4466][Math.floor(rng() * 4)];

            for (let f = 0; f < flowerCount; f++) {
                // Stem
                const stemGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.2, 3);
                const stemMat = new THREE.MeshStandardMaterial({ color: 0x3a6a2a, roughness: 0.9 });
                const stem = new THREE.Mesh(stemGeo, stemMat);
                const offX = (rng() - 0.5) * 0.8;
                const offZ = (rng() - 0.5) * 0.8;
                stem.position.set(fx + offX, fh + 0.1, fz + offZ);
                decoGroup.add(stem);

                // Flower head
                const headGeo = new THREE.SphereGeometry(0.04, 4, 3);
                const headMat = new THREE.MeshStandardMaterial({ color: flowerColor, roughness: 0.6 });
                const head = new THREE.Mesh(headGeo, headMat);
                head.position.set(fx + offX, fh + 0.22, fz + offZ);
                decoGroup.add(head);
            }
        }

        this.engine.scene.add(decoGroup);
        chunkData.objects.push(decoGroup);
    }

    // ---- DUNLEY FARMLANDS DECORATIONS ----

    _decorateFarmlands(worldX, worldZ, chunkSize, chunkData, rng) {
        const decoGroup = new THREE.Group();

        // Hay bales (0-2)
        const hayCount = Math.floor(rng() * 3);
        for (let i = 0; i < hayCount; i++) {
            const hx = worldX + (rng() - 0.5) * chunkSize;
            const hz = worldZ + (rng() - 0.5) * chunkSize;
            const hh = this.getGroundHeight(hx, hz);
            if (Math.abs(hx) < 15 && Math.abs(hz) < 15) continue;

            const baleGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.8, 8);
            const baleMat = new THREE.MeshStandardMaterial({ color: 0xccaa44, roughness: 0.95 });
            const bale = new THREE.Mesh(baleGeo, baleMat);
            bale.position.set(hx, hh + 0.4, hz);
            bale.rotation.z = Math.PI / 2 * (rng() > 0.5 ? 1 : 0);
            bale.castShadow = true;
            decoGroup.add(bale);
        }

        // Fence sections (0-2)
        const fenceCount = Math.floor(rng() * 3);
        for (let i = 0; i < fenceCount; i++) {
            const fx = worldX + (rng() - 0.5) * chunkSize;
            const fz = worldZ + (rng() - 0.5) * chunkSize;
            const fh = this.getGroundHeight(fx, fz);
            if (Math.abs(fx) < 15 && Math.abs(fz) < 15) continue;

            const fenceGroup = new THREE.Group();
            fenceGroup.position.set(fx, fh, fz);
            fenceGroup.rotation.y = rng() * Math.PI;

            const postMat = new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.95 });
            // Two posts
            for (let p = -1; p <= 1; p += 2) {
                const postGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.2, 4);
                const post = new THREE.Mesh(postGeo, postMat);
                post.position.set(p * 1.2, 0.6, 0);
                post.castShadow = true;
                fenceGroup.add(post);
            }
            // Two horizontal bars
            for (let b = 0; b < 2; b++) {
                const barGeo = new THREE.BoxGeometry(2.4, 0.06, 0.04);
                const bar = new THREE.Mesh(barGeo, postMat);
                bar.position.y = 0.4 + b * 0.4;
                fenceGroup.add(bar);
            }

            decoGroup.add(fenceGroup);
        }

        // Crop rows (0-1 areas)
        if (rng() < 0.4) {
            const cx = worldX + (rng() - 0.5) * chunkSize * 0.5;
            const cz = worldZ + (rng() - 0.5) * chunkSize * 0.5;
            const ch = this.getGroundHeight(cx, cz);
            if (!(Math.abs(cx) < 15 && Math.abs(cz) < 15)) {
                const rows = 3 + Math.floor(rng() * 3);
                const cropMat = new THREE.MeshStandardMaterial({ color: 0x4a8a2a, roughness: 0.9 });
                for (let r = 0; r < rows; r++) {
                    const rowGeo = new THREE.BoxGeometry(4, 0.3, 0.15);
                    const row = new THREE.Mesh(rowGeo, cropMat);
                    row.position.set(cx, ch + 0.15, cz + r * 0.6 - rows * 0.3);
                    decoGroup.add(row);
                }
            }
        }

        // Stone wall segments (0-1)
        if (rng() < 0.3) {
            const wx = worldX + (rng() - 0.5) * chunkSize;
            const wz = worldZ + (rng() - 0.5) * chunkSize;
            const wh = this.getGroundHeight(wx, wz);
            if (!(Math.abs(wx) < 15 && Math.abs(wz) < 15)) {
                const wallLen = 3 + rng() * 4;
                const wallGeo = new THREE.BoxGeometry(wallLen, 0.6, 0.4);
                const wallMat = new THREE.MeshStandardMaterial({ color: 0x777766, roughness: 0.95 });
                const wall = new THREE.Mesh(wallGeo, wallMat);
                wall.position.set(wx, wh + 0.3, wz);
                wall.rotation.y = rng() * Math.PI;
                wall.castShadow = true;
                decoGroup.add(wall);
            }
        }

        // Scarecrow (5% chance)
        if (rng() < 0.05) {
            const sx = worldX + (rng() - 0.5) * chunkSize;
            const sz = worldZ + (rng() - 0.5) * chunkSize;
            const sh = this.getGroundHeight(sx, sz);
            if (!(Math.abs(sx) < 15 && Math.abs(sz) < 15)) {
                const scGroup = new THREE.Group();
                scGroup.position.set(sx, sh, sz);
                // Vertical pole
                const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, 2.2, 4);
                const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a3a18, roughness: 1.0 });
                const pole = new THREE.Mesh(poleGeo, poleMat);
                pole.position.y = 1.1;
                scGroup.add(pole);
                // Horizontal bar (arms)
                const armGeo = new THREE.BoxGeometry(1.6, 0.05, 0.05);
                const arm = new THREE.Mesh(armGeo, poleMat);
                arm.position.y = 1.7;
                scGroup.add(arm);
                // Head
                const headGeo = new THREE.SphereGeometry(0.15, 5, 4);
                const headMat = new THREE.MeshStandardMaterial({ color: 0xccaa66, roughness: 0.9 });
                const head = new THREE.Mesh(headGeo, headMat);
                head.position.y = 2.1;
                scGroup.add(head);
                // Draped cloth (flat box)
                const clothGeo = new THREE.BoxGeometry(0.8, 0.6, 0.05);
                const clothMat = new THREE.MeshStandardMaterial({ color: 0x886644, roughness: 0.9 });
                const cloth = new THREE.Mesh(clothGeo, clothMat);
                cloth.position.y = 1.4;
                scGroup.add(cloth);

                scGroup.castShadow = true;
                decoGroup.add(scGroup);
            }
        }

        // Warm torch light near fences (if fences were placed)
        if (fenceCount > 0 && rng() < 0.5) {
            const light = new THREE.PointLight(0xffaa44, 0.6, 12);
            const lx = worldX + (rng() - 0.5) * chunkSize * 0.5;
            const lz = worldZ + (rng() - 0.5) * chunkSize * 0.5;
            light.position.set(lx, this.getGroundHeight(lx, lz) + 2, lz);
            decoGroup.add(light);
        }

        this.engine.scene.add(decoGroup);
        chunkData.objects.push(decoGroup);
    }

    // ---- CURSED FOREST DECORATIONS ----

    _decorateCursedForest(worldX, worldZ, chunkSize, chunkData, rng) {
        const decoGroup = new THREE.Group();

        // Glowing mushrooms (3-6)
        const glowMushroomCount = 3 + Math.floor(rng() * 4);
        for (let i = 0; i < glowMushroomCount; i++) {
            const mx = worldX + (rng() - 0.5) * chunkSize;
            const mz = worldZ + (rng() - 0.5) * chunkSize;
            const mh = this.getGroundHeight(mx, mz);

            const stemH = 0.1 + rng() * 0.12;
            const stemGeo = new THREE.CylinderGeometry(0.025, 0.035, stemH, 5);
            const stemMat = new THREE.MeshStandardMaterial({ color: 0x445544, roughness: 0.9 });
            const stem = new THREE.Mesh(stemGeo, stemMat);
            stem.position.set(mx, mh + stemH / 2, mz);
            decoGroup.add(stem);

            const capR = 0.06 + rng() * 0.06;
            const capGeo = new THREE.SphereGeometry(capR, 5, 4, 0, Math.PI * 2, 0, Math.PI * 0.6);
            const glowColor = rng() > 0.5 ? 0x44ff66 : 0xaa44ff;
            const capMat = new THREE.MeshStandardMaterial({
                color: glowColor,
                emissive: glowColor,
                emissiveIntensity: 0.8,
                roughness: 0.5,
            });
            const cap = new THREE.Mesh(capGeo, capMat);
            cap.position.set(mx, mh + stemH + capR * 0.1, mz);
            decoGroup.add(cap);

            // Small glow light (only some to save perf)
            if (i < 2) {
                const glow = new THREE.PointLight(glowColor, 0.4, 6);
                glow.position.set(mx, mh + stemH + 0.3, mz);
                decoGroup.add(glow);
            }
        }

        // Tombstones (1-3)
        const tombCount = 1 + Math.floor(rng() * 3);
        for (let i = 0; i < tombCount; i++) {
            const tx = worldX + (rng() - 0.5) * chunkSize;
            const tz = worldZ + (rng() - 0.5) * chunkSize;
            const th = this.getGroundHeight(tx, tz);

            const slabGeo = new THREE.BoxGeometry(0.4, 0.8, 0.12);
            const slabMat = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.9 });
            const slab = new THREE.Mesh(slabGeo, slabMat);
            slab.position.set(tx, th + 0.4, tz);
            slab.rotation.y = rng() * Math.PI;
            slab.rotation.z = (rng() - 0.5) * 0.15; // slight tilt
            slab.castShadow = true;
            decoGroup.add(slab);

            // Rounded top
            const topGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.12, 8, 1, false, 0, Math.PI);
            const top = new THREE.Mesh(topGeo, slabMat);
            top.position.set(tx, th + 0.8, tz);
            top.rotation.set(0, slab.rotation.y, slab.rotation.z);
            top.rotation.x = Math.PI / 2;
            decoGroup.add(top);
        }

        // Green fog planes (emissive ground glow)
        const fogCount = 2 + Math.floor(rng() * 3);
        for (let i = 0; i < fogCount; i++) {
            const fx = worldX + (rng() - 0.5) * chunkSize;
            const fz = worldZ + (rng() - 0.5) * chunkSize;
            const fh = this.getGroundHeight(fx, fz);

            const fogSize = 3 + rng() * 5;
            const fogGeo = new THREE.CircleGeometry(fogSize, 6);
            fogGeo.rotateX(-Math.PI / 2);
            const fogMat = new THREE.MeshStandardMaterial({
                color: 0x113311,
                emissive: 0x112211,
                emissiveIntensity: 0.4,
                transparent: true,
                opacity: 0.25,
                side: THREE.DoubleSide,
            });
            const fog = new THREE.Mesh(fogGeo, fogMat);
            fog.position.set(fx, fh + 0.1, fz);
            decoGroup.add(fog);
        }

        // Spider webs between nearby positions (1-2)
        const webCount = 1 + Math.floor(rng() * 2);
        for (let i = 0; i < webCount; i++) {
            const wx = worldX + (rng() - 0.5) * chunkSize;
            const wz = worldZ + (rng() - 0.5) * chunkSize;
            const wh = this.getGroundHeight(wx, wz);

            const webGeo = new THREE.PlaneGeometry(1.5 + rng() * 1.5, 1.5 + rng() * 1.5);
            const webMat = new THREE.MeshStandardMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.15,
                side: THREE.DoubleSide,
                roughness: 0.3,
            });
            const web = new THREE.Mesh(webGeo, webMat);
            web.position.set(wx, wh + 1.5 + rng() * 2, wz);
            web.rotation.y = rng() * Math.PI;
            web.rotation.x = (rng() - 0.5) * 0.5;
            decoGroup.add(web);
        }

        // Dead animal bones (2-4 small white shapes)
        const boneDecoCount = 2 + Math.floor(rng() * 3);
        for (let i = 0; i < boneDecoCount; i++) {
            const bx = worldX + (rng() - 0.5) * chunkSize;
            const bz = worldZ + (rng() - 0.5) * chunkSize;
            const bh = this.getGroundHeight(bx, bz);

            const boneGeo = new THREE.CylinderGeometry(0.02, 0.025, 0.2 + rng() * 0.15, 4);
            const boneMat = new THREE.MeshStandardMaterial({ color: 0xddddcc, roughness: 0.8 });
            const bone = new THREE.Mesh(boneGeo, boneMat);
            bone.position.set(bx, bh + 0.02, bz);
            bone.rotation.z = Math.PI / 2;
            bone.rotation.y = rng() * Math.PI;
            decoGroup.add(bone);

            // Skull occasionally
            if (rng() < 0.3) {
                const skullGeo = new THREE.SphereGeometry(0.06, 4, 3);
                const skull = new THREE.Mesh(skullGeo, boneMat);
                skull.position.set(bx + 0.1, bh + 0.06, bz);
                decoGroup.add(skull);
            }
        }

        this.engine.scene.add(decoGroup);
        chunkData.objects.push(decoGroup);
    }

    // ---- SILVERLIGHT HILLS DECORATIONS ----

    _decorateSilverlight(worldX, worldZ, chunkSize, chunkData, rng) {
        const decoGroup = new THREE.Group();

        // Rocky outcrops (large clusters, 1-3)
        const outcropCount = 1 + Math.floor(rng() * 3);
        for (let i = 0; i < outcropCount; i++) {
            const ox = worldX + (rng() - 0.5) * chunkSize;
            const oz = worldZ + (rng() - 0.5) * chunkSize;
            const oh = this.getGroundHeight(ox, oz);
            if (Math.abs(ox) < 15 && Math.abs(oz) < 15) continue;

            const clusterSize = 2 + Math.floor(rng() * 3);
            for (let c = 0; c < clusterSize; c++) {
                const rs = 0.5 + rng() * 1.5;
                const rGeo = new THREE.DodecahedronGeometry(rs, 0);
                const rColor = new THREE.Color(0x8a8a7a);
                rColor.r += (rng() - 0.5) * 0.1;
                rColor.g += (rng() - 0.5) * 0.08;
                const rMat = new THREE.MeshStandardMaterial({ color: rColor, roughness: 0.95 });
                const rock = new THREE.Mesh(rGeo, rMat);
                rock.position.set(
                    ox + (rng() - 0.5) * 2.5,
                    oh + rs * 0.3,
                    oz + (rng() - 0.5) * 2.5
                );
                rock.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
                rock.castShadow = true;
                decoGroup.add(rock);
            }
        }

        // Snow patches (white ground planes, 2-4)
        const snowCount = 2 + Math.floor(rng() * 3);
        for (let i = 0; i < snowCount; i++) {
            const sx = worldX + (rng() - 0.5) * chunkSize;
            const sz = worldZ + (rng() - 0.5) * chunkSize;
            const sh = this.getGroundHeight(sx, sz);

            const snowSize = 2 + rng() * 4;
            const snowGeo = new THREE.CircleGeometry(snowSize, 7);
            snowGeo.rotateX(-Math.PI / 2);
            const snowMat = new THREE.MeshStandardMaterial({
                color: 0xeeeeff,
                roughness: 0.7,
                metalness: 0.05,
                transparent: true,
                opacity: 0.6,
            });
            const snow = new THREE.Mesh(snowGeo, snowMat);
            snow.position.set(sx, sh + 0.03, sz);
            snow.receiveShadow = true;
            decoGroup.add(snow);
        }

        // Ruined pillars (0-2)
        const pillarCount = Math.floor(rng() * 3);
        for (let i = 0; i < pillarCount; i++) {
            const px = worldX + (rng() - 0.5) * chunkSize;
            const pz = worldZ + (rng() - 0.5) * chunkSize;
            const ph = this.getGroundHeight(px, pz);
            if (Math.abs(px) < 15 && Math.abs(pz) < 15) continue;

            const pillarH = 1.5 + rng() * 3;
            const pillarR = 0.25 + rng() * 0.15;
            const pillarGeo = new THREE.CylinderGeometry(pillarR * 0.8, pillarR, pillarH, 8);
            const pillarMat = new THREE.MeshStandardMaterial({ color: 0x999988, roughness: 0.85 });
            const pillar = new THREE.Mesh(pillarGeo, pillarMat);
            pillar.position.set(px, ph + pillarH / 2, pz);
            pillar.rotation.z = (rng() - 0.5) * 0.15;
            pillar.castShadow = true;
            decoGroup.add(pillar);

            // Broken top (irregular shape)
            const breakGeo = new THREE.DodecahedronGeometry(pillarR * 1.2, 0);
            const breakMesh = new THREE.Mesh(breakGeo, pillarMat);
            breakMesh.position.set(px, ph + pillarH, pz);
            breakMesh.scale.y = 0.4;
            decoGroup.add(breakMesh);
        }

        // Holy shrine (5% chance per chunk)
        if (rng() < 0.05) {
            const shX = worldX + (rng() - 0.5) * chunkSize * 0.5;
            const shZ = worldZ + (rng() - 0.5) * chunkSize * 0.5;
            const shH = this.getGroundHeight(shX, shZ);
            if (!(Math.abs(shX) < 15 && Math.abs(shZ) < 15)) {
                const shrineGroup = new THREE.Group();
                shrineGroup.position.set(shX, shH, shZ);

                // Base platform
                const baseGeo = new THREE.BoxGeometry(2, 0.3, 2);
                const stoneMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, roughness: 0.8 });
                const base = new THREE.Mesh(baseGeo, stoneMat);
                base.position.y = 0.15;
                base.castShadow = true;
                base.receiveShadow = true;
                shrineGroup.add(base);

                // Four small pillars at corners
                for (let c = 0; c < 4; c++) {
                    const cpx = (c < 2 ? -0.7 : 0.7);
                    const cpz = (c % 2 === 0 ? -0.7 : 0.7);
                    const cpGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.2, 6);
                    const cp = new THREE.Mesh(cpGeo, stoneMat);
                    cp.position.set(cpx, 0.9, cpz);
                    cp.castShadow = true;
                    shrineGroup.add(cp);
                }

                // Golden light orb
                const orbGeo = new THREE.SphereGeometry(0.15, 8, 6);
                const orbMat = new THREE.MeshStandardMaterial({
                    color: 0xffdd44,
                    emissive: 0xffaa22,
                    emissiveIntensity: 1.0,
                    roughness: 0.2,
                    metalness: 0.5,
                });
                const orb = new THREE.Mesh(orbGeo, orbMat);
                orb.position.y = 1.8;
                shrineGroup.add(orb);

                // Golden point light
                const shrineLight = new THREE.PointLight(0xffcc44, 1.0, 15);
                shrineLight.position.y = 2.0;
                shrineGroup.add(shrineLight);

                decoGroup.add(shrineGroup);
            }
        }

        this.engine.scene.add(decoGroup);
        chunkData.objects.push(decoGroup);
    }

    // ======================== CHUNK MANAGEMENT ========================

    updateChunks(playerX, playerZ) {
        const chunkSize = CONFIG.CHUNK_SIZE;
        const renderDist = CONFIG.RENDER_DISTANCE;
        const pcx = Math.floor(playerX / chunkSize);
        const pcz = Math.floor(playerZ / chunkSize);
        const range = Math.ceil(renderDist / chunkSize);

        const neededChunks = new Set();
        for (let dx = -range; dx <= range; dx++) {
            for (let dz = -range; dz <= range; dz++) {
                const cx = pcx + dx;
                const cz = pcz + dz;
                const key = `${cx},${cz}`;
                neededChunks.add(key);
                if (!this.chunks.has(key)) {
                    this.generateChunk(cx, cz);
                }
            }
        }

        // Unload far chunks
        for (const [key, chunk] of this.chunks) {
            if (!neededChunks.has(key)) {
                this.engine.scene.remove(chunk.ground);
                chunk.ground.geometry.dispose();
                chunk.ground.material.dispose();
                for (const obj of chunk.objects) {
                    this.engine.scene.remove(obj);
                    if (obj.geometry) {
                        obj.geometry.dispose();
                        obj.material.dispose();
                    }
                    // Group cleanup
                    if (obj.children) {
                        obj.traverse(c => {
                            if (c.geometry) c.geometry.dispose();
                            if (c.material) {
                                if (c.material.dispose) c.material.dispose();
                            }
                            // Dispose point lights
                            if (c.isLight) {
                                // lights don't need explicit dispose but remove from parent
                            }
                        });
                    }
                }
                // Remove resource nodes from this chunk
                this.resourceNodes = this.resourceNodes.filter(n => {
                    const ncx = Math.floor(n.x / chunkSize);
                    const ncz = Math.floor(n.z / chunkSize);
                    return `${ncx},${ncz}` !== key;
                });
                this.chunks.delete(key);
            }
        }
    }

    getResourceAt(x, z, range) {
        let closest = null;
        let closestDist = range;
        for (const node of this.resourceNodes) {
            if (!node.alive) continue;
            const dist = Math.sqrt((node.x - x) ** 2 + (node.z - z) ** 2);
            if (dist < closestDist) {
                closest = node;
                closestDist = dist;
            }
        }
        return closest;
    }

    hitResource(node, damage) {
        if (!node || !node.alive) return null;
        node.health -= damage;
        // Visual feedback
        if (node.mesh.position) {
            const origY = node.mesh.position.y;
            node.mesh.position.y += 0.2;
            setTimeout(() => {
                if (node.mesh.position) node.mesh.position.y = origY;
            }, 100);
        }
        if (node.health <= 0) {
            node.alive = false;
            // Particle burst
            const pos = node.mesh.position || new THREE.Vector3(node.x, 1, node.z);
            this.engine.spawnParticleBurst(pos, 0xaa8844, 10, 3);
            // Hide mesh
            if (node.mesh.parent) {
                this.engine.scene.remove(node.mesh);
            }
            return { resource: node.resource, amount: node.amount };
        }
        return null;
    }

    isInsideBuilding(x, z, buildings) {
        // Check if position is inside player's castle (has roof/walls)
        if (!buildings) return false;
        const gridSize = CONFIG.BUILD_GRID_SIZE;
        const gx = Math.round(x / gridSize) * gridSize;
        const gz = Math.round(z / gridSize) * gridSize;

        // Check surrounding walls
        let wallCount = 0;
        for (const b of buildings) {
            if (b.type === 'wall' || b.type === 'door') {
                const dist = Math.sqrt((b.x - x) ** 2 + (b.z - z) ** 2);
                if (dist < gridSize * 3) wallCount++;
            }
            if (b.type === 'floor') {
                const dist = Math.sqrt((b.x - x) ** 2 + (b.z - z) ** 2);
                if (dist < gridSize) return true;
            }
        }
        return wallCount >= 3;
    }

    seededRandom(seed) {
        let s = seed;
        return function () {
            s = (s * 9301 + 49297) % 233280;
            return s / 233280;
        };
    }
}
