// daynight.js - Day/night cycle, sun damage, lighting changes

class DayNightCycle {
    constructor(engine) {
        this.engine = engine;
        this.time = 0.75; // Start at night (0 = midnight, 0.5 = noon, 1 = midnight)
        this.dayDuration = CONFIG.DAY_DURATION;
        this.isDay = false;
        this.sunAngle = 0;
        this.timeSpeed = 1;

        // Sky colors
        this.nightSkyColor = new THREE.Color(0x1a1a2e);
        this.daySkyColor = new THREE.Color(0x4488cc);
        this.dawnColor = new THREE.Color(0xcc6633);
        this.duskColor = new THREE.Color(0x884422);

        // Light intensities
        this.nightAmbient = 0.5;
        this.dayAmbient = 1.0;
        this.nightSunIntensity = 0.4;
        this.daySunIntensity = 1.5;
    }

    update(dt) {
        // Advance time
        this.time += (dt / this.dayDuration) * this.timeSpeed;
        if (this.time >= 1) this.time -= 1;

        // Calculate sun position
        this.sunAngle = this.time * Math.PI * 2;

        // Determine if day or night
        // Day: 0.25 - 0.75 (6am - 6pm)
        const dawn = 0.25;
        const dusk = 0.75;
        this.isDay = this.time > dawn && this.time < dusk;

        // Calculate transition factor
        let dayFactor = 0;
        const transitionWidth = 0.05;

        if (this.time > dawn && this.time < dawn + transitionWidth) {
            dayFactor = (this.time - dawn) / transitionWidth;
        } else if (this.time >= dawn + transitionWidth && this.time <= dusk - transitionWidth) {
            dayFactor = 1;
        } else if (this.time > dusk - transitionWidth && this.time < dusk) {
            dayFactor = 1 - (this.time - (dusk - transitionWidth)) / transitionWidth;
        }

        // Update lighting
        this.updateLighting(dayFactor);
        this.updateSky(dayFactor);
    }

    updateLighting(dayFactor) {
        const engine = this.engine;

        // Ambient light
        const ambientIntensity = THREE.MathUtils.lerp(this.nightAmbient, this.dayAmbient, dayFactor);
        engine.ambientLight.intensity = ambientIntensity;

        // Ambient color
        const ambientColor = new THREE.Color();
        ambientColor.lerpColors(
            new THREE.Color(0x334466),
            new THREE.Color(0x446688),
            dayFactor
        );
        engine.ambientLight.color.copy(ambientColor);

        // Sun/moon light
        const sunIntensity = THREE.MathUtils.lerp(this.nightSunIntensity, this.daySunIntensity, dayFactor);
        engine.sunLight.intensity = sunIntensity;

        // Sun position
        const sunX = Math.cos(this.sunAngle) * 80;
        const sunY = Math.sin(this.sunAngle) * 80;
        engine.sunLight.position.set(sunX, Math.abs(sunY) + 10, sunX * 0.5);

        // Sun color (warm during day, blue at night)
        const sunColor = new THREE.Color();
        sunColor.lerpColors(
            new THREE.Color(0x4466aa), // moonlight
            new THREE.Color(0xffeedd), // sunlight
            dayFactor
        );
        engine.sunLight.color.copy(sunColor);

        // Hemisphere light
        engine.hemiLight.intensity = THREE.MathUtils.lerp(0.4, 0.7, dayFactor);

        // Fog
        const fogColor = new THREE.Color();
        fogColor.lerpColors(this.nightSkyColor, new THREE.Color(0x667799), dayFactor);
        engine.scene.fog.color.copy(fogColor);

        // Tone mapping exposure
        engine.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.3, 2.0, dayFactor);

        // Shadow darkness follows sun
        engine.sunLight.shadow.camera.updateProjectionMatrix();
    }

    updateSky(dayFactor) {
        // Background color
        const bgColor = new THREE.Color();

        // Dawn/dusk transition
        const t = this.time;
        const dawn = 0.25;
        const dusk = 0.75;

        if (Math.abs(t - dawn) < 0.05) {
            const dawnFactor = 1 - Math.abs(t - dawn) / 0.05;
            bgColor.lerpColors(this.nightSkyColor, this.dawnColor, dawnFactor);
        } else if (Math.abs(t - dusk) < 0.05) {
            const duskFactor = 1 - Math.abs(t - dusk) / 0.05;
            bgColor.lerpColors(this.nightSkyColor, this.duskColor, duskFactor);
        } else {
            bgColor.lerpColors(this.nightSkyColor, this.daySkyColor, dayFactor);
        }

        this.engine.scene.background = bgColor;
    }

    getTimeString() {
        const hours = Math.floor(this.time * 24);
        const minutes = Math.floor((this.time * 24 - hours) * 60);
        return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
    }

    getHour() {
        return this.time * 24;
    }

    getSunDangerLevel() {
        if (!this.isDay) return 0;
        // Peak danger at noon
        const noon = 0.5;
        const distFromNoon = Math.abs(this.time - noon);
        return Math.max(0, 1 - distFromNoon * 4);
    }

    isPlayerInSunlight(playerPos, buildings) {
        if (!this.isDay) return false;
        // Check if player is under cover (inside building)
        // Simple check: is there a floor/wall nearby?
        if (!buildings) return true;
        for (const b of buildings) {
            if (b.type === 'floor' || b.type === 'wall') {
                const dist = Math.sqrt(
                    (b.x - playerPos.x) ** 2 + (b.z - playerPos.z) ** 2
                );
                if (dist < CONFIG.BUILD_GRID_SIZE * 2) return false;
            }
        }
        // Check if under tree canopy
        // (simplified)
        return true;
    }
}
