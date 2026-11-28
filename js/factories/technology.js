// @ts-check
/**
 * Technology objects creation
 * Handles monitor, keyboard, mouse, laptop, and other tech items
 */

import * as THREE from 'three/webgpu';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import {
    applyOrigin,
    createBeveledBox,
    createKeycapGeometry,
    createRoughnessVariationTexture,
    createScreenSmudgeTexture,
    addContactShadow
} from '../systems/utils.js';
import { LIGHTING_CONFIG, OBJECT_ORIGINS } from '../config/config.js';
import { MonitorRenderer } from './monitor-renderer.js';

export class TechnologyFactory {
    constructor(lightingSystem = null) {
        this.lightingSystem = lightingSystem;
        // Use centralized origins from config
        this.origins = OBJECT_ORIGINS.technology;

        // Renders the initial screen content: the monitor
        // used to hand-draw a chrome-less static page here, then swap to MonitorRenderer's
        // full browser-window rendering on the first scroll tick, visibly changing the
        // screen's design. Using the same renderer for the initial frame means there's
        // one content source and no first-scroll swap.
        this.monitorRenderer = new MonitorRenderer();
        /** @type {THREE.CanvasTexture | null} */
        this.monitorTexture = null;
        /** @type {Record<string, any> | null} */
        this._monitorAssets = null;
    }

