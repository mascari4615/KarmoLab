import { site, html } from './presentation.mjs';
// filled in from the chosen design
export function home() {
  return { path: '', section: 'home', title: site.name, description: site.home.description,
    body: `<body><main id="main"><h1>${html(site.name)}</h1>${site.sections.map(([, path, name]) => `<p><a href="${site.base}${path}">${html(name)}</a></p>`).join('')}</main></body>` };
}
