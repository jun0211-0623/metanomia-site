// Use each language's home page as the source of the public header and footer.
// This runs after news, paper and archive generation, before the static deployment.
const header = /<header\b[^>]*\bid="siteNav"[^>]*>[\s\S]*?<\/header>/i;
const footer = /<footer\b[^>]*>[\s\S]*?<\/footer>/i;
const languageLink = /(<a\b[^>]*\bclass="nav__lang"[^>]*\bhref=")([^"]+)"/i;
const searchScript = /<script src="\/js\/search\.js(?:\?[^"]*)?" defer><\/script>/;
const navScript = '<script src="/js/front-nav.js?v=20261228" defer></script>';
const authScript = '<script type="module" src="/js/auth.js"></script>';
const stylesheet = '<link rel="stylesheet" href="/css/site-shell.css?v=20261229-prose">';
const englishTitles = '<link rel="stylesheet" href="/css/english-report-titles.css?v=20261229">';

function template(html) {
  const nav = html.match(header)?.[0];
  const foot = html.match(footer)?.[0];
  if (!nav?.includes('class="nav c3-nav"') || !nav.includes('id="drawer"') ||
      !foot?.includes('class="c3-footer"') || !languageLink.test(nav)) {
    throw new Error("Missing home navigation template");
  }
  return { nav: nav.replaceAll(' aria-current="page"', ''), foot };
}

function removeOldToggle(tag, body) {
  // Only the standalone, inline drawer handlers from the three older templates.
  if (!body.includes("getElementById('navToggle')")) return tag;
  const code = body.replace(/^\s*\/\/[^\n]*/gm, "").trim();
  if (!/^\(function\s*\(\)\s*\{[\s\S]*\}\)\(\);$/.test(code) ||
      !code.includes("classList.toggle('is-open')") || code.length > 700) {
    throw new Error("Unexpected inline navigation code. Check before replacing.");
  }
  return "";
}

export function siteShell(koHome, enHome) {
  const templates = { ko: template(koHome), en: template(enHome) };
  return (html, route) => {
    // Redirects, error documents and the private payment test have their own layout.
    if (route === "/store-test" || !header.test(html)) return html;
    const lang = html.match(/<html\b[^>]*\blang="(ko|en)\b/i)?.[1];
    const counterpart = html.match(header)[0].match(languageLink)?.[2];
    if (!templates[lang] || !counterpart?.startsWith("/") || !footer.test(html) || !searchScript.test(html)) {
      throw new Error("Missing navigation, language switch or search on " + route);
    }
    const { nav, foot } = templates[lang];
    // Keep article-specific language URLs and let the news module preserve pagination.
    const alerts = html.includes('id="newsletter"') ? "#newsletter"
      : (lang === "ko" ? "/ko" : "") + "/publications#newsletter";
    const pageNav = nav
      .replace(languageLink, (_, start) => start + counterpart + '"')
      .replaceAll('href="#newsletter"', 'href="' + alerts + '"')
      .replaceAll('href="' + route + '"', 'href="' + route + '" aria-current="page"');

    let result = html
      .replace(/<link rel="stylesheet" href="\/css\/site-shell\.css(?:\?[^"]*)?">/, stylesheet)
      .replace(header, () => pageNav)
      .replace(footer, () => foot)
      .replace(/<script>([\s\S]*?)<\/script>/gi, removeOldToggle)
      .replace('src="/js/researcher-profile.js?v=3-covers"', 'src="/js/researcher-profile.js?v=20261228"');
    if (!result.includes(stylesheet)) result = result.replace("</head>", "  " + stylesheet + "\n</head>");
    if (lang === "en" && /^\/(?:en$|publications$|(?:articles|people|series)\/)/.test(route)
        && !result.includes(englishTitles)) {
      result = result.replace("</head>", "  " + englishTitles + "\n</head>");
    }
    if (!result.includes(navScript)) result = result.replace(searchScript, "$&\n  " + navScript);
    if (!result.includes(authScript)) result = result.replace("</body>", "  " + authScript + "\n</body>");
    return result;
  };
}
