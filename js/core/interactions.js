// @ts-check
/**
 * Interaction handling.
 * Manages user interactions, raycasting, camera zoom, and UI panels.
 */

import * as THREE from 'three/webgpu';
import { PORTFOLIO_CONFIG, ZOOM_CONFIG } from '../config/config.js';
import { MonitorRenderer } from '../factories/monitor-renderer.js';

/**
 * Cubic ease-in-out matching GSAP's `power3.inOut`.
 * @param {number} t
 * @returns {number}
 */
function easePower3InOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Quadratic ease-out matching GSAP's `power1.out`.
 * @param {number} t
 * @returns {number}
 */
function easePower1Out(t) {
    return 1 - (1 - t) * (1 - t);
}

/**
 * @typedef {{
 *   startTime: number,
 *   durationMs: number,
 *   ease: (t: number) => number,
 *   onProgress: (eased: number) => void,
 *   onComplete?: () => void
 * }} ActiveTween
 */

export class InteractionManager {
    /**
     * @param {THREE.Camera} camera
     * @param {import('three/addons/controls/OrbitControls.js').OrbitControls} controls
     * @param {THREE.Object3D[]} interactiveObjects
     * @param {THREE.Scene} scene
     * @param {() => void} [requestRender] - Notifies the render-on-demand loop
     *   that user input occurred.
     * @param {MonitorRenderer} [monitorRenderer] - Shared monitor renderer used to
     *   avoid retaining duplicate offscreen content canvases.
     * @param {import('./accessibility.js').SemanticPortfolioController} [semanticPortfolio]
     */
    constructor(camera, controls, interactiveObjects, scene, requestRender = () => {}, monitorRenderer = new MonitorRenderer(), semanticPortfolio = undefined) {
        this.camera = camera;
        this.controls = controls;
        this.interactiveObjects = interactiveObjects;
        this.scene = scene;
        this.requestRender = requestRender;

        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();

        this.currentZoomedObject = null;
        this.originalCameraPosition = { x: 0, y: 3, z: 5 };
        this.originalControlsTarget = { x: 0, y: 0, z: 0 };
        this._cameraTransitionId = 0;

        this.monitorScrollOffset = 0;
        this.monitorMesh = null;
        /** @type {THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | null} */
        this._monitorScreenMaterial = null;
        this._monitorScrollScheduled = false;
        this.hoveredObject = null;
        this.lastTouchTime = 0;
        this.touchStartPosition = new THREE.Vector2();
        /** @type {HTMLElement | null} */ this.canvasContainer = null;
        this.canvas = null;
        this._pointerInsideCanvas = false;
        this._hoverRaycastScheduled = false;
        /** @type {Map<string, ActiveTween>} */ this._activeTweens = new Map();
        /** @type {number | null} */ this._tweenFrameId = null;

        // Hint glow state -- the hovered object gets an immediate outline.
        /** @type {THREE.Group | null} */ this.hintOutlineGroup = null;
        /** @type {THREE.MeshBasicMaterial | null} */ this.hintOutlineMaterial = null;
        /** @type {Map<THREE.Object3D, THREE.Mesh[]>} */ this._hintOutlineMeshesByTarget = new Map();
        /** @type {THREE.Mesh[]} */ this._activeHintMeshes = [];
        this.hintActive = false;

        this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.reducedMotion = this.motionQuery.matches;
        this.motionQuery.addEventListener('change', (event) => {
            this.reducedMotion = event.matches;
        });
        this.semanticPortfolio = semanticPortfolio;

        // Monitor renderer for canvas content
        this.monitorRenderer = monitorRenderer;

        this.initEventListeners();
        this.semanticPortfolio?.setActivationHandler((name, control) => this.activateObjectByName(name, control));
        this.semanticPortfolio?.setCloseHandler(() => {
            if (this.currentZoomedObject && !document.body.classList.contains('accessibility-open')) this.resetCamera();
        });
        document.addEventListener('portfolio-view-change', (event) => {
            const accessible = /** @type {CustomEvent<{accessible: boolean}>} */ (event).detail.accessible;
            if (!accessible && this.currentZoomedObject && !this.semanticPortfolio?.activeDetails?.open) {
                this.resetCamera();
            }
        });
    }

