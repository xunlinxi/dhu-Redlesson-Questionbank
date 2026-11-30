(() => {
    const key = 'quiz_color_theme';
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    let preference;
    try { preference = localStorage.getItem(key); } catch {}
    function apply() {
        const dark = preference === 'dark' || (preference !== 'light' && system.matches);
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
        const button = document.getElementById('theme-toggle');
        if (button) {
            button.setAttribute('aria-pressed', String(dark));
            button.title = dark ? '切换到日间模式' : '切换到夜间模式';
            button.firstElementChild.className = dark ? 'fas fa-sun' : 'fas fa-moon';
        }
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141629' : '#fcfbff');
    }
    apply();
    system.addEventListener('change', apply);
    window.addEventListener('storage', event => {
        if (event.key === key || event.key === null) {
            preference = event.newValue;
            apply();
        }
    });
    document.addEventListener('DOMContentLoaded', () => {
        apply();
        document.getElementById('theme-toggle').addEventListener('click', () => {
            preference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            try { localStorage.setItem(key, preference); } catch {}
            apply();
        });
    });
})();
