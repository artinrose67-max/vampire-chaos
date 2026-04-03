// engine.js - Three.js setup, camera, renderer, isometric view

class Engine {
    constructor() {
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.clock = new THREE.Clock();
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.mouseWorld = new THREE.Vector3();
        this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        this.particles = [];
        this.projectiles = [];
        this.damageNumbers = [];

        // Camera shake state
        this.cameraShake = { intensity: 0, duration: 0, elapsed: 0, active: false };
        this.cameraShakeOffset = new THREE.Vector3();
    }

    init() {
        // Scene
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0a0810);
        this.scene.fog = new THREE.FogExp2(0x0d0a1a, 0.0055);

        // Camera - slightly wider FOV for dramatic isometric feel
        const aspect = window.innerWidth / window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 500);
        this.cameraOffset = new THREE.Vector3(
            CONFIG.CAMERA_DISTANCE * 0.7,
            CONFIG.CAMERA_HEIGHT,
            CONFIG.CAMERA_DISTANCE * 0.7
        );
        this.camera.position.set(this.cameraOffset.x, this.cameraOffset.y, this.cameraOffset.z);
        this.camera.lookAt(0, 0, 0);

        // Renderer - high quality gothic rendering
        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            powerPreference: 'high-performance',
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.5));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.5;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        document.getElementById('game-container').appendChild(this.renderer.domElement);

        // Lighting
        this.setupLighting();

        // Events
        window.addEventListener('resize', () => this.onResize());
        window.addEventListener('mousemove', (e) => this.onMouseMove(e));

        // Ground reference for raycasting
        this.groundMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(CONFIG.WORLD_SIZE * 2, CONFIG.WORLD_SIZE * 2),
            new THREE.MeshBasicMaterial({ visible: false })
        );
        this.groundMesh.rotation.x = -Math.PI / 2;
        this.groundMesh.position.y = 0;
        this.scene.add(this.groundMesh);
    }

    setupLighting() {
        // Ambient light - deep blue-purple tint for gothic night atmosphere
        this.ambientLight = new THREE.AmbientLight(0x1a1233, 0.6);
        this.scene.add(this.ambientLight);

        // Directional light (sun/moon) - pale moonlight feel
        this.sunLight = new THREE.DirectionalLight(0xc8cce8, 0.7);
        this.sunLight.position.set(50, 80, 50);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 4096;
        this.sunLight.shadow.mapSize.height = 4096;
        this.sunLight.shadow.camera.near = 0.5;
        this.sunLight.shadow.camera.far = 250;
        this.sunLight.shadow.camera.left = -70;
        this.sunLight.shadow.camera.right = 70;
        this.sunLight.shadow.camera.top = 70;
        this.sunLight.shadow.camera.bottom = -70;
        this.sunLight.shadow.bias = -0.0005;
        this.sunLight.shadow.normalBias = 0.02;
        this.scene.add(this.sunLight);
        this.scene.add(this.sunLight.target);

        // Fill light - opposite direction to prevent pitch-black shadows
        this.fillLight = new THREE.DirectionalLight(0x2a1830, 0.35);
        this.fillLight.position.set(-40, 30, -40);
        this.scene.add(this.fillLight);

        // Rim light - subtle backlight for dramatic silhouettes
        this.rimLight = new THREE.DirectionalLight(0x4422aa, 0.4);
        this.rimLight.position.set(-30, 50, 30);
        this.scene.add(this.rimLight);

        // Player point light (vampire crimson glow) - stronger, larger radius
        this.playerLight = new THREE.PointLight(0xcc2211, 2.5, 45, 1.5);
        this.playerLight.position.set(0, 3, 0);
        this.scene.add(this.playerLight);

        // Secondary player glow - softer, wider aura
        this.playerAuraLight = new THREE.PointLight(0x880818, 1.2, 25, 2);
        this.playerAuraLight.position.set(0, 1, 0);
        this.scene.add(this.playerAuraLight);

        // Hemisphere light - sky/ground color contrast for gothic depth
        this.hemiLight = new THREE.HemisphereLight(0x1a1040, 0x0a0608, 0.5);
        this.scene.add(this.hemiLight);
    }

    onResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    onMouseMove(e) {
        this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

        // Raycast to ground plane
        this.raycaster.setFromCamera(this.mouse, this.camera);
        this.raycaster.ray.intersectPlane(this.groundPlane, this.mouseWorld);
    }

    // Camera shake for impacts, boss attacks, etc.
    shakeCamera(intensity, duration) {
        // Only override if this shake is stronger than current
        if (intensity > this.cameraShake.intensity * (1 - this.cameraShake.elapsed / Math.max(this.cameraShake.duration, 0.001))) {
            this.cameraShake.intensity = intensity;
            this.cameraShake.duration = duration;
            this.cameraShake.elapsed = 0;
            this.cameraShake.active = true;
        }
    }

    updateCamera(targetPos) {
        const target = new THREE.Vector3(targetPos.x, 0, targetPos.z);
        const desired = target.clone().add(this.cameraOffset);

        // Smoother camera follow
        this.camera.position.lerp(desired, 0.08);

        // Update player lights to follow
        this.playerLight.position.set(targetPos.x, 3, targetPos.z);
        this.playerAuraLight.position.set(targetPos.x, 1, targetPos.z);

        // Update sun light target to loosely follow player for better shadow coverage
        this.sunLight.target.position.set(targetPos.x, 0, targetPos.z);

        // Camera shake
        if (this.cameraShake.active) {
            this.cameraShake.elapsed += this.clock.getDelta() || 0.016;
            const progress = this.cameraShake.elapsed / this.cameraShake.duration;
            if (progress >= 1) {
                this.cameraShake.active = false;
                this.cameraShakeOffset.set(0, 0, 0);
            } else {
                // Damped shake - intensity decreases over duration
                const damping = 1 - progress;
                const shakeAmount = this.cameraShake.intensity * damping;
                this.cameraShakeOffset.set(
                    (Math.random() - 0.5) * 2 * shakeAmount,
                    (Math.random() - 0.5) * 1.5 * shakeAmount,
                    (Math.random() - 0.5) * 2 * shakeAmount
                );
            }
            this.camera.position.add(this.cameraShakeOffset);
        }

        const lookTarget = target.clone();
        lookTarget.y = 0;

        // Smooth look
        const currentLook = new THREE.Vector3();
        this.camera.getWorldDirection(currentLook);
        this.camera.lookAt(lookTarget);
    }

    // Particle system
    spawnParticle(pos, color, velocity, life, size) {
        const baseSize = size || 0.15;
        // Slightly varied sizes for more natural look
        const variedSize = baseSize * (0.85 + Math.random() * 0.3);
        const geo = new THREE.SphereGeometry(variedSize, 4, 4);
        const mat = new THREE.MeshBasicMaterial({ color: color, transparent: true });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(pos);
        this.scene.add(mesh);
        this.particles.push({
            mesh,
            velocity: velocity || new THREE.Vector3(
                (Math.random() - 0.5) * 4,
                Math.random() * 3 + 1,
                (Math.random() - 0.5) * 4
            ),
            life: life || 1,
            maxLife: life || 1,
        });
    }

    spawnParticleBurst(pos, color, count, speed, life) {
        for (let i = 0; i < count; i++) {
            const vel = new THREE.Vector3(
                (Math.random() - 0.5) * speed * 2,
                Math.random() * speed,
                (Math.random() - 0.5) * speed * 2
            );
            this.spawnParticle(pos.clone(), color, vel, life || 0.8, 0.1 + Math.random() * 0.15);
        }
    }

    // Blood splatter particles - directional burst away from hit direction
    spawnBloodSplatter(pos, direction, count) {
        count = count || 12;
        const baseColor = 0x8b0000;
        const colors = [0x8b0000, 0xaa0000, 0x660000, 0xcc1100];
        for (let i = 0; i < count; i++) {
            const spread = 0.6;
            const vel = new THREE.Vector3(
                direction.x * (2 + Math.random() * 3) + (Math.random() - 0.5) * spread * 4,
                Math.random() * 2.5 + 0.5,
                direction.z * (2 + Math.random() * 3) + (Math.random() - 0.5) * spread * 4
            );
            const color = colors[Math.floor(Math.random() * colors.length)];
            this.spawnParticle(pos.clone(), color, vel, 0.5 + Math.random() * 0.4, 0.06 + Math.random() * 0.12);
        }
    }

    // Ability VFX particles - swirling pattern around a position
    spawnAbilityVFX(pos, color, count, radius, duration) {
        count = count || 16;
        radius = radius || 2;
        duration = duration || 1.0;
        for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
            const r = radius * (0.5 + Math.random() * 0.5);
            const spawnPos = pos.clone();
            spawnPos.x += Math.cos(angle) * r;
            spawnPos.z += Math.sin(angle) * r;
            spawnPos.y += Math.random() * 1.5;

            // Swirling velocity - tangential + upward
            const tangentX = -Math.sin(angle) * 3 + (Math.random() - 0.5);
            const tangentZ = Math.cos(angle) * 3 + (Math.random() - 0.5);
            const vel = new THREE.Vector3(tangentX, 1.5 + Math.random() * 2, tangentZ);

            this.spawnParticle(spawnPos, color, vel, duration * (0.6 + Math.random() * 0.4), 0.08 + Math.random() * 0.12);
        }
    }

    spawnDamageNumber(pos, damage, color, type) {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');

        // Determine style based on type
        let fontSize = 52;
        let fillColor = color || '#ff4444';
        let outlineColor = '#000000';
        let outlineWidth = 4;

        if (type === 'critical') {
            fontSize = 68;
            fillColor = '#ffdd22';
            outlineColor = '#663300';
            outlineWidth = 5;
        } else if (type === 'heal') {
            fontSize = 50;
            fillColor = '#33ff66';
            outlineColor = '#003311';
        } else if (type === 'boss') {
            fontSize = 64;
            fillColor = color || '#ff6622';
            outlineColor = '#220000';
            outlineWidth = 5;
        }

        ctx.font = `bold ${fontSize}px Arial`;
        ctx.fillStyle = fillColor;
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = outlineWidth;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Drop shadow for depth
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetX = 2;
        ctx.shadowOffsetY = 2;

        const text = type === 'heal' ? `+${Math.round(damage)}` : Math.round(damage).toString();
        ctx.strokeText(text, 128, 64);
        ctx.fillText(text, 128, 64);

        const texture = new THREE.CanvasTexture(canvas);
        const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.position.copy(pos);
        sprite.position.y += 2;

        // Scale based on type
        const baseScale = type === 'critical' || type === 'boss' ? 3.0 : 2.4;
        sprite.scale.set(baseScale, baseScale * 0.5, 1);
        this.scene.add(sprite);

        this.damageNumbers.push({
            sprite,
            life: 1.0,
            velocity: new THREE.Vector3(
                (Math.random() - 0.5) * 1.0,
                type === 'critical' ? 4 : 3,
                0
            ),
        });
    }

    // Projectiles
    spawnProjectile(startPos, direction, speed, damage, color, range, owner, piercing) {
        const geo = new THREE.SphereGeometry(0.3, 6, 6);
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(startPos);
        mesh.position.y = 1;
        this.scene.add(mesh);

        // Glow
        const glowGeo = new THREE.SphereGeometry(0.6, 6, 6);
        const glowMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3 });
        const glow = new THREE.Mesh(glowGeo, glowMat);
        mesh.add(glow);

        const light = new THREE.PointLight(color, 1, 8);
        mesh.add(light);

        const proj = {
            mesh,
            direction: direction.normalize(),
            speed,
            damage,
            distanceTraveled: 0,
            maxDistance: range,
            owner,
            piercing: piercing || false,
            hit: new Set(),
        };
        this.projectiles.push(proj);
        return proj;
    }

    updateParticles(dt) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            if (p.life <= 0) {
                this.scene.remove(p.mesh);
                p.mesh.geometry.dispose();
                p.mesh.material.dispose();
                this.particles.splice(i, 1);
                continue;
            }
            p.mesh.position.add(p.velocity.clone().multiplyScalar(dt));
            p.velocity.y -= 5 * dt; // gravity
            p.mesh.material.opacity = p.life / p.maxLife;
            p.mesh.scale.setScalar(p.life / p.maxLife);
        }
    }

    updateProjectiles(dt, enemies, player) {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            const move = p.direction.clone().multiplyScalar(p.speed * dt);
            p.mesh.position.add(move);
            p.distanceTraveled += p.speed * dt;

            // Trail particles
            if (Math.random() < 0.5) {
                this.spawnParticle(
                    p.mesh.position.clone(),
                    p.mesh.material.color.getHex(),
                    new THREE.Vector3((Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2),
                    0.3,
                    0.08
                );
            }

            // Check if exceeded range
            if (p.distanceTraveled >= p.maxDistance) {
                this.removeProjectile(i);
                continue;
            }

            // Hit detection
            if (p.owner === 'player') {
                for (const enemy of enemies) {
                    if (enemy.dead || p.hit.has(enemy.id)) continue;
                    const dist = p.mesh.position.distanceTo(enemy.mesh.position);
                    if (dist < 1.5) {
                        enemy.takeDamage(p.damage, p.mesh.position);
                        p.hit.add(enemy.id);
                        this.spawnParticleBurst(enemy.mesh.position.clone(), 0xff0000, 8, 3);
                        if (!p.piercing) {
                            this.removeProjectile(i);
                            break;
                        }
                    }
                }
            } else if (p.owner === 'enemy' && player) {
                const dist = p.mesh.position.distanceTo(player.mesh.position);
                if (dist < 1.5) {
                    player.takeDamage(p.damage);
                    this.spawnParticleBurst(player.mesh.position.clone(), 0xff0000, 6, 2);
                    this.removeProjectile(i);
                    continue;
                }
            }
        }
    }

    removeProjectile(index) {
        const p = this.projectiles[index];
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.projectiles.splice(index, 1);
    }

    updateDamageNumbers(dt) {
        for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
            const d = this.damageNumbers[i];
            d.life -= dt * 1.5;
            if (d.life <= 0) {
                this.scene.remove(d.sprite);
                d.sprite.material.map.dispose();
                d.sprite.material.dispose();
                this.damageNumbers.splice(i, 1);
                continue;
            }
            d.sprite.position.add(d.velocity.clone().multiplyScalar(dt));
            d.sprite.material.opacity = d.life;
        }
    }

    render() {
        this.renderer.render(this.scene, this.camera);
    }
}
