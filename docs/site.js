// Dark mode: follows the device until you tap the button, then remembers your choice.
const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
const moon = '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>';
const btn = document.getElementById('theme'), ico = document.getElementById('ico');
function apply(t) {
  document.documentElement.dataset.theme = t;
  ico.innerHTML = t === 'dark' ? sun : moon;
  btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
}
apply(document.documentElement.dataset.theme);
btn.onclick = () => { localStorage.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; apply(localStorage.theme); };
