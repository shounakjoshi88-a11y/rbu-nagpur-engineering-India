// Vite renders the shared shell at build time. The menu and footer still
// have ordinary links when scripts or the publishing feed are unavailable.
const routes = {
  index: "Home",
  about: "About",
  events: "Events",
  team: "Team",
  contact: "Contact",
  join: "Join us",
};
export const pages = Object.keys(routes);
const current = (active: string, page: string) => (active === page ? ' aria-current="page"' : "");
function navigation(active: string, includeJoin = true) {
  return Object.entries(routes)
    .filter(([page]) => includeJoin || page !== "join")
    .map(([page, label]) => `<a href="${page}.html"${current(active, page)}>${label}</a>`)
    .join("\n");
}

export function header(active: string) {
  const joinButton =
    active === "join"
      ? ""
      : `<a class="btn nav-join" href="join.html">
          Join us
          <svg aria-hidden="true" class="icon"><use href="/assets/icons.svg#arrow-up-right"></use></svg>
        </a>`;
  return `<a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <div class="wrap bar">
        <a class="brand" href="index.html" aria-label="Engineering India RBU, home">
          <img class="ei" width="1440" height="764" src="/media/chapter.webp" alt="Engineering India" />
          <span aria-hidden="true"></span>
          <img
            class="rbu"
            width="3456"
            height="1216"
            src="/media/university.webp"
            alt="Ramdeobaba University, Nagpur"
          />
        </a>
        <nav class="desktop" aria-label="Primary">${navigation(active, false)}</nav>
        ${joinButton}
        <details class="menu">
          <summary aria-label="Navigation menu">
            <svg aria-hidden="true" class="icon"><use href="/assets/icons.svg#menu"></use></svg
            ><svg aria-hidden="true" class="icon"><use href="/assets/icons.svg#x"></use></svg>
          </summary>
          <nav aria-label="Mobile">${navigation(active)}</nav>
        </details>
      </div>
    </header>`;
}

export function footer(active: string) {
  // The contact page already has a dedicated "Follow the chapter" ledger, so
  // its footer swaps the shared Connect column for in-page shortcuts instead
  // of repeating the same three social links.
  const thirdColumn =
    active === "contact"
      ? `<div>
            <h2>On this page</h2>
            <a href="#reach">Ways to reach us</a>
            <a href="#contact-form">Write to us</a>
            <a href="#visit">Campus address</a>
          </div>`
      : `<div>
            <h2>Connect</h2>
            <a class="social" href="https://www.instagram.com/engineeringindia_rbu/">
              <svg aria-hidden="true" class="icon brand-icon brand-instagram"><use href="/assets/icons.svg#instagram"></use></svg>
              Instagram
            </a>
            <a class="social" href="https://www.linkedin.com/company/engineeringindia-2047/">
              <svg aria-hidden="true" class="icon brand-icon brand-linkedin"><use href="/assets/icons.svg#linkedin"></use></svg>
              LinkedIn
            </a>
            <a class="social" href="https://www.youtube.com/@EngineeringIndia_RBU">
              <svg aria-hidden="true" class="icon brand-icon brand-youtube"><use href="/assets/icons.svg#youtube"></use></svg>
              YouTube
            </a>
          </div>`;
  return `<footer class="foot">
      <div class="wrap">
        <div class="foot-grid">
          <div>
            <img class="ei" width="1440" height="764" src="/media/chapter.webp" alt="Engineering India" />
            <p>
              Ramdeobaba University
              <br />
              Nagpur, Maharashtra
            </p>
            <a class="chapter-source" href="https://engineering-india-website.rbu-2026.workers.dev/">
              Chapter archive ↗
            </a>
          </div>
          <div>
            <h2>Explore</h2>
            <nav aria-label="Footer">${navigation(active)}</nav>
          </div>
          ${thirdColumn}
          <div>
            <h2>Get in touch</h2>
            <a href="mailto:engineeringindia@rbu.ac.in">engineeringindia@rbu.ac.in</a>
            <a class="social" href="contact.html">
              Campus details
              <svg aria-hidden="true" class="icon"><use href="/assets/icons.svg#arrow-right"></use></svg>
            </a>
          </div>
        </div>
        <div class="base">
          <span>© 2026 Engineering India RBU</span>
          <a href="#main">Back to top ↑</a>
        </div>
      </div>
    </footer>
    <button class="to-top" type="button" hidden aria-label="Back to top">↑</button>`;
    
}
