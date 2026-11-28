// Load the 3D scene on entry. The semantic portfolio remains available through
// its toggle and as the fallback if the renderer cannot start.
document.body.classList.add('js-enabled', 'visual-loading');

const button = document.getElementById('accessibility-toggle');
if (button instanceof HTMLButtonElement) {
    button.textContent = 'Open accessibility view';
    button.disabled = true;
}

void (async () => {
    try {
        // Start fetching the main chunk immediately so download overlaps with
        // the two animation frames that paint the lightweight boot UI.
        const mainModulePromise = import('./core/main.js');
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const { startPortfolio } = await mainModulePromise;
        await startPortfolio();
    } catch (error) {
        console.error('Could not load the 3D experience.', error);
        document.body.classList.remove('visual-loading', 'visual-open');
        document.body.classList.add('no-webgl');
        const loading = document.getElementById('loading');
        if (loading) {
            loading.style.display = 'none';
            loading.setAttribute('aria-hidden', 'true');
        }
        document.getElementById('portfolio-content')?.setAttribute('aria-busy', 'false');
    }
})();