    /**
     * Build shared monitor geometries, materials, and glare shader once so both
     * desk monitors reuse identical GPU resources and shader variants.
     */
    _getMonitorAssets() {
        if (this._monitorAssets) return this._monitorAssets;

        const offsets = {
            led:        { x: 1.3, y: 1.25, z: 0.02  },
            upperJoint: { x: 0,   y: 0.95, z: -0.08 },
            lowerJoint: { x: 0,   y: 0.35, z: -0.08 },
            basePlate:  { x: 0,   y: -0.14, z: -0.08 }
        };

        if (!this.monitorTexture) {
            this.monitorTexture = new THREE.CanvasTexture(this.monitorRenderer.createMonitorCanvas(0));
            this.monitorTexture.colorSpace = THREE.SRGBColorSpace;
            this.monitorTexture.anisotropy = 16;
            this.monitorTexture.minFilter = THREE.LinearMipmapLinearFilter;
            this.monitorTexture.magFilter = THREE.LinearFilter;
            this.monitorTexture.generateMipmaps = true;
        }
        const texture = this.monitorTexture;
        const roughnessMap = createRoughnessVariationTexture();

        const frontScreenMaterial = new THREE.MeshPhysicalMaterial({
            map: texture,
            emissive: 0xaabbcc,
            emissiveMap: texture,
            emissiveIntensity: 1.15,
            roughness: 0.15,
            roughnessMap: createScreenSmudgeTexture(),
            metalness: 0.0,
            clearcoat: 0.45,
            clearcoatRoughness: 0.08,
            envMapIntensity: LIGHTING_CONFIG.environment.screen
        });

        const sideScreenMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.5,
            metalness: 0.5
        });

        const screenMaterials = [
            sideScreenMaterial, // +x
            sideScreenMaterial, // -x
            sideScreenMaterial, // +y
            sideScreenMaterial, // -y
            frontScreenMaterial, // +z (Front)
            sideScreenMaterial  // -z
        ];

        const glareMaterial = this.lightingSystem
            ? this.lightingSystem.createGlareMaterial({
                glareIntensity: 0.35,
                glareSharpness: 6.0,
                fresnelPower: 2.5
            })
            : new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.05,
                depthWrite: false,
                blending: THREE.AdditiveBlending
            });

        // Control buttons — merged once
        const buttonGeometry = new THREE.BoxGeometry(0.08, 0.03, 0.02);
        const buttonGeometries = [];
        for (let i = 0; i < 3; i++) {
            const bg = buttonGeometry.clone();
            bg.translate(offsets.led.x - 0.15, offsets.led.y + 0.1 + (i * 0.05), offsets.led.z);
            buttonGeometries.push(bg);
        }
        const mergedButtonsGeo = BufferGeometryUtils.mergeGeometries(buttonGeometries);
        buttonGeometries.forEach((g) => g.dispose());
        buttonGeometry.dispose();

        // Joint spheres — merged once
        const jointGeometry = new THREE.SphereGeometry(0.08, 16, 16);
        const upperJointGeo = jointGeometry.clone();
        upperJointGeo.translate(offsets.upperJoint.x, offsets.upperJoint.y, offsets.upperJoint.z);
        const lowerJointGeo = jointGeometry.clone();
        lowerJointGeo.translate(offsets.lowerJoint.x, offsets.lowerJoint.y, offsets.lowerJoint.z);
        const mergedJointsGeo = BufferGeometryUtils.mergeGeometries([upperJointGeo, lowerJointGeo]);
        upperJointGeo.dispose();
        lowerJointGeo.dispose();
        jointGeometry.dispose();

        // Rubber feet — merged once
        const footGeometry = new THREE.CylinderGeometry(0.04, 0.04, 0.02, 16);
        const footOffsets = [
            { x: -0.15, y: 0, z: -0.1 },
            { x:  0.15, y: 0, z: -0.1 },
            { x: -0.15, y: 0, z:  0.1 },
            { x:  0.15, y: 0, z:  0.1 }
        ];
        const footGeometries = footOffsets.map((footOff) => {
            const fg = footGeometry.clone();
            fg.translate(
                offsets.basePlate.x + footOff.x,
                offsets.basePlate.y + footOff.y,
                offsets.basePlate.z + footOff.z
            );
            return fg;
        });
        const mergedFeetGeo = BufferGeometryUtils.mergeGeometries(footGeometries);
        footGeometries.forEach((g) => g.dispose());
        footGeometry.dispose();

        this._monitorAssets = {
            screenGeometry: new THREE.BoxGeometry(3.2, 1.4, 0.05),
            screenMaterials,
            glareGeometry: new THREE.PlaneGeometry(3.18, 1.38),
            glareMaterial,
            bezelGeometry: createBeveledBox(3.4, 1.6, 0.12, 0.006, 3),
            bezelMaterial: new THREE.MeshPhysicalMaterial({
                color: 0x1a1a1a,
                roughness: 0.3,
                roughnessMap,
                metalness: 0.0,
                clearcoat: 0.2,
                clearcoatRoughness: 0.55
            }),
            innerBezelGeometry: createBeveledBox(3.25, 1.45, 0.08, 0.005, 3),
            innerBezelMaterial: new THREE.MeshStandardMaterial({
                color: 0x0a0a0a,
                roughness: 0.1,
                metalness: 0.9
            }),
            ledGeometry: new THREE.SphereGeometry(0.02, 8, 8),
            ledMaterial: new THREE.MeshStandardMaterial({
                color: 0x00ff00,
                emissive: 0x00ff00,
                emissiveIntensity: 1.0,
                transparent: true,
                opacity: 0.8
            }),
            mergedButtonsGeo,
            buttonMaterial: new THREE.MeshStandardMaterial({
                color: 0x2a2a2a,
                roughness: 0.2,
                metalness: 0.8
            }),
            armGeometry: new THREE.CylinderGeometry(0.06, 0.08, 2, 16),
            armMaterial: new THREE.MeshStandardMaterial({
                color: 0x2a2a2a,
                roughness: 0.4,
                roughnessMap,
                metalness: 0.7
            }),
            mergedJointsGeo,
            jointMaterial: new THREE.MeshStandardMaterial({
                color: 0x3a3a3a,
                roughness: 0.2,
                roughnessMap,
                metalness: 0.8
            }),
            baseGeometry: new THREE.CylinderGeometry(0.25, 0.35, 0.12, 24),
            baseMaterial: new THREE.MeshStandardMaterial({
                color: 0x1a1a1a,
                roughness: 0.4,
                roughnessMap,
                metalness: 0.6
            }),
            basePlateGeometry: new THREE.CylinderGeometry(0.35, 0.35, 0.02, 24),
            basePlateMaterial: new THREE.MeshStandardMaterial({
                color: 0x1a1a1a,
                roughness: 0.3,
                metalness: 0.9
            }),
            mergedFeetGeo,
            footMaterial: new THREE.MeshStandardMaterial({
                color: 0x2a2a2a,
                roughness: 0.9,
                metalness: 0.0
            }),
            logoGeometry: new THREE.BoxGeometry(0.1, 0.01, 0.05),
            logoMaterial: new THREE.MeshStandardMaterial({
                color: 0xaaaaaa,
                roughness: 0.2,
                metalness: 0.8
            })
        };

        return this._monitorAssets;
    }

    /**
     * Create realistic computer monitor with detailed design.
     * Both left and right monitors share geometries, materials, and glare shader.
     * @param {{ x: number, y: number, z: number, rotationX: number, rotationY: number, rotationZ: number }} [origin]
     */
    createMonitor(origin = this.origins.monitor) {
        const group = new THREE.Group();
        const assets = this._getMonitorAssets();

        const offsets = {
            screen:     { x: 0,   y: 1.35,  z: 0.05  },
            bezel:      { x: 0,   y: 1.35,  z: 0     },
            innerBezel: { x: 0,   y: 1.35,  z: -0.02 },
            led:        { x: 1.3, y: 1.25,  z: 0.02  },
            arm:        { x: 0,   y: 0.65,  z: -0.08 },
            base:       { x: 0,   y: -0.09, z: -0.08 },
            basePlate:  { x: 0,   y: -0.14, z: -0.08 },
            logo:       { x: 0,   y: -0.07, z: 0.02  }
        };

        const screen = new THREE.Mesh(assets.screenGeometry, assets.screenMaterials);
        screen.position.set(offsets.screen.x, offsets.screen.y, offsets.screen.z);
        screen.castShadow = false;
        screen.receiveShadow = false;
        screen.userData = { isScreen: true };
        group.add(screen);

        const glareOverlay = new THREE.Mesh(assets.glareGeometry, assets.glareMaterial);
        glareOverlay.position.set(offsets.screen.x, offsets.screen.y, offsets.screen.z + 0.03);
        glareOverlay.renderOrder = 1;
        if (this.lightingSystem) {
            glareOverlay.userData.glareMaterial = assets.glareMaterial;
        }
        group.add(glareOverlay);

        const bezel = new THREE.Mesh(assets.bezelGeometry, assets.bezelMaterial);
        bezel.position.set(offsets.bezel.x, offsets.bezel.y, offsets.bezel.z);
        bezel.castShadow = true;
        bezel.receiveShadow = true;
        group.add(bezel);

        const innerBezel = new THREE.Mesh(assets.innerBezelGeometry, assets.innerBezelMaterial);
        innerBezel.position.set(offsets.innerBezel.x, offsets.innerBezel.y, offsets.innerBezel.z);
        innerBezel.castShadow = true;
        innerBezel.receiveShadow = true;
        group.add(innerBezel);

        const led = new THREE.Mesh(assets.ledGeometry, assets.ledMaterial);
        led.position.set(offsets.led.x, offsets.led.y, offsets.led.z);
        group.add(led);

        const mergedButtons = new THREE.Mesh(assets.mergedButtonsGeo, assets.buttonMaterial);
        mergedButtons.castShadow = true;
        group.add(mergedButtons);

        const arm = new THREE.Mesh(assets.armGeometry, assets.armMaterial);
        arm.position.set(offsets.arm.x, offsets.arm.y, offsets.arm.z);
        arm.castShadow = true;
        arm.receiveShadow = true;
        group.add(arm);

        const mergedJoints = new THREE.Mesh(assets.mergedJointsGeo, assets.jointMaterial);
        mergedJoints.castShadow = true;
        mergedJoints.receiveShadow = true;
        group.add(mergedJoints);

        const base = new THREE.Mesh(assets.baseGeometry, assets.baseMaterial);
        base.position.set(offsets.base.x, offsets.base.y, offsets.base.z);
        base.castShadow = true;
        base.receiveShadow = true;
        group.add(base);

        const basePlate = new THREE.Mesh(assets.basePlateGeometry, assets.basePlateMaterial);
        basePlate.position.set(offsets.basePlate.x, offsets.basePlate.y, offsets.basePlate.z);
        basePlate.castShadow = true;
        basePlate.receiveShadow = true;
        group.add(basePlate);

        const mergedFeet = new THREE.Mesh(assets.mergedFeetGeo, assets.footMaterial);
        mergedFeet.castShadow = true;
        group.add(mergedFeet);

        const logo = new THREE.Mesh(assets.logoGeometry, assets.logoMaterial);
        logo.position.set(offsets.logo.x, offsets.logo.y, offsets.logo.z);
        logo.castShadow = true;
        group.add(logo);

        // A soft, texture-backed contact card grounds the stand without another
        // shadow map or a second light source.
        addContactShadow(group, 1.0, 0.9, -0.21);

        applyOrigin(group, origin, true); // Static object
        group.userData.name = 'monitor';
        group.userData.label = 'Monitor - About Me';
        return group;
    }

    createMouse() {
        const group = new THREE.Group();
        const origin = this.origins.mouse;
        const shellMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x262a2f,
            roughness: 0.64,
            roughnessMap: createRoughnessVariationTexture(),
            metalness: 0.015,
            clearcoat: 0.08,
            clearcoatRoughness: 0.65
        });
        const seamMaterial = new THREE.MeshStandardMaterial({ color: 0x090c10, roughness: 0.9 });
        const baseY = 0.014;
        const point = (x, y) => new THREE.Vector3(x, y, 0);

        // Local -Z is the nose. The +X flank carries the fingers; the -X
        // flank forms a soft C, from the thumb shelf into the recessed waist.
        const fingerCurve = new THREE.CubicBezierCurve3(
            point(-0.018, 0.253), point(0.042, 0.258),
            point(0.113, 0.112), point(0.106, 0.017)
        );
        const profile = new THREE.CurvePath();
        profile.add(fingerCurve);
        profile.add(new THREE.CubicBezierCurve3(
            point(0.106, 0.017), point(0.073, 0.001),
            point(-0.096, 0.001), point(-0.118, 0.019)
        ));
        profile.add(new THREE.CubicBezierCurve3(
            point(-0.118, 0.019), point(-0.139, 0.045),
            point(-0.035, 0.043), point(-0.036, 0.105)
        ));
        profile.add(new THREE.CubicBezierCurve3(
            point(-0.036, 0.105), point(-0.032, 0.150),
            point(-0.080, 0.173), point(-0.067, 0.208)
        ));
        profile.add(new THREE.CubicBezierCurve3(
            point(-0.067, 0.208), point(-0.060, 0.238),
            point(-0.046, 0.253), point(-0.018, 0.253)
        ));
        const stations = [
            { z: -0.187, width: 0.01, height: 0.035 },
            { z: -0.170, width: 0.48, height: 0.38 },
            { z: -0.135, width: 0.82, height: 0.72 },
            { z: -0.075, width: 0.96, height: 0.94 },
            { z: 0.000, width: 1.00, height: 1.00 },
            { z: 0.070, width: 1.00, height: 0.94 },
            { z: 0.130, width: 0.86, height: 0.70 },
            { z: 0.170, width: 0.53, height: 0.37 },
            { z: 0.187, width: 0.01, height: 0.035 }
        ];
        const sectionAt = (z) => {
            let index = stations.findIndex((station, i) => i < stations.length - 1 && z <= stations[i + 1].z);
            if (index < 0) index = stations.length - 2;
            const a = stations[index];
            const b = stations[index + 1];
            const previous = stations[Math.max(0, index - 1)];
            const next = stations[Math.min(stations.length - 1, index + 2)];
            const span = b.z - a.z;
            const t = THREE.MathUtils.clamp((z - a.z) / span, 0, 1);
            const interpolate = (key) => {
                const slopeA = (b[key] - previous[key]) / (b.z - previous.z);
                const slopeB = (next[key] - a[key]) / (next.z - a.z);
                return (2 * t ** 3 - 3 * t ** 2 + 1) * a[key]
                    + (t ** 3 - 2 * t ** 2 + t) * span * slopeA
                    + (-2 * t ** 3 + 3 * t ** 2) * b[key]
                    + (t ** 3 - t ** 2) * span * slopeB;
            };
            return { width: interpolate('width'), height: interpolate('height') };
        };
        const loftPoint = (z, crossPoint) => {
            const section = sectionAt(z);
            return new THREE.Vector3(crossPoint.x * section.width, baseY + crossPoint.y * section.height, z);
        };
        const fingerPoint = (z, u) => loftPoint(z, fingerCurve.getPoint(u));
        const fingerNormal = (z, u) => {
            const along = fingerPoint(z + 0.0005, u).sub(fingerPoint(z - 0.0005, u));
            const across = fingerPoint(z, Math.min(1, u + 0.0005)).sub(fingerPoint(z, Math.max(0, u - 0.0005)));
            return along.cross(across).normalize();
        };
        const crossPoints = profile.getSpacedPoints(44);
        const rows = 32;
        const ringSize = crossPoints.length;
        const vertices = [];
        const uvs = [];
        const indices = [];
        for (let i = 0; i <= rows; i++) {
            const z = THREE.MathUtils.lerp(-0.187, 0.187, i / rows);
            const section = sectionAt(z);
            const v = i / rows;
            for (let j = 0; j < ringSize; j++) {
                const crossPoint = crossPoints[j];
                vertices.push(
                    crossPoint.x * section.width,
                    baseY + crossPoint.y * section.height,
                    z
                );
                uvs.push(j / (ringSize - 1), v);
            }
        }
        for (let i = 0; i < rows; i++) {
            for (let j = 0; j < ringSize - 1; j++) {
                const a = i * ringSize + j;
                const b = a + ringSize;
                indices.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        const shellGeometry = new THREE.BufferGeometry();
        shellGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        shellGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        shellGeometry.setIndex(indices);
        shellGeometry.computeVertexNormals();
        const shell = new THREE.Mesh(shellGeometry, shellMaterial);
        shell.castShadow = shell.receiveShadow = true;
        group.add(shell);

        const footprint = new THREE.Shape();
        footprint.moveTo(0, -0.188);
        footprint.bezierCurveTo(-0.073, -0.188, -0.117, -0.135, -0.122, -0.047);
        footprint.bezierCurveTo(-0.128, 0.050, -0.109, 0.143, -0.058, 0.176);
        footprint.bezierCurveTo(-0.008, 0.203, 0.073, 0.183, 0.103, 0.118);
        footprint.bezierCurveTo(0.126, 0.062, 0.117, -0.063, 0.090, -0.128);
        footprint.bezierCurveTo(0.067, -0.175, 0.029, -0.188, 0, -0.188);
        const baseGeometry = new THREE.ExtrudeGeometry(footprint, {
            depth: 0.011, bevelEnabled: true, bevelSegments: 2,
            bevelSize: 0.0018, bevelThickness: 0.0015, curveSegments: 16
        });
        baseGeometry.rotateX(Math.PI / 2);
        const base = new THREE.Mesh(baseGeometry, new THREE.MeshStandardMaterial({ color: 0x16191d, roughness: 0.83 }));
        base.position.y = 0.012;
        base.castShadow = base.receiveShadow = true;
        group.add(base);

        // Both clicks run lengthwise on the same outside face. The rounded
        // corners trim only the corners, preserving full, usable panel areas.
        const makePanelGeometry = (startZ, endZ, startU, endU, lift) => {
            const positions = [];
            const panelIndices = [];
            const longitudinalSegments = 16;
            const acrossSegments = 6;
            const cornerZ = Math.min(0.010, (endZ - startZ) / 4);
            const cornerU = Math.min(0.040, (endU - startU) / 4);
            for (let i = 0; i <= longitudinalSegments; i++) {
                const z = THREE.MathUtils.lerp(startZ, endZ, i / longitudinalSegments);
                const endDistance = Math.min(z - startZ, endZ - z);
                const inset = endDistance < cornerZ
                    ? cornerU * (1 - Math.sqrt(Math.max(0, 1 - (1 - endDistance / cornerZ) ** 2)))
                    : 0;
                for (let j = 0; j <= acrossSegments; j++) {
                    const u = THREE.MathUtils.lerp(startU + inset, endU - inset, j / acrossSegments);
                    const vertex = fingerPoint(z, u).addScaledVector(fingerNormal(z, u), lift);
                    positions.push(vertex.x, vertex.y, vertex.z);
                }
            }
            for (let i = 0; i < longitudinalSegments; i++) {
                for (let j = 0; j < acrossSegments; j++) {
                    const a = i * (acrossSegments + 1) + j;
                    const b = a + acrossSegments + 1;
                    panelIndices.push(a, b, a + 1, b, b + 1, a + 1);
                }
            }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geometry.setIndex(panelIndices);
            geometry.computeVertexNormals();
            return geometry;
        };
        const clickMaterial = new THREE.MeshPhysicalMaterial({ color: 0x32373e, roughness: 0.53, metalness: 0.015, clearcoat: 0.08 });
        const clickPanelGeometries = [
            makePanelGeometry(-0.149, 0.029, 0.035, 0.405, 0.0014),
            makePanelGeometry(-0.149, 0.029, 0.485, 0.935, 0.0014)
        ];
        const clickPanels = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(clickPanelGeometries), clickMaterial);
        clickPanelGeometries.forEach((g) => g.dispose());
        clickPanels.castShadow = clickPanels.receiveShadow = true;
        group.add(clickPanels);

        const seamGeometries = [];
        for (const u of [0.018, 0.445, 0.951]) {
            const seamPoints = [];
            for (let i = 0; i <= 20; i++) {
                const z = THREE.MathUtils.lerp(-0.148, 0.030, i / 20);
                seamPoints.push(fingerPoint(z, u).addScaledVector(fingerNormal(z, u), 0.0010));
            }
            seamGeometries.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seamPoints), 20, 0.0008, 4, false));
        }
        const rearSeamPoints = [];
        for (let i = 0; i <= 16; i++) {
            const u = THREE.MathUtils.lerp(0.018, 0.951, i / 16);
            rearSeamPoints.push(fingerPoint(0.031, u).addScaledVector(fingerNormal(0.031, u), 0.0010));
        }
        seamGeometries.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rearSeamPoints), 16, 0.0008, 4, false));
        const mergedSeams = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(seamGeometries), seamMaterial);
        seamGeometries.forEach((g) => g.dispose());
        mergedSeams.castShadow = false;
        mergedSeams.receiveShadow = true;
        group.add(mergedSeams);

        // The wheel axis follows the transverse face tangent. Only its rubber
        // crown emerges from the recessed slot in the shared button seam.
        const wheelZ = -0.087;
        const wheelU = 0.445;
        const wheelSlot = new THREE.Mesh(makePanelGeometry(wheelZ - 0.029, wheelZ + 0.029, 0.409, 0.481, 0.0020), seamMaterial);
        wheelSlot.castShadow = false;
        wheelSlot.receiveShadow = true;
        group.add(wheelSlot);
        const wheelGroup = new THREE.Group();
        const wheelAxis = fingerPoint(wheelZ, wheelU + 0.001).sub(fingerPoint(wheelZ, wheelU - 0.001)).normalize();
        wheelGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), wheelAxis);
        wheelGroup.position.copy(fingerPoint(wheelZ, wheelU).addScaledVector(fingerNormal(wheelZ, wheelU), -0.007));
        const tireMaterial = new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.85 });
        const hubMaterial = new THREE.MeshStandardMaterial({ color: 0x6a7077, roughness: 0.38, metalness: 0.5 });
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.013, 24), [tireMaterial, hubMaterial, hubMaterial]);
        wheel.castShadow = wheel.receiveShadow = true;
        wheelGroup.add(wheel);
        const treadGeometry = new THREE.BoxGeometry(0.0012, 0.014, 0.0012);
        const treadCount = 20;
        const tread = new THREE.InstancedMesh(treadGeometry, new THREE.MeshStandardMaterial({ color: 0x272c32, roughness: 0.9 }), treadCount);
        const treadTransform = new THREE.Object3D();
        for (let i = 0; i < treadCount; i++) {
            const angle = i * Math.PI * 2 / treadCount;
            treadTransform.position.set(Math.sin(angle) * 0.0203, 0, Math.cos(angle) * 0.0203);
            treadTransform.rotation.y = angle;
            treadTransform.updateMatrix();
            tread.setMatrixAt(i, treadTransform.matrix);
        }
        tread.castShadow = false;
        tread.receiveShadow = true;
        wheelGroup.add(tread);
        group.add(wheelGroup);

        addContactShadow(group, 0.25, 0.40, 0);
        group.scale.setScalar(1.5);
        applyOrigin(group, origin, true);
        group.userData = { name: 'mouse', label: 'Mouse - Navigation & Tools' };
        return group;
    }

    createLaptop() {
        const group = new THREE.Group();
        const origin = this.origins.laptop;

        // Apple-style unibody aluminum is bright enough to show its form in the
        // warm room, but still carries the cool, satin reflection of anodized metal.
        const aluminumMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xb9bec4,
            roughness: 0.32,
            roughnessMap: createRoughnessVariationTexture(),
            metalness: 0.92,
            clearcoat: 0.22,
            clearcoatRoughness: 0.28
        });
        const darkAluminumMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x30343a,
            roughness: 0.48,
            metalness: 0.72,
            clearcoat: 0.18,
            clearcoatRoughness: 0.4
        });
        const blackGlassMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x05070b,
            roughness: 0.2,
            metalness: 0.08,
            clearcoat: 0.7,
            clearcoatRoughness: 0.08
        });

        // The base is a shallow, rounded unibody shell with a raised keyboard deck.
        const base = new THREE.Mesh(createBeveledBox(1.74, 0.052, 1.08, 0.014, 3), aluminumMaterial);
        base.position.y = 0.026;
        base.castShadow = true;
        base.receiveShadow = true;
        group.add(base);

        const deck = new THREE.Mesh(createBeveledBox(1.69, 0.016, 1.02, 0.011, 3), aluminumMaterial);
        deck.position.y = 0.058;
        deck.castShadow = true;
        deck.receiveShadow = true;
        group.add(deck);

        // Black keyboard well. The narrow aluminum border around it is a key
        // MacBook cue and prevents the keyboard from reading as a floating grid.
        const keyboardWell = new THREE.Mesh(
            createBeveledBox(1.41, 0.008, 0.50, 0.012, 3),
            new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.72, metalness: 0.16 })
        );
        keyboardWell.position.set(0, 0.069, -0.18);
        keyboardWell.castShadow = true;
        keyboardWell.receiveShadow = true;
        group.add(keyboardWell);

        // Rounded keycaps are instanced: the keyboard gets a proper silhouette and
        // highlight at one draw call instead of dozens of independent meshes.
        const keyMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x292d33,
            roughness: 0.68,
            metalness: 0.12,
            clearcoat: 0.08,
            clearcoatRoughness: 0.32
        });
        const keyGeometry = createKeycapGeometry(0.078, 0.068, 0.012, 0.84, 0.009, 2);
        const keyRows = [
            { count: 14, start: -0.585, z: -0.385, step: 0.088 },
            { count: 13, start: -0.54, z: -0.305, step: 0.093 },
            { count: 13, start: -0.54, z: -0.225, step: 0.093 },
            { count: 12, start: -0.49, z: -0.145, step: 0.098 },
            { count: 11, start: -0.43, z: -0.065, step: 0.105 }
        ];
        const keyCount = keyRows.reduce((total, row) => total + row.count, 0) + 1;
        const keys = new THREE.InstancedMesh(keyGeometry, keyMaterial, keyCount);
        const keyTransform = new THREE.Object3D();
        let keyIndex = 0;
        keyRows.forEach((row) => {
            for (let column = 0; column < row.count; column++) {
                keyTransform.position.set(row.start + column * row.step, 0.078, row.z);
                keyTransform.rotation.set(0, 0, 0);
                keyTransform.scale.set(1, 1, 1);
                keyTransform.updateMatrix();
                keys.setMatrixAt(keyIndex++, keyTransform.matrix);
            }
        });
        // A wider space bar fills the final row without needing a second material.
        keyTransform.position.set(0, 0.078, 0.015);
        keyTransform.scale.set(5.4, 1, 1);
        keyTransform.updateMatrix();
        keys.setMatrixAt(keyIndex, keyTransform.matrix);
        keys.instanceMatrix.needsUpdate = true;
        keys.castShadow = true;
        keys.receiveShadow = true;
        group.add(keys);

        const trackpad = new THREE.Mesh(
            createBeveledBox(0.74, 0.006, 0.36, 0.014, 3),
            new THREE.MeshPhysicalMaterial({
                color: 0x9299a1,
                roughness: 0.18,
                metalness: 0.26,
                clearcoat: 0.72,
                clearcoatRoughness: 0.1
            })
        );
        trackpad.position.set(0, 0.069, 0.32);
        trackpad.castShadow = true;
        trackpad.receiveShadow = true;
        group.add(trackpad);

        // Two short hinge barrels make the lid feel mechanically attached.
        const hingeGeometry = new THREE.CylinderGeometry(0.022, 0.022, 0.14, 12);
        const hingeGeometries = [-0.43, 0.43].map((x) => {
            const geometry = hingeGeometry.clone();
            geometry.rotateZ(Math.PI / 2);
            geometry.translate(x, 0.076, -0.505);
            return geometry;
        });
        const hinges = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(hingeGeometries), darkAluminumMaterial);
        hingeGeometries.forEach((g) => g.dispose());
        hingeGeometry.dispose();
        hinges.castShadow = true;
        group.add(hinges);

        // Screen lid (hinged at the rear edge of the base).
        const screenLid = new THREE.Group();
        const lid = new THREE.Mesh(createBeveledBox(1.74, 1.0, 0.028, 0.014, 3), aluminumMaterial);
        lid.position.y = 0.49;
        lid.castShadow = true;
        lid.receiveShadow = true;
        screenLid.add(lid);

        const glassBorder = new THREE.Mesh(
            createBeveledBox(1.62, 0.89, 0.012, 0.012, 3),
            blackGlassMaterial
        );
        glassBorder.position.set(0, 0.49, 0.022);
        screenLid.add(glassBorder);

        // Power-of-two texture dimensions halve VRAM while preserving crisp text
        // via logical coordinate scaling.
        const logicalW = 1440;
        const logicalH = 900;
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Failed to get 2D context for laptop terminal');
        ctx.scale(canvas.width / logicalW, canvas.height / logicalH);

        // Draw the complete terminal before creating the texture. This removes the
        // dark first-frame flash and keeps the visual source compact and reusable.
        ctx.fillStyle = '#0b0f14';
        ctx.fillRect(0, 0, logicalW, logicalH);
        ctx.fillStyle = '#20262f';
        ctx.fillRect(0, 0, logicalW, 62);
        ['#ff5f57', '#febc2e', '#28c840'].forEach((color, index) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(34 + index * 27, 31, 9, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.fillStyle = '#aeb7c4';
        ctx.font = '24px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('zsh — 80×24', logicalW / 2, 39);
        ctx.textAlign = 'left';
        ctx.font = '28px Menlo, Monaco, "Courier New", monospace';
        const terminalLines = [
            ['Last login: Fri Aug 23 09:41:12 on ttys001', '#7e8a9a'],
            ['rob@macbook-pro ~ % cd ~/projects/portfolio', '#d7e0ea'],
            ['rob@macbook-pro portfolio % npm run dev', '#8cc8ff'],
            ['', '#d7e0ea'],
            ['  VITE v8.2.2  ready in 182 ms', '#8ee6a1'],
            ['  ➜  Local:   http://localhost:5173/', '#b5d8ff'],
            ['  ➜  Network: use --host to expose', '#8d99a8'],
            ['', '#d7e0ea'],
            ['rob@macbook-pro portfolio % git status', '#d7e0ea'],
            ['On branch main', '#a7b3c2'],
            ['nothing to commit, working tree clean', '#8ee6a1'],
            ['', '#d7e0ea'],
            ['rob@macbook-pro portfolio % _', '#d7e0ea']
        ];
        terminalLines.forEach(([line, color], index) => {
            ctx.fillStyle = color;
            ctx.fillText(line, 54, 118 + index * 54);
        });
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 8;

        // The display pixels are deliberately unlit. A real LCD emits its image
        // independently of the room, while the separate glass/glow layers below
        // provide reflections and light spill without washing out the terminal.
        const screenMaterial = new THREE.MeshBasicMaterial({
            map: texture,
            color: 0xffffff,
            side: THREE.DoubleSide
        });
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.82), screenMaterial);
        screen.position.set(0, 0.49, 0.065);
        screenLid.add(screen);

        // Tiny camera dot inside the top bezel anchors the scale of the display.
        const cameraDot = new THREE.Mesh(
            new THREE.SphereGeometry(0.009, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0x090b0f, roughness: 0.18, metalness: 0.75 })
        );
        cameraDot.position.set(0, 0.885, 0.07);
        screenLid.add(cameraDot);

        let laptopGlareMaterial;
        if (this.lightingSystem) {
            laptopGlareMaterial = this.lightingSystem.createGlareMaterial({
                glareIntensity: 0.045,
                glareSharpness: 7.0,
                fresnelPower: 2.6
            });
        } else {
            laptopGlareMaterial = new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.012,
                depthWrite: false,
                blending: THREE.AdditiveBlending
            });
        }
        const laptopGlareOverlay = new THREE.Mesh(new THREE.PlaneGeometry(1.53, 0.80), laptopGlareMaterial);
        laptopGlareOverlay.position.set(0, 0.49, 0.071);
        laptopGlareOverlay.renderOrder = 1;
        if (this.lightingSystem) laptopGlareOverlay.userData.glareMaterial = laptopGlareMaterial;
        screenLid.add(laptopGlareOverlay);

        const laptopBounceLight = this.lightingSystem ? new THREE.PointLight(0x9cc6ff, 0.28, 2.8, 2) : null;
        if (laptopBounceLight) {
            laptopBounceLight.position.set(0, 0.45, 0.12);
            screenLid.add(laptopBounceLight);
        }

        screenLid.position.set(0, 0.076, -0.505);
        screenLid.rotation.x = -Math.PI / 6;
        group.add(screenLid);

        addContactShadow(group, 1.8, 1.2, 0);

        applyOrigin(group, origin, true); // Static object

        if (laptopBounceLight && this.lightingSystem) {
            const worldPos = new THREE.Vector3();
            laptopBounceLight.getWorldPosition(worldPos);
            screenLid.remove(laptopBounceLight);
            laptopBounceLight.position.copy(worldPos);
            laptopBounceLight.matrixAutoUpdate = false;
            laptopBounceLight.updateMatrix();
            this.lightingSystem.addEmissiveLight(laptopBounceLight);
        }

        group.userData = { name: 'laptop', label: 'Laptop - Work Experience' };
        return group;
    }
}
