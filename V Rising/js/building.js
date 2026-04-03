// building.js - Castle building system, grid placement, structures

class BuildingSystem {
    constructor(engine, player) {
        this.engine = engine;
        this.player = player;
        this.buildings = [];
        this.buildMode = false;
        this.selectedType = null;
        this.previewMesh = null;
        this.gridSize = CONFIG.BUILD_GRID_SIZE;
        this.castleHeart = null;
        this.castleHeartFuel = 0;

        this.buildTypes = Object.keys(BUILDING_TYPES);
        this.selectedIndex = 0;

        // Animation tracking arrays
        this._forgeEmbers = [];
        this._bloodDrips = [];
        this._castleHeartOrbiters = [];
        this._castleHeartParticles = [];
        this._animTime = 0;
    }

    toggleBuildMode() {
        this.buildMode = !this.buildMode;
        if (this.buildMode) {
            this.selectedIndex = 0;
            this.selectedType = this.buildTypes[this.selectedIndex];
            this.createPreview();
            if (window.ui) ui.showBuildMenu(this.buildTypes, this.selectedIndex);
        } else {
            this.removePreview();
            if (window.ui) ui.hideBuildMenu();
        }
    }

    selectBuildType(index) {
        this.selectedIndex = index;
        this.selectedType = this.buildTypes[index];
        this.removePreview();
        this.createPreview();
        if (window.ui) ui.updateBuildSelection(index);
    }

    cycleBuildType(direction) {
        this.selectedIndex = (this.selectedIndex + direction + this.buildTypes.length) % this.buildTypes.length;
        this.selectedType = this.buildTypes[this.selectedIndex];
        this.removePreview();
        this.createPreview();
        if (window.ui) ui.updateBuildSelection(this.selectedIndex);
    }

    createPreview() {
        if (!this.selectedType) return;
        const type = BUILDING_TYPES[this.selectedType];

        // Build a simplified wireframe preview matching the building's silhouette
        this.previewMesh = new THREE.Group();

        // Semi-transparent solid fill
        const fillGeo = new THREE.BoxGeometry(this.gridSize, type.height, this.gridSize);
        const fillMat = new THREE.MeshBasicMaterial({
            color: 0x00ff00,
            transparent: true,
            opacity: 0.15,
            depthWrite: false,
        });
        const fill = new THREE.Mesh(fillGeo, fillMat);
        fill.position.y = type.height / 2;
        this.previewMesh.add(fill);

        // Wireframe edges
        const edgesGeo = new THREE.EdgesGeometry(fillGeo);
        const edgesMat = new THREE.LineBasicMaterial({ color: 0x00ff00, transparent: true, opacity: 0.9 });
        const edges = new THREE.LineSegments(edgesGeo, edgesMat);
        edges.position.y = type.height / 2;
        this.previewMesh.add(edges);

        // Additional wireframe overlay for visibility
        const wireGeo = new THREE.BoxGeometry(this.gridSize, type.height, this.gridSize);
        const wireMat = new THREE.MeshBasicMaterial({
            color: 0x00ff00,
            wireframe: true,
            transparent: true,
            opacity: 0.5,
        });
        const wire = new THREE.Mesh(wireGeo, wireMat);
        wire.position.y = type.height / 2;
        this.previewMesh.add(wire);

        this.previewWire = wire;
        this._previewFill = fill;
        this._previewEdges = edges;

        this.engine.scene.add(this.previewMesh);
    }