    /**
     * Start a keyed tween using a single shared requestAnimationFrame loop that
     * sleeps completely whenever no tweens are active.
     * @param {string} key
     * @param {number} durationSeconds
     * @param {(t: number) => number} ease
     * @param {(eased: number) => void} onProgress
     * @param {() => void} [onComplete]
     */
    _startTween(key, durationSeconds, ease, onProgress, onComplete) {
        this._activeTweens.delete(key);
        if (durationSeconds <= 0) {
            onProgress(1);
            onComplete?.();
            return;
        }
        this._activeTweens.set(key, {
            startTime: performance.now(),
            durationMs: durationSeconds * 1000,
            ease,
            onProgress,
            onComplete
        });
        if (this._tweenFrameId === null) {
            this._tweenFrameId = window.requestAnimationFrame((now) => this._tickTweens(now));
        }
    }

    /** @param {string} key */
    _cancelTween(key) {
        this._activeTweens.delete(key);
        if (this._activeTweens.size === 0 && this._tweenFrameId !== null) {
            window.cancelAnimationFrame(this._tweenFrameId);
            this._tweenFrameId = null;
        }
    }

    /** @param {number} now */
    _tickTweens(now) {
        this._tweenFrameId = null;
        /** @type {[string, ActiveTween][]} */
        const completed = [];
        for (const [key, tween] of this._activeTweens) {
            const raw = Math.min(1, Math.max(0, (now - tween.startTime) / tween.durationMs));
            tween.onProgress(tween.ease(raw));
            if (raw >= 1) {
                completed.push([key, tween]);
            }
        }
        for (const [key, tween] of completed) {
            // Only remove if not replaced by a newer tween during onProgress.
            if (this._activeTweens.get(key) === tween) {
                this._activeTweens.delete(key);
                tween.onComplete?.();
            }
        }
        if (this._activeTweens.size > 0 && this._tweenFrameId === null) {
            this._tweenFrameId = window.requestAnimationFrame((nextNow) => this._tickTweens(nextNow));
        }
    }

