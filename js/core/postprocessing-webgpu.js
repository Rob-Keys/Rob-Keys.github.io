// @ts-check
/**
 * TSL render graph for the WebGPU renderer.
 *
 * The scene pass writes both the normal color and the material emissive output
 * in one MRT render. Bloom consumes only that emissive attachment, then the
 * final grade combines bloom, grain, and vignette in the same node graph.
 */

import * as THREE from 'three/webgpu';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import {
    emissive,
    fract,
    float,
    mrt,
    output,
    pass,
    sin,
    time,
    uv,
    uniform,
    vec2,
    vec4
} from 'three/tsl';

export class WebGPUPostProcessing {
    /**
     * @param {THREE.Renderer} renderer
     * @param {THREE.Scene} scene
     * @param {THREE.Camera} camera
     * @param {import('../config/config.js').RenderingConfig} renderingConfig
     */
    constructor(renderer, scene, camera, renderingConfig) {
        this.scene = scene;
        this.camera = camera;
        this.pipeline = new THREE.RenderPipeline(renderer);
        this.grainAmplitude = uniform(renderingConfig.filmGrainAmplitude);
        this.vignetteIntensity = uniform(renderingConfig.vignetteIntensity);
        this.resolutionScale = renderingConfig.postProcessResolutionScale;
        this.bloomEnabled = renderingConfig.enableBloom !== false;

        /** @type {ReturnType<typeof pass> | null} */
        this.scenePass = null;
        /** @type {ReturnType<typeof bloom> | null} */
        this.bloomNode = null;

        const centeredUv = uv().sub(0.5);
        this.grainNoise = fract(
            sin(uv().mul(1000).add(time).dot(vec2(12.9898, 78.233)))
                .mul(43758.5453)
        ).sub(0.5).mul(this.grainAmplitude);
        this.vignette = float(1).sub(
            this.vignetteIntensity.mul(centeredUv.dot(centeredUv)).mul(2)
        );

        this._rebuildGraph();
    }

    /**
     * Enable or disable the emissive MRT + bloom pass. When bloom is off (low
     * quality tier), rebuilds with a single-attachment scene pass so the GPU
     * avoids writing an unused emissive render target every frame.
     * @param {boolean} enabled
     */
    setBloomEnabled(enabled) {
        if (this.bloomEnabled === enabled) return;
        this.bloomEnabled = enabled;
        this._rebuildGraph();
    }

    _rebuildGraph() {
        const previousPass = this.scenePass;
        const previousBloom = this.bloomNode;

        const scenePass = pass(this.scene, this.camera);
        let color;
        if (this.bloomEnabled) {
            scenePass.setMRT(mrt({ output, emissive }));
            const sceneColor = scenePass.getTextureNode('output');
            const emissiveColor = scenePass.getTextureNode('emissive');
            const bloomNode = bloom(emissiveColor, 0.62, 0.60, 0.0);
            bloomNode.setResolutionScale(this.resolutionScale);
            this.bloomNode = bloomNode;
            color = sceneColor.add(bloomNode);
        } else {
            this.bloomNode = null;
            color = scenePass.getTextureNode('output');
        }

        this.scenePass = scenePass;
        this.pipeline.outputNode = vec4(
            color.rgb.add(this.grainNoise).mul(this.vignette),
            color.a
        );
        this.pipeline.needsUpdate = true;

        previousBloom?.dispose();
        previousPass?.dispose();
    }

    /** @param {number} scale */
    setResolutionScale(scale) {
        this.resolutionScale = scale;
        if (this.bloomNode) {
            this.bloomNode.setResolutionScale(scale);
            this.pipeline.needsUpdate = true;
        }
    }

    /** @param {number} amplitude */
    setGrainAmplitude(amplitude) {
        this.grainAmplitude.value = amplitude;
    }

    render() {
        this.pipeline.render();
    }

    dispose() {
        this.pipeline.dispose();
    }
}