    removePreview() {
        if (this.previewMesh) {
            this.engine.scene.remove(this.previewMesh);
            this.previewMesh.traverse(child => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) child.material.dispose();
            });
            this.previewMesh = null;
        }
    }

    updatePreview() {
        if (!this.previewMesh || !this.buildMode) return;

        const mouseWorld = this.engine.mouseWorld;
        if (!mouseWorld) return;

        // Snap to grid
        const gx = Math.round(mouseWorld.x / this.gridSize) * this.gridSize;
        const gz = Math.round(mouseWorld.z / this.gridSize) * this.gridSize;

        this.previewMesh.position.x = gx;
        this.previewMesh.position.z = gz;

        // Check if can place
        const canPlace = this.canPlace(gx, gz);
        const col = canPlace ? 0x00ff00 : 0xff0000;
        if (this.previewWire) {
            this.previewWire.material.color.setHex(col);
        }
        if (this._previewFill) {
            this._previewFill.material.color.setHex(col);
        }
        if (this._previewEdges) {
            this._previewEdges.material.color.setHex(col);
        }
    }

    canPlace(x, z) {
        // Check if player has resources
        const type = BUILDING_TYPES[this.selectedType];
        for (const [resource, amount] of Object.entries(type.cost)) {
            if ((this.player.resources[resource] || 0) < amount) return false;
        }

        // Check for overlap with existing buildings
        for (const b of this.buildings) {
            const dist = Math.sqrt((b.x - x) ** 2 + (b.z - z) ** 2);
            if (dist < this.gridSize * 0.8) return false;
        }

        // Castle heart: only one allowed
        if (this.selectedType === 'castle_heart' && this.castleHeart) return false;

        // Check distance from player
        const distToPlayer = Math.sqrt(
            (this.player.position.x - x) ** 2 +
            (this.player.position.z - z) ** 2
        );
        if (distToPlayer > 15) return false;

        return true;
    }

    place() {
        if (!this.buildMode || !this.selectedType) return false;

        const mouseWorld = this.engine.mouseWorld;
        if (!mouseWorld) return false;

        const gx = Math.round(mouseWorld.x / this.gridSize) * this.gridSize;
        const gz = Math.round(mouseWorld.z / this.gridSize) * this.gridSize;

        if (!this.canPlace(gx, gz)) {
            if (window.ui) ui.showMessage('Cannot place here!');
            return false;
        }

        const typeData = BUILDING_TYPES[this.selectedType];

        // Deduct resources
        for (const [resource, amount] of Object.entries(typeData.cost)) {
            this.player.resources[resource] -= amount;
        }

        // Create building
        const building = this.createBuilding(this.selectedType, gx, gz);
        this.buildings.push(building);

        // Special building handling
        if (this.selectedType === 'castle_heart') {
            this.castleHeart = building;
        }

        if (window.audio) audio.playBuild();
        if (window.ui) ui.showMessage(`Placed ${typeData.name}`);

        return true;
    }

    // -------------------------------------------------------
    //  VISUAL BUILDING CREATION
    // -------------------------------------------------------

    createBuilding(type, x, z) {
        const typeData = BUILDING_TYPES[type];
        const mesh = new THREE.Group();
        const gs = this.gridSize;

        if (type === 'wall') {
            this._createWall(mesh, typeData, gs);
        } else if (type === 'floor') {
            this._createFloor(mesh, typeData, gs);
        } else if (type === 'door') {
            this._createDoor(mesh, typeData, gs);
        } else if (type === 'coffin') {
            this._createCoffin(mesh, typeData, gs);
        } else if (type === 'castle_heart') {
            this._createCastleHeart(mesh, typeData, gs);
        } else if (type === 'workbench') {
            this._createWorkbench(mesh, typeData, gs);
        } else if (type === 'forge') {
            this._createForge(mesh, typeData, gs);
        } else if (type === 'blood_press') {
            this._createBloodPress(mesh, typeData, gs);
        }

        mesh.position.set(x, 0, z);
        this.engine.scene.add(mesh);

        return {
            type,
            mesh,
            x, z,
            health: typeData.health,
            stationType: typeData.isStation || null,
            isSpawnPoint: typeData.isSpawnPoint || false,
            isCastleHeart: typeData.isCastleHeart || false,
        };
    }

    // ---------- WALL ----------
    _createWall(mesh, td, gs) {
        const h = td.height;

        // Main wall body
        const mainGeo = new THREE.BoxGeometry(gs, h, gs);
        const mainMat = new THREE.MeshStandardMaterial({
            color: 0x5a5a5e,
            roughness: 0.95,
            metalness: 0.05,
        });
        const main = new THREE.Mesh(mainGeo, mainMat);
        main.position.y = h / 2;
        main.castShadow = true;
        main.receiveShadow = true;
        mesh.add(main);

        // Stone brick lines (horizontal mortar)
        const mortarMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 1.0 });
        const brickRows = 6;
        for (let r = 0; r < brickRows; r++) {
            const yy = (r + 1) * (h / (brickRows + 1));
            // Front face mortar line
            const mGeo = new THREE.BoxGeometry(gs + 0.01, 0.03, 0.02);
            const mLine = new THREE.Mesh(mGeo, mortarMat);
            mLine.position.set(0, yy, gs / 2 + 0.01);
            mesh.add(mLine);
            // Back face
            const mLineB = mLine.clone();
            mLineB.position.z = -gs / 2 - 0.01;
            mesh.add(mLineB);
            // Left face
            const mGeoS = new THREE.BoxGeometry(0.02, 0.03, gs + 0.01);
            const mLineL = new THREE.Mesh(mGeoS, mortarMat);
            mLineL.position.set(-gs / 2 - 0.01, yy, 0);
            mesh.add(mLineL);
            // Right face
            const mLineR = mLineL.clone();
            mLineR.position.x = gs / 2 + 0.01;
            mesh.add(mLineR);
        }

        // Vertical mortar lines (staggered brick pattern)
        for (let r = 0; r < brickRows + 1; r++) {
            const yy = r * (h / (brickRows + 1)) + h / (2 * (brickRows + 1));
            const offset = (r % 2 === 0) ? 0 : gs / 6;
            for (let c = -1; c <= 1; c++) {
                const xx = c * (gs / 3) + offset;
                if (Math.abs(xx) > gs / 2) continue;
                // Front
                const vGeo = new THREE.BoxGeometry(0.02, h / (brickRows + 1), 0.02);
                const vLine = new THREE.Mesh(vGeo, mortarMat);
                vLine.position.set(xx, yy + h / (2 * (brickRows + 1)), gs / 2 + 0.01);
                mesh.add(vLine);
                // Back
                const vLineB = vLine.clone();
                vLineB.position.z = -gs / 2 - 0.01;
                mesh.add(vLineB);
            }
        }

        // Battlement / merlon on top
        const merlonGeo = new THREE.BoxGeometry(gs * 0.4, 0.4, gs * 0.4);
        const merlonMat = new THREE.MeshStandardMaterial({ color: 0x4e4e52, roughness: 0.9, metalness: 0.05 });
        for (let mx = -1; mx <= 1; mx += 2) {
            for (let mz = -1; mz <= 1; mz += 2) {
                const merlon = new THREE.Mesh(merlonGeo, merlonMat);
                merlon.position.set(mx * gs * 0.3, h + 0.2, mz * gs * 0.3);
                merlon.castShadow = true;
                mesh.add(merlon);
            }
        }

        // Torch holder on front face
        // Bracket
        const bracketGeo = new THREE.BoxGeometry(0.06, 0.3, 0.15);
        const bracketMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.6, metalness: 0.7 });
        const bracket = new THREE.Mesh(bracketGeo, bracketMat);
        bracket.position.set(0, h * 0.65, gs / 2 + 0.08);
        mesh.add(bracket);

        // Torch stick
        const stickGeo = new THREE.CylinderGeometry(0.025, 0.03, 0.35);
        const stickMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.9 });
        const stick = new THREE.Mesh(stickGeo, stickMat);
        stick.position.set(0, h * 0.65 + 0.2, gs / 2 + 0.15);
        mesh.add(stick);

        // Flame
        const flameGeo = new THREE.SphereGeometry(0.08, 6, 6);
        const flameMat = new THREE.MeshStandardMaterial({
            color: 0xff6600,
            emissive: 0xff4400,
            emissiveIntensity: 1.5,
            transparent: true,
            opacity: 0.9,
        });
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.set(0, h * 0.65 + 0.42, gs / 2 + 0.15);
        mesh.add(flame);

        // Torch light
        const torchLight = new THREE.PointLight(0xff6622, 0.6, 6);
        torchLight.position.copy(flame.position);
        mesh.add(torchLight);
    }

    // ---------- FLOOR ----------
    _createFloor(mesh, td, gs) {
        const h = td.height;

        // Base slab
        const baseGeo = new THREE.BoxGeometry(gs, h, gs);
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x505054, roughness: 0.9, metalness: 0.05 });
        const base = new THREE.Mesh(baseGeo, baseMat);
        base.position.y = h / 2;
        base.receiveShadow = true;
        mesh.add(base);

        // Tile grid pattern (3x3 tiles with grooves)
        const tiles = 3;
        const tileSize = gs / tiles;
        const grooveMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 1.0 });

        // Stone tile color variations
        const tileColors = [0x4a4a4e, 0x525256, 0x484850, 0x565660, 0x4c4c52, 0x505058, 0x4e4e54, 0x545458, 0x4a4a50];

        for (let tx = 0; tx < tiles; tx++) {
            for (let tz = 0; tz < tiles; tz++) {
                // Slightly raised tile with unique color for weathered look
                const tGeo = new THREE.BoxGeometry(tileSize - 0.04, 0.02, tileSize - 0.04);
                const tMat = new THREE.MeshStandardMaterial({
                    color: tileColors[tx * tiles + tz],
                    roughness: 0.85 + Math.random() * 0.1,
                    metalness: 0.02,
                });
                const tile = new THREE.Mesh(tGeo, tMat);
                tile.position.set(
                    (tx - 1) * tileSize,
                    h + 0.01,
                    (tz - 1) * tileSize
                );
                tile.receiveShadow = true;
                mesh.add(tile);
            }
        }

        // Groove lines between tiles
        for (let i = 0; i <= tiles; i++) {
            const pos = (i - tiles / 2) * tileSize;
            // X-direction grooves
            const gGeoX = new THREE.BoxGeometry(gs, 0.025, 0.03);
            const grooveX = new THREE.Mesh(gGeoX, grooveMat);
            grooveX.position.set(0, h + 0.005, pos);
            mesh.add(grooveX);
            // Z-direction grooves
            const gGeoZ = new THREE.BoxGeometry(0.03, 0.025, gs);
            const grooveZ = new THREE.Mesh(gGeoZ, grooveMat);
            grooveZ.position.set(pos, h + 0.005, 0);
            mesh.add(grooveZ);
        }

        // Border edge (darker trim)
        const borderMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.9 });
        const bw = 0.06;
        // Four border edges
        const borders = [
            { s: [gs, h + 0.01, bw], p: [0, h / 2, gs / 2 - bw / 2] },
            { s: [gs, h + 0.01, bw], p: [0, h / 2, -gs / 2 + bw / 2] },
            { s: [bw, h + 0.01, gs], p: [gs / 2 - bw / 2, h / 2, 0] },
            { s: [bw, h + 0.01, gs], p: [-gs / 2 + bw / 2, h / 2, 0] },
        ];
        for (const b of borders) {
            const bGeo = new THREE.BoxGeometry(b.s[0], b.s[1], b.s[2]);
            const border = new THREE.Mesh(bGeo, borderMat);
            border.position.set(b.p[0], b.p[1], b.p[2]);
            mesh.add(border);
        }
    }

    // ---------- DOOR ----------
    _createDoor(mesh, td, gs) {
        const h = td.height;
        const doorW = gs * 0.8;
        const doorD = gs * 0.15;

        // Stone door frame
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x555558, roughness: 0.9, metalness: 0.05 });
        // Left pillar
        const pillarGeo = new THREE.BoxGeometry(gs * 0.15, h, doorD + 0.1);
        const leftPillar = new THREE.Mesh(pillarGeo, frameMat);
        leftPillar.position.set(-doorW / 2 - gs * 0.075, h / 2, 0);
        leftPillar.castShadow = true;
        mesh.add(leftPillar);
        // Right pillar
        const rightPillar = leftPillar.clone();
        rightPillar.position.x = doorW / 2 + gs * 0.075;
        mesh.add(rightPillar);
        // Top lintel
        const lintelGeo = new THREE.BoxGeometry(gs, 0.25, doorD + 0.1);
        const lintel = new THREE.Mesh(lintelGeo, frameMat);
        lintel.position.y = h - 0.125;
        lintel.castShadow = true;
        mesh.add(lintel);

        // Arched top (approximate with wedge-like boxes)
        const archMat = new THREE.MeshStandardMaterial({ color: 0x505054, roughness: 0.9 });
        const archSegs = 5;
        for (let i = 0; i < archSegs; i++) {
            const angle = (i / (archSegs - 1)) * Math.PI;
            const ax = Math.cos(angle) * doorW * 0.4;
            const ay = Math.sin(angle) * 0.3;
            const aGeo = new THREE.BoxGeometry(doorW / archSegs + 0.05, 0.12, doorD + 0.06);
            const archPiece = new THREE.Mesh(aGeo, archMat);
            archPiece.position.set(ax, h - 0.35 + ay, 0);
            archPiece.rotation.z = -Math.cos(angle) * 0.3;
            mesh.add(archPiece);
        }

        // Wooden planks (the door itself)
        const plankCount = 5;
        const plankW = doorW / plankCount;
        const browns = [0x6B3A20, 0x7A4528, 0x5E3118, 0x724022, 0x68371E];
        for (let p = 0; p < plankCount; p++) {
            const pGeo = new THREE.BoxGeometry(plankW - 0.02, h * 0.85, doorD);
            const pMat = new THREE.MeshStandardMaterial({
                color: browns[p % browns.length],
                roughness: 0.8,
                metalness: 0.05,
            });
            const plank = new THREE.Mesh(pGeo, pMat);
            plank.position.set(
                (p - (plankCount - 1) / 2) * plankW,
                h * 0.85 / 2 + 0.05,
                0
            );
            plank.castShadow = true;
            mesh.add(plank);
        }

        // Iron bands (horizontal strips)
        const bandMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, metalness: 0.8 });
        const bandPositions = [h * 0.2, h * 0.5, h * 0.75];
        for (const by of bandPositions) {
            const bGeo = new THREE.BoxGeometry(doorW + 0.02, 0.06, doorD + 0.02);
            const band = new THREE.Mesh(bGeo, bandMat);
            band.position.set(0, by, 0);
            mesh.add(band);
        }

        // Iron studs on bands
        const studGeo = new THREE.SphereGeometry(0.03, 4, 4);
        const studMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.3, metalness: 0.9 });
        for (const by of bandPositions) {
            for (let sx = -2; sx <= 2; sx++) {
                const stud = new THREE.Mesh(studGeo, studMat);
                stud.position.set(sx * doorW * 0.2, by, doorD / 2 + 0.02);
                mesh.add(stud);
            }
        }

        // Iron ring handle
        const ringGeo = new THREE.TorusGeometry(0.07, 0.015, 6, 12);
        const ring = new THREE.Mesh(ringGeo, bandMat);
        ring.position.set(doorW * 0.25, h * 0.45, doorD / 2 + 0.03);
        mesh.add(ring);

        // Ring mount plate
        const mountGeo = new THREE.BoxGeometry(0.08, 0.08, 0.02);
        const mount = new THREE.Mesh(mountGeo, bandMat);
        mount.position.set(doorW * 0.25, h * 0.45 + 0.07, doorD / 2 + 0.02);
        mesh.add(mount);

        // Hinges on left side
        const hingeMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: 0.4, metalness: 0.85 });
        for (const hy of [h * 0.25, h * 0.65]) {
            // Hinge plate
            const hpGeo = new THREE.BoxGeometry(0.15, 0.06, 0.02);
            const hinge = new THREE.Mesh(hpGeo, hingeMat);
            hinge.position.set(-doorW / 2 + 0.05, hy, doorD / 2 + 0.02);
            mesh.add(hinge);
            // Hinge barrel
            const hbGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.08, 6);
            const barrel = new THREE.Mesh(hbGeo, hingeMat);
            barrel.position.set(-doorW / 2 - 0.01, hy, doorD / 2 + 0.02);
            mesh.add(barrel);
        }
    }

    // ---------- COFFIN ----------
    _createCoffin(mesh, td, gs) {
        const h = td.height;

        // Stone base/pedestal
        const baseGeo = new THREE.BoxGeometry(gs * 0.85, 0.12, gs * 0.55);
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.9, metalness: 0.05 });
        const base = new THREE.Mesh(baseGeo, baseMat);
        base.position.y = 0.06;
        base.receiveShadow = true;
        mesh.add(base);

        // Coffin body - tapered shape (wider at shoulders, narrower at feet)
        // Use a custom shape approximated with boxes
        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x3a1515,  // Dark mahogany
            roughness: 0.55,
            metalness: 0.1,
        });

        // Main body (shoulder section)
        const bodyGeo = new THREE.BoxGeometry(gs * 0.7, h * 0.7, gs * 0.42);
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.position.set(0, 0.12 + h * 0.35, 0);
        body.castShadow = true;
        mesh.add(body);

        // Head section (slightly narrower)
        const headGeo = new THREE.BoxGeometry(gs * 0.15, h * 0.7, gs * 0.35);
        const headPart = new THREE.Mesh(headGeo, bodyMat);
        headPart.position.set(gs * 0.35 + gs * 0.075, 0.12 + h * 0.35, 0);
        mesh.add(headPart);

        // Foot section (narrower taper)
        const footGeo = new THREE.BoxGeometry(gs * 0.15, h * 0.7, gs * 0.3);
        const footPart = new THREE.Mesh(footGeo, bodyMat);
        footPart.position.set(-gs * 0.35 - gs * 0.075, 0.12 + h * 0.35, 0);
        mesh.add(footPart);

        // Lid
        const lidMat = new THREE.MeshStandardMaterial({ color: 0x2e1010, roughness: 0.5, metalness: 0.15 });
        const lidGeo = new THREE.BoxGeometry(gs * 0.75, 0.08, gs * 0.46);
        const lid = new THREE.Mesh(lidGeo, lidMat);
        lid.position.y = 0.12 + h * 0.7 + 0.04;
        mesh.add(lid);

        // Ornate cross on lid
        const ornMat = new THREE.MeshStandardMaterial({
            color: 0xc4a44a,
            roughness: 0.3,
            metalness: 0.7,
            emissive: 0x332200,
            emissiveIntensity: 0.2,
        });
        const crossV = new THREE.BoxGeometry(0.04, 0.02, 0.3);
        const crossVMesh = new THREE.Mesh(crossV, ornMat);
        crossVMesh.position.set(0, 0.12 + h * 0.7 + 0.09, 0);
        mesh.add(crossVMesh);
        const crossH = new THREE.BoxGeometry(0.04, 0.02, 0.04);
        const crossHGeo = new THREE.BoxGeometry(0.18, 0.02, 0.04);
        const crossHMesh = new THREE.Mesh(crossHGeo, ornMat);
        crossHMesh.position.set(0, 0.12 + h * 0.7 + 0.09, 0.06);
        mesh.add(crossHMesh);

        // Gold trim edges (thin metallic lines along coffin edges)
        const trimGeo = new THREE.BoxGeometry(gs * 0.76, 0.02, 0.02);
        const trimSideGeo = new THREE.BoxGeometry(0.02, 0.02, gs * 0.47);
        for (const zOff of [-gs * 0.23, gs * 0.23]) {
            const trim = new THREE.Mesh(trimGeo, ornMat);
            trim.position.set(0, 0.12 + h * 0.7 + 0.085, zOff);
            mesh.add(trim);
        }
        for (const xOff of [-gs * 0.375, gs * 0.375]) {
            const trim = new THREE.Mesh(trimSideGeo, ornMat);
            trim.position.set(xOff, 0.12 + h * 0.7 + 0.085, 0);
            mesh.add(trim);
        }

        // Purple velvet interior hint (visible as thin strip)
        const velvetMat = new THREE.MeshStandardMaterial({
            color: 0x4a1050,
            roughness: 0.9,
            emissive: 0x200030,
            emissiveIntensity: 0.3,
        });
        const velvetGeo = new THREE.BoxGeometry(gs * 0.6, 0.01, gs * 0.3);
        const velvet = new THREE.Mesh(velvetGeo, velvetMat);
        velvet.position.y = 0.12 + h * 0.7 + 0.005;
        mesh.add(velvet);

        // Dim red interior glow
        const coffinLight = new THREE.PointLight(0x880022, 0.4, 4);
        coffinLight.position.set(0, 0.12 + h * 0.5, 0);
        mesh.add(coffinLight);
    }

    // ---------- CASTLE HEART ----------
    _createCastleHeart(mesh, td, gs) {
        const h = td.height;

        // Dark ornate stone pedestal
        const pedMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.85, metalness: 0.1 });

        // Lower base (wider)
        const base1Geo = new THREE.CylinderGeometry(1.3, 1.4, 0.25, 8);
        const base1 = new THREE.Mesh(base1Geo, pedMat);
        base1.position.y = 0.125;
        base1.receiveShadow = true;
        mesh.add(base1);

        // Mid section
        const base2Geo = new THREE.CylinderGeometry(1.0, 1.3, 0.3, 8);
        const base2 = new THREE.Mesh(base2Geo, pedMat);
        base2.position.y = 0.4;
        mesh.add(base2);

        // Upper pedestal
        const base3Geo = new THREE.CylinderGeometry(0.7, 1.0, 0.2, 8);
        const base3 = new THREE.Mesh(base3Geo, pedMat);
        base3.position.y = 0.65;
        mesh.add(base3);

        // Carved detail rings on pedestal
        const detailMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.7 });
        const ringDetail1 = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.03, 4, 16), detailMat);
        ringDetail1.position.y = 0.25;
        ringDetail1.rotation.x = Math.PI / 2;
        mesh.add(ringDetail1);
        const ringDetail2 = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.025, 4, 16), detailMat);
        ringDetail2.position.y = 0.55;
        ringDetail2.rotation.x = Math.PI / 2;
        mesh.add(ringDetail2);

        // Blood vein lines on pedestal (red emissive thin lines)
        const veinMat = new THREE.MeshStandardMaterial({
            color: 0x880000,
            emissive: 0xaa0000,
            emissiveIntensity: 0.8,
            roughness: 0.5,
        });
        for (let i = 0; i < 8; i++) {
            const angle = (i / 8) * Math.PI * 2;
            const vGeo = new THREE.BoxGeometry(0.02, 0.55, 0.02);
            const vein = new THREE.Mesh(vGeo, veinMat);
            vein.position.set(
                Math.cos(angle) * 0.95,
                0.4,
                Math.sin(angle) * 0.95
            );
            vein.rotation.y = -angle;
            // Slight tilt inward
            const tiltAxis = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
            vein.rotateOnAxis(tiltAxis, 0.15);
            mesh.add(vein);
        }

        // Main crystal heart (large octahedron)
        const crystalMat = new THREE.MeshStandardMaterial({
            color: 0xcc0000,
            emissive: 0x660000,
            emissiveIntensity: 0.8,
            roughness: 0.2,
            metalness: 0.5,
            transparent: true,
            opacity: 0.9,
        });
        const crystalGeo = new THREE.OctahedronGeometry(0.6, 0);
        const crystal = new THREE.Mesh(crystalGeo, crystalMat);
        crystal.position.y = h + 0.3;
        crystal.castShadow = true;
        mesh.add(crystal);
        mesh.userData.crystal = crystal;
        mesh.userData.crystalMat = crystalMat;

        // Orbiting crystal shards
        const orbiters = [];
        const shardMat = new THREE.MeshStandardMaterial({
            color: 0xee2222,
            emissive: 0x880000,
            emissiveIntensity: 0.6,
            roughness: 0.25,
            metalness: 0.4,
            transparent: true,
            opacity: 0.85,
        });
        for (let i = 0; i < 4; i++) {
            const sGeo = new THREE.OctahedronGeometry(0.15, 0);
            const shard = new THREE.Mesh(sGeo, shardMat);
            shard.position.y = h + 0.3;
            mesh.add(shard);
            orbiters.push({
                mesh: shard,
                angle: (i / 4) * Math.PI * 2,
                radius: 0.9,
                speed: 0.8 + i * 0.15,
                yOffset: (i - 1.5) * 0.15,
            });
        }
        this._castleHeartOrbiters.push({ parent: mesh, orbiters, baseY: h + 0.3 });

        // Red pulsing PointLight
        const heartLight = new THREE.PointLight(0xff0000, 1.5, 18);
        heartLight.position.y = h + 0.3;
        mesh.add(heartLight);
        mesh.userData.heartLight = heartLight;

        // Floating blood particles (small red spheres that drift upward)
        const particles = [];
        const particleMat = new THREE.MeshStandardMaterial({
            color: 0xff0000,
            emissive: 0xff0000,
            emissiveIntensity: 1.0,
            transparent: true,
            opacity: 0.6,
        });
        for (let i = 0; i < 8; i++) {
            const pGeo = new THREE.SphereGeometry(0.03, 4, 4);
            const p = new THREE.Mesh(pGeo, particleMat);
            const a = Math.random() * Math.PI * 2;
            const r = 0.3 + Math.random() * 0.6;
            p.position.set(Math.cos(a) * r, h * 0.5 + Math.random() * h, Math.sin(a) * r);
            mesh.add(p);
            particles.push({
                mesh: p,
                baseAngle: a,
                radius: r,
                speed: 0.3 + Math.random() * 0.4,
                phase: Math.random() * Math.PI * 2,
            });
        }
        this._castleHeartParticles.push({ parent: mesh, particles, baseY: h * 0.3, maxY: h + 1.5 });
    }

    // ---------- WORKBENCH ----------
    _createWorkbench(mesh, td, gs) {
        const h = td.height;
        const tableW = gs * 0.85;
        const tableD = gs * 0.6;
        const topH = 0.1;
        const legH = h * 0.55;

        // Table legs
        const legMat = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.85, metalness: 0.05 });
        const legGeo = new THREE.BoxGeometry(0.1, legH, 0.1);
        const legPositions = [
            [-tableW / 2 + 0.07, legH / 2, -tableD / 2 + 0.07],
            [tableW / 2 - 0.07, legH / 2, -tableD / 2 + 0.07],
            [-tableW / 2 + 0.07, legH / 2, tableD / 2 - 0.07],
            [tableW / 2 - 0.07, legH / 2, tableD / 2 - 0.07],
        ];
        for (const lp of legPositions) {
            const leg = new THREE.Mesh(legGeo, legMat);
            leg.position.set(lp[0], lp[1], lp[2]);
            leg.castShadow = true;
            mesh.add(leg);
        }

        // Cross braces between legs
        const braceMat = new THREE.MeshStandardMaterial({ color: 0x3e2818, roughness: 0.9 });
        const braceGeo1 = new THREE.BoxGeometry(tableW - 0.14, 0.05, 0.05);
        for (const zz of [-tableD / 2 + 0.07, tableD / 2 - 0.07]) {
            const brace = new THREE.Mesh(braceGeo1, braceMat);
            brace.position.set(0, legH * 0.3, zz);
            mesh.add(brace);
        }

        // Thick table top
        const topMat = new THREE.MeshStandardMaterial({ color: 0x8B6B43, roughness: 0.75, metalness: 0.05 });
        const topGeo = new THREE.BoxGeometry(tableW, topH, tableD);
        const top = new THREE.Mesh(topGeo, topMat);
        top.position.y = legH + topH / 2;
        top.castShadow = true;
        top.receiveShadow = true;
        mesh.add(top);

        // Wood grain suggestion (thin lines on top)
        const grainMat = new THREE.MeshStandardMaterial({ color: 0x7a5e38, roughness: 0.8 });
        for (let g = -2; g <= 2; g++) {
            const grainGeo = new THREE.BoxGeometry(tableW - 0.1, 0.005, 0.015);
            const grain = new THREE.Mesh(grainGeo, grainMat);
            grain.position.set(0, legH + topH + 0.003, g * tableD * 0.18);
            mesh.add(grain);
        }

        // Tools on surface: small hammer
        const hammerMat = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.4, metalness: 0.7 });
        // Handle
        const hhGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.25);
        const hh = new THREE.Mesh(hhGeo, new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.8 }));
        hh.position.set(-0.15, legH + topH + 0.05, 0.08);
        hh.rotation.z = Math.PI / 2.5;
        mesh.add(hh);
        // Head
        const headGeo = new THREE.BoxGeometry(0.06, 0.04, 0.1);
        const hammerHead = new THREE.Mesh(headGeo, hammerMat);
        hammerHead.position.set(-0.26, legH + topH + 0.1, 0.08);
        mesh.add(hammerHead);

        // Tongs
        const tongsMat = new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.4, metalness: 0.7 });
        const tGeo1 = new THREE.CylinderGeometry(0.01, 0.01, 0.3);
        const tong1 = new THREE.Mesh(tGeo1, tongsMat);
        tong1.position.set(0.2, legH + topH + 0.04, -0.05);
        tong1.rotation.z = 0.1;
        tong1.rotation.x = 0.1;
        mesh.add(tong1);
        const tong2 = tong1.clone();
        tong2.position.z = -0.02;
        tong2.rotation.z = -0.05;
        mesh.add(tong2);

        // Wood shavings (tiny flat pieces)
        const shavingMat = new THREE.MeshStandardMaterial({ color: 0xc4a060, roughness: 0.9 });
        for (let s = 0; s < 6; s++) {
            const sGeo = new THREE.BoxGeometry(0.04 + Math.random() * 0.03, 0.005, 0.015 + Math.random() * 0.02);
            const shaving = new THREE.Mesh(sGeo, shavingMat);
            shaving.position.set(
                (Math.random() - 0.5) * tableW * 0.6,
                legH + topH + 0.003,
                (Math.random() - 0.5) * tableD * 0.5
            );
            shaving.rotation.y = Math.random() * Math.PI;
            mesh.add(shaving);
        }

        // Leather apron hanging from front
        const apronMat = new THREE.MeshStandardMaterial({
            color: 0x6B4226,
            roughness: 0.9,
            metalness: 0.0,
            side: THREE.DoubleSide,
        });
        const apronGeo = new THREE.PlaneGeometry(0.25, legH * 0.5);
        const apron = new THREE.Mesh(apronGeo, apronMat);
        apron.position.set(0, legH * 0.4, tableD / 2 + 0.01);
        mesh.add(apron);
    }

    // ---------- FORGE ----------
    _createForge(mesh, td, gs) {
        const h = td.height;

        // Stone/brick base
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x555550, roughness: 0.9, metalness: 0.05 });
        const brickMat = new THREE.MeshStandardMaterial({ color: 0x6a4030, roughness: 0.85 });
        const mortarMat = new THREE.MeshStandardMaterial({ color: 0x333330, roughness: 1.0 });

        // Main forge body (brick stack)
        const bodyGeo = new THREE.BoxGeometry(gs * 0.7, h * 0.6, gs * 0.7);
        const body = new THREE.Mesh(bodyGeo, brickMat);
        body.position.y = h * 0.3;
        body.castShadow = true;
        body.receiveShadow = true;
        mesh.add(body);

        // Brick pattern on front face
        const brickRows = 4;
        const brickCols = 3;
        for (let r = 0; r < brickRows; r++) {
            const rowY = h * 0.05 + r * (h * 0.6 / brickRows);
            // Horizontal mortar
            const hmGeo = new THREE.BoxGeometry(gs * 0.71, 0.02, 0.02);
            const hm = new THREE.Mesh(hmGeo, mortarMat);
            hm.position.set(0, rowY, gs * 0.35 + 0.01);
            mesh.add(hm);
            // Vertical mortar (staggered)
            const offset = (r % 2 === 0) ? 0 : gs * 0.12;
            for (let c = -1; c <= 1; c++) {
                const cx = c * gs * 0.23 + offset;
                if (Math.abs(cx) > gs * 0.35) continue;
                const vmGeo = new THREE.BoxGeometry(0.02, h * 0.6 / brickRows, 0.02);
                const vm = new THREE.Mesh(vmGeo, mortarMat);
                vm.position.set(cx, rowY + h * 0.3 / brickRows, gs * 0.35 + 0.01);
                mesh.add(vm);
            }
        }

        // Forge opening (dark recessed cavity at front)
        const openingGeo = new THREE.BoxGeometry(gs * 0.35, h * 0.3, 0.15);
        const openingMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 1.0 });
        const opening = new THREE.Mesh(openingGeo, openingMat);
        opening.position.set(0, h * 0.2, gs * 0.35 - 0.05);
        mesh.add(opening);

        // Glowing coals inside
        const coalMat = new THREE.MeshStandardMaterial({
            color: 0xff4400,
            emissive: 0xff3300,
            emissiveIntensity: 1.2,
            roughness: 0.8,
        });
        for (let c = 0; c < 5; c++) {
            const cGeo = new THREE.SphereGeometry(0.04 + Math.random() * 0.03, 4, 4);
            const coal = new THREE.Mesh(cGeo, coalMat);
            coal.position.set(
                (Math.random() - 0.5) * gs * 0.25,
                h * 0.08 + Math.random() * 0.05,
                gs * 0.3
            );
            mesh.add(coal);
        }
        // Coal bed
        const coalBedGeo = new THREE.BoxGeometry(gs * 0.3, 0.04, 0.1);
        const coalBedMat = new THREE.MeshStandardMaterial({
            color: 0xcc3300,
            emissive: 0xaa2200,
            emissiveIntensity: 0.8,
        });
        const coalBed = new THREE.Mesh(coalBedGeo, coalBedMat);
        coalBed.position.set(0, h * 0.06, gs * 0.3);
        mesh.add(coalBed);

        // Chimney/hood above
        const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x444440, roughness: 0.85, metalness: 0.1 });
        // Tapered hood
        const hoodGeo = new THREE.CylinderGeometry(gs * 0.2, gs * 0.4, h * 0.3, 6);
        const hood = new THREE.Mesh(hoodGeo, chimneyMat);
        hood.position.y = h * 0.6 + h * 0.15;
        hood.castShadow = true;
        mesh.add(hood);
        // Chimney pipe
        const pipeGeo = new THREE.CylinderGeometry(gs * 0.12, gs * 0.18, h * 0.4, 6);
        const pipe = new THREE.Mesh(pipeGeo, chimneyMat);
        pipe.position.y = h * 0.6 + h * 0.3 + h * 0.2;
        pipe.castShadow = true;
        mesh.add(pipe);

        // Anvil next to forge
        const anvilMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.35, metalness: 0.85 });
        // Anvil base
        const abGeo = new THREE.BoxGeometry(0.25, 0.2, 0.15);
        const anvilBase = new THREE.Mesh(abGeo, anvilMat);
        anvilBase.position.set(gs * 0.55, 0.1, 0.1);
        mesh.add(anvilBase);
        // Anvil waist
        const awGeo = new THREE.BoxGeometry(0.18, 0.15, 0.12);
        const anvilWaist = new THREE.Mesh(awGeo, anvilMat);
        anvilWaist.position.set(gs * 0.55, 0.275, 0.1);
        mesh.add(anvilWaist);
        // Anvil top (T shape)
        const atGeo = new THREE.BoxGeometry(0.35, 0.08, 0.15);
        const anvilTop = new THREE.Mesh(atGeo, anvilMat);
        anvilTop.position.set(gs * 0.55, 0.39, 0.1);
        anvilTop.castShadow = true;
        mesh.add(anvilTop);
        // Anvil horn
        const hornGeo = new THREE.CylinderGeometry(0.01, 0.04, 0.12, 6);
        const horn = new THREE.Mesh(hornGeo, anvilMat);
        horn.position.set(gs * 0.55 + 0.2, 0.39, 0.1);
        horn.rotation.z = Math.PI / 2;
        mesh.add(horn);

        // Bellows on the side
        const bellowsMat = new THREE.MeshStandardMaterial({ color: 0x6B4226, roughness: 0.8 });
        const metalMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.4, metalness: 0.7 });
        // Top plate
        const bpGeo = new THREE.BoxGeometry(0.2, 0.02, 0.15);
        const bTop = new THREE.Mesh(bpGeo, metalMat);
        bTop.position.set(-gs * 0.5, h * 0.35, 0);
        mesh.add(bTop);
        // Bottom plate
        const bBot = new THREE.Mesh(bpGeo, metalMat);
        bBot.position.set(-gs * 0.5, h * 0.2, 0);
        mesh.add(bBot);
        // Accordion folds
        for (let f = 0; f < 3; f++) {
            const fGeo = new THREE.BoxGeometry(0.18, 0.01, 0.13);
            const fold = new THREE.Mesh(fGeo, bellowsMat);
            fold.position.set(-gs * 0.5, h * 0.22 + f * 0.04, 0);
            const scale = 1.0 + (f % 2 === 0 ? 0.1 : -0.05);
            fold.scale.x = scale;
            fold.scale.z = scale;
            mesh.add(fold);
        }
        // Nozzle
        const nozGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.15, 6);
        const nozzle = new THREE.Mesh(nozGeo, metalMat);
        nozzle.position.set(-gs * 0.38, h * 0.28, 0);
        nozzle.rotation.z = Math.PI / 2;
        mesh.add(nozzle);

        // Strong warm orange PointLight
        const forgeLight = new THREE.PointLight(0xff5500, 1.2, 10);
        forgeLight.position.set(0, h * 0.4, gs * 0.3);
        mesh.add(forgeLight);
        mesh.userData.forgeLight = forgeLight;

        // Ember particles (tracked for animation)
        const embers = [];
        const emberMat = new THREE.MeshStandardMaterial({
            color: 0xff6600,
            emissive: 0xff4400,
            emissiveIntensity: 1.5,
            transparent: true,
            opacity: 0.8,
        });
        for (let e = 0; e < 6; e++) {
            const eGeo = new THREE.SphereGeometry(0.015 + Math.random() * 0.01, 3, 3);
            const ember = new THREE.Mesh(eGeo, emberMat.clone());
            ember.position.set(
                (Math.random() - 0.5) * gs * 0.3,
                h * 0.4 + Math.random() * h * 0.5,
                gs * 0.25 + Math.random() * 0.1
            );
            mesh.add(ember);
            embers.push({
                mesh: ember,
                baseX: (Math.random() - 0.5) * gs * 0.3,
                baseZ: gs * 0.25 + Math.random() * 0.1,
                speed: 0.3 + Math.random() * 0.5,
                phase: Math.random() * Math.PI * 2,
                maxY: h + 0.8,
                startY: h * 0.3,
            });
        }
        this._forgeEmbers.push({ parent: mesh, embers });
    }

    // ---------- BLOOD PRESS ----------
    _createBloodPress(mesh, td, gs) {
        const h = td.height;

        // Dark iron base platform
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x2a2225, roughness: 0.6, metalness: 0.7 });
        const baseGeo = new THREE.BoxGeometry(gs * 0.8, 0.12, gs * 0.8);
        const base = new THREE.Mesh(baseGeo, baseMat);
        base.position.y = 0.06;
        base.receiveShadow = true;
        mesh.add(base);

        // Central cylinder (press body)
        const cylMat = new THREE.MeshStandardMaterial({
            color: 0x3a2830,
            roughness: 0.5,
            metalness: 0.75,
        });
        const cylGeo = new THREE.CylinderGeometry(0.25, 0.3, h * 0.6, 8);
        const cylinder = new THREE.Mesh(cylGeo, cylMat);
        cylinder.position.y = 0.12 + h * 0.3;
        cylinder.castShadow = true;
        mesh.add(cylinder);

        // Rust patches on cylinder
        const rustMat = new THREE.MeshStandardMaterial({
            color: 0x6a3a20,
            roughness: 0.9,
            metalness: 0.3,
        });
        for (let rp = 0; rp < 3; rp++) {
            const angle = rp * Math.PI * 0.7;
            const rpGeo = new THREE.BoxGeometry(0.08, 0.06, 0.02);
            const rust = new THREE.Mesh(rpGeo, rustMat);
            rust.position.set(
                Math.cos(angle) * 0.27,
                0.12 + h * 0.15 + rp * h * 0.15,
                Math.sin(angle) * 0.27
            );
            rust.rotation.y = -angle;
            mesh.add(rust);
        }

        // Press plunger on top
        const plungerMat = new THREE.MeshStandardMaterial({ color: 0x222020, roughness: 0.4, metalness: 0.8 });
        const plungerGeo = new THREE.CylinderGeometry(0.08, 0.08, h * 0.3, 6);
        const plunger = new THREE.Mesh(plungerGeo, plungerMat);
        plunger.position.y = 0.12 + h * 0.6 + h * 0.15;
        mesh.add(plunger);

        // Crank mechanism on top
        const crankArmGeo = new THREE.BoxGeometry(0.35, 0.03, 0.03);
        const crankArm = new THREE.Mesh(crankArmGeo, plungerMat);
        crankArm.position.y = 0.12 + h * 0.6 + h * 0.3 + 0.02;
        mesh.add(crankArm);
        // Crank handle
        const handleGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6);
        const handle = new THREE.Mesh(handleGeo, new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.7 }));
        handle.position.set(0.17, 0.12 + h * 0.6 + h * 0.3 + 0.07, 0);
        mesh.add(handle);

        // Collection basin underneath (concave-ish shape)
        const basinMat = new THREE.MeshStandardMaterial({
            color: 0x2e2028,
            roughness: 0.5,
            metalness: 0.6,
        });
        const basinGeo = new THREE.CylinderGeometry(0.4, 0.3, 0.12, 8, 1, true);
        const basin = new THREE.Mesh(basinGeo, basinMat);
        basin.position.set(gs * 0.3, 0.06, 0);
        mesh.add(basin);
        // Basin floor
        const bFloorGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.02, 8);
        const bFloor = new THREE.Mesh(bFloorGeo, basinMat);
        bFloor.position.set(gs * 0.3, 0.02, 0);
        mesh.add(bFloor);

        // Blood stain in basin
        const bloodMat = new THREE.MeshStandardMaterial({
            color: 0x880011,
            emissive: 0x440008,
            emissiveIntensity: 0.5,
            roughness: 0.3,
        });
        const bloodPoolGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.01, 8);
        const bloodPool = new THREE.Mesh(bloodPoolGeo, bloodMat);
        bloodPool.position.set(gs * 0.3, 0.03, 0);
        mesh.add(bloodPool);

        // Tubes/pipes connecting cylinder to basin
        const pipeMat = new THREE.MeshStandardMaterial({ color: 0x2a2225, roughness: 0.5, metalness: 0.65 });
        // Horizontal pipe
        const hpGeo = new THREE.CylinderGeometry(0.025, 0.025, gs * 0.25, 6);
        const hPipe = new THREE.Mesh(hpGeo, pipeMat);
        hPipe.position.set(gs * 0.15, 0.15, 0);
        hPipe.rotation.z = Math.PI / 2;
        mesh.add(hPipe);
        // Vertical drop pipe
        const vpGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.15, 6);
        const vPipe = new THREE.Mesh(vpGeo, pipeMat);
        vPipe.position.set(gs * 0.3, 0.12, 0);
        mesh.add(vPipe);

        // Second pipe from other side of cylinder
        const hpGeo2 = new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6);
        const hPipe2 = new THREE.Mesh(hpGeo2, pipeMat);
        hPipe2.position.set(-0.15, h * 0.3, 0.2);
        hPipe2.rotation.z = Math.PI / 2;
        hPipe2.rotation.y = Math.PI / 4;
        mesh.add(hPipe2);

        // Blood-red stained surfaces (splatters on base)
        const stainMat = new THREE.MeshStandardMaterial({
            color: 0x550010,
            emissive: 0x220005,
            emissiveIntensity: 0.3,
            roughness: 0.8,
        });
        for (let s = 0; s < 3; s++) {
            const sGeo = new THREE.BoxGeometry(0.08 + Math.random() * 0.05, 0.005, 0.06 + Math.random() * 0.04);
            const stain = new THREE.Mesh(sGeo, stainMat);
            stain.position.set(
                gs * 0.1 + Math.random() * gs * 0.3,
                0.125,
                (Math.random() - 0.5) * 0.3
            );
            stain.rotation.y = Math.random() * Math.PI;
            mesh.add(stain);
        }

        // Dim red glow
        const pressLight = new THREE.PointLight(0x880022, 0.5, 5);
        pressLight.position.set(0, h * 0.4, 0);
        mesh.add(pressLight);

        // Dripping blood effect tracking
        const drips = [];
        const dripMat = new THREE.MeshStandardMaterial({
            color: 0xcc0011,
            emissive: 0x660008,
            emissiveIntensity: 0.6,
            transparent: true,
            opacity: 0.8,
        });
        for (let d = 0; d < 3; d++) {
            const dGeo = new THREE.SphereGeometry(0.015, 4, 4);
            const drip = new THREE.Mesh(dGeo, dripMat.clone());
            drip.position.set(
                gs * 0.3 + (Math.random() - 0.5) * 0.1,
                0.15 + Math.random() * 0.1,
                (Math.random() - 0.5) * 0.08
            );
            mesh.add(drip);
            drips.push({
                mesh: drip,
                startY: 0.2,
                endY: 0.04,
                speed: 0.15 + Math.random() * 0.1,
                phase: Math.random() * Math.PI * 2,
                baseX: drip.position.x,
                baseZ: drip.position.z,
            });
        }
        this._bloodDrips.push({ parent: mesh, drips, basinX: gs * 0.3 });
    }

    // -------------------------------------------------------
    //  UPDATE
    // -------------------------------------------------------

    update(dt) {
        if (this.buildMode) {
            this.updatePreview();
        }

        this._animTime += dt;
        const t = this._animTime;

        // Castle heart animation
        if (this.castleHeart && this.castleHeart.mesh.children[0]) {
            // Crystal spin & bob (original logic preserved, targeting the crystal via userData)
            const crystal = this.castleHeart.mesh.userData.crystal;
            if (crystal) {
                crystal.rotation.y += dt;
                crystal.position.y = BUILDING_TYPES.castle_heart.height + 0.3 +
                    Math.sin(Date.now() * 0.002) * 0.3;
            } else {
                // Fallback to original logic
                this.castleHeart.mesh.children[0].rotation.y += dt;
                this.castleHeart.mesh.children[0].position.y = BUILDING_TYPES.castle_heart.height +
                    Math.sin(Date.now() * 0.002) * 0.3;
            }

            // Pulse the heart light based on fuel
            const heartLight = this.castleHeart.mesh.userData.heartLight;
            if (heartLight) {
                const fuelRatio = Math.min(this.castleHeartFuel / 100, 1);
                const pulse = Math.sin(Date.now() * 0.003) * 0.3 + 0.7;
                heartLight.intensity = (0.5 + fuelRatio * 1.5) * pulse;
            }

            // Pulse crystal emissive
            const crystalMat = this.castleHeart.mesh.userData.crystalMat;
            if (crystalMat) {
                const fuelRatio = Math.min(this.castleHeartFuel / 100, 1);
                crystalMat.emissiveIntensity = 0.3 + fuelRatio * 0.8 + Math.sin(Date.now() * 0.003) * 0.2;
            }
        }

        // Castle heart orbiting shards
        for (const group of this._castleHeartOrbiters) {
            for (const orb of group.orbiters) {
                orb.angle += orb.speed * dt;
                orb.mesh.position.x = Math.cos(orb.angle) * orb.radius;
                orb.mesh.position.z = Math.sin(orb.angle) * orb.radius;
                orb.mesh.position.y = group.baseY + orb.yOffset + Math.sin(t * 2 + orb.angle) * 0.1;
                orb.mesh.rotation.y += dt * 2;
                orb.mesh.rotation.x += dt * 1.5;
            }
        }

        // Castle heart floating particles
        for (const group of this._castleHeartParticles) {
            for (const p of group.particles) {
                p.mesh.position.y += p.speed * dt;
                p.mesh.position.x = Math.cos(p.baseAngle + t * 0.5) * p.radius;
                p.mesh.position.z = Math.sin(p.baseAngle + t * 0.5) * p.radius;
                if (p.mesh.position.y > group.maxY) {
                    p.mesh.position.y = group.baseY;
                }
                // Fade out near top
                const ratio = (p.mesh.position.y - group.baseY) / (group.maxY - group.baseY);
                p.mesh.material.opacity = 0.6 * (1 - ratio);
            }
        }

        // Forge ember animation
        for (const group of this._forgeEmbers) {
            for (const ember of group.embers) {
                ember.mesh.position.y += ember.speed * dt;
                ember.mesh.position.x = ember.baseX + Math.sin(t * 3 + ember.phase) * 0.05;
                ember.mesh.position.z = ember.baseZ + Math.cos(t * 2 + ember.phase) * 0.03;
                if (ember.mesh.position.y > ember.maxY) {
                    ember.mesh.position.y = ember.startY;
                }
                // Fade out near top
                const ratio = (ember.mesh.position.y - ember.startY) / (ember.maxY - ember.startY);
                ember.mesh.material.opacity = 0.8 * (1 - ratio * 0.7);
            }
            // Flicker forge light
            const forgeLight = group.parent.userData.forgeLight;
            if (forgeLight) {
                forgeLight.intensity = 1.0 + Math.sin(t * 8) * 0.2 + Math.sin(t * 13) * 0.1;
            }
        }

        // Blood press dripping animation
        for (const group of this._bloodDrips) {
            for (const drip of group.drips) {
                drip.mesh.position.y -= drip.speed * dt;
                if (drip.mesh.position.y < drip.endY) {
                    drip.mesh.position.y = drip.startY;
                    drip.mesh.position.x = drip.baseX + (Math.random() - 0.5) * 0.06;
                    drip.mesh.position.z = drip.baseZ + (Math.random() - 0.5) * 0.04;
                }
                // Stretch drip as it falls
                const fallRatio = 1 - (drip.mesh.position.y - drip.endY) / (drip.startY - drip.endY);
                drip.mesh.scale.y = 1 + fallRatio * 0.5;
                drip.mesh.scale.x = 1 - fallRatio * 0.2;
                drip.mesh.scale.z = 1 - fallRatio * 0.2;
            }
        }

        // Castle heart fuel consumption
        if (this.castleHeart) {
            this.castleHeartFuel -= CONFIG.CASTLE_HEART_FUEL_RATE * dt;
            if (this.castleHeartFuel < 0) this.castleHeartFuel = 0;
        }
    }

    fuelCastleHeart(amount) {
        if (!this.castleHeart) return false;
        if (this.player.resources.blood_essence < amount) return false;
        this.player.resources.blood_essence -= amount;
        this.castleHeartFuel += amount;
        return true;
    }

    removeBuilding(x, z) {
        for (let i = 0; i < this.buildings.length; i++) {
            const b = this.buildings[i];
            const dist = Math.sqrt((b.x - x) ** 2 + (b.z - z) ** 2);
            if (dist < this.gridSize) {
                this.engine.scene.remove(b.mesh);
                b.mesh.traverse(child => {
                    if (child.geometry) child.geometry.dispose();
                    if (child.material) child.material.dispose();
                });
                if (b === this.castleHeart) this.castleHeart = null;

                // Clean up animation references
                this._forgeEmbers = this._forgeEmbers.filter(g => g.parent !== b.mesh);
                this._bloodDrips = this._bloodDrips.filter(g => g.parent !== b.mesh);
                this._castleHeartOrbiters = this._castleHeartOrbiters.filter(g => g.parent !== b.mesh);
                this._castleHeartParticles = this._castleHeartParticles.filter(g => g.parent !== b.mesh);

                this.buildings.splice(i, 1);
                return true;
            }
        }
        return false;
    }

    getSaveData() {
        return {
            buildings: this.buildings.map(b => ({
                type: b.type,
                x: b.x,
                z: b.z,
            })),
            castleHeartFuel: this.castleHeartFuel,
        };
    }

    loadSaveData(data) {
        // Clear existing
        for (const b of this.buildings) {
            this.engine.scene.remove(b.mesh);
            b.mesh.traverse(child => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) child.material.dispose();
            });
        }
        this.buildings = [];
        this.castleHeart = null;

        // Clear animation trackers
        this._forgeEmbers = [];
        this._bloodDrips = [];
        this._castleHeartOrbiters = [];
        this._castleHeartParticles = [];

        // Rebuild
        for (const bd of data.buildings) {
            const building = this.createBuilding(bd.type, bd.x, bd.z);
            this.buildings.push(building);
            if (bd.type === 'castle_heart') this.castleHeart = building;
        }
        this.castleHeartFuel = data.castleHeartFuel || 0;
    }
}
