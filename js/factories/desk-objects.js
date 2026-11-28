// @ts-check
/**
 * Desk objects creation
 * Handles coffee mugs, desk lamps, notebooks, and other items that sit on the desk
 */

import * as THREE from 'three/webgpu';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import {
    applyOrigin,
    createBeveledBox,
    createCanvasTexture,
    createPaperGrainNormalTexture,
    createRoughnessVariationTexture,
    addContactShadow
} from '../systems/utils.js';
import { OBJECT_ORIGINS } from '../config/config.js';

/** @type {THREE.CanvasTexture | null} */
let _coffeeCupPaperTexture = null;
/** @type {THREE.CanvasTexture | null} */
let _coffeeSleeveTexture = null;
/** @type {THREE.CanvasTexture | null} */
let _coffeeSteamTexture = null;

function createCoffeeCupPaperTexture() {
    if (_coffeeCupPaperTexture) return _coffeeCupPaperTexture;

    const { texture } = createCanvasTexture(256, 256, (ctx, canvas) => {
        const paper = ctx.createLinearGradient(0, 0, canvas.width, 0);
        paper.addColorStop(0, '#e6e0d5');
        paper.addColorStop(0.22, '#faf7ef');
        paper.addColorStop(0.55, '#f1ece2');
        paper.addColorStop(0.82, '#fbf8f1');
        paper.addColorStop(1, '#e4ded3');
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.lineWidth = 1;
        for (let i = 0; i < 760; i++) {
            const x = Math.random() * canvas.width;
            const y = Math.random() * canvas.height;
            const length = 2 + Math.random() * 10;
            const alpha = 0.025 + Math.random() * 0.05;
            ctx.strokeStyle = `rgba(105, 94, 78, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + length * 0.25, y + length);
            ctx.stroke();
        }
    });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 1.5);
    _coffeeCupPaperTexture = texture;
    return texture;
}

function createCoffeeSleeveTexture() {
    if (_coffeeSleeveTexture) return _coffeeSleeveTexture;

    const { texture } = createCanvasTexture(256, 256, (ctx, canvas) => {
        const kraft = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        kraft.addColorStop(0, '#6b3b21');
        kraft.addColorStop(0.3, '#9a6035');
        kraft.addColorStop(0.7, '#80502c');
        kraft.addColorStop(1, '#5d321d');
        ctx.fillStyle = kraft;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        for (let i = 0; i < 920; i++) {
            const x = Math.random() * canvas.width;
            const y = Math.random() * canvas.height;
            const alpha = 0.04 + Math.random() * 0.09;
            ctx.strokeStyle = `rgba(246, 218, 181, ${alpha})`;
            ctx.lineWidth = 0.5 + Math.random() * 1.2;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + 3 + Math.random() * 12, y + (Math.random() - 0.5) * 2);
            ctx.stroke();
        }

        // A low-contrast printed mark breaks up the uninterrupted brown field.
        ctx.strokeStyle = 'rgba(52, 27, 15, 0.26)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(canvas.width * 0.5, canvas.height * 0.52, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(52, 27, 15, 0.32)';
        ctx.fillText('ROASTED', canvas.width * 0.5, canvas.height * 0.47);
        ctx.fillText('COFFEE', canvas.width * 0.5, canvas.height * 0.58);
    });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 1);
    _coffeeSleeveTexture = texture;
    return texture;
}

function createCoffeeSteamTexture() {
    if (_coffeeSteamTexture) return _coffeeSteamTexture;

    const { texture } = createCanvasTexture(160, 256, (ctx, canvas) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineCap = 'round';
        ctx.filter = 'blur(10px)';
        ctx.lineWidth = 28;
        ctx.strokeStyle = 'rgba(247, 239, 226, 0.26)';
        const paths = [
            [0.42, 0.96, 0.18, 0.7, 0.78, 0.5, 0.44, 0.08],
            [0.58, 0.98, 0.88, 0.76, 0.24, 0.42, 0.62, 0.04]
        ];
        for (const [x0, y0, cx0, cy0, cx1, cy1, x1, y1] of paths) {
            ctx.beginPath();
            ctx.moveTo(x0 * canvas.width, y0 * canvas.height);
            ctx.bezierCurveTo(
                cx0 * canvas.width, cy0 * canvas.height,
                cx1 * canvas.width, cy1 * canvas.height,
                x1 * canvas.width, y1 * canvas.height
            );
            ctx.stroke();
        }
        ctx.filter = 'blur(4px)';
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(255, 250, 241, 0.1)';
        for (const [x0, y0, cx0, cy0, cx1, cy1, x1, y1] of paths) {
            ctx.beginPath();
            ctx.moveTo(x0 * canvas.width, y0 * canvas.height);
            ctx.bezierCurveTo(
                cx0 * canvas.width, cy0 * canvas.height,
                cx1 * canvas.width, cy1 * canvas.height,
                x1 * canvas.width, y1 * canvas.height
            );
            ctx.stroke();
        }
    });
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    _coffeeSteamTexture = texture;
    return texture;
}

export class DeskObjectFactory {
    constructor() {
        // Use centralized origins from config
        this.origins = OBJECT_ORIGINS.desk;
    }

    /**
     * Create notebook for desk
     */
    createNotebook() {
        const group = new THREE.Group();
        const origin = this.origins.notebook;

        // The notebook is an open spread rather than a single closed cover. Keeping
        // the dimensions here makes the physical proportions easy to tune as one unit.
        const pageWidth = 0.78;
        const pageDepth = 1.08;
        const gutter = 0.055;
        const pageCenters = [-((pageWidth + gutter) / 2), (pageWidth + gutter) / 2];
        const coverWidth = pageWidth + 0.09;
        const coverY = -0.17;
        const pageThickness = 0.005;
        const pageCount = 8;
        const pageStep = 0.004;
        const pageY = coverY + 0.026;
        const topPageY = pageY + pageCount * pageStep;

        const coverMaterial = new THREE.MeshStandardMaterial({
            color: 0x263849,
            roughness: 0.76,
            roughnessMap: createRoughnessVariationTexture(),
            metalness: 0.04
        });
        const paperGrainTexture = createPaperGrainNormalTexture();
        const plainPageMaterial = new THREE.MeshStandardMaterial({
            color: 0xf4efe2,
            roughness: 0.96,
            metalness: 0.0,
            normalMap: paperGrainTexture,
            normalScale: new THREE.Vector2(0.12, 0.12)
        });
        const spineMaterial = new THREE.MeshStandardMaterial({
            color: 0x17222a,
            roughness: 0.86,
            metalness: 0.02
        });

        // Subtle paper lines and blue-black ink keep the pages legible at close zoom
        // without turning the notebook into a flat UI card. Power-of-two texture size
        // halves VRAM while preserving crisp handwriting via logical scaling.
        const createPageTexture = (side) => {
            const logicalW = 900;
            const logicalH = 1240;
            const canvas = document.createElement('canvas');
            canvas.width = 512;
            canvas.height = 1024;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Failed to get 2D context for notebook page');
            ctx.scale(canvas.width / logicalW, canvas.height / logicalH);

            const paper = ctx.createLinearGradient(0, 0, logicalW, logicalH);
            paper.addColorStop(0, '#faf6ea');
            paper.addColorStop(0.55, '#f3eddf');
            paper.addColorStop(1, '#e9e0cf');
            ctx.fillStyle = paper;
            ctx.fillRect(0, 0, logicalW, logicalH);

            const topMargin = 150;
            const lineHeight = 78;
            ctx.strokeStyle = 'rgba(137, 171, 190, 0.46)';
            ctx.lineWidth = 2;
            for (let y = topMargin; y < logicalH - 24; y += lineHeight) {
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(logicalW, y);
                ctx.stroke();
            }

            ctx.strokeStyle = 'rgba(190, 111, 111, 0.44)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(112, 0);
            ctx.lineTo(112, logicalH);
            ctx.stroke();

            // The fold-side shading is deliberately painted into the paper texture,
            // while the actual gutter remains real geometry and casts a shadow.
            const foldX = side === 'left' ? logicalW - 42 : 42;
            const foldGradient = ctx.createLinearGradient(foldX - 38, 0, foldX + 38, 0);
            foldGradient.addColorStop(0, 'rgba(85, 67, 48, 0)');
            foldGradient.addColorStop(0.5, 'rgba(85, 67, 48, 0.10)');
            foldGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = foldGradient;
            ctx.fillRect(foldX - 38, 0, 76, logicalH);

            ctx.textBaseline = 'alphabetic';
            ctx.fillStyle = '#202f43';
            ctx.font = 'italic 34px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
            ctx.fillText(side === 'left' ? 'notes / ideas' : 'personal projects', 145, 113);

            ctx.strokeStyle = 'rgba(32, 47, 67, 0.72)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(145, 126);
            ctx.lineTo(side === 'left' ? 360 : 480, 126);
            ctx.stroke();

            ctx.fillStyle = '#1d2b3c';
            ctx.font = '34px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';

            const drawWrapped = (text, x, y, maxWidth, step) => {
                const words = text.split(' ');
                let line = '';
                let currentY = y;
                for (const word of words) {
                    const candidate = line ? `${line} ${word}` : word;
                    if (ctx.measureText(candidate).width > maxWidth && line) {
                        ctx.fillText(line, x, currentY);
                        currentY += step;
                        line = word;
                    } else {
                        line = candidate;
                    }
                }
                if (line) {
                    ctx.fillText(line, x, currentY);
                    currentY += step;
                }
                return currentY;
            };

            const writeSection = (label, body, y) => {
                ctx.font = 'bold 36px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
                ctx.fillText(label, 145, y);
                ctx.font = '34px "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
                return drawWrapped(body, 145, y + 54, 660, 62) + 34;
            };

            let currentY = 224;
            if (side === 'left') {
                currentY = writeSection('SweetHope Bakery', 'helped my sister move the bakery site from PHP to JS — keep the warm, homemade feeling in every tiny detail.', currentY);
                currentY = writeSection('little experiments', 'build the small version first, then make it feel good. that is usually where the best ideas hide.', currentY);
                writeSection('next up', 'a gentler project page, with less noise and more room for the work to speak.', currentY);
            } else {
                currentY = writeSection('Tidbyt', 'a unique clock app for the physical pixel display, written in its custom language.', currentY);
                currentY = writeSection('Variety', 'contributed to an open-source Linux wallpaper manager. learned a lot about making useful tools feel simple.', currentY);
                writeSection('remember', 'ship the thoughtful version.', currentY);
            }

            // A few imperfect marks make the page feel handled, not typeset.
            ctx.strokeStyle = 'rgba(29, 43, 60, 0.58)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(150, 1085);
            ctx.lineTo(174, 1108);
            ctx.lineTo(218, 1062);
            ctx.stroke();
            ctx.font = 'italic 27px "Segoe Print", "Bradley Hand", cursive';
            ctx.fillText(side === 'left' ? 'keep making things' : '— rk', 600, 1138);

            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 4;
            return texture;
        };

        const pageTextures = [createPageTexture('left'), createPageTexture('right')];

        // Separate cover boards merged into a single draw call.
        const coverGeometry = createBeveledBox(coverWidth, 0.04, pageDepth + 0.08, 0.012, 3);
        const coverGeometries = pageCenters.map((x) => {
            const g = coverGeometry.clone();
            g.translate(x, coverY, 0);
            return g;
        });
        const mergedCovers = new THREE.Mesh(
            BufferGeometryUtils.mergeGeometries(coverGeometries),
            coverMaterial
        );
        coverGeometries.forEach((g) => g.dispose());
        mergedCovers.castShadow = true;
        mergedCovers.receiveShadow = true;
        group.add(mergedCovers);

        const spine = new THREE.Mesh(
            createBeveledBox(gutter + 0.035, 0.052, pageDepth + 0.06, 0.014, 3),
            spineMaterial
        );
        spine.position.set(0, coverY + 0.018, 0);
        spine.castShadow = true;
        spine.receiveShadow = true;
        group.add(spine);

        // One solid page block per side (merged into one draw call) reproduces the
        // exact silhouette of stacked sheets without hidden interior geometry.
        const pageGeometry = new THREE.BoxGeometry(pageWidth, pageThickness, pageDepth);
        const pageStackHeight = (pageCount - 1) * pageStep + pageThickness;
        const pageStackCenterY = pageY - pageThickness / 2 + pageStackHeight / 2;
        const stackGeometries = pageCenters.map((x) => {
            const g = new THREE.BoxGeometry(pageWidth, pageStackHeight, pageDepth);
            g.translate(x, pageStackCenterY, 0);
            return g;
        });
        const pageStack = new THREE.Mesh(
            BufferGeometryUtils.mergeGeometries(stackGeometries),
            plainPageMaterial
        );
        stackGeometries.forEach((g) => g.dispose());
        pageStack.castShadow = true;
        pageStack.receiveShadow = true;
        group.add(pageStack);

        pageCenters.forEach((x, sideIndex) => {
            const textMaterial = new THREE.MeshStandardMaterial({
                map: pageTextures[sideIndex],
                roughness: 0.96,
                metalness: 0.0,
                color: 0xffffff,
                normalMap: paperGrainTexture,
                normalScale: new THREE.Vector2(0.12, 0.12)
            });
            const topPage = new THREE.Mesh(pageGeometry, [
                plainPageMaterial, plainPageMaterial,
                textMaterial, plainPageMaterial,
                plainPageMaterial, plainPageMaterial
            ]);
            topPage.position.set(x, topPageY, 0);
            topPage.castShadow = true;
            topPage.receiveShadow = true;
            group.add(topPage);
        });

        // A slightly darker page block at each outer edge makes the individual
        // sheets read in profile when the camera is near the desk surface.
        const pageEdgeMaterial = new THREE.MeshStandardMaterial({
            color: 0xd8cfbe,
            roughness: 0.98,
            metalness: 0.0,
            normalMap: paperGrainTexture,
            normalScale: new THREE.Vector2(0.08, 0.08)
        });
        const pageBlockHeight = (topPageY - pageY) + pageThickness;
        const pageBlockGeometries = pageCenters.map((x) => {
            const outerEdge = x + Math.sign(x) * (pageWidth / 2 - 0.004);
            const g = new THREE.BoxGeometry(0.008, pageBlockHeight, pageDepth * 0.94);
            g.translate(outerEdge, pageY + (pageBlockHeight / 2) - 0.002, 0);
            return g;
        });
        const mergedPageBlocks = new THREE.Mesh(
            BufferGeometryUtils.mergeGeometries(pageBlockGeometries),
            pageEdgeMaterial
        );
        pageBlockGeometries.forEach((g) => g.dispose());
        mergedPageBlocks.castShadow = true;
        mergedPageBlocks.receiveShadow = true;
        group.add(mergedPageBlocks);

        // Paper-colored inner edges hide the hard box seam while preserving a dark
        // cloth reveal in the center, like a notebook opened on a desk.
        const gutterShadow = new THREE.Mesh(
            new THREE.BoxGeometry(gutter * 0.72, 0.008, pageDepth * 0.94),
            new THREE.MeshStandardMaterial({ color: 0x7c6d5b, roughness: 0.95 })
        );
        gutterShadow.position.set(0, topPageY + 0.004, 0);
        gutterShadow.castShadow = true;
        group.add(gutterShadow);

        // Contact shadow for realistic grounding (Phase 3.1)
        addContactShadow(group, 1.9, 1.35, -0.19);

        applyOrigin(group, origin, true); // Static object
        group.userData = { name: 'notebook', label: 'Notebook - Personal Projects' };
        return group;
    }

    createCoffeeMug() {
        const group = new THREE.Group();
        const origin = this.origins.coffee;

        const cupHeight = 0.72;
        const cupTopRadius = 0.25;
        const cupBottomRadius = 0.165;
        const wallThickness = 0.018;
        const bottomY = -cupHeight / 2;
        const topY = cupHeight / 2;

        // A lathed profile gives the paper cup a real wall thickness and an open
        // mouth. The shallow return across the base closes the shell without a
        // second hidden cap mesh.
        const cupProfile = [
            new THREE.Vector2(cupBottomRadius - 0.018, bottomY),
            new THREE.Vector2(cupBottomRadius, bottomY + 0.026),
            new THREE.Vector2(cupTopRadius, topY - 0.026),
            new THREE.Vector2(cupTopRadius + 0.002, topY),
            new THREE.Vector2(cupTopRadius - wallThickness, topY),
            new THREE.Vector2(cupTopRadius - wallThickness - 0.004, topY - 0.022),
            new THREE.Vector2(cupBottomRadius + 0.008, bottomY + 0.066),
            new THREE.Vector2(cupBottomRadius - 0.006, bottomY + 0.042)
        ];
        const cupGeometry = new THREE.LatheGeometry(cupProfile, 28);
        const cupMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            map: createCoffeeCupPaperTexture(),
            roughness: 0.58,
            roughnessMap: createRoughnessVariationTexture(),
            normalMap: createPaperGrainNormalTexture(),
            normalScale: new THREE.Vector2(0.16, 0.16),
            metalness: 0.0,
            clearcoat: 0.04,
            clearcoatRoughness: 0.38
        });
        const cup = new THREE.Mesh(cupGeometry, cupMaterial);
        cup.castShadow = true;
        cup.receiveShadow = true;
        group.add(cup);

        const radiusAt = (y) => cupBottomRadius + ((y - bottomY) / cupHeight) * (cupTopRadius - cupBottomRadius);
        const sleeveHeight = 0.3;
        const sleeveY = -0.015;
        const sleeveTopRadius = radiusAt(sleeveY + sleeveHeight / 2) + 0.014;
        const sleeveBottomRadius = radiusAt(sleeveY - sleeveHeight / 2) + 0.014;

        const sleeveGeometry = new THREE.CylinderGeometry(
            sleeveTopRadius,
            sleeveBottomRadius,
            sleeveHeight,
            32,
            1,
            true
        );
        // Gently scallop the sleeve profile into vertical corrugations. This is
        // one mesh/draw call and reads as folded cardboard in grazing light.
        const sleevePositions = sleeveGeometry.getAttribute('position');
        for (let i = 0; i < sleevePositions.count; i++) {
            const x = sleevePositions.getX(i);
            const z = sleevePositions.getZ(i);
            const radius = Math.hypot(x, z);
            if (radius === 0) continue;
            const angle = Math.atan2(z, x);
            const corrugation = 1 + 0.03 * Math.sin(angle * 16);
            sleevePositions.setX(i, (x / radius) * radius * corrugation);
            sleevePositions.setZ(i, (z / radius) * radius * corrugation);
        }
        sleevePositions.needsUpdate = true;
        sleeveGeometry.computeVertexNormals();
        const sleeveMaterial = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: createCoffeeSleeveTexture(),
            roughness: 0.92,
            roughnessMap: createRoughnessVariationTexture(),
            normalMap: createPaperGrainNormalTexture(),
            normalScale: new THREE.Vector2(0.24, 0.24),
            metalness: 0.0
        });
        const sleeve = new THREE.Mesh(sleeveGeometry, sleeveMaterial);
        sleeve.position.y = sleeveY;
        sleeve.castShadow = true;
        group.add(sleeve);

        // Rolled paper lip and base rim merged into one draw call.
        const rimMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xf3eee4,
            roughness: 0.5,
            normalMap: createPaperGrainNormalTexture(),
            normalScale: new THREE.Vector2(0.1, 0.1),
            clearcoat: 0.12,
            clearcoatRoughness: 0.24
        });
        const topRimGeo = new THREE.TorusGeometry(cupTopRadius - wallThickness / 2, 0.011, 8, 28);
        topRimGeo.rotateX(Math.PI / 2);
        topRimGeo.translate(0, topY - 0.004, 0);
        const baseRimGeo = new THREE.TorusGeometry(cupBottomRadius - 0.004, 0.009, 6, 24);
        baseRimGeo.rotateX(Math.PI / 2);
        baseRimGeo.translate(0, bottomY + 0.014, 0);
        const rims = new THREE.Mesh(BufferGeometryUtils.mergeGeometries([topRimGeo, baseRimGeo]), rimMaterial);
        topRimGeo.dispose();
        baseRimGeo.dispose();
        rims.castShadow = true;
        group.add(rims);

        const coffeeLevel = topY - 0.076;
        const coffeeRadius = cupTopRadius - wallThickness - 0.008;
        const coffeeProfile = [
            new THREE.Vector2(0, coffeeLevel + 0.008),
            new THREE.Vector2(coffeeRadius * 0.25, coffeeLevel + 0.010),
            new THREE.Vector2(coffeeRadius * 0.72, coffeeLevel + 0.008),
            new THREE.Vector2(coffeeRadius * 0.95, coffeeLevel + 0.003),
            new THREE.Vector2(coffeeRadius, coffeeLevel - 0.001)
        ];
        // A very shallow domed surface avoids the dead-flat look of a disc while
        // keeping the liquid fully opaque and inexpensive to render.
        const coffeeGeometry = new THREE.LatheGeometry(coffeeProfile, 24);
        const coffeeMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x160603,
            roughness: 0.26,
            metalness: 0.0,
            clearcoat: 0.38,
            clearcoatRoughness: 0.12
        });
        const coffee = new THREE.Mesh(coffeeGeometry, coffeeMaterial);
        coffee.castShadow = true;
        group.add(coffee);

        // The thin caramel ring is the coffee's meniscus/crema catching the warm
        // desk light at the edge of the dark liquid.
        const cremaMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x77401f,
            roughness: 0.38,
            clearcoat: 0.48,
            clearcoatRoughness: 0.08
        });
        const meniscus = new THREE.Mesh(
            new THREE.TorusGeometry(coffeeRadius * 0.89, 0.006, 6, 24),
            cremaMaterial
        );
        meniscus.rotation.x = Math.PI / 2;
        meniscus.position.y = coffeeLevel + 0.002;
        group.add(meniscus);

        const sleeveEdgeMaterial = new THREE.MeshStandardMaterial({ color: 0x754522, roughness: 0.98 });
        const sleeveEdgeGeometries = [];
        for (const y of [sleeveY - sleeveHeight / 2 + 0.006, sleeveY + sleeveHeight / 2 - 0.006]) {
            const edgeGeometry = new THREE.TorusGeometry(radiusAt(y) + 0.015, 0.005, 6, 28);
            edgeGeometry.rotateX(Math.PI / 2);
            edgeGeometry.translate(0, y, 0);
            sleeveEdgeGeometries.push(edgeGeometry);
        }
        const sleeveEdges = new THREE.Mesh(
            BufferGeometryUtils.mergeGeometries(sleeveEdgeGeometries),
            sleeveEdgeMaterial
        );
        sleeveEdgeGeometries.forEach((g) => g.dispose());
        sleeveEdges.castShadow = true;
        group.add(sleeveEdges);

        // Steam uses soft alpha sprites rather than crisp tubes. A shared blurred
        // texture gives the wisps a volumetric silhouette without per-frame
        // geometry churn or the look of floating white wires.
        const steamTexture = createCoffeeSteamTexture();
        const resetWisp = (steam) => {
            const wispWidth = 0.14 + Math.random() * 0.07;
            const wispHeight = 0.25 + Math.random() * 0.12;
            steam.scale.set(wispWidth, wispHeight, 1);

            const startX = (Math.random() - 0.5) * 0.12;
            const startZ = (Math.random() - 0.5) * 0.12;
            steam.position.set(
                startX,
                coffeeLevel + 0.015 + Math.random() * 0.045,
                startZ
            );

            steam.rotation.z = (Math.random() - 0.5) * 0.35;

            const opacity = 0.11 + Math.random() * 0.08;
            steam.material.opacity = opacity;

            steam.userData.velocity.y = (0.00055 + Math.random() * 0.00075) * 60;
            steam.userData.velocity.x = (Math.random() - 0.5) * 0.00035 * 60;
            steam.userData.velocity.z = (Math.random() - 0.5) * 0.00035 * 60;
            steam.userData.rotationSpeed = (Math.random() - 0.5) * 0.004 * 60;
            steam.userData.scaleGrowth = ((1.002 + Math.random() * 0.002) - 1) * 60;
            steam.userData.lifetime = (160 + Math.random() * 100) / 60;
        };

        const createSteamWisp = () => {
            const steamMaterial = new THREE.SpriteMaterial({
                map: steamTexture,
                color: 0xffffff,
                transparent: true,
                depthWrite: false,
                depthTest: true,
                opacity: 0.28
            });
            const steam = new THREE.Sprite(steamMaterial);
            steam.center.set(0.5, 0.08);
            steam.userData = { isSteam: true, velocity: { x: 0, y: 0, z: 0 } };
            resetWisp(steam);
            return steam;
        };

        // Add initial steam particles and cache the pool -- avoids filtering
        // `children` every animation tick to find them.
        const steamParticles = [];
        for (let i = 0; i < 3; i++) {
            const steam = createSteamWisp();
            group.add(steam);
            steamParticles.push(steam);
        }

        // Store steam animation function
        const animateSteamFunc = function(elapsedSeconds = 1 / 60) {
            steamParticles.forEach((steam) => {
                steam.position.y += steam.userData.velocity.y * elapsedSeconds;
                steam.position.x += steam.userData.velocity.x * elapsedSeconds;
                steam.position.z += steam.userData.velocity.z * elapsedSeconds;

                steam.userData.lifetime -= elapsedSeconds;
                if (steam.userData.lifetime < 25 / 60) {
                    steam.material.opacity = steam.userData.lifetime / (25 / 60) * 0.25;
                }

                steam.rotation.z += steam.userData.rotationSpeed * elapsedSeconds;
                steam.scale.multiplyScalar(1 + steam.userData.scaleGrowth * elapsedSeconds);

                if (steam.userData.lifetime <= 0) {
                    resetWisp(steam);
                }
            });
        };

        // Contact shadow for realistic grounding (Phase 3.1)
        addContactShadow(group, 0.46, 0.46, bottomY);

        applyOrigin(group, origin);
        group.userData = { name: 'coffee', label: 'Starbucks - What Drives Me', animateSteam: animateSteamFunc };
        return group;
    }

    createDeskLamp() {
        const group = new THREE.Group();
        const origin = this.origins.lamp;

        // This is a compact, articulated task lamp: the proportions, joints, shade
        // thickness, reflector, bulb, switch, and trailing cable all describe one
        // coherent physical object. The light itself is kept in LightingSystem so
        // the scene still pays for only one shadow-casting lamp light.
        const metalMaterial = new THREE.MeshStandardMaterial({
            color: 0x252a29,
            roughness: 0.26,
            roughnessMap: createRoughnessVariationTexture(),
            metalness: 0.86,
        });

        const chromeMaterial = new THREE.MeshStandardMaterial({
            color: 0x9a9d99,
            roughness: 0.16,
            roughnessMap: createRoughnessVariationTexture(),
            metalness: 0.9
        });

        const rubberMaterial = new THREE.MeshStandardMaterial({
            color: 0x111211,
            roughness: 0.88,
            metalness: 0.02
        });

        const createRodGeometryBetween = (start, end, radius, segments = 12) => {
            const direction = new THREE.Vector3().subVectors(end, start);
            const rodGeo = new THREE.CylinderGeometry(radius, radius * 1.08, direction.length(), segments);
            const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
            const pos = new THREE.Vector3().copy(start).add(end).multiplyScalar(0.5);
            const mat = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
            rodGeo.applyMatrix4(mat);
            return rodGeo;
        };

        // Weighted base with a slightly splayed underside and a small rubber foot.
        const baseGeometry = new THREE.CylinderGeometry(0.33, 0.39, 0.10, 24);
        const base = new THREE.Mesh(baseGeometry, metalMaterial);
        base.position.set(0, -0.14, 0);
        base.castShadow = true;
        base.receiveShadow = true;
        group.add(base);

        // Merge all static chrome hardware (base ring, stem, 3 joints, 2 arms) into one draw call.
        const stemHeight = 0.56;
        const jointY = -0.055 + stemHeight;
        const elbow = new THREE.Vector3(0.06, 0.78, 0.31);
        const headPivot = new THREE.Vector3(0.20, 0.93, 0.57);

        const baseTopGeo = new THREE.CylinderGeometry(0.27, 0.30, 0.025, 24);
        baseTopGeo.translate(0, -0.075, 0);
        const stemGeo = new THREE.CylinderGeometry(0.041, 0.052, stemHeight, 14);
        stemGeo.translate(0, -0.055 + stemHeight / 2, 0);
        const jointGeo = new THREE.SphereGeometry(0.066, 14, 10);
        jointGeo.translate(0, jointY, 0);
        const elbowJointGeo = new THREE.SphereGeometry(0.058, 12, 10);
        elbowJointGeo.translate(elbow.x, elbow.y, elbow.z);
        const headJointGeo = new THREE.SphereGeometry(0.052, 12, 10);
        headJointGeo.translate(headPivot.x, headPivot.y, headPivot.z);

        const chromeGeometries = [
            baseTopGeo,
            stemGeo,
            jointGeo,
            createRodGeometryBetween(new THREE.Vector3(0, jointY, 0), elbow, 0.031),
            createRodGeometryBetween(elbow, headPivot, 0.029),
            elbowJointGeo,
            headJointGeo
        ];
        const mergedChrome = new THREE.Mesh(
            BufferGeometryUtils.mergeGeometries(chromeGeometries),
            chromeMaterial
        );
        chromeGeometries.forEach((g) => g.dispose());
        mergedChrome.castShadow = true;
        mergedChrome.receiveShadow = true;
        group.add(mergedChrome);

        // Lamp head assembly positioned at neck end
        const headGroup = new THREE.Group();

        // Enamelled bell shade + rolled rim merged into one draw call.
        const shadeHeight = 0.27;
        const shadeRadius = 0.225;
        const shadeMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x30483d,
            roughness: 0.29,
            metalness: 0.18,
            clearcoat: 0.42,
            clearcoatRoughness: 0.18,
            side: THREE.DoubleSide
        });
        const shadeGeo = new THREE.ConeGeometry(shadeRadius, shadeHeight, 24, 1, true);
        const rimGeo = new THREE.TorusGeometry(shadeRadius * 0.965, 0.022, 8, 24);
        rimGeo.rotateX(Math.PI / 2);
        rimGeo.translate(0, -shadeHeight / 2, 0);
        const shade = new THREE.Mesh(
            BufferGeometryUtils.mergeGeometries([shadeGeo, rimGeo]),
            shadeMaterial
        );
        shadeGeo.dispose();
        rimGeo.dispose();
        shade.castShadow = true;
        shade.receiveShadow = true;
        headGroup.add(shade);

        // Warm, slightly matte reflector so the bulb reads as a real lamp rather
        // than a bright floating sphere.
        const innerShadeGeometry = new THREE.ConeGeometry(0.198, 0.245, 24, 1, true);
        const innerShadeMaterial = new THREE.MeshStandardMaterial({
            color: 0xd9c39b,
            roughness: 0.23,
            metalness: 0.55,
            side: THREE.BackSide
        });
        const innerShade = new THREE.Mesh(innerShadeGeometry, innerShadeMaterial);
        innerShade.position.y = 0.004;
        innerShade.receiveShadow = true;
        headGroup.add(innerShade);

        // Ceramic socket and a frosted globe mounted in the narrow end.
        const socket = new THREE.Mesh(
            new THREE.CylinderGeometry(0.048, 0.058, 0.075, 14),
            rubberMaterial
        );
        socket.position.y = shadeHeight * 0.42;
        socket.castShadow = true;
        headGroup.add(socket);

        const bulbY = shadeHeight * 0.13;
        const bulbGeometry = new THREE.SphereGeometry(0.065, 16, 12);
        const bulbMaterial = new THREE.MeshStandardMaterial({
            color: 0xfff4cf,
            emissive: 0xff9b32,
            emissiveIntensity: 1.45,
            transparent: true,
            opacity: 0.92,
            roughness: 0.24,
            metalness: 0.0
        });
        const bulb = new THREE.Mesh(bulbGeometry, bulbMaterial);
        bulb.position.set(0, bulbY, 0);
        headGroup.add(bulb);

        // Small emissive core adds a restrained glow without a second shadow map.
        const glowGeometry = new THREE.SphereGeometry(0.082, 12, 10);
        const glowMaterial = new THREE.MeshBasicMaterial({
            color: 0xffb84d,
            transparent: true,
            opacity: 0.17,
            depthWrite: false
        });
        const glow = new THREE.Mesh(glowGeometry, glowMaterial);
        glow.position.set(0, bulbY, 0);
        headGroup.add(glow);

        // The open face points toward the notebook: down, forward, and just left.
        headGroup.position.copy(headPivot);
        headGroup.rotation.x = -0.68;
        headGroup.rotation.z = -0.36;
        group.add(headGroup);

        // Merge base rubber foot and trailing power cable into one draw call.
        const footGeo = new THREE.CylinderGeometry(0.29, 0.31, 0.018, 24);
        footGeo.translate(0, -0.195, 0);
        const cableCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(-0.18, -0.188, -0.12),
            new THREE.Vector3(-0.28, -0.184, -0.22),
            new THREE.Vector3(-0.24, -0.18, -0.38),
            new THREE.Vector3(-0.16, -0.176, -0.49)
        ]);
        const cableGeo = new THREE.TubeGeometry(cableCurve, 12, 0.012, 6, false);
        const mergedRubber = new THREE.Mesh(
            BufferGeometryUtils.mergeGeometries([footGeo, cableGeo]),
            rubberMaterial
        );
        footGeo.dispose();
        cableGeo.dispose();
        mergedRubber.castShadow = true;
        group.add(mergedRubber);

        // Raised rocker switch, placed where a hand can actually reach it.
        const switchMaterial = new THREE.MeshStandardMaterial({
            color: 0xbcc2b8,
            roughness: 0.32,
            metalness: 0.58
        });
        const lampSwitch = new THREE.Mesh(
            createBeveledBox(0.075, 0.024, 0.052, 0.008, 2),
            switchMaterial
        );
        lampSwitch.position.set(0.16, -0.052, 0.02);
        lampSwitch.rotation.z = -0.16;
        lampSwitch.castShadow = true;
        group.add(lampSwitch);

        // Contact shadow for realistic grounding (Phase 3.1)
        addContactShadow(group, 0.6, 0.6, -0.19);

        applyOrigin(group, origin, true); // Static object
        group.userData = { name: 'lamp', label: 'Desk Lamp - Resume' };
        return group;
    }
}