    /**
     * Initialize all event listeners
     */
    initEventListeners() {
        this.canvasContainer = document.getElementById('canvas-container');
        const canvas = this.canvasContainer?.querySelector('canvas');
        if (canvas instanceof HTMLCanvasElement) {
            this.canvas = canvas;
            canvas.addEventListener('pointerenter', () => {
                this._pointerInsideCanvas = true;
            });
            canvas.addEventListener('pointermove', (e) => this.onMouseMove(e));
            canvas.addEventListener('pointerleave', () => this.onPointerLeave());
        }
        window.addEventListener('click', (e) => this.onMouseClick(e));
        window.addEventListener('wheel', (e) => this.onMouseWheel(e), { passive: false });
        
        // Add touch listeners for better mobile support
        window.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: true });
        window.addEventListener('touchend', (e) => this.onTouchEnd(e), { passive: true });

        // Keep the original camera shortcut when no semantic detail is open.
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !e.defaultPrevented && this.currentZoomedObject) {
                this.resetCamera();
            }
        });

    }

    /** @param {string} name @param {HTMLElement} [control] */
    activateObjectByName(name, control) {
        if (document.body.classList.contains('accessibility-open')) {
            this.semanticPortfolio?.openDetails(name, control);
            return;
        }
        const object = this.interactiveObjects.find(item => item.userData?.name === name) || null;
        if (object) this.activateObject(object);
        else this.semanticPortfolio?.openDetails(name, control);
    }

    /** @param {THREE.Object3D} object */
    activateObject(object) {
        this.hideHint();

        if (this.currentZoomedObject && object === this.currentZoomedObject) {
            this.resetCamera();
        } else {
            this.zoomToObject(object);
        }
    }

    onTouchStart(event) {
        if (event.target instanceof Element && !this.canvasContainer?.contains(event.target)) return;
        if (event.touches.length > 0) {
            this.touchStartPosition.set(event.touches[0].clientX, event.touches[0].clientY);
        }
    }

    onTouchEnd(event) {
        if (event.target instanceof Element && !this.canvasContainer?.contains(event.target)) return;
        if (event.changedTouches.length > 0) {
            const touch = event.changedTouches[0];
            const dx = touch.clientX - this.touchStartPosition.x;
            const dy = touch.clientY - this.touchStartPosition.y;
            const distance = Math.sqrt(dx * dx + dy * dy);

            // If movement is small (tap), trigger click
            if (distance < 10) {
                this.lastTouchTime = Date.now();
                
                // Trigger click logic with touch coordinates
                this.onMouseClick({
                    clientX: touch.clientX,
                    clientY: touch.clientY,
                    preventDefault: () => {},
                    type: 'touch' // Mark as touch event
                });
            }
        }
    }

    /**
     * Handle mouse movement for hover effects
     */
    onMouseMove(event) {
        this._pointerInsideCanvas = true;
        // Update mouse position
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        if (this._hoverRaycastScheduled) return;
        this._hoverRaycastScheduled = true;
        window.requestAnimationFrame(() => {
            this._hoverRaycastScheduled = false;
            if (!this._pointerInsideCanvas || this.currentZoomedObject) return;

            this.updateHoveredObject();
        });
    }

    updateHoveredObject() {
        if (!this._pointerInsideCanvas || this.currentZoomedObject) return;

        // Update cursor affordance on interactive objects (only when not zoomed).
        // A hover-triggered light used to live here (see git history) but its
        // `visible` flag was never flipped back to true after creation, so it never
        // actually illuminated anything — it just forced a full post-processing
        // re-render on every mousemove for zero visual effect (P0-4,
        // The hover outline and cursor are updated only when the target object changes.
        if (!this.currentZoomedObject) {
            this.raycaster.setFromCamera(this.mouse, this.camera);
            const intersects = this.raycaster.intersectObjects(this.interactiveObjects, true);

            /** @type {THREE.Object3D | null} */
            let object = null;
            if (intersects.length > 0) {
                object = intersects[0].object;
                while (object && !this.interactiveObjects.includes(object)) {
                    object = object.parent;
                }
            }

            document.body.style.cursor = object ? 'pointer' : 'default';

            if (this.hoveredObject !== object) {
                this.hoveredObject = object;
                this.updateHintOutlineTarget(object);
                this.requestRender();
            }
        }
    }

    onPointerLeave() {
        this._pointerInsideCanvas = false;
        document.body.style.cursor = 'default';
        if (this.hoveredObject !== null) {
            this.hoveredObject = null;
            this.updateHintOutlineTarget(null);
            this.requestRender();
        }
    }

    /**
     * Handle mouse clicks on objects
     */
    onMouseClick(event) {
        if (event.type === 'click' && event.target instanceof Element && !this.canvasContainer?.contains(event.target)) return;

        // Ignore native click events if we just handled a touch tap
        if (event.type === 'click' && Date.now() - this.lastTouchTime < 500) return;

        // Update mouse coordinates explicitly for touch devices
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

        this.raycaster.setFromCamera(this.mouse, this.camera);
        const intersects = this.raycaster.intersectObjects(this.interactiveObjects, true);

        if (intersects.length > 0) {
            // Find root object
            /** @type {THREE.Object3D | null} */
            let clickedObject = intersects[0].object;
            while (clickedObject && !this.interactiveObjects.includes(clickedObject)) {
                clickedObject = clickedObject.parent;
            }

            if (clickedObject) {
                this.activateObject(clickedObject);
            }


        } else {
            // Clicked on empty space - zoom out if currently zoomed
            if (this.currentZoomedObject) {
                this.resetCamera();
            }
        }
    }

    /**
     * Zoom camera to focus on an object
     */
    zoomToObject(object) {
        if (!this.currentZoomedObject) {
            this.originalCameraPosition = {
                x: this.camera.position.x,
                y: this.camera.position.y,
                z: this.camera.position.z
            };
            this.originalControlsTarget = { x: this.controls.target.x, y: this.controls.target.y, z: this.controls.target.z };
        }
        const transitionId = ++this._cameraTransitionId;
        this._cancelTween('camera');
        this.currentZoomedObject = object;
        this.controls.enabled = false;

        // Calculate zoom position based on object type
        const objectPosition = new THREE.Vector3();
        object.getWorldPosition(objectPosition);

        const objectName = object.userData.name;

        // Get zoom config for this object type, falling back to default
        const zoomSettings = ZOOM_CONFIG[objectName] || ZOOM_CONFIG.default;
        const zoomDistance = zoomSettings.distance;
        const yOffset = zoomSettings.yOffset;
        const targetYOffset = zoomSettings.targetYOffset || 0;

        // Store monitor reference for scroll functionality
        if (objectName === 'monitor') {
            this.monitorMesh = object;
            this._monitorScreenMaterial = null;
        }

        let offsetX = 0;
        let offsetZ = zoomDistance;

        if (zoomSettings.useRotation) {
            const rotationY = object.rotation.y;
            offsetX = Math.sin(rotationY) * zoomDistance;
            offsetZ = Math.cos(rotationY) * zoomDistance;
        }

        const startCamX = this.camera.position.x;
        const startCamY = this.camera.position.y;
        const startCamZ = this.camera.position.z;
        const endCamX = objectPosition.x + offsetX;
        const endCamY = objectPosition.y + yOffset;
        const endCamZ = objectPosition.z + offsetZ;

        const startTargetX = this.controls.target.x;
        const startTargetY = this.controls.target.y;
        const startTargetZ = this.controls.target.z;
        const endTargetX = objectPosition.x;
        const endTargetY = objectPosition.y + targetYOffset;
        const endTargetZ = objectPosition.z;

        const duration = this.reducedMotion ? 0 : PORTFOLIO_CONFIG.animation.zoomDuration;

        this._startTween('camera', duration, easePower3InOut, (eased) => {
            if (transitionId !== this._cameraTransitionId) return;
            this.camera.position.set(
                startCamX + (endCamX - startCamX) * eased,
                startCamY + (endCamY - startCamY) * eased,
                startCamZ + (endCamZ - startCamZ) * eased
            );
            this.controls.target.set(
                startTargetX + (endTargetX - startTargetX) * eased,
                startTargetY + (endTargetY - startTargetY) * eased,
                startTargetZ + (endTargetZ - startTargetZ) * eased
            );
            this.requestRender();
        });
    }

    /**
     * Reset camera to original position
     */
    resetCamera() {
        if (this.currentZoomedObject) {
            const transitionId = ++this._cameraTransitionId;
            this._cancelTween('camera');
            const duration = this.reducedMotion ? 0 : PORTFOLIO_CONFIG.animation.zoomDuration;

            const startCamX = this.camera.position.x;
            const startCamY = this.camera.position.y;
            const startCamZ = this.camera.position.z;
            const endCamX = this.originalCameraPosition.x;
            const endCamY = this.originalCameraPosition.y;
            const endCamZ = this.originalCameraPosition.z;

            const startTargetX = this.controls.target.x;
            const startTargetY = this.controls.target.y;
            const startTargetZ = this.controls.target.z;
            const endTargetX = this.originalControlsTarget.x;
            const endTargetY = this.originalControlsTarget.y;
            const endTargetZ = this.originalControlsTarget.z;

            this._startTween('camera', duration, easePower3InOut, (eased) => {
                if (transitionId !== this._cameraTransitionId) return;
                this.camera.position.set(
                    startCamX + (endCamX - startCamX) * eased,
                    startCamY + (endCamY - startCamY) * eased,
                    startCamZ + (endCamZ - startCamZ) * eased
                );
                this.controls.target.set(
                    startTargetX + (endTargetX - startTargetX) * eased,
                    startTargetY + (endTargetY - startTargetY) * eased,
                    startTargetZ + (endTargetZ - startTargetZ) * eased
                );
                this.requestRender();
            }, () => {
                if (transitionId !== this._cameraTransitionId) return;
                this.controls.enabled = true;
                this.currentZoomedObject = null;
            });
        }
    }

    /**
     * Handle mouse wheel for scrolling monitor content
     */
    onMouseWheel(event) {
        if (event.target instanceof Element && !this.canvasContainer?.contains(event.target)) return;

        let shouldScroll = false;

        if (this.currentZoomedObject && this.currentZoomedObject.userData.name === 'monitor') {
            shouldScroll = true;
        } else if (!this.currentZoomedObject && this.hoveredObject?.userData?.name === 'monitor') {
            shouldScroll = true;
            if (this.monitorMesh !== this.hoveredObject) {
                this.monitorMesh = this.hoveredObject;
                this._monitorScreenMaterial = null;
            }
        }

        if (shouldScroll) {
            event.preventDefault();

            const nextOffset = Math.max(
                0,
                Math.min(
                    this.monitorScrollOffset + event.deltaY * 0.5,
                    this.monitorRenderer.getMaxScrollOffset()
                )
            );
            if (nextOffset === this.monitorScrollOffset) return;
            this.monitorScrollOffset = nextOffset;

            // Coalesce high-frequency wheel/trackpad events to at most one
            // canvas composite + GPU texture upload per animation frame.
            if (!this._monitorScrollScheduled) {
                this._monitorScrollScheduled = true;
                window.requestAnimationFrame(() => {
                    this._monitorScrollScheduled = false;
                    this.updateMonitorTexture();
                    this.requestRender();
                });
            }
        }
    }

    /**
     * Update monitor texture with scrollable content
     */
    updateMonitorTexture() {
        if (!this.monitorMesh) return;

        let targetMaterial = this._monitorScreenMaterial;
        if (!targetMaterial) {
            // Find and cache the screen material once per monitor mesh
            const screenMesh = this.monitorMesh.children.find(child =>
                child instanceof THREE.Mesh && child.userData && child.userData.isScreen
            ) || this.monitorMesh.children.find(child =>
                child instanceof THREE.Mesh && child.material && child.material.map
            );

            if (!screenMesh || !(screenMesh instanceof THREE.Mesh)) return;
            targetMaterial = Array.isArray(screenMesh.material)
                ? screenMesh.material[4]
                : screenMesh.material;
            this._monitorScreenMaterial = targetMaterial;
        }

        const canvas = this.createMonitorCanvas(this.monitorScrollOffset);

        // Reuse existing texture if possible to prevent memory churn
        if (targetMaterial.map && targetMaterial.map.isCanvasTexture) {
            targetMaterial.map.image = canvas;
            targetMaterial.map.needsUpdate = true;
        } else {
            const texture = new THREE.CanvasTexture(canvas);
            texture.anisotropy = 8;
            texture.minFilter = THREE.LinearMipmapLinearFilter;
            texture.magFilter = THREE.LinearFilter;
            texture.generateMipmaps = true;
            texture.colorSpace = THREE.SRGBColorSpace;
            targetMaterial.map = texture;
            targetMaterial.emissiveMap = texture;
            targetMaterial.needsUpdate = true;
        }
    }

    /**
     * Create canvas for monitor with scrollable content
     * Delegates to MonitorRenderer for actual rendering
     */
    createMonitorCanvas(scrollOffset) {
        return this.monitorRenderer.createMonitorCanvas(scrollOffset);
    }

    /**
     * Build the hint-glow geometry for every interactive object: a slightly inflated
     * clone of each mesh, backface-only, sharing one flat-color material. Front faces of
     * the real object occlude the inner backfaces of the clone, leaving only a silhouette
     * edge visible around it -- the classic "inflated hull" outline technique. This draws
     * as ordinary geometry in the normal scene pass (no extra scene re-renders, no
     * depth/mask buffers), replacing the old OutlinePass, whose internal buffers dimmed
     * the whole scene even after an overlay-material fix. Geometry is shared by reference
     * with the source meshes; only new Mesh wrapper objects are created, and instanced
     * meshes (keycaps) are skipped since
     * a single non-instanced draw can't reproduce their per-instance transforms.
     * @param {THREE.Object3D[]} interactiveObjects
     */
    initHintOutline(interactiveObjects) {
        this.hintOutlineMaterial = new THREE.MeshBasicMaterial({
            // Warm, low-opacity focus cue: readable against the dark scene but
            // quiet enough that it does not turn the portfolio into a game UI.
            color: 0xffc27a,
            side: THREE.BackSide,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            toneMapped: false
        });

        this.hintOutlineGroup = new THREE.Group();
        this.hintOutlineGroup.visible = false;
        this._hintOutlineMeshesByTarget.clear();
        this._activeHintMeshes = [];

        const outlineMaterial = /** @type {THREE.MeshBasicMaterial} */ (this.hintOutlineMaterial);
        const INFLATE_SCALE = 1.012;
        for (const object of interactiveObjects) {
            object.updateMatrixWorld(true);
            /** @type {THREE.Mesh[]} */
            const targetMeshes = [];
            object.traverse((child) => {
                if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) return;

                const outlineMesh = new THREE.Mesh(child.geometry, outlineMaterial);
                outlineMesh.matrix.copy(child.matrixWorld);
                outlineMesh.matrix.decompose(outlineMesh.position, outlineMesh.quaternion, outlineMesh.scale);
                outlineMesh.scale.multiplyScalar(INFLATE_SCALE);
                outlineMesh.matrixAutoUpdate = false;
                outlineMesh.updateMatrix();
                outlineMesh.userData.outlineTarget = object;
                outlineMesh.visible = false;
                /** @type {THREE.Group} */ (this.hintOutlineGroup).add(outlineMesh);
                targetMeshes.push(outlineMesh);
            });
            this._hintOutlineMeshesByTarget.set(object, targetMeshes);
        }

        if (this.scene) this.scene.add(this.hintOutlineGroup);
    }

    /** @param {THREE.Object3D | null} object */
    updateHintOutlineTarget(object) {
        if (!this.hintOutlineGroup || !this.hintOutlineMaterial) return;

        // A new hover target can arrive while the click fade is still running.
        // Stop that fade before restoring the outline so its completion callback
        // cannot hide a freshly targeted hint.
        this._cancelTween('hintFade');

        for (const mesh of this._activeHintMeshes) {
            mesh.visible = false;
        }
        this._activeHintMeshes = [];

        const visible = object !== null && this.currentZoomedObject === null;
        if (visible && object) {
            const targetMeshes = this._hintOutlineMeshesByTarget.get(object) || [];
            for (const mesh of targetMeshes) {
                mesh.visible = true;
            }
            this._activeHintMeshes = targetMeshes;
        }
        this.hintOutlineGroup.visible = visible;
        this.hintActive = visible;
        this.hintOutlineMaterial.opacity = visible ? 0.22 : 0;
    }

    /**
     * Fade out the hint outlines after the user clicks an object
     */
    hideHint() {
        if (!this.hintOutlineGroup || !this.hintOutlineMaterial || !this.hintActive) return;

        this._cancelTween('hintFade');
        const material = this.hintOutlineMaterial;
        const startOpacity = material.opacity;
        const duration = this.reducedMotion ? 0 : 0.18;

        this._startTween('hintFade', duration, easePower1Out, (eased) => {
            material.opacity = startOpacity * (1 - eased);
            this.requestRender();
        }, () => {
            if (this.hintOutlineGroup) this.hintOutlineGroup.visible = false;
            for (const mesh of this._activeHintMeshes) {
                mesh.visible = false;
            }
            this._activeHintMeshes = [];
            this.hintActive = false;
        });
    }

}
